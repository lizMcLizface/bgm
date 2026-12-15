import {validateGraph,graphFromSerial,graphFromParallel,branchChain,makeNode,defaultParams,effectKinds,nodeLabel,edgeKey,KIND_KEYS,syncGraph,addNode,removeNode,addEdge,removeEdge,setNode,describeEdge,connectSources,connectTargets,paletteKinds,nodeLinks} from './patchGraph';
import {parallelPreset,BUS_IDS,busInstances,busRack} from './parallelModel';
import {instanceStages,migrateInstances,INSTANCE_KINDS,projectInstances} from './instances';
import {cleanDeskRack} from './deskState';
import {cleanRack} from './params';
import {routingPatch,logicalOrder} from './routing';
import {moveUnit} from './order';

const ids=g=>g.nodes.map(n=>n.id),edges=g=>g.edges.map(edgeKey);
const base=()=>({version:1,nodes:[makeNode('source','source'),makeNode('output','output'),makeNode('d','delay')],edges:[]});
const connect=(g,a,b,pa='audio.out',pb='audio.in')=>({...g,edges:[...g.edges,{from:{node:a,port:pa},to:{node:b,port:pb}}]});

it('declares ports for every effect kind and a valid default node for each',()=>{
 for(const kind of [...INSTANCE_KINDS,'space','gain']){expect(effectKinds()).toContain(kind);const g=base();g.nodes.push(makeNode('n',kind));expect(validateGraph(connect(connect(g,'source','n'),'n','output'))).toEqual([]);}
 expect(Object.keys(defaultParams('delay'))).toEqual(KIND_KEYS.delay);expect(defaultParams('overdrive')).toEqual({drive:12,tone:.5,level:-18});
});
it('reports unknown kinds, missing endpoints, wrong directions, type mismatches, duplicates and bad params',()=>{
 expect(validateGraph(null)).toHaveLength(1);expect(validateGraph({version:2,nodes:[],edges:[]})).toHaveLength(1);
 let g=base();g.nodes.push({id:'x',kind:'warp',params:{},enabled:true});expect(validateGraph(g).join()).toMatch(/unknown kind "warp"/);
 g=connect(base(),'source','ghost');expect(validateGraph(g).join()).toMatch(/missing node "ghost"/);
 g=connect(base(),'source','d','audio.nope');expect(validateGraph(g).join()).toMatch(/no port "audio.nope"/);
 g=connect(base(),'d','output','audio.in','audio.in');expect(validateGraph(g).join()).toMatch(/is an input/);
 g=connect(base(),'source','d','audio.out','audio.out');expect(validateGraph(g).join()).toMatch(/is an output/);
 g=connect(connect(base(),'source','d'),'source','d');expect(validateGraph(g).join()).toMatch(/listed twice/);
 g=base();g.nodes.push(makeNode('d','delay'));expect(validateGraph(g).join()).toMatch(/Duplicate node id "d"/);
 g=base();g.nodes[2].params['effects.decay']=1;expect(validateGraph(g).join()).toMatch(/does not use/);
 g=base();g.nodes[2].params['effects.delay']='x';expect(validateGraph(g).join()).toMatch(/not a number/);
 expect(validateGraph({...base(),nodes:base().nodes.slice(1)}).join()).toMatch(/no source/);
 g=base();g.nodes.push(makeNode('s2','source'));expect(validateGraph(g).join()).toMatch(/at most one source/);
});
it('rejects cycles but allows the master insert to send and return',()=>{
 let g=base();g.nodes.push(makeNode('r','reverb'));
 g=connect(connect(connect(g,'source','d'),'d','r'),'r','d');expect(validateGraph(g).join()).toMatch(/loop/);
 g=connect(connect(base(),'d','d'),'source','d');expect(validateGraph(g).join()).toMatch(/loop/);
 const m={version:1,nodes:[makeNode('source','source'),makeNode('master.insert','master.insert'),makeNode('d','delay'),makeNode('strip.dry','mixer.strip')],edges:[]};
 let h=connect(m,'source','strip.dry');h=connect(connect(h,'master.insert','d'),'d','master.insert');expect(validateGraph(h)).toEqual([]);
 expect(validateGraph(connect(h,'master.insert','master.insert'))).toEqual([]);
 expect(validateGraph(connect(h,'master.insert','d','audio.in','audio.in'))).not.toEqual([]);
});
it('describes the parallel preset exactly as createParallelRack wires it',()=>{
 const p=parallelPreset(),g=graphFromParallel(p);expect(validateGraph(g)).toEqual([]);
 expect(ids(g).filter(i=>i.startsWith('strip.'))).toEqual(['strip.dry','strip.drive','strip.wet','strip.spare4','strip.spare5','strip.spare6','strip.spare7','strip.spare8']);
 for(const id of BUS_IDS)expect(branchChain(g,id)).toEqual(p.buses[id].order.map(k=>`${id}.${k}`));
 expect(edges(g)).toEqual(expect.arrayContaining(['source:audio.out>strip.dry:audio.in','source:audio.out>drive.overdrive:audio.in','drive.overdrive:audio.out>strip.drive:audio.in','source:audio.out>wet.zplane:audio.in','wet.delay:audio.out>strip.wet:audio.in','master.insert:audio.out>master.delay:audio.in','master.reverb:audio.out>master.insert:audio.in']));
 expect(g.edges).toHaveLength(1+2+5+3);
 const wet=Object.fromEntries(g.nodes.filter(n=>n.id.startsWith('wet.')).map(n=>[n.id,n]));
 expect(wet['wet.delay'].params['effects.delayMs']).toBe(375);expect(wet['wet.delay'].enabled).toBe(true);expect(wet['wet.zplane'].params['zplane.morph']).toBe(.32);expect(wet['wet.chorus'].params['inserts.chorus']).toBe(.8);
 expect(g.nodes.find(n=>n.id==='drive.overdrive')).toMatchObject({kind:'overdrive',enabled:true,params:{drive:9,tone:.45,level:-18}});
 expect(g.nodes.some(n=>n.id.endsWith('.trim'))).toBe(false);
 // the stage order is the one createRack walks
 for(const id of BUS_IDS)expect(instanceStages(busInstances(p.buses[id]),busRack(p.buses[id])).flatMap(s=>s.kind==='inserts'?s.units:[s.kind])).toEqual(branchChain(g,id).map(i=>i.split('.')[1]));
});
it('keeps an empty bus connected and a bus with a non-neutral master as trim/processed/bypass gains',()=>{
 const p=parallelPreset();p.buses.wet.order=[];p.buses.drive.rack['master.mix']=.5;p.buses.drive.rack['master.output']=-6;
 const g=graphFromParallel(p);expect(validateGraph(g)).toEqual([]);
 expect(edges(g)).toContain('source:audio.out>strip.wet:audio.in');expect(branchChain(g,'wet')).toEqual([]);
 const gain=id=>g.nodes.find(n=>n.id===id).params.gain;expect(gain('drive.trim')).toBe(1);expect(gain('drive.processed')).toBeCloseTo(.5*10**(-6/20));expect(gain('drive.bypass')).toBeCloseTo(.5*10**(-6/20));
 expect(branchChain(g,'drive')).toEqual(['drive.overdrive']);
 expect(edges(g)).toEqual(expect.arrayContaining(['source:audio.out>drive.bypass:audio.in','drive.bypass:audio.out>strip.drive:audio.in','drive.trim:audio.out>drive.overdrive:audio.in']));
});
it('describes the serial rack: legacy space kernel, split units, drive pedals and the master trims',()=>{
 const rack=cleanDeskRack(),legacy=migrateInstances(rack),g=graphFromSerial(rack,legacy);expect(validateGraph(g)).toEqual([]);
 expect(branchChain(g,'main')).toEqual(['saturation','eq','phaser','flanger','chorus','compressor','space'].map(k=>'main.'+k));
 expect(ids(g)).toEqual(expect.arrayContaining(['main.trim','main.processed','source','output']));expect(ids(g)).not.toContain('main.bypass');
 expect(edges(g)).toEqual(expect.arrayContaining(['source:audio.out>main.trim:audio.in','main.trim:audio.out>main.saturation:audio.in','main.space:audio.out>main.processed:audio.in','main.processed:audio.out>output:audio.in']));
 expect(g.nodes.find(n=>n.id==='main.space').params).toMatchObject({'effects.delayMs':375,'switch.delay':1,'switch.reverb':1});
 const split={...rack,...routingPatch(rack,{order:moveUnit(logicalOrder(rack),'reverb',0),chain:['reverb','delay','eq','overdrive']})};
 const inst=migrateInstances(split);inst.compatibility='serial';inst.chain=['overdrive','reverb','eq','delay'];inst.instances.find(i=>i.id==='overdrive').enabled=true;
 const h=graphFromSerial(projectInstances(inst,split),inst);expect(validateGraph(h)).toEqual([]);expect(branchChain(h,'main')).toEqual(['main.overdrive','main.reverb','main.eq','main.delay']);
 expect(h.nodes.find(n=>n.id==='main.overdrive')).toMatchObject({kind:'overdrive',enabled:true});
});
it('models the serial rack bypass: input trim, output trim and the dry path of a partial mix',()=>{
 let g=graphFromSerial({...cleanRack(),'master.input':6,'master.output':-6,'master.mix':.25});
 let gain=id=>g.nodes.find(n=>n.id===id).params.gain;expect(gain('main.trim')).toBeCloseTo(10**(6/20));expect(gain('main.processed')).toBeCloseTo(.25*10**(-6/20));expect(gain('main.bypass')).toBeCloseTo(.75*10**(0/20));
 expect(edges(g)).toEqual(expect.arrayContaining(['source:audio.out>main.bypass:audio.in','main.bypass:audio.out>output:audio.in']));expect(validateGraph(g)).toEqual([]);
 g=graphFromSerial({...cleanRack(),'master.enabled':0});gain=id=>g.nodes.find(n=>n.id===id).params.gain;expect(gain('main.processed')).toBe(0);expect(gain('main.bypass')).toBe(1);
 expect(branchChain(graphFromSerial({...cleanRack(),'master.mix':.5}),'main')).toEqual(branchChain(graphFromSerial(cleanRack()),'main'));
});
it('treats a branch with extra wiring as not a straight chain',()=>{
 const g=graphFromParallel(parallelPreset());expect(branchChain(g,'wet')).not.toBeNull();
 const extra={...g,edges:[...g.edges,{from:{node:'source',port:'audio.out'},to:{node:'wet.delay',port:'audio.in'}}]};expect(branchChain(extra,'wet')).toBeNull();
 const tap={...g,edges:[...g.edges,{from:{node:'wet.chorus',port:'audio.out'},to:{node:'strip.spare4',port:'audio.in'}}]};expect(branchChain(tap,'wet')).toBeNull();
});
it('labels nodes readably',()=>{
 expect(nodeLabel(makeNode('wet.delay','delay'))).toBe('Wet · Delay');expect(nodeLabel(makeNode('delay-2','delay'))).toBe('Delay 2');expect(nodeLabel(makeNode('strip.wet','mixer.strip'))).toBe('Mixer · Wet');
 expect(nodeLabel(makeNode('master.insert','master.insert'))).toBe('Master insert');expect(nodeLabel(makeNode('drive.overdrive','overdrive'))).toBe('Drive · Overdrive');
});

const state=p=>({parallel:p,rack:cleanRack(),instances:null});
describe('keeping the graph and the rack/parallel views in step',()=>{
 it('is idempotent and refreshes the parameters of the views own nodes',()=>{
  const p=parallelPreset(),g=graphFromParallel(p);expect(syncGraph(g,state(p))).toBe(g);expect(syncGraph(null,state(p))).toEqual(g);
  const q=structuredClone(p);q.buses.wet.rack['effects.delayMs']=640;q.buses.drive.drives.overdrive.params.drive=20;
  const next=syncGraph(g,state(q));expect(next).not.toBe(g);expect(next.nodes.find(n=>n.id==='wet.delay').params['effects.delayMs']).toBe(640);expect(next.nodes.find(n=>n.id==='drive.overdrive').params.drive).toBe(20);
  expect(edges(next)).toEqual(edges(g));expect(syncGraph(next,state(q))).toBe(next);
 });
 it('follows a reorder, an add and a remove on a branch that is still a straight chain',()=>{
  const p=parallelPreset(),g=graphFromParallel(p),q=structuredClone(p);q.buses.wet.order=['zplane','delay','chorus'];q.buses.drive.order=['overdrive','fuzz'];q.buses.master.order=[];
  const next=syncGraph(g,state(q));expect(validateGraph(next)).toEqual([]);
  expect(branchChain(next,'wet')).toEqual(['wet.zplane','wet.delay','wet.chorus']);expect(branchChain(next,'drive')).toEqual(['drive.overdrive','drive.fuzz']);expect(branchChain(next,'master')).toEqual([]);
  expect(ids(next)).not.toContain('wet.vibrato');expect(ids(next)).not.toContain('master.delay');expect(ids(next)).toContain('drive.fuzz');expect(edges(next)).toContain('master.insert:audio.out>master.insert:audio.in');
  // what the views describe from scratch is the same graph
  expect(edges(next).sort()).toEqual(edges(graphFromParallel(q)).sort());expect(syncGraph(next,state(q))).toBe(next);
 });
 it('keeps a hand-wired branch, extra nodes and their wiring while the views change parameters',()=>{
  const p=parallelPreset();let g=graphFromParallel(p);
  g=addEdge(g,'wet.chorus','strip.spare4').graph;const added=addNode(g,'eq');g=addEdge(added.graph,'wet.delay',added.id).graph;g=addEdge(g,added.id,'strip.wet').graph;
  const q=structuredClone(p);q.buses.wet.rack['effects.delayMs']=640;q.buses.wet.order=['delay','chorus'];
  const next=syncGraph(g,state(q));expect(validateGraph(next)).toEqual([]);expect(next.nodes.find(n=>n.id==='wet.delay').params['effects.delayMs']).toBe(640);
  expect(edges(next)).toContain('wet.chorus:audio.out>strip.spare4:audio.in');expect(edges(next)).toContain('wet.delay:audio.out>eq-2:audio.in');expect(ids(next)).toContain('eq-2');expect(ids(next)).not.toContain('wet.zplane');
  expect(edges(next).some(k=>k.includes('wet.zplane'))).toBe(false);expect(branchChain(next,'wet')).toBeNull();
  // an untouched branch still follows its view
  const r=structuredClone(q);r.buses.drive.order=['overdrive','boost'];expect(branchChain(syncGraph(next,state(r)),'drive')).toEqual(['drive.overdrive','drive.boost']);
 });
 it('starts again from the views when the setup changes between serial and parallel',()=>{
  const p=parallelPreset(),g=addNode(graphFromParallel(p),'eq').graph,serial={parallel:null,rack:cleanRack(),instances:null};
  const s=syncGraph(g,serial);expect(s.nodes.some(n=>n.id==='strip.dry')).toBe(false);expect(edges(s)).toEqual(edges(graphFromSerial(cleanRack(),null)));expect(syncGraph(s,state(p)).nodes.some(n=>n.id==='strip.dry')).toBe(true);
  const broken={...g,edges:[...g.edges,{from:{node:'ghost',port:'audio.out'},to:{node:'strip.dry',port:'audio.in'}}]};expect(syncGraph(broken,state(p))).toEqual(graphFromParallel(p));
 });
});
describe('route edits',()=>{
 const g0=()=>graphFromParallel(parallelPreset());
 it('adds a node with a free id and refuses nothing valid',()=>{
  const a=addNode(g0(),'delay');expect(a.id).toBe('delay-2');expect(a.graph.nodes.at(-1)).toMatchObject({kind:'delay',enabled:true,params:defaultParams('delay')});
  expect(addNode(a.graph,'delay').id).toBe('delay-3');expect(addNode(g0(),'source').error).toMatch(/cannot be added/);expect(addNode(g0(),'warp').error).toMatch(/cannot be added/);
 });
 it('splices a new effect into a connection, keeping the master insert ports, and starts blend effects audible',()=>{
  const g=g0(),key='wet.delay:audio.out>strip.wet:audio.in',a=addNode(g,'chorus',{into:key}),ids=a.graph.edges.map(e=>`${e.from.node}>${e.to.node}`);
  expect(ids).toEqual(expect.arrayContaining(['wet.delay>chorus-2','chorus-2>strip.wet']));expect(ids).not.toContain('wet.delay>strip.wet');expect(a.graph.edges).toHaveLength(g.edges.length+1);
  expect(a.graph.nodes.at(-1).params['inserts.chorus']).toBeGreaterThan(0);expect(nodeLinks(a.graph,'chorus-2')).toEqual({ins:['Wet · Delay'],outs:['Mixer · Wet'],connected:true});
  const ret=addNode(g,'eq',{into:'master.reverb:audio.out>master.insert:audio.in'});expect(ret.graph.edges.find(e=>e.to.node==='master.insert')).toMatchObject({from:{node:'eq-2'},to:{port:'audio.in'}});
  expect(addNode(g,'eq',{into:'gone'}).error).toMatch(/no longer exists/);expect(nodeLinks(addNode(g,'eq').graph,'eq-2').connected).toBe(false);
 });
 it('deletes a node with its connections but never an endpoint',()=>{
  const g=g0(),r=removeNode(g,'wet.chorus');expect(r.graph.nodes.some(n=>n.id==='wet.chorus')).toBe(false);expect(r.graph.edges.some(e=>e.from.node==='wet.chorus'||e.to.node==='wet.chorus')).toBe(false);
  expect(removeNode(g,'source').error).toMatch(/cannot be deleted/);expect(removeNode(g,'ghost').error).toMatch(/no node/);
 });
 it('refuses a bad connection with the reason and returns no half-applied graph',()=>{
  const g=g0();
  expect(addEdge(g,'wet.delay','strip.wet').error).toBe('Wet · Delay → Mixer · Wet is already connected.');
  expect(addEdge(g,'wet.delay','wet.zplane').error).toMatch(/loop/);expect(addEdge(g,'strip.wet','wet.delay').error).toMatch(/no output/);expect(addEdge(g,'wet.delay','source').error).toMatch(/no input/);expect(addEdge(g,'wet.delay','ghost').error).toMatch(/must exist/);
  expect(g.edges).toHaveLength(11);
  const ok=addEdge(g,'wet.chorus','strip.spare4');expect(ok.error).toBeUndefined();expect(ok.graph.edges).toHaveLength(12);expect(describeEdge(ok.graph,ok.graph.edges.at(-1))).toBe('Wet · Chorus → Mixer · Input 4');
  expect(removeEdge(ok.graph,edgeKey(ok.graph.edges.at(-1))).graph.edges).toHaveLength(11);expect(removeEdge(g,'nope').error).toMatch(/no longer/);
 });
 it('offers only valid ports in the menus',()=>{
  const g=g0();expect(connectSources(g).map(n=>n.id)).toEqual(expect.arrayContaining(['source','wet.delay','master.insert']));expect(connectSources(g).some(n=>n.kind==='mixer.strip')).toBe(false);
  const targets=connectTargets(g,'wet.delay').map(n=>n.id);expect(targets).toContain('strip.spare4');expect(targets).toContain('master.insert');expect(targets).not.toContain('strip.wet');expect(targets).not.toContain('wet.zplane');expect(targets).not.toContain('source');
  expect(paletteKinds()).toContain('delay');expect(paletteKinds()).not.toContain('gain');
 });
 it('edits the settings of a node and refuses keys its kind does not have',()=>{
  const g=addNode(g0(),'delay'),r=setNode(g.graph,g.id,{params:{'effects.delayMs':900},enabled:false});expect(r.graph.nodes.at(-1)).toMatchObject({enabled:false,params:{'effects.delayMs':900}});
  expect(setNode(g.graph,g.id,{params:{'effects.decay':3}}).error).toMatch(/does not use/);expect(g.graph.nodes.at(-1).params['effects.delayMs']).toBe(375);
 });
});
