import React from 'react';
import EffectBox from './EffectBox';
import {NodeRoute} from './RouteMenus';
import DrivePedal from './DrivePedal';
import {BLOCKS} from './rackParts';
import {RACK_PARAMS} from './params';
import {DRIVE_PEDALS} from './driveModel';
import {KIND_KEYS,NODE_KINDS,isViewNode,nodeLabel,nodeLinks,setNode} from './patchGraph';

export const graphPedalKey=id=>`synths:effects:node:${id}-pos`;
const toggleKey=kind=>kind==='compressor'?'compressor.enabled':'switch.'+kind;
const BY_ID=Object.fromEntries(BLOCKS.map(b=>[b.id,b]));

// The pedal's own view of its place in the graph: the "from → to" strip of EffectBox/DrivePedal reads model.tiles around it.
function pedalModel(graph,node,tempo,blockId){
 const {ins,outs}=nodeLinks(graph,node.id),none=()=>{};
 return {tempo,tiles:[{id:'@in',name:ins.join(' + ')||'Nothing'},{id:blockId,name:nodeLabel(node)},{id:'@out',name:outs.join(' + ')||'Nothing'}],
  addToChain:none,removeFromChain:none,canMove:()=>false,moveBy:none,moveTo:none};
}

/**
 * Effects added in Routes, as real pedals on the bench: the same EffectBox / DrivePedal faces as the rack's units, editing the
 * node's own params. Units owned by the rack or parallel views already have their boxes there. Closing a pedal only hides it;
 * Routes → Show pedal brings it back.
 */
export default function GraphPedals({graph,onEdit,hidden,onHide,tempo,sampleRate}){
 return graph.nodes.filter(n=>!NODE_KINDS[n.kind].endpoint&&n.kind!=='gain'&&n.kind!=='space'&&!isViewNode(n)&&!hidden.has(n.id)).map(node=>{
  const {connected}=nodeLinks(graph,node.id),name=nodeLabel(node),common={connected,floatingKey:graphPedalKey(node.id),instanceId:'graph:'+node.id,onClose:()=>onHide(node.id),route:<NodeRoute ids={[node.id]}/>};
  if(DRIVE_PEDALS[node.kind])return <DrivePedal key={node.id} {...common} label={name} model={pedalModel(graph,node,tempo,node.id)} instance={{id:node.id,kind:node.kind,params:node.params,enabled:node.enabled}}
   onEdit={(id,changes)=>onEdit(g=>setNode(g,id,changes))}/>;
  const base=BY_ID[node.kind];if(!base)return null;
  const toggle=toggleKey(node.kind),block={...base,name,toggle,on:node.enabled};
  const values={...RACK_PARAMS.defaultValues(),...node.params,'master.enabled':1,[toggle]:node.enabled?1:0};
  // the faces speak rack keys: the switch becomes the node's on/off, its own keys its params, anything else (rack sync) is ignored
  const onChange=changes=>{
   const params=Object.fromEntries(Object.entries(changes).filter(([k])=>KIND_KEYS[node.kind].includes(k)));
   onEdit(g=>setNode(g,node.id,{params,...(toggle in changes?{enabled:!!changes[toggle]}:{})}));
  };
  return <EffectBox key={node.id} {...common} block={block} values={values} onChange={onChange} model={pedalModel(graph,node,tempo,node.kind)} sampleRate={sampleRate}/>;
 });
}
