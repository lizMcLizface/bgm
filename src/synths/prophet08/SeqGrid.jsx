import React,{useRef} from 'react';
import {Dial} from '../ui/controls';
import {PresetKnob} from '../diy/DiyControls';
import {BY_KEY,stepKey,STEP_RESET,STEP_REST,DESTINATIONS,DESTINATION_GROUPS} from './params';

// The gated sequencer's four tracks as a grid of the routing matrix's cells (DiyMatrix.jsx: drag up or down to set, Shift for fine,
// double-click or Delete to clear, arrow keys when focused): a row per track, a column per step. On track 1 a drag down from zero makes the
// step a rest (a drag down from a value stops at zero) (no envelope trigger there). Steps past a track's length are greyed. Before the cells, the panel's knobs for Length and
// Slew; after them the destination in the header's display-and-knob picker (hold its knob to learn one from the panel).
// Length and Reset/Rest are stored the original's way (track values past 125), so sounds and imports stay as they are.
const STEPS=16,MAX=125,PITCH=new Set([1,2,3]);

/** A track's length: the steps before its first Reset (a Reset on step 1 is ignored, as it would leave nothing). */
export const trackLength=(values,t)=>{for(let s=2;s<=STEPS;s++)if(values[stepKey(t,s)]===STEP_RESET)return s-1;return STEPS;};

/** The edits that give track `t` length `n`: no Reset anywhere but on the step after the last. */
export function lengthEdits(values,t,n){
 const out={};
 for(let s=1;s<=STEPS;s++){
  const k=stepKey(t,s),want=s===n+1&&n<STEPS?STEP_RESET:values[k]===STEP_RESET?0:values[k];
  if(want!==values[k])out[k]=want;
 }
 return out;
}

const groupOf=d=>DESTINATION_GROUPS.find(([,ids])=>ids.includes(d))?.[0]??'Not sent';

/** A track's destination in the header's display-and-knob picker (as the drum machine uses it): the knob steps through the destinations,
 *  a tap on the display opens the whole list, and holding the knob learns one (the next panel control touched; Escape cancels). */
function SendPicker({t,dest,lastDest,change,learning,onLearn}){
 const k=`seq${t}Dest`;
 const step=dir=>{const n=Math.min(lastDest,Math.max(0,dest+dir));if(n!==dest)change(k,n);};
 return <div className="oled-picker o8-send">
  <PresetKnob onStep={step} onHold={()=>onLearn(learning===t?0:t)} label={`Track ${t} sends to`}
   title="Turn to step through the destinations; hold to learn one from the panel"/>
  <label className="oled" title={`Track ${t} sends to: tap for the list`}>
   {learning===t?<><span className="oled-cat">Learn · Escape cancels</span><span className="oled-name">Touch a control</span></>
    :<><span className="oled-cat">{dest>0?groupOf(dest):`Track ${t}`}</span><span className="oled-name">{dest>0?DESTINATIONS[dest]:'Not sent'}</span></>}
   <select aria-label={`Track ${t} sends to`} value={dest} onChange={e=>change(k,Number(e.target.value))}>
    <option value={0}>Not sent</option>
    {DESTINATION_GROUPS.map(([name,ids])=>{const shown=ids.filter(i=>i<=lastDest||i===dest);return shown.length>0&&<optgroup key={name} label={name}>{shown.map(i=><option key={i} value={i}>{DESTINATIONS[i]}</option>)}</optgroup>;})}
   </select>
  </label>
 </div>;
}

const cellText=(v,pitch)=>v===STEP_REST?'Rest':v===0?'':pitch?(v>0?'+':'')+v/2:String(v);

export default function SeqGrid({values,change,play,lastDest,learning,onLearn}){
 const drag=useRef(null),lastTap=useRef(null);
 const set=(k,v)=>{if(values[k]!==v)change(k,v);};
 const down=(t,s,e)=>{
  if(e.button>0)return;
  e.preventDefault();e.currentTarget.setPointerCapture?.(e.pointerId);e.currentTarget.focus({preventScroll:true});
  const k=stepKey(t,s),now=performance.now();
  if(lastTap.current?.k===k&&now-lastTap.current.time<320){lastTap.current=null;drag.current=null;set(k,0);return;}
  lastTap.current={k,time:now};
  const v=values[k]??0;
  // only a drag that starts at zero (or on a rest) can go below zero into a rest; one from a value stops at zero
  drag.current={id:e.pointerId,k,t,y:e.clientY,start:v===STEP_REST?0:v/MAX,rest:t===1&&(v===0||v===STEP_REST)};
 };
 const move=e=>{
  const d=drag.current;if(!d||d.id!==e.pointerId)return;
  if(Math.abs(e.clientY-d.y)<3)return;
  lastTap.current=null;
  const p=d.start+(d.y-e.clientY)/(e.shiftKey?600:150);
  set(d.k,d.rest&&p<-.08?STEP_REST:Math.round(Math.min(1,Math.max(0,p))*MAX));
 };
 const up=e=>{if(drag.current?.id===e.pointerId)drag.current=null;};
 const key=(t,s,e)=>{
  const k=stepKey(t,s),v=values[k]??0;
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();set(k,0);return;}
  const step={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1,PageUp:12,PageDown:-12}[e.key];
  if(step===undefined)return;
  e.preventDefault();
  const from=v===STEP_REST?0:v,to=from+step;
  set(k,t===1&&from===0&&to<0?STEP_REST:Math.min(MAX,Math.max(0,to)));
 };
 const cols=`52px 62px 62px repeat(${STEPS},44px) auto`;
 return <div className="rmx o8-seq" role="grid" aria-label="Sequencer tracks" style={{'--cell':'72px'}}>
  <div className="rmx-head" role="row" style={{gridTemplateColumns:cols}}>
   <span className="rmx-corner">Track</span>
   <span role="columnheader">Length</span><span role="columnheader">Slew</span>
   {Array.from({length:STEPS},(_,i)=><span key={i} role="columnheader">{i+1}</span>)}
   <span role="columnheader">Send to</span>
  </div>
  {[1,2,3,4].map(t=>{
   const len=trackLength(values,t),dest=values[`seq${t}Dest`],pitch=PITCH.has(dest);
   const lengthSpec={key:`seqLength${t}`,label:'Length',min:1,max:STEPS,default:STEPS,unit:'n',curve:'step'};
   return <div className="rmx-row" role="row" key={t} style={{gridTemplateColumns:cols}}>
    <span className="rmx-source" role="rowheader">{t}</span>
    <Dial spec={lengthSpec} value={len} onChange={(_,n)=>{for(const [k,x] of Object.entries(lengthEdits(values,t,n)))change(k,x);}} tone="violet" label={`Track ${t} length`}/>
    <Dial spec={BY_KEY[`seq${t}Slew`]} value={values[`seq${t}Slew`]} onChange={change} tone="violet" label={`Track ${t} slew`}/>
    {Array.from({length:STEPS},(_,i)=>{
     const s=i+1,k=stepKey(t,s),v=values[k]??0,rest=v===STEP_REST;
     if(i>=len)return <span key={s} className="rmx-cell off" role="gridcell" aria-label={`Track ${t} step ${s}: past the end`} title="Past the end of the track (Length)"/>;
     const p=rest?0:v/MAX;
     return <button type="button" key={s} role="gridcell" aria-label={`Track ${t} step ${s}`} aria-valuenow={v}
      title={`Track ${t}, step ${s}${t===1?' · drag down from zero for a rest':''}`}
      className={'rmx-cell built'+(v>0&&!rest?' on':'')+(rest?' rest':'')+(play?.[t-1]===i?' now':'')}
      onPointerDown={e=>down(t,s,e)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={e=>key(t,s,e)}>
      {p>0&&<i className="rmx-fill" style={{bottom:0,height:p*100+'%'}}/>}
      <span className="rmx-text">{cellText(v,pitch)}</span>
     </button>;
    })}
    <SendPicker t={t} dest={dest} lastDest={lastDest} change={change} learning={learning} onLearn={onLearn}/>
   </div>;
  })}
 </div>;
}
