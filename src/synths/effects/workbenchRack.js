import {createGraphRack} from './graphRack';
import {graphFromSerial,graphFromParallel,BUS_ANCHORS} from './patchGraph';
import {DRIVE_PEDALS} from './driveModel';
import {BUS_IDS,MIX_CHANNELS} from './parallelModel';
import {createDeskLimiter,createMixerAudio} from '../all/mixerAudio';

const safeDisconnect=(from,to)=>{try{from.disconnect(to);}catch{/* graph already disposed */}};
const peak=(node,buffer)=>{node.getFloatTimeDomainData(buffer);let p=0;for(const v of buffer)p=Math.max(p,Math.abs(v));return p;};
function stereoMeter(context,source){
 const split=context.createChannelSplitter(2),analysers=[0,1].map(ch=>{const a=context.createAnalyser();a.fftSize=1024;split.connect(a,ch);return a;}),samples=analysers.map(()=>new Float32Array(1024));source.connect(split);let closed=false;
 return {read(){if(closed)return {left:0,right:0,peak:0};const left=peak(analysers[0],samples[0]),right=peak(analysers[1],samples[1]);return {left,right,peak:Math.max(left,right)};},dispose(){if(closed)return;closed=true;safeDisconnect(source,split);split.disconnect();analysers.forEach(a=>a.disconnect());}};
}
function mixerMeters(context,mixer,masterNode){
 const channels=Object.fromEntries(MIX_CHANNELS.map(c=>[c.role,stereoMeter(context,mixer.channels[c.role].output)])),master=stereoMeter(context,masterNode);let closed=false;
 return {read(){if(closed)return {};const m=master.read();return {...Object.fromEntries(MIX_CHANNELS.map(c=>[c.role,channels[c.role].read().peak])),left:m.left,right:m.right};},dispose(){if(closed)return;closed=true;Object.values(channels).forEach(t=>t.dispose());master.dispose();}};
}
// Both setups are patch graphs (patchGraph.js) built by createGraphRack; this only supplies the endpoints (source, mixer, output) and
// folds the per-node meters back into the per-bus numbers the desk shows.
const NO_ENDPOINTS=['source','mixer.strip','master.insert','output'];
function summarize(rack,prefix){
 const nodes=rack.graph.nodes.filter(n=>n.id.startsWith(prefix+'.')&&!NO_ENDPOINTS.includes(n.kind)),meters=rack.meters,out={compressorInputDb:-100,limiterReduction:0,drivePeaks:{},reduction:0};
 for(const n of nodes){
  const m=meters[n.id]??{};
  if(n.kind==='compressor'){out.reduction=m.reduction??0;out.compressorInputDb=m.compressorInputDb??-100;}
  else if(n.kind==='limiter')out.limiterReduction=m.limiterReduction??0;
  else if(DRIVE_PEDALS[n.kind])out.drivePeaks[n.kind]=m.peak??0;
 }
 return out;
}
const needRack=rack=>{if(!rack)throw new Error('The effects graph closed while loading.');return rack;};
export async function createSerialBench(context,raw,instances,{graph=null,onError=()=>{}}={}){
 const input=context.createGain(),output=context.createGain();let values=raw,inst=instances,disposed=false;
 const rack=await createGraphRack(context,graph??graphFromSerial(values,inst),{endpoints:{source:{output:input},output:{input:output}},onError}).then(needRack).catch(e=>{input.disconnect();output.disconnect();throw e;});
 const send=(g)=>rack.patch(g??graphFromSerial(values,inst));
 return {input,node:output,connect:to=>output.connect(to),
  patch(v,initial,nextInstances=inst,parallel,g){if(disposed)return;values=v;inst=nextInstances;send(g);},
  setInstances(next){if(disposed)return;inst=next;send();},
  clear:()=>rack.clear(),get reduction(){return summarize(rack,'main').reduction;},get meters(){const m=summarize(rack,'main');return {compressorInputDb:m.compressorInputDb,limiterReduction:m.limiterReduction,drivePeaks:m.drivePeaks};},
  dispose(){if(disposed)return;disposed=true;rack.dispose();input.disconnect();output.disconnect();},
 };
}
export async function createParallelBench(context,raw,parallel,{graph=null,onError=()=>{}}={}){
 const limiter=await createDeskLimiter(context);
 const nodes=[],gain=()=>{const n=context.createGain();n.channelCount=2;n.channelCountMode='explicit';nodes.push(n);return n;};
 const utilityLevel=gain(),send=gain(),insert={input:send,connect:to=>utilityLevel.connect(to)};
 const mixer=createMixerAudio(context,MIX_CHANNELS.map(c=>c.role),limiter,{auxiliary:false,trimRoles:true,masterInsert:insert});
 const input=gain(),output=mixer.output;
 for(const c of MIX_CHANNELS)mixer.channels[c.role].output.connect(mixer.input);
 const endpoints={source:{output:input},'master.insert':{output:send,input:utilityLevel},...Object.fromEntries(MIX_CHANNELS.map(c=>['strip.'+c.role,{input:mixer.channels[c.role].input}]))};
 let rack;
 try{rack=needRack(await createGraphRack(context,graph??graphFromParallel(parallel),{endpoints,onError}));}catch(e){nodes.forEach(n=>n.disconnect());mixer.dispose();throw e;}
 const busPeaks=Object.fromEntries(BUS_IDS.map(id=>[id,stereoMeter(context,rack.tap(BUS_ANCHORS[id].exit,'audio.in'))]));
 let disposed=false;const taps=new Set();
 const patch=(values,initial,instances,p,g)=>{
  if(disposed||!p)return;
  mixer.patch(p.mixer);
  const set=(param,v)=>{if(initial)param.setValueAtTime(v,context.currentTime);else{param.cancelScheduledValues(context.currentTime);param.setTargetAtTime(v,context.currentTime,.012);}};
  // The saved serial rack's bypass/mix/trim are not part of this topology.
  // Only the visible output-module level is shared between the two setups.
  set(utilityLevel.gain,10**(values['master.output']/20));
  rack.patch(g??graphFromParallel(p));
 };
 patch(raw,true,null,parallel,graph);
 return {input,node:output,connect:to=>output.connect(to),patch,applyDesk:state=>mixer.patch(state),openMeters(masterNode=output){const m=mixerMeters(context,mixer,masterNode);taps.add(m);return {read:m.read,dispose(){m.dispose();taps.delete(m);}};},
  clear:()=>rack.clear(),get reduction(){return summarize(rack,'master').reduction;},get meters(){return {busMeters:Object.fromEntries(BUS_IDS.map(id=>[id,{...summarize(rack,id),peak:busPeaks[id].read().peak}]))};},
  dispose(){if(disposed)return;disposed=true;taps.forEach(t=>t.dispose());taps.clear();Object.values(busPeaks).forEach(t=>t.dispose());nodes.forEach(n=>n.disconnect());mixer.dispose();rack.dispose();},
 };
}

// Keep the source/monitor connections stable while a complete replacement graph
// loads. Parameter/chain edits within a mode are handled by its existing racks.
export async function createWorkbenchRack(context,values,{instances=null,parallel=null,graph=null,onError=()=>{}}={}){
 const input=context.createGain(),output=context.createGain();let latest={values,instances,parallel,graph},disposed=false,busy=false,current,retiring;
 const build=state=>state.parallel?createParallelBench(context,state.values,state.parallel,{graph:state.graph,onError}):createSerialBench(context,state.values,state.instances,{graph:state.graph,onError});
 const attach=(graph,type,initial=false)=>{const fade=context.createGain();fade.gain.value=initial?1:0;input.connect(graph.input);graph.connect(fade);fade.connect(output);return {graph,type,fade};};
 const drop=entry=>{if(!entry)return;safeDisconnect(input,entry.graph.input);entry.fade.disconnect();entry.graph.dispose();};
 const apply=entry=>entry.graph.patch(latest.values,false,latest.instances,latest.parallel,latest.graph);
 try{current=attach(await build(latest),!!parallel,true);}catch(e){input.disconnect();output.disconnect();throw e;}
 async function replace(){
  busy=true;
  try{for(;;){
   const state=latest,type=!!state.parallel,graph=await build(state);
   if(disposed){graph.dispose();return;}
   if(type!==!!latest.parallel){graph.dispose();continue;}
   const next=attach(graph,type);apply(next);retiring=current;current=next;
   retiring.fade.gain.cancelScheduledValues(context.currentTime);retiring.fade.gain.setTargetAtTime(0,context.currentTime,.008);next.fade.gain.setTargetAtTime(1,context.currentTime,.008);
   await new Promise(resolve=>setTimeout(resolve,60));if(disposed)return;drop(retiring);retiring=null;
   if(current.type===!!latest.parallel)break;
  }}catch(error){if(!disposed)onError(error);}finally{busy=false;}
 }
 return {input,node:output,connect:to=>output.connect(to),patch(raw,initial=false,nextInstances=latest.instances,nextParallel=latest.parallel,nextGraph=latest.graph){
  if(disposed)return;latest={values:raw,instances:nextInstances,parallel:nextParallel,graph:nextGraph};
  if(current.type===!!nextParallel)apply(current);else if(!busy)replace();
 },applyDesk(state){if(disposed)return;if(latest.parallel)latest={...latest,parallel:{...latest.parallel,mixer:state}};current.graph.applyDesk?.(state);},
 openMeters(masterNode=output){let entry,tap,closed=false;return {read(){if(closed||disposed)return {};if(entry!==current){tap?.dispose();entry=current;tap=current.graph.openMeters?.(masterNode);}return tap?.read()??{};},dispose(){if(closed)return;closed=true;tap?.dispose();}};},
 clear(){current.graph.clear();retiring?.graph.clear();},setInstances:next=>{latest={...latest,instances:next};if(!current.type)current.graph.setInstances(next);},
 get reduction(){return current.graph.reduction;},get meters(){return current.graph.meters;},
 dispose(){if(disposed)return;disposed=true;drop(current);drop(retiring);retiring=null;input.disconnect();output.disconnect();},
 };
}
