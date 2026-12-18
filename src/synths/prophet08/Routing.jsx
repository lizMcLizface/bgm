import React,{useRef} from 'react';
import {toPosition,fromPosition,formatValue} from '../params';
import {BY_KEY,DESTINATIONS,DESTINATION_GROUPS,LAST_DESTINATION,SOURCES,LAST_SOURCE,CONTROLLERS} from './params';

// Every route the Oracle 8 has, all on show, in tiers that say who owns them (the sequencer tracks' routes are in the sequencer box):
//   Modulators  the envelopes and LFOs, each with its own route (the filter and amp envelopes' are wired);
//   Inputs      the performance controls (wheel, pressure, breath, velocity, foot), each with its own route;
//   Routes      the eight general mod slots, where the source is chosen too.
// Making a route is filling in a row: pick the destination (and source), drag the amount.

/** A horizontal amount: drag sideways (Shift for fine), arrows when focused, double-click for its default. */
export function AmountBar({k,label,values,change,name=null}){
 const spec=BY_KEY[k],v=values[k],drag=useRef(null);
 const p=toPosition(spec,v),bipolar=spec.min<0,zero=bipolar?toPosition(spec,0):0;
 const set=pos=>change(k,fromPosition(spec,Math.min(1,Math.max(0,pos))));
 const down=e=>{
  if(e.button>0)return;
  e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture?.(e.pointerId);e.currentTarget.focus({preventScroll:true});
  drag.current={id:e.pointerId,x:e.clientX,start:p,w:Math.max(150,e.currentTarget.getBoundingClientRect().width)};
 };
 const move=e=>{const d=drag.current;if(!d||d.id!==e.pointerId)return;set(d.start+(e.clientX-d.x)/(d.w*(e.shiftKey?4:1)));};
 const up=e=>{if(drag.current?.id===e.pointerId)drag.current=null;};
 const key=e=>{
  const step={ArrowUp:.01,ArrowRight:.01,ArrowDown:-.01,ArrowLeft:-.01,PageUp:.1,PageDown:-.1}[e.key];
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();change(k,spec.default);return;}
  if(step===undefined)return;
  e.preventDefault();set(p+step);
 };
 return <span data-key={k} className={'o8-amt'+(bipolar?' bipolar':'')} role="slider" tabIndex={0} aria-label={label} aria-valuemin={spec.min} aria-valuemax={spec.max} aria-valuenow={v} aria-valuetext={formatValue(spec,v)}
  onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} onDoubleClick={()=>change(k,spec.default)}>
  <i style={{left:Math.min(zero,p)*100+'%',width:Math.abs(p-zero)*100+'%'}}/>
  <output>{name?`${name} ${formatValue(spec,v)}`:formatValue(spec,v)}</output>
 </span>;
}

/** A list choice: destinations in their groups, or the sources. Entries past `last` (the effect destinations, not wired yet) are hidden unless chosen. */
export function Choose({k,label,values,change,options,groups,last,blank=true}){
 const v=values[k],shown=i=>i<=last||i===v;
 return <select className="o8-route-pick" aria-label={label} value={v} onChange={e=>change(k,Number(e.target.value))}>
  {groups?<><option value={0}>—</option>{groups.map(([name,ids])=>ids.some(shown)&&<optgroup key={name} label={name}>{ids.filter(shown).map(i=><option key={i} value={i}>{options[i]}</option>)}</optgroup>)}</>
   :options.map((o,i)=>shown(i)&&<option key={i} value={i}>{i===0&&blank?'—':o}</option>)}
 </select>;
}

/** Props for a destination list: grouped, up to the last destination offered. */
export const destinationChoice=(values,change,k,label)=>({k,label,values,change,options:DESTINATIONS,groups:DESTINATION_GROUPS,last:LAST_DESTINATION});

export default function Routing({values,change}){
 const lastDest=LAST_DESTINATION,lastSrc=LAST_SOURCE;
 const dest=(k,label)=><Choose k={k} label={label} values={values} change={change} options={DESTINATIONS} groups={DESTINATION_GROUPS} last={lastDest}/>;
 const amount=(k,label)=><AmountBar k={k} label={label} values={values} change={change}/>;
 // a row: what it comes from, where it goes, how much; dim when it does nothing
 const row=(id,from,to,amt,live)=><div className={'o8-route'+(live?' live':'')} key={id}><span className="o8-route-from">{from}</span><span className="o8-route-to">{to}</span>{amt}</div>;
 const routed=(name,d,a)=>values[d]>0&&values[a]!==0;
 const tiers=[
  ['Modulators','violet',[
   row('fenv','Filter env',<span className="o8-route-fixed">Cutoff</span>,amount('fEnv','Filter envelope to cutoff'),values.fEnv!==0),
   row('aenv','Amp env',<span className="o8-route-fixed">VCA</span>,amount('aEnv','Amp envelope to VCA'),values.aEnv!==0),
   row('e3','Env 3',dest('e3Dest','Env 3 destination'),amount('e3Amt','Env 3 amount'),routed('e3','e3Dest','e3Amt')),
   ...[1,2,3,4].map(n=>row('lfo'+n,`LFO ${n}`,dest(`lfo${n}Dest`,`LFO ${n} destination`),amount(`lfo${n}Amt`,`LFO ${n} amount`),routed('l','lfo'+n+'Dest','lfo'+n+'Amt'))),
  ]],
  ['Inputs','green',CONTROLLERS.map(([c,name])=>row(c,name,dest(c+'Dest',name+' destination'),amount(c+'Amt',name+' amount'),routed(c,c+'Dest',c+'Amt')))],
  ['Routes','green',Array.from({length:8},(_,i)=>{const m='mod'+(i+1);return row(m,<><small>{i+1}</small><Choose k={m+'Src'} label={`Route ${i+1} source`} values={values} change={change} options={SOURCES} last={lastSrc}/></>,dest(m+'Dest',`Route ${i+1} destination`),amount(m+'Amt',`Route ${i+1} amount`),values[m+'Src']>0&&routed(m,m+'Dest',m+'Amt'));})],
 ];
 return <div className="o8-routing">
  {tiers.map(([title,tone,rows])=><div className={'o8-tier tone-'+tone+' tier-'+title.toLowerCase()} key={title} role="group" aria-label={title}>
   <h4>{title}</h4>
   {rows}
  </div>)}
 </div>;
}
