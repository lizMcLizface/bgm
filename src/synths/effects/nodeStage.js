import {createInstrumentInserts} from '../../synth-lab/inserts';
import {createEffectsBus} from '../../synth-lab/effects';
import Compressor from '../../nodes/compressor';
import {RACK_PARAMS,rackPackets} from './params';
import {boxMask} from './routing';
import {maskFromUnits} from './order';
import {EXTRA_KINDS,createExtraStage} from './extras';
import {DRIVE_PEDALS} from './driveModel';
import {createDriveStage} from './driveStage';
import {runPacket,spaceStagePacket} from './graph';

const INSERTS=['saturation','eq','phaser','flanger','chorus'];
/**
 * The packets createRack would build for a rack holding only this node's unit: the node's params go into an otherwise default
 * rack whose chain is that one unit, so rackPackets applies its usual rules (a unit that is off, or not in the chain, is silent).
 */
export function nodePackets(node){
 const {kind,params,enabled}=node,legacy=kind==='space',values={...RACK_PARAMS.defaultValues(),...params};
 if(legacy)Object.assign(values,{'master.routing':0,'master.chain':maskFromUnits(['space'])});
 else Object.assign(values,{'master.routing':1,'master.boxChain':boxMask([kind])});
 if(kind==='compressor')values['compressor.enabled']=enabled?1:0;
 else if(!legacy)values['switch.'+kind]=enabled?1:0;
 return rackPackets(values);
}

/**
 * One graph node as a stage: {input, output, patch(node, initial), clear(), dispose(), meters}. Each node owns its processor (no
 * shared inserts kernel across neighbours), built with the same constructors and packets createRack uses. Stereo in and out.
 */
export async function createNodeStage(context,node,{onError=()=>{}}={}){
 const {kind}=node,p=nodePackets(node);
 let stage;
 if(INSERTS.includes(kind)){
  const inst=await createInstrumentInserts(context,runPacket(p.inserts,[kind],true),{onError});
  stage={input:inst.input,output:inst.node,patch:n=>inst.patch(runPacket(nodePackets(n).inserts,[kind],true)),clear:()=>inst.clear(),dispose:()=>inst.dispose()};
 }else if(kind==='space'||kind==='delay'||kind==='reverb'){
  const packet=n=>{const e=nodePackets(n).effects;return kind==='space'?e:spaceStagePacket(kind,e);};
  const bus=await createEffectsBus(context,packet(node),{onError});
  stage={input:bus.input,output:bus.node,patch:n=>bus.patch(packet(n)),clear:()=>bus.clear(),dispose:()=>bus.dispose()};
 }else if(kind==='compressor')stage=compressorStage(context);
 else if(DRIVE_PEDALS[kind]){
  const made=createDriveStage(context,kind);
  stage={input:made.input,output:made.output,patch:(n,initial)=>made.patch({enabled:n.enabled,params:n.params},initial),dispose:()=>made.dispose(),get meters(){return {peak:made.peak};}};
 }else if(EXTRA_KINDS.includes(kind)){
  const made=await createExtraStage(context,kind);
  stage={input:made.input,output:made.output,patch:(n,initial)=>made.patch(nodePackets(n).extras[kind],initial),clear:()=>made.clear?.(),dispose:()=>made.dispose(),get meters(){return kind==='limiter'?{limiterReduction:made.reduction??0}:{};}};
 }else if(kind==='gain'){
  const g=context.createGain();
  stage={input:g,output:g,patch:(n,initial)=>initial?g.gain.setValueAtTime(n.params.gain,context.currentTime):g.gain.setTargetAtTime(n.params.gain,context.currentTime,.012),dispose:()=>g.disconnect()};
 }else throw new Error(`No stage for node kind "${kind}"`);
 let disposed=false;
 const dispose=stage.dispose;
 const made={input:stage.input,output:stage.output,patch:(n,initial=false)=>{if(!disposed)stage.patch(n,initial);},clear:()=>stage.clear?.(),dispose:()=>{if(disposed)return;disposed=true;dispose();},get meters(){return stage.meters??{};}};
 stage.patch(node,true);
 return made;
}

// compIn -> clean | compressor -> compressed -> compOut: parallel compression by the mix, as in createRack
function compressorStage(context){
 const nodes=[],gain=()=>{const n=context.createGain();nodes.push(n);return n;};
 const compIn=gain(),clean=gain(),compressed=gain(),compOut=gain(),compressor=new Compressor(context),node=compressor.getNode();nodes.push(node);
 const detector=context.createAnalyser();detector.fftSize=256;nodes.push(detector);const samples=new Float32Array(256);
 compIn.connect(clean);compIn.connect(node);compIn.connect(detector);node.connect(compressed);clean.connect(compOut);compressed.connect(compOut);
 let metering=false;
 return {input:compIn,output:compOut,patch(n,initial){
  const c=nodePackets(n).compressor,set=(param,v)=>initial?param.setValueAtTime(v,context.currentTime):param.setTargetAtTime(v,context.currentTime,.012);
  metering=!!c.enabled;
  set(clean.gain,c.enabled?1-c.mix:1);set(compressed.gain,c.enabled?c.mix*10**(c.makeup/20):0);
  for(const key of ['threshold','ratio','knee','attack','release'])set(node[key],c[key]);
 },dispose:()=>nodes.forEach(n=>n.disconnect()),get meters(){
  let peak=0;if(metering){detector.getFloatTimeDomainData(samples);for(const s of samples)peak=Math.max(peak,Math.abs(s));}
  return {reduction:metering?node.reduction:0,compressorInputDb:metering?20*Math.log10(Math.max(1e-5,peak)):-100};
 }};
}
