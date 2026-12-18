import React,{useState} from 'react';
import BenchSurface from './BenchSurface';
import {NODE_KINDS,edgeKey,describeEdge,nodeLabel,nodeLinks,connectSources,connectTargets,paletteKinds,addEdge,removeEdge,addNode,removeNode,isViewNode} from './patchGraph';

// the master insert is both a start (the mixer send) and an end (its return)
const endName=(node,end)=>nodeLabel(node)+(node.kind==='master.insert'?end==='from'?' (send)':' (return)':'');
const kindName=kind=>nodeLabel({id:kind,kind});
const NOT_CONNECTED='';

/**
 * The route list: how to use it, adding an effect (spliced into a chosen connection so it is heard at once, and shown as a pedal on
 * the bench), every effect with where it sits, and every connection in words with menus offering only valid choices. `onEdit(op)`
 * applies op(graph) when it returns a graph and shows the error otherwise; `onDeleteUnit` removes a unit that the rack or parallel
 * view owns; `onShowNode` brings an added effect's pedal back after it was closed.
 */
export default function RoutesPanel({sourceName='DI-Poly',graph,notice,onEdit,onDeleteUnit,onShowNode}){
 const sources=connectSources(graph),[from,setFrom]=useState('source'),sourceId=sources.some(n=>n.id===from)?from:sources[0]?.id;
 const targets=sourceId?connectTargets(graph,sourceId):[],[to,setTo]=useState(''),targetId=targets.some(n=>n.id===to)?to:targets[0]?.id??'';
 const [kind,setKind]=useState('delay'),[into,setInto]=useState(null);
 const intoKey=into===NOT_CONNECTED||graph.edges.some(e=>edgeKey(e)===into)?into:graph.edges[0]?edgeKey(graph.edges[0]):NOT_CONNECTED;
 const units=graph.nodes.filter(n=>!NODE_KINDS[n.kind].endpoint&&n.kind!=='gain');
 const add=()=>{const r=addNode(graph,kind,{into:intoKey||null});if(onEdit(()=>r)&&r.id)onShowNode(r.id);};
 return <BenchSurface id="routes" title="Routes" className="effects-routes-box">
  <div className="routes-body">
   <details className="routes-help" open>
    <summary>How routing works</summary>
    <p>Sound starts at <b>{sourceName}</b>, follows the connections below into the mixer strips, and leaves through the master insert to the output. An effect is heard only when something feeds it <i>and</i> it feeds something that reaches the mixer.</p>
    <ol>
     <li><b>Add an effect:</b> pick it, pick the connection to put it in, press <b>Add</b>. It appears as a pedal on the bench, already in the path.</li>
     <li><b>Branch or join:</b> under <b>Connections</b>, connect any output to any input. Several connections into one input are mixed together.</li>
     <li><b>Take something out:</b> remove its connection (×) or delete the effect.</li>
    </ol>
    <p>Effects named <b>Drive ·</b>, <b>Wet ·</b> or <b>Master insert ·</b> belong to the rack: reorder or switch them there.</p>
   </details>
   <p className="routes-notice" role="status" aria-live="polite">{notice}</p>
   <h3>Add an effect</h3>
   <div className="routes-add" role="group" aria-label="Add effect">
    <select aria-label="Effect to add" value={kind} onChange={e=>setKind(e.target.value)}>{paletteKinds().map(k=><option key={k} value={k}>{kindName(k)}</option>)}</select>
    <span>into</span>
    <select aria-label="Connection to insert it into" value={intoKey} onChange={e=>setInto(e.target.value)}>
     {graph.edges.map(e=><option key={edgeKey(e)} value={edgeKey(e)}>{describeEdge(graph,e)}</option>)}
     <option value={NOT_CONNECTED}>Nowhere yet (I will connect it)</option>
    </select>
    <button type="button" onClick={add}>Add</button>
   </div>
   <h3>Effects</h3>
   <ul className="routes-list" aria-label="Effects">{units.map(n=>{
    const mine=isViewNode(n),name=nodeLabel(n),{ins,outs,connected}=nodeLinks(graph,n.id);
    return <li key={n.id} className={connected?'':'is-silent'}>
     <span><b>{name}</b> <em>{connected?`${ins.join(' + ')} → ${outs.join(' + ')}`:!ins.length&&!outs.length?'silent: not connected':!ins.length?'silent: nothing feeds it':'silent: it feeds nothing'}</em></span>
     {!mine&&<button type="button" onClick={()=>onShowNode(n.id)}>Show pedal</button>}
     <button type="button" aria-label={`Delete ${name}`} onClick={()=>mine?onDeleteUnit(n):onEdit(g=>removeNode(g,n.id))}>Delete</button>
    </li>;})}</ul>
   <h3>Connections</h3>
   <ul className="routes-list" aria-label="Connections">{graph.edges.map(e=>{const text=describeEdge(graph,e);return <li key={edgeKey(e)}><span>{text}</span><button type="button" aria-label={`Remove connection ${text}`} onClick={()=>onEdit(g=>removeEdge(g,edgeKey(e)))}>×</button></li>;})}</ul>
   <div className="routes-add" role="group" aria-label="Add connection">
    <select aria-label="Connect from" value={sourceId} onChange={e=>setFrom(e.target.value)}>{sources.map(n=><option key={n.id} value={n.id}>{endName(n,'from')}</option>)}</select>
    <span aria-hidden="true">→</span>
    <select aria-label="Connect to" value={targetId} onChange={e=>setTo(e.target.value)}>{targets.map(n=><option key={n.id} value={n.id}>{endName(n,'to')}</option>)}</select>
    <button type="button" disabled={!targetId} onClick={()=>onEdit(g=>addEdge(g,sourceId,targetId))}>Connect</button>
   </div>
  </div>
 </BenchSurface>;
}
