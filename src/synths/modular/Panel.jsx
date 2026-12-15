import React,{memo} from 'react';
import {MODULES,formatParam} from './modules.js';
import {Knob,Lever,Push,Light,Jack} from './Controls';

export const HP=13,PANEL_H=330;
// modules whose knobs are packed tight use the small knob
const SMALL=new Set(['960','914','CP35','921','CP3A-M']);

/**
 * One module's 3U panel. `params` are its values, `lights` the worklet's last state, `plugged` the set of "id.jack"
 * keys with a cable, `jackState(key)` a class for jacks during a drag. Every handler receives the module id.
 */
export const Panel=memo(function Panel({mod,params,lights,plugged,dragging,jackState,onParam,onAction,onJackDown,onHover}){
 const spec=MODULES[mod.type],small=SMALL.has(mod.type);
 const hover=(text)=>()=>onHover(text);
 const item=(node,k)=>{
  if(typeof node==='string'){
   const p=spec.params[node];
   if(p){
    const value=params[node]??p.def,say=hover(`${mod.id} · ${p.label}: ${formatParam(mod.type,node,value,params)}`);
    const change=v=>{onParam(mod.id,node,v);onHover(`${mod.id} · ${p.label}: ${formatParam(mod.type,node,v,{...params,[node]:v})}`);};
    if(p.k==='knob'||p.k==='rot')return <Knob key={k} spec={p} value={value} onChange={change} onHover={say} small={small}/>;
    if(p.k==='sw')return <Lever key={k} spec={p} value={value} onChange={change} onHover={say}/>;
    if(p.k==='btn')return <Push key={k} spec={p} onPress={()=>onAction(mod.id,p.action)} onHover={hover(`${mod.id} · ${p.label}`)}/>;
   }
   const l=spec.leds?.[node];if(l)return <Light key={k} spec={l} on={!!lights&&l.on(lights)}/>;
   const j=spec.jacks[node];
   if(j){const key=mod.id+'.'+node;return <Jack key={k} id={key} spec={j} plugged={plugged.has(key)} state={dragging?jackState(key):''} onPointerDown={e=>onJackDown(e,{m:mod.id,j:node})} onHover={hover(`${mod.id} · ${j.label} (${j.dir==='in'?'input':j.dir==='out'?'output':'multiple'})`)}/>;}
   return null;
  }
  if(node.t!==undefined)return <div key={k} className="mp-t">{node.t}</div>;
  const kids=(node.c??node.r).map(item);
  return <div key={k} className={node.c?'mp-c':'mp-r'} style={node.w?{flex:node.w}:undefined}>{kids}</div>;
 };
 return <section className={'mp mp-'+mod.type} style={{width:spec.hp*HP,height:PANEL_H}} aria-label={`${mod.type} ${spec.name} (${mod.id})`}>
  <i className="mp-screw tl"/><i className="mp-screw tr"/><i className="mp-screw bl"/><i className="mp-screw br"/>
  <header title={spec.info}><b>{mod.type==='OUT'?'OUT':mod.type}</b><small>{spec.name}</small></header>
  <div className="mp-body">{item(spec.layout,'root')}</div>
  <footer>{mod.id}</footer>
 </section>;
});
