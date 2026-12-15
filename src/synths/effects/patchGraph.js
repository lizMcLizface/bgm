import {RACK_PARAMS} from './params';
import {instanceStages} from './instances';
import {rackStages} from './routing';
import {DRIVE_PEDALS} from './driveModel';
import {INSERTS} from '../../synth-lab/insertsConfig';
import {EFFECTS} from '../../synth-lab/effectsConfig';
import {BUS_IDS,BUS_NAMES,MIX_CHANNELS,busRack,busInstances} from './parallelModel';

// The routing graph: nodes (an effect, or a host endpoint) and the audio connections between their ports. Pure data; graphRack.js
// builds the Web Audio wiring from it. Params use each kind's existing rack keys (effects.*, inserts.*, extras) and drive pedals keep
// their own; `enabled` is the unit's switch (switch.<kind>, compressor.enabled, a drive pedal's on/off).
export const GRAPH_VERSION=1;
// event/control are reserved for later stages and no kind declares them yet
export const PORT_TYPES=['audio','event','control'];
const ain={id:'audio.in',dir:'in',type:'audio'},aout={id:'audio.out',dir:'out',type:'audio'};
const record=x=>x&&typeof x==='object'&&!Array.isArray(x);

const rackKeys=scope=>RACK_PARAMS.PARAMS.map(p=>p.key).filter(k=>k.startsWith(scope+'.'));
const insertIds=INSERTS.map(d=>d[0]),effectIds=EFFECTS.map(d=>d[0]);
// every insert node lists the kernel's output trim; only the last insert node of a chain keeps it (as the last kernel does in createRack)
const INSERT_KEYS=Object.fromEntries(Object.entries({saturation:['saturation','drive'],eq:['lowGain','lowFreq','midGain','midFreq','midQ','highGain','highFreq'],...Object.fromEntries(['phaser','flanger','chorus'].map(k=>[k,insertIds.filter(id=>id.startsWith(k))]))}).map(([k,ids])=>[k,[...ids,'gain']]));
// the delay and the reverb are separate processors here (spaceStagePacket in graph.js); `space` is the legacy kernel holding both
const SPACE_KEYS={delay:['delay','delayMs','feedback','tone','pingPong','feedbackLow','duck'],reverb:['dry','reverb','decay','size','damping','predelay','width','modulation','quality','reverbReturn','reflections','reverbType']};
export const KIND_KEYS={
 ...Object.fromEntries(Object.entries(INSERT_KEYS).map(([k,ids])=>[k,ids.map(id=>'inserts.'+id)])),
 delay:SPACE_KEYS.delay.map(k=>'effects.'+k),reverb:SPACE_KEYS.reverb.map(k=>'effects.'+k),
 space:[...effectIds.map(k=>'effects.'+k),'switch.delay','switch.reverb'],
 compressor:rackKeys('compressor').filter(k=>k!=='compressor.enabled'),
 ...Object.fromEntries(['filter','tremolo','crusher','ring','pitch','width','limiter','tape','shimmer','freeze','zplane','vibrato'].map(k=>[k,rackKeys(k)])),
 ...Object.fromEntries(Object.entries(DRIVE_PEDALS).map(([k,s])=>[k,s.params.PARAMS.map(p=>p.key)])),
 gain:['gain'],
};
const endpoint=ports=>({ports,endpoint:true});
export const NODE_KINDS={
 source:endpoint([aout]),'mixer.strip':endpoint([ain]),output:endpoint([ain]),
 // the host's master insert boundary: audio.out is the mixer sum leaving for the insert, audio.in is what comes back
 'master.insert':{...endpoint([aout,ain]),split:true},
 ...Object.fromEntries(Object.keys(KIND_KEYS).map(k=>[k,{ports:[ain,aout]}])),
};
export const effectKinds=()=>Object.keys(KIND_KEYS);
export const portsOf=kind=>NODE_KINDS[kind]?.ports??[];
const KIND_NAMES={zplane:'Z-plane',eq:'EQ',pitch:'Pitch shift',space:'Delay + reverb',gain:'Level',ring:'Ring mod',crusher:'Bit crusher',vibrato:'Vibrato',pingpong:'Ping-pong'};
const GAIN_NAMES={trim:'Input trim',processed:'Output trim',bypass:'Dry path'};
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
const GROUPS={...BUS_NAMES,main:'Rack'};
/** A readable name: "Wet · Delay", "Delay 2", "Mixer · Wet". */
export function nodeLabel(node){
 if(node.kind==='source')return 'DI-Poly';
 if(node.kind==='output')return 'Output';
 if(node.kind==='master.insert')return 'Master insert';
 if(node.kind==='mixer.strip')return 'Mixer · '+(MIX_CHANNELS.find(c=>'strip.'+c.role===node.id)?.label??node.id.replace(/^strip\./,''));
 const name=GAIN_NAMES[/\.(trim|processed|bypass)$/.exec(node.id)?.[1]]??KIND_NAMES[node.kind]??DRIVE_PEDALS[node.kind]?.name??cap(node.kind),group=/^(drive|wet|master|main)\./.exec(node.id)?.[1],n=/-(\d+)$/.exec(node.id)?.[1];
 return (group?GROUPS[group]+' · ':'')+name+(n?' '+n:'');
}

export function defaultParams(kind){
 if(DRIVE_PEDALS[kind])return DRIVE_PEDALS[kind].params.defaultValues();
 if(kind==='gain')return {gain:1};
 const d=RACK_PARAMS.defaultValues();
 return Object.fromEntries((KIND_KEYS[kind]??[]).map(k=>[k,d[k]]));
}
export const makeNode=(id,kind,{params,enabled=true}={})=>({id,kind,params:{...defaultParams(kind),...params},enabled});
const edge=(a,b)=>({from:{node:a,port:'audio.out'},to:{node:b,port:'audio.in'}});
export const edgeKey=e=>`${e.from.node}:${e.from.port}>${e.to.node}:${e.to.port}`;
const same=(a,b)=>edgeKey(a)===edgeKey(b);

/** Readable errors for a graph; empty when it is valid. Rejects every cycle (the master insert's send and return are separate vertices). */
export function validateGraph(graph){
 if(!record(graph)||graph.version!==GRAPH_VERSION)return ['The graph version is not supported.'];
 if(!Array.isArray(graph.nodes)||!Array.isArray(graph.edges))return ['The graph needs nodes and edges lists.'];
 const errors=[],byId=new Map();
 for(const node of graph.nodes){
  if(!record(node)||typeof node.id!=='string'||!node.id){errors.push('A node has no id.');continue;}
  if(byId.has(node.id)){errors.push(`Duplicate node id "${node.id}".`);continue;}
  byId.set(node.id,node);
  if(!NODE_KINDS[node.kind]){errors.push(`Node "${node.id}" has an unknown kind "${node.kind}".`);continue;}
  if(typeof node.enabled!=='boolean')errors.push(`Node "${node.id}" needs an on/off flag.`);
  if(!record(node.params)){errors.push(`Node "${node.id}" needs a params object.`);continue;}
  const allowed=KIND_KEYS[node.kind]??[];
  for(const [key,v] of Object.entries(node.params)){
   if(!allowed.includes(key))errors.push(`Node "${node.id}" has a parameter "${key}" its kind does not use.`);
   else if(typeof v!=='number'||!Number.isFinite(v))errors.push(`Node "${node.id}" parameter "${key}" is not a number.`);
  }
 }
 for(const kind of ['source','output','master.insert'])if(graph.nodes.filter(n=>n?.kind===kind).length>1)errors.push(`A graph has at most one ${kind} node.`);
 if(!graph.nodes.some(n=>n?.kind==='source'))errors.push('The graph has no source node.');
 const seen=new Set(),vertex=ref=>NODE_KINDS[byId.get(ref.node).kind].split?ref.node+'#'+ref.port:ref.node,next=new Map(),sound=[];
 for(const e of graph.edges){
  const ends=[['from','out'],['to','in']].map(([side,dir])=>{
   const ref=e?.[side],node=ref&&byId.get(ref.node);
   if(!node||!NODE_KINDS[node.kind])return {error:`A connection ${side==='from'?'starts at':'ends at'} the missing node "${ref?.node}".`};
   const port=portsOf(node.kind).find(p=>p.id===ref.port);
   if(!port)return {error:`"${node.id}" has no port "${ref.port}".`};
   if(port.dir!==dir)return {error:`"${node.id}" ${ref.port} is an ${port.dir}put, so a connection cannot ${side==='from'?'start':'end'} there.`};
   return {port,ref};
  });
  const bad=ends.find(x=>x.error);if(bad){errors.push(bad.error);continue;}
  if(ends[0].port.type!==ends[1].port.type){errors.push(`"${e.from.node}" and "${e.to.node}" carry different signal types.`);continue;}
  const key=edgeKey(e);if(seen.has(key)){errors.push(`The connection ${e.from.node} → ${e.to.node} is listed twice.`);continue;}
  seen.add(key);sound.push(e);
  const a=vertex(e.from),b=vertex(e.to);if(!next.has(a))next.set(a,[]);next.get(a).push(b);
 }
 // depth-first search for a back edge
 const state=new Map();
 const visit=v=>{state.set(v,1);for(const w of next.get(v)??[]){if(state.get(w)===1)return true;if(!state.has(w)&&visit(w))return true;}state.set(v,2);return false;};
 for(const v of next.keys())if(!state.has(v)&&visit(v)){errors.push('The connections form a loop; feedback is not supported yet.');break;}
 return errors;
}

const rackNode=(id,kind,r)=>({id,kind,params:Object.fromEntries(KIND_KEYS[kind].map(k=>[k,r[k]])),enabled:kind==='compressor'?!!r['compressor.enabled']:kind==='space'?true:!!r['switch.'+kind]});
const gainNode=(id,gain)=>({id,kind:'gain',params:{gain},enabled:true});
// the rack's own input trim, wet/dry mix and output trim, as gain nodes (see createRack): processed = mix*out, bypass = (1-mix)*in*out
function masterGains(prefix,r,always){
 const enabled=!!r['master.enabled'],i=r['master.input'],o=r['master.output'],mix=r['master.mix'];
 if(!always&&enabled&&!i&&!o&&mix===1)return null;
 const bypass=enabled?(1-mix)*10**((i+o)/20):1;
 return {trim:gainNode(prefix+'.trim',10**(i/20)),processed:gainNode(prefix+'.processed',enabled?mix*10**(o/20):0),bypass:bypass>0?gainNode(prefix+'.bypass',bypass):null};
}
// one branch: entry endpoint → (trim) → chain nodes in order → (processed) → exit endpoint
function branch(prefix,r,stages,drive,entry,exit,always){
 const chain=[];
 for(const s of stages){
  if(s.kind==='inserts')for(const k of s.units)chain.push(rackNode(`${prefix}.${k}`,k,r));
  else if(DRIVE_PEDALS[s.kind]){const i=drive(s);chain.push({id:`${prefix}.${s.kind}`,kind:s.kind,params:DRIVE_PEDALS[s.kind].params.sanitize(i.params),enabled:!!i.enabled});}
  else chain.push(rackNode(`${prefix}.${s.kind}`,s.kind,r));
 }
 for(const n of chain.filter(n=>INSERT_KEYS[n.kind]).slice(0,-1))n.params['inserts.gain']=0;
 const gains=masterGains(prefix,r,always),nodes=[...(gains?[gains.trim]:[]),...chain,...(gains?[gains.processed]:[]),...(gains?.bypass?[gains.bypass]:[])];
 const path=[entry,...(gains?[gains.trim.id]:[]),...chain.map(n=>n.id),...(gains?[gains.processed.id]:[]),exit],edges=[];
 for(let i=0;i<path.length-1;i++)edges.push(edge(path[i],path[i+1]));
 if(gains?.bypass)edges.push(edge(entry,gains.bypass.id),edge(gains.bypass.id,exit));
 return {nodes:chain.length||gains?nodes:[],edges};
}
const endpointNode=(id,kind)=>({id,kind,params:{},enabled:true});

/** The graph for what createRack builds from a serial rack (its stage list, and input trim / mix / output trim). */
export function graphFromSerial(rack,instances=null){
 const r=RACK_PARAMS.sanitize(rack),stages=instances?instanceStages(instances,r):rackStages(r);
 const b=branch('main',r,stages,s=>s.instance,'source','output',true);
 return {version:GRAPH_VERSION,nodes:[endpointNode('source','source'),...b.nodes,endpointNode('output','output')],edges:b.edges};
}
/** The graph for what createParallelRack builds: source → dry / drive / wet strips, the mixer sum → master insert → level. */
export function graphFromParallel(parallel){
 const nodes=[endpointNode('source','source'),...MIX_CHANNELS.map(c=>endpointNode('strip.'+c.role,'mixer.strip')),endpointNode('master.insert','master.insert')],edges=[edge('source','strip.dry')];
 for(const id of BUS_IDS){
  const bus=parallel.buses[id],rack=busRack(bus),r=RACK_PARAMS.sanitize(rack),inst=busInstances(bus);
  const {entry,exit}=BUS_ANCHORS[id],b=branch(id,r,instanceStages(inst,rack),s=>s.instance,entry,exit,false);
  nodes.push(...b.nodes);edges.push(...b.edges);
 }
 return {version:GRAPH_VERSION,nodes,edges};
}
/** Where each bus branch begins and ends; the rack views edit only branches that are still a straight line between them. */
export const BUS_ANCHORS={drive:{entry:'source',exit:'strip.drive'},wet:{entry:'source',exit:'strip.wet'},master:{entry:'master.insert',exit:'master.insert'},main:{entry:'source',exit:'output'}};

/**
 * The ordered node ids of a straight-line branch owned by `prefix` (its structural gains skipped), or null when the wiring there is
 * not a single chain. A branch with no effects returns [].
 */
export function branchChain(graph,prefix){
 const {entry,exit}=BUS_ANCHORS[prefix],ids=new Set(graph.nodes.filter(n=>n.id.startsWith(prefix+'.')&&!NODE_KINDS[n.kind]?.endpoint).map(n=>n.id));
 const inside=n=>ids.has(n)||n===exit,bypass=id=>id.endsWith('.bypass'),count=(side,n)=>graph.edges.filter(e=>e[side].node===n).length;
 const succ=n=>[...new Set(graph.edges.filter(e=>e.from.node===n&&inside(e.to.node)&&!bypass(e.to.node)).map(e=>e.to.node))];
 const path=[],seen=new Set();let cur=entry;
 for(;;){const next=succ(cur);if(next.length!==1)return null;cur=next[0];if(cur===exit)break;if(seen.has(cur))return null;seen.add(cur);path.push(cur);}
 if([...ids].some(i=>!seen.has(i)&&!bypass(i)))return null;
 // a node with another way in or out is part of a bigger wiring than a chain
 if(path.some(n=>count('to',n)!==1||count('from',n)!==1))return null;
 return path.filter(i=>!/\.(trim|processed)$/.test(i));
}

/** What the rack and parallel views describe, as a graph (the preset topology for that setup). */
export const deriveGraph=({parallel,rack,instances})=>parallel?graphFromParallel(parallel):graphFromSerial(rack,instances);
const OWNED=/^(drive|wet|master|main)\./;
/** True for the nodes the rack and parallel views own (their ids carry the branch name); the rest were added in the Routes panel. */
export const isViewNode=node=>OWNED.test(node.id)&&!NODE_KINDS[node.kind]?.endpoint;
const owned=isViewNode;
const stable=v=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:1)):x);
const canon=g=>stable([g.nodes.slice().sort((a,b)=>a.id<b.id?-1:1),g.edges.map(edgeKey).sort()]);
const touching=(edges,ids,{entry,exit})=>edges.filter(e=>ids.has(e.from.node)||ids.has(e.to.node)||(!ids.size&&e.from.node===entry&&e.to.node===exit));
/**
 * Brings a graph in line with the rack/parallel views that edit it (one routing authority: the graph keeps the topology and the
 * nodes the player added; the views own the parameters and order of their own units). Params of the views' nodes are refreshed;
 * a unit added or removed in a view is added to or dropped from the graph; a branch that is still a straight chain follows the
 * view's order. A branch the player wired by hand keeps its wiring (a new unit then arrives unconnected). Returns `graph`
 * itself when nothing changed, so it is safe to call every render.
 */
export function syncGraph(graph,state){
 const fresh=deriveGraph(state);
 if(!graph||validateGraph(graph).length||graph.nodes.some(n=>n.id==='strip.dry')!==!!state.parallel)return fresh;
 const freshById=new Map(fresh.nodes.map(n=>[n.id,n])),keep=graph.nodes.filter(n=>!owned(n)||freshById.has(n.id)).map(n=>owned(n)?freshById.get(n.id):n);
 const have=new Set(keep.map(n=>n.id)),nodes=[...keep,...fresh.nodes.filter(n=>!have.has(n.id))];
 let edges=graph.edges.filter(e=>have.has(e.from.node)&&have.has(e.to.node));
 for(const prefix of state.parallel?BUS_IDS:['main']){
  if(branchChain(graph,prefix)===null)continue; // wired by hand: leave it
  const idsOf=g=>new Set(g.nodes.filter(n=>n.id.startsWith(prefix+'.')&&!NODE_KINDS[n.kind]?.endpoint).map(n=>n.id));
  const anchors=BUS_ANCHORS[prefix],old=touching(graph.edges,idsOf(graph),anchors),want=touching(fresh.edges,idsOf(fresh),anchors),drop=new Set(old.map(edgeKey));
  const base=edges.filter(e=>!drop.has(edgeKey(e)));edges=[...base,...want.filter(w=>!base.some(x=>same(x,w)))];
 }
 const next={...graph,nodes,edges};
 if(validateGraph(next).length)return fresh;
 return canon(next)===canon(graph)?graph:next;
}

const finish=(graph,extra={})=>{const errors=validateGraph(graph);return errors.length?{error:errors[0]}:{graph,...extra};};
const nodeById=(graph,id)=>graph.nodes.find(n=>n.id===id);
const word=(graph,id)=>nodeById(graph,id)?nodeLabel(nodeById(graph,id)):id;
/** "Wet · Delay → Mixer · Wet" */
export const describeEdge=(graph,e)=>`${word(graph,e.from.node)} → ${word(graph,e.to.node)}`;
const hasPort=(node,dir)=>portsOf(node.kind).some(p=>p.dir===dir&&p.type==='audio');
// Blends that the rack keeps at 0 until a pedal is engaged (pedalModel's HIDDEN_BLENDS, plus saturation): a freshly added effect
// starts audible instead of passing the signal through untouched.
const ADD_BLENDS={saturation:'inserts.saturation',phaser:'inserts.phaser',flanger:'inserts.flanger',chorus:'inserts.chorus',tremolo:'tremolo.mix',crusher:'crusher.mix',ring:'ring.mix'};
/** Adds an effect. With `into` (an edge key) it is spliced into that connection, A → B becoming A → effect → B, so it is heard at once. */
export function addNode(graph,kind,{into=null}={}){
 if(!NODE_KINDS[kind]||NODE_KINDS[kind].endpoint)return {error:`"${kind}" cannot be added to the graph.`};
 const ids=new Set(graph.nodes.map(n=>n.id));let n=2;while(ids.has(`${kind}-${n}`))n++;
 const blend=ADD_BLENDS[kind],node=makeNode(`${kind}-${n}`,kind,{params:blend?{[blend]:RACK_PARAMS.BY_KEY[blend].max}:{}});
 let edges=graph.edges;
 if(into){
  const old=graph.edges.find(e=>edgeKey(e)===into);if(!old)return {error:'That connection no longer exists.'};
  // keep the original port references: the master insert's send and return are different ports of one node
  edges=[...graph.edges.filter(e=>e!==old),{from:old.from,to:{node:node.id,port:'audio.in'}},{from:{node:node.id,port:'audio.out'},to:old.to}];
 }
 return finish({...graph,nodes:[...graph.nodes,node],edges},{id:node.id});
}
/** Where a node sits: the names feeding it and the names it feeds; it is heard only with both. */
export function nodeLinks(graph,id){
 const ins=graph.edges.filter(e=>e.to.node===id).map(e=>word(graph,e.from.node)),outs=graph.edges.filter(e=>e.from.node===id).map(e=>word(graph,e.to.node));
 return {ins,outs,connected:ins.length>0&&outs.length>0};
}
export function removeNode(graph,id){
 const node=nodeById(graph,id);
 if(!node)return {error:`There is no node "${id}".`};
 if(NODE_KINDS[node.kind].endpoint)return {error:`${nodeLabel(node)} is part of the rig and cannot be deleted.`};
 return finish({...graph,nodes:graph.nodes.filter(n=>n.id!==id),edges:graph.edges.filter(e=>e.from.node!==id&&e.to.node!==id)});
}
export function addEdge(graph,from,to){
 const a=nodeById(graph,from),b=nodeById(graph,to);
 if(!a||!b)return {error:'Both ends of a connection must exist.'};
 if(!hasPort(a,'out'))return {error:`${nodeLabel(a)} has no output to connect from.`};
 if(!hasPort(b,'in'))return {error:`${nodeLabel(b)} has no input to connect to.`};
 const e=edge(from,to);
 if(graph.edges.some(x=>same(x,e)))return {error:`${describeEdge(graph,e)} is already connected.`};
 return finish({...graph,edges:[...graph.edges,e]});
}
export const removeEdge=(graph,key)=>graph.edges.some(e=>edgeKey(e)===key)?finish({...graph,edges:graph.edges.filter(e=>edgeKey(e)!==key)}):{error:'That connection no longer exists.'};
/** The menu choices: nodes with an output, and the nodes a connection from `from` may end at (those that would pass validateGraph). */
export const connectSources=graph=>graph.nodes.filter(n=>hasPort(n,'out'));
export const connectTargets=(graph,from)=>graph.nodes.filter(n=>hasPort(n,'in')&&!addEdge(graph,from,n.id).error);
/** The effects that can be added from the palette. */
export const paletteKinds=()=>effectKinds().filter(k=>k!=='gain'&&k!=='space');
/** Sets one node's params and/or on/off; refused for unknown keys. */
export function setNode(graph,id,{params,enabled}){
 const node=nodeById(graph,id);if(!node)return {error:`There is no node "${id}".`};
 return finish({...graph,nodes:graph.nodes.map(n=>n.id===id?{...n,params:{...n.params,...params},enabled:enabled??n.enabled}:n)});
}
