const mocks=vi.hoisted(()=>({buses:[],inserts:[],extras:[],drives:[],nodes:[]}));
vi.mock('./driveStage',()=>({createDriveStage:(_context,kind)=>{const s={...stage(kind),peak:.4};mocks.drives.push(s);return s;}}));
vi.mock('../../synth-lab/effects',()=>({createEffectsBus:async(_c,p)=>{const b={...stage('space'),initial:p};mocks.buses.push(b);return b;}}));
vi.mock('../../synth-lab/inserts',()=>({createInstrumentInserts:async(_c,p)=>{const i={...stage('insert'),initial:p};mocks.inserts.push(i);return i;}}));
vi.mock('./extras',()=>({EXTRA_KINDS:['filter','limiter','zplane','vibrato'],createExtraStage:async(_c,kind)=>{const s={...stage(kind),reduction:-3};mocks.extras.push(s);return s;}}));
import {createRack} from './graph';
import {createNodeStage,nodePackets} from './nodeStage';
import {graphFromSerial,graphFromParallel,makeNode,KIND_KEYS} from './patchGraph';
import {parallelPreset,busRack,busInstances} from './parallelModel';
import {cleanRack} from './params';
import {routingPatch} from './routing';
import {migrateInstances,projectInstances} from './instances';
import {cleanDeskRack} from './deskState';

function param(){return {value:0,setValueAtTime:vi.fn(),setTargetAtTime:vi.fn(),cancelScheduledValues:vi.fn()};}
function node(name){const n={name,connect:vi.fn(),disconnect:vi.fn(),gain:param(),threshold:param(),ratio:param(),knee:param(),attack:param(),release:param(),reduction:-4};mocks.nodes.push(n);return n;}
function stage(name){return {input:node(name+'-input'),node:node(name+'-out'),output:node(name+'-out'),patch:vi.fn(),clear:vi.fn(),dispose:vi.fn()};}
function context(){return {currentTime:0,createGain:()=>node('gain'),createDynamicsCompressor:()=>node('compressor'),createAnalyser:()=>({...node('analyser'),getFloatTimeDomainData:data=>data.fill(.1)})};}
beforeEach(()=>{mocks.buses=[];mocks.inserts=[];mocks.extras=[];mocks.drives=[];mocks.nodes=[];});
// a serial rack holding only `kind`, with its settings moved off the defaults so a wrong mapping shows
const only=(kind,changes)=>{const v={...cleanRack(),'effects.delay':.25,'effects.reverb':.3,...changes};return {...v,...routingPatch(v,{chain:[kind]})};};
const oneNode=(values,kind)=>graphFromSerial(values,null).nodes.find(n=>n.id==='main.'+kind);
const last=stageMock=>stageMock.patch.mock.lastCall[0];

it.each([
 ['saturation',{'inserts.saturation':.6,'inserts.drive':14,'inserts.gain':-3,'switch.saturation':1},()=>mocks.inserts[0]],
 ['eq',{'inserts.lowGain':4,'inserts.midGain':-3,'inserts.midFreq':2500,'inserts.highGain':2},()=>mocks.inserts[0]],
 ['phaser',{'inserts.phaser':.5,'inserts.phaserRate':.4,'inserts.gain':2},()=>mocks.inserts[0]],
 ['chorus',{'inserts.chorus':.6,'inserts.chorusDepth':5},()=>mocks.inserts[0]],
])('builds %s from its own params with the packet createRack gives its kernel',async(kind,changes,get)=>{
 const values=only(kind,changes);await createRack(context(),values);const old=last(get());mocks.inserts=[];
 const stage=await createNodeStage(context(),oneNode(values,kind));expect(mocks.inserts).toHaveLength(1);expect(last(get())).toEqual(old);expect(get().initial).toEqual(old);
 // an insert off its switch is silent, and an insert node masks every other effect of the kernel
 const off={...oneNode(values,kind),enabled:false};stage.patch(off);const quiet=last(get());expect(kind==='eq'?quiet.lowGain:quiet[kind]).toBe(0);
 stage.clear();expect(get().clear).toHaveBeenCalledOnce();stage.dispose();stage.dispose();expect(get().dispose).toHaveBeenCalledOnce();
});
// the opposite effect is silent in a split bus, so only this unit's own settings (and the silence) have to agree
const mine=(kind,packet)=>({...Object.fromEntries(KIND_KEYS[kind].map(k=>k.slice(8)).map(k=>[k,packet[k]])),delay:packet.delay,reverb:packet.reverb,delayToReverb:packet.delayToReverb});
it.each(['delay','reverb'])('builds %s as an independent space processor like the split buses of createRack',async kind=>{
 const values=only(kind,{'effects.delayMs':500,'effects.feedback':.6,'effects.decay':3.5,'effects.predelay':40,'effects.damping':3000});
 await createRack(context(),values);const old=last(mocks.buses[0]);mocks.buses=[];
 const stage=await createNodeStage(context(),oneNode(values,kind));expect(mine(kind,last(mocks.buses[0]))).toEqual(mine(kind,old));expect(mine(kind,mocks.buses[0].initial)).toEqual(mine(kind,old));
 expect(kind==='delay'?old.reverb:old.delay).toBe(0);expect(kind==='delay'?last(mocks.buses[0]).reverb:last(mocks.buses[0]).delay).toBe(0);
 stage.patch({...oneNode(values,kind),enabled:false});expect(last(mocks.buses[0])[kind]).toBe(0);
 stage.dispose();expect(mocks.buses[0].dispose).toHaveBeenCalledOnce();
});
it('builds the legacy space kernel with delay and reverb together, switches included',async()=>{
 const values={...cleanRack(),'effects.delay':.25,'effects.reverb':.3,'switch.reverb':0},g=graphFromSerial(values,migrateInstances(values)),space=g.nodes.find(n=>n.id==='main.space');
 await createRack(context(),values,{instances:migrateInstances(values)});const old=last(mocks.buses[0]);mocks.buses=[];
 await createNodeStage(context(),space);expect(last(mocks.buses[0])).toEqual(old);expect(old.reverb).toBe(0);expect(old.delay).toBe(.25);
});
it.each([['filter',{'filter.low':120,'filter.high':9000}],['limiter',{'limiter.ceiling':-6}],['zplane',{'zplane.morph':.4,'zplane.q':.7}],['vibrato',{'vibrato.depth':20}]])('builds %s from its extras packet',async(kind,changes)=>{
 const values=only(kind,{...changes,['switch.'+kind]:1});await createRack(context(),values);const old=mocks.extras[0].patch.mock.lastCall;mocks.extras=[];
 const stage=await createNodeStage(context(),oneNode(values,kind));expect(mocks.extras[0].patch.mock.lastCall[0]).toEqual(old[0]);expect(old[0].on).toBe(true);
 stage.patch({...oneNode(values,kind),enabled:false});expect(mocks.extras[0].patch.mock.lastCall[0].on).toBe(false);
 if(kind==='limiter')expect(stage.meters).toEqual({limiterReduction:-3});stage.dispose();expect(mocks.extras[0].dispose).toHaveBeenCalledOnce();
});
it('builds drive pedals with their own params and on/off',async()=>{
 const raw=cleanRack(),graph=migrateInstances(raw);graph.compatibility='serial';graph.chain=['fuzz'];graph.instances.find(i=>i.id==='fuzz').enabled=true;graph.instances.find(i=>i.id==='fuzz').params.drive=30;
 await createRack(context(),projectInstances(graph,raw),{instances:graph});const old=mocks.drives[0].patch.mock.lastCall[0];mocks.drives=[];
 const n=graphFromSerial(projectInstances(graph,raw),graph).nodes.find(x=>x.id==='main.fuzz'),stage=await createNodeStage(context(),n);
 expect(mocks.drives[0].patch.mock.lastCall[0]).toMatchObject({enabled:true,params:old.params});expect(old.params.drive).toBe(30);expect(stage.meters).toEqual({peak:.4});
 stage.patch({...n,enabled:false});expect(mocks.drives[0].patch.mock.lastCall[0].enabled).toBe(false);stage.dispose();expect(mocks.drives[0].dispose).toHaveBeenCalledOnce();
});
it('builds the compressor block with its parallel mix, and meters only while it is on',async()=>{
 const values=only('compressor',{'compressor.enabled':1,'compressor.threshold':-30,'compressor.ratio':6,'compressor.mix':.5,'compressor.makeup':6});
 const stage=await createNodeStage(context(),oneNode(values,'compressor'));
 const compressor=mocks.nodes.find(n=>n.name==='compressor'),setValues=mocks.nodes.flatMap(n=>n.gain.setValueAtTime.mock.calls.map(c=>c[0]));
 expect(compressor.threshold.setValueAtTime).toHaveBeenCalledWith(-30,0);expect(compressor.ratio.setValueAtTime).toHaveBeenCalledWith(6,0);
 expect(setValues).toContain(.5);expect(setValues.some(v=>Math.abs(v-.5*10**(6/20))<1e-9)).toBe(true);
 expect(stage.meters.reduction).toBe(-4);expect(stage.meters.compressorInputDb).toBeCloseTo(-20,3);
 stage.patch({...oneNode(values,'compressor'),enabled:false});expect(stage.meters).toEqual({reduction:0,compressorInputDb:-100});
});
it('builds a level node and refuses unknown kinds',async()=>{
 const g=makeNode('lvl','gain',{params:{gain:.5}}),stage=await createNodeStage(context(),g);expect(stage.input).toBe(stage.output);
 expect(stage.input.gain.setValueAtTime).toHaveBeenCalledWith(.5,0);stage.patch({...g,params:{gain:2}});expect(stage.input.gain.setTargetAtTime).toHaveBeenCalledWith(2,0,.012);stage.dispose();
 await expect(createNodeStage(context(),{id:'x',kind:'source',params:{},enabled:true})).rejects.toThrow(/No stage/);
 expect(nodePackets(makeNode('d','delay',{enabled:false})).effects.delay).toBe(0);
});
// instances (processors) created: the graph rig against today's three racks
it('creates as many processors as the parallel rig does, and more only where the shared inserts kernel is dropped',async()=>{
 const count=()=>({inserts:mocks.inserts.length,spaces:mocks.buses.length,extras:mocks.extras.length,drives:mocks.drives.length});
 const p=parallelPreset();
 for(const id of ['drive','wet','master']){const bus=p.buses[id];await createRack(context(),busRack(bus),{instances:busInstances(bus)});}
 const old=count();for(const key of ['buses','inserts','extras','drives'])mocks[key]=[];
 for(const n of graphFromParallel(p).nodes)if(!['source','mixer.strip','master.insert','output'].includes(n.kind))await createNodeStage(context(),n);
 expect(count()).toEqual(old);expect(old).toEqual({inserts:1,spaces:3,extras:2,drives:1});
 for(const key of ['buses','inserts','extras','drives'])mocks[key]=[];
 // the desk's saved serial rack: one shared kernel for the five inserts becomes five
 const rack=cleanDeskRack(),inst=migrateInstances(rack);await createRack(context(),rack,{instances:inst});const serialOld=count();for(const key of ['buses','inserts','extras','drives'])mocks[key]=[];
 for(const n of graphFromSerial(rack,inst).nodes)if(!['source','output','gain','compressor'].includes(n.kind))await createNodeStage(context(),n);
 expect(serialOld).toEqual({inserts:1,spaces:1,extras:0,drives:0});expect(count()).toEqual({inserts:5,spaces:1,extras:0,drives:0});
});
