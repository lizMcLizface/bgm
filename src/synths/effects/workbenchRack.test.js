const mocks=vi.hoisted(()=>({made:[],factory:vi.fn(),limiter:null}));
// every graph node becomes a mock stage; the real graph builder (graphRack.js) wires them
vi.mock('./nodeStage',()=>({createNodeStage:(...args)=>mocks.factory(...args)}));
vi.mock('../all/mixerAudio',async()=>({...await vi.importActual('../all/mixerAudio'),createDeskLimiter:async c=>{const n=c.make('limiter');n.port={postMessage:vi.fn()};mocks.limiter=n;return n;}}));
import {createParallelBench,createSerialBench,createWorkbenchRack} from './workbenchRack';
import {parallelPreset} from './parallelModel';
import {cleanRack} from './params';
import {graphFromParallel,graphFromSerial} from './patchGraph';

function context(){
 const nodes=[],param=v=>({value:v,cancelScheduledValues:vi.fn(),setValueAtTime:vi.fn(function(x){this.value=x;}),setTargetAtTime:vi.fn(function(x){this.value=x;})});
 const make=kind=>{const links=[],n={kind,links,gain:param(1),frequency:param(1000),Q:param(1),pan:param(0),connect:vi.fn((to,channel)=>{links.push(to);if(kind==='split')to.sourceChannel=channel;return to;}),disconnect:vi.fn(to=>{if(to){const i=links.indexOf(to);if(i>=0)links.splice(i,1);}else links.length=0;}),getFloatTimeDomainData:vi.fn(a=>a.fill(n.sourceChannel===1?-.7:.2))};nodes.push(n);return n;};
 return {nodes,make,currentTime:0,sampleRate:48000,createGain:()=>make('gain'),createBiquadFilter:()=>make('filter'),createStereoPanner:()=>make('pan'),createChannelSplitter:()=>make('split'),createChannelMerger:()=>make('merge'),createAnalyser:()=>make('analyser')};
}
function stage(c,node){
 const input=c.make('stage-input'),output=c.make('stage-output'),s={node,input,output,meters:{},patch:vi.fn(),clear:vi.fn(),dispose:vi.fn(()=>{input.disconnect();output.disconnect();})};mocks.made.push(s);return s;
}
const byId=id=>mocks.made.filter(s=>s.node.id===id);
const SERIAL=graphFromSerial(cleanRack()).nodes.filter(n=>!['source','output'].includes(n.kind)).length,PARALLEL=graphFromParallel(parallelPreset()).nodes.filter(n=>!['source','mixer.strip','master.insert'].includes(n.kind)).length;
beforeEach(()=>{mocks.made=[];mocks.factory.mockReset().mockImplementation(async(c,node)=>stage(c,node));});
it('fans out once to dry/drive/wet and routes only their summed master through its own insert and limiter',async()=>{
 const c=context(),p=parallelPreset(),g=await createParallelBench(c,cleanRack(),p);
 expect(mocks.made).toHaveLength(PARALLEL);expect(PARALLEL).toBe(7);
 const [drive]=byId('drive.overdrive'),[zplane]=byId('wet.zplane'),[wetDelay]=byId('wet.delay'),[masterDelay]=byId('master.delay'),[masterReverb]=byId('master.reverb');
 expect(zplane.node.enabled).toBe(true);expect(byId('wet.chorus')[0].node.params['inserts.chorus']).toBe(.8);
 expect(wetDelay.node.params['effects.delayMs']).toBe(375);expect(masterDelay.node.params['effects.delayMs']).toBe(125);
 // one fan-out: the source feeds the dry strip, the drive pedal and the wet chain's first stage
 expect(g.input.links).toHaveLength(3);expect(g.input.links).toEqual(expect.arrayContaining([drive.input,zplane.input]));
 // drive and wet return to their own strips, never into the master insert; the master chain returns through its level and the limiter
 expect(drive.output.links).not.toContain(masterDelay.input);expect(wetDelay.output.links).not.toContain(masterDelay.input);
 const level=masterReverb.output.links[0].links[0],fader=level.links[0];expect(fader.links).toContain(mocks.limiter);
 const edited=structuredClone(p);edited.buses.wet.rack['effects.delayMs']=777;g.patch(cleanRack(),false,null,edited);expect(wetDelay.patch.mock.lastCall[0].params['effects.delayMs']).toBe(777);expect(masterDelay.patch.mock.lastCall[0].params['effects.delayMs']).toBe(125);
 const meter=g.openMeters(),read=meter.read();expect(read.wet).toBeCloseTo(.7);expect(read.dry).toBeCloseTo(.7);expect(read.left).toBeCloseTo(.2);expect(read.right).toBeCloseTo(.7);expect(g.meters.busMeters.wet.peak).toBeCloseTo(.7);meter.dispose();meter.dispose();
 g.dispose();g.dispose();expect(mocks.made.every(s=>s.dispose.mock.calls.length===1)).toBe(true);expect(mocks.limiter.disconnect).toHaveBeenCalledOnce();
});
it('folds node meters into per-bus numbers',async()=>{
 const c=context(),p=parallelPreset();p.buses.master.order=['compressor','limiter','delay'];p.buses.master.rack['compressor.enabled']=1;p.buses.master.rack['switch.limiter']=1;
 mocks.factory.mockImplementation(async(cx,node)=>{const s=stage(cx,node);if(node.kind==='compressor')s.meters={reduction:-5,compressorInputDb:-18};if(node.kind==='limiter')s.meters={limiterReduction:-2};if(node.kind==='overdrive')s.meters={peak:.4};return s;});
 const g=await createParallelBench(c,cleanRack(),p),m=g.meters.busMeters;
 expect(m.master).toMatchObject({reduction:-5,compressorInputDb:-18,limiterReduction:-2});expect(m.drive.drivePeaks).toEqual({overdrive:.4});expect(m.wet.reduction).toBe(0);expect(g.reduction).toBe(-5);g.dispose();
});
it('builds the serial rack as a graph with the same stages and drives its meters',async()=>{
 const c=context(),g=await createSerialBench(c,cleanRack(),null);expect(mocks.made).toHaveLength(SERIAL);
 const comp=byId('main.compressor')[0];comp.meters={reduction:-3,compressorInputDb:-20};expect(g.reduction).toBe(-3);expect(g.meters).toEqual({compressorInputDb:-20,limiterReduction:0,drivePeaks:{}});
 g.patch({...cleanRack(),'effects.delayMs':900},false,null);expect(byId('main.space')[0].patch.mock.lastCall[0].params['effects.delayMs']).toBe(900);expect(mocks.made).toHaveLength(SERIAL);
 g.clear();expect(comp.clear).toHaveBeenCalledOnce();g.dispose();g.dispose();expect(mocks.made.every(s=>s.dispose.mock.calls.length===1)).toBe(true);
});
it('prepares live mode changes and applies the latest parameters without replacing source/output endpoints',async()=>{
 const c=context(),g=await createWorkbenchRack(c,cleanRack()),input=g.input,node=g.node,p=parallelPreset();
 expect(mocks.made).toHaveLength(SERIAL);
 g.patch(cleanRack(),false,null,p);const next=structuredClone(p);next.buses.wet.rack['effects.delayMs']=888;g.patch(cleanRack(),false,null,next);
 await vi.waitFor(()=>expect(byId('wet.delay')[0]?.patch.mock.lastCall?.[0].params['effects.delayMs']).toBe(888));await new Promise(r=>setTimeout(r,80));
 expect(g.input).toBe(input);expect(g.node).toBe(node);expect(mocks.made).toHaveLength(SERIAL+PARALLEL);expect(mocks.made.slice(0,SERIAL).every(s=>s.dispose.mock.calls.length===1)).toBe(true);
 g.patch(cleanRack(),false,null,null);await vi.waitFor(()=>expect(mocks.made).toHaveLength(2*SERIAL+PARALLEL));await new Promise(r=>setTimeout(r,80));
 expect(mocks.made.slice(SERIAL,SERIAL+PARALLEL).every(s=>s.dispose.mock.calls.length===1)).toBe(true);g.dispose();expect(mocks.made.slice(SERIAL+PARALLEL).every(s=>s.dispose.mock.calls.length===1)).toBe(true);
});
it('edits the running graph in place: a parameter change patches, a reorder relinks without new stages',async()=>{
 const c=context(),p=parallelPreset(),g=await createWorkbenchRack(c,cleanRack(),{parallel:p});expect(mocks.made).toHaveLength(PARALLEL);
 g.patch(cleanRack(),false,null,p);const next=structuredClone(p);next.buses.wet.order=['zplane','chorus','delay','vibrato'];g.patch(cleanRack(),false,null,next);await new Promise(r=>setTimeout(r,60));
 expect(mocks.made).toHaveLength(PARALLEL);expect(byId('wet.delay')[0].output.links.some(n=>n===byId('wet.vibrato')[0].input)).toBe(true);expect(byId('wet.chorus')[0].output.links).toContain(byId('wet.delay')[0].input);expect(mocks.made.some(s=>s.dispose.mock.calls.length)).toBe(false);g.dispose();
});
it('disposes late parallel allocations after shutdown instead of wiring an abandoned graph',async()=>{
 const c=context(),g=await createWorkbenchRack(c,cleanRack());let resolve;
 mocks.factory.mockImplementationOnce((...args)=>new Promise(r=>{resolve=()=>r(stage(...args));}));
 g.patch(cleanRack(),false,null,parallelPreset());g.dispose();await vi.waitFor(()=>expect(resolve).toBeTypeOf('function'));resolve();
 await vi.waitFor(()=>expect(mocks.made.length).toBe(SERIAL+PARALLEL));await vi.waitFor(()=>expect(mocks.made.every(s=>s.dispose.mock.calls.length===1)).toBe(true));expect(g.input.links).toHaveLength(0);
});
