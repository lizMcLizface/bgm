import {validateGraph,edgeKey,NODE_KINDS,portsOf} from './patchGraph';
import {createNodeStage} from './nodeStage';

const safeDisconnect=(from,to)=>{try{from.disconnect(to);}catch{/* already gone */}};
const topology=graph=>[...graph.nodes.map(n=>n.id+':'+n.kind).sort(),'|',...graph.edges.map(edgeKey).sort()].join(',');
const isEndpoint=node=>!!NODE_KINDS[node.kind].endpoint;

/**
 * Builds a patch graph (patchGraph.js) from Web Audio: one stage per effect node (nodeStage.js), then every edge connects an
 * output to an input. Fan-out and summing are native. Endpoints come from the host: `endpoints[nodeId]={input,output}` holds the
 * Web Audio nodes behind the source, the mixer strips, the master insert (output = send, input = return) and the output.
 *
 * Parameter-only edits patch the stages in place. A topology edit first prepares the new stages, then fades the graph's returns
 * (a gate in front of every endpoint input, as createRack's rewire mutes `processed`), relinks, and fades back. Removed nodes are
 * disposed after the relink, so their tails are cut. It is one fade for the whole graph in this first version.
 */
export async function createGraphRack(context,graph,{endpoints={},onError=()=>{}}={}){
 const errors=validateGraph(graph);if(errors.length)throw new Error('Invalid routing graph: '+errors[0]);
 const missing=g=>g.nodes.find(n=>isEndpoint(n)&&!endpoints[n.id]);
 if(missing(graph))throw new Error(`The host gave no endpoint for "${missing(graph).id}".`);
 const stages=new Map(),pending=new Map(),gates=new Map(),applied=new Map();let links=[],current=graph,latest=graph,busy=false,disposed=false;
 const gate=id=>{
  if(!gates.has(id)){const g=context.createGain();g.channelCount=2;g.channelCountMode='explicit';g.connect(endpoints[id].input);gates.set(id,g);}
  return gates.get(id);
 };
 for(const node of graph.nodes)if(isEndpoint(node)&&portsOf(node.kind).some(p=>p.id==='audio.in'))gate(node.id);
 const port=(id,dir)=>endpoints[id]?(dir==='out'?endpoints[id].output:gate(id)):stages.get(id).stage[dir==='out'?'output':'input'];
 const link=(from,to)=>{from.connect(to);links.push([from,to]);};
 const unlink=()=>{for(const [from,to] of links)safeDisconnect(from,to);links=[];};
 const ready=(id,kind)=>stages.get(id)?.kind===kind||pending.get(id)?.kind===kind;
 // allocates the stages a graph needs (into `pending` until they are wired); false when the rack closed while they were loading
 const ensure=async target=>{
  const wanted=target.nodes.filter(n=>!isEndpoint(n)&&!ready(n.id,n.kind)),results=await Promise.allSettled(wanted.map(n=>createNodeStage(context,n,{onError})));
  results.forEach((r,i)=>{if(r.status!=='fulfilled')return;if(disposed)r.value.dispose();else{pending.get(wanted[i].id)?.stage.dispose();pending.set(wanted[i].id,{kind:wanted[i].kind,stage:r.value});}});
  if(disposed)return false;
  const failure=results.find(r=>r.status==='rejected');if(failure)throw failure.reason;
  return true;
 };
 const wire=target=>{
  unlink();
  const has=(id,kind)=>target.nodes.some(n=>n.id===id&&n.kind===kind);
  for(const [id,entry] of [...stages])if(!has(id,entry.kind)){entry.stage.dispose();stages.delete(id);applied.delete(id);}
  for(const [id,entry] of pending){if(has(id,entry.kind)){stages.set(id,entry);applied.delete(id);}else entry.stage.dispose();}
  pending.clear();
  for(const e of target.edges)link(port(e.from.node,'out'),port(e.to.node,'in'));
 };
 // a node that has not changed is not patched again (a slider drag re-derives every node, and each patch is a worklet message)
 const unchanged=(a,b)=>a===b||a.enabled===b.enabled&&Object.keys(a.params).length===Object.keys(b.params).length&&Object.entries(b.params).every(([k,v])=>a.params[k]===v);
 const patchStages=(target,initial=false)=>{
  for(const n of target.nodes){
   if(isEndpoint(n)||stages.get(n.id)?.kind!==n.kind||!initial&&applied.has(n.id)&&unchanged(applied.get(n.id),n))continue;
   stages.get(n.id).stage.patch(n,initial);applied.set(n.id,n);
  }
 };
 const fade=(to,tc)=>{const now=context.currentTime;for(const g of gates.values()){g.gain.cancelScheduledValues(now);g.gain.setTargetAtTime(to,now,tc);}};
 // stages built for an edit that was superseded before it was wired
 const prune=target=>{for(const [id,entry] of [...pending])if(!target.nodes.some(n=>n.id===id&&n.kind===entry.kind)){entry.stage.dispose();pending.delete(id);}};
 async function rewire(){
  busy=true;
  try{
   for(;;){
    const target=latest;
    if(topology(target)!==topology(current)){
     if(!await ensure(target))return;
     if(latest!==target)continue; // superseded while loading: do not wire a stale graph
     fade(0,.004);await new Promise(r=>setTimeout(r,25));if(disposed)return;
     wire(target);current=target;fade(1,.012);
    }
    patchStages(target);current=target;
    if(latest===target){prune(target);break;} // a newer graph arrived while this one was being built: go round again
   }
  }catch(error){if(!disposed){console.error('graph rewire failed',error);onError(error);fade(1,.012);}}
  finally{busy=false;}
 }
 function dispose(){
  if(disposed)return;disposed=true;unlink();
  for(const {stage} of [...stages.values(),...pending.values()])stage.dispose();stages.clear();pending.clear();
  gates.forEach(g=>g.disconnect());
 }
 try{
  if(!await ensure(graph))return null;
  wire(graph);patchStages(graph,true);
 }catch(error){dispose();throw error;}
 return {
  /** Applies a new graph: parameters in place at once, a changed topology through a short fade. An invalid graph is refused whole. */
  patch(next){
   if(disposed)return;
   const problems=validateGraph(next);if(problems.length){onError(new Error('Invalid routing graph: '+problems[0]));return;}
   if(missing(next)){onError(new Error(`The host gave no endpoint for "${missing(next).id}".`));return;}
   latest=next;patchStages(next); // the nodes that survive take their new settings now
   if(!busy){if(topology(next)===topology(current))current=next;else rewire();}
  },
  clear(){for(const {stage} of stages.values())stage.clear();},
  /** The Web Audio node carrying a port: an endpoint input's gate, an endpoint output, or a stage's input/output. */
  tap(id,portId){return endpoints[id]?(portId==='audio.in'?gates.get(id):endpoints[id].output):stages.get(id)?.stage[portId==='audio.in'?'input':'output'];},
  get graph(){return current;},
  get meters(){return Object.fromEntries([...stages].map(([id,{stage}])=>[id,stage.meters]));},
  dispose,
 };
}
