import React,{useEffect,useRef} from 'react';

// Panel controls of /synths/modular: a knob (continuous or a stepped rotary switch), a lever switch, a push button, a
// light and a jack. Knobs turn by dragging up and down (Shift for fine), the wheel or the arrow keys; double-click resets.
const ARC=270,START=-135;
const frac=(spec,v)=>spec.options?(spec.options.length>1?v/(spec.options.length-1):0):(v-spec.min)/(spec.max-spec.min);
const fromFrac=(spec,f)=>{f=Math.max(0,Math.min(1,f));return spec.options?Math.round(f*(spec.options.length-1)):spec.min+f*(spec.max-spec.min);};

export function Knob({spec,value,onChange,onHover,small=false}){
 const ref=useRef(null),drag=useRef(null),live=useRef({spec,value,onChange});live.current={spec,value,onChange};
 useEffect(()=>{
  const el=ref.current;if(!el)return;
  // a wheel turn moves 1/50 of the range (a stepped switch moves one step)
  const wheel=e=>{e.preventDefault();const {spec,value,onChange}=live.current,dir=e.deltaY<0?1:-1;
   if(spec.options)onChange(Math.max(0,Math.min(spec.options.length-1,value+dir)));else onChange(fromFrac(spec,frac(spec,value)+dir*(e.shiftKey?0.004:0.02)));};
  el.addEventListener('wheel',wheel,{passive:false});return ()=>el.removeEventListener('wheel',wheel);
 },[]);
 const down=e=>{if(e.button>0)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.focus();drag.current={y:e.clientY,f:frac(spec,value)};};
 const move=e=>{const d=drag.current;if(!d)return;const span=spec.options?Math.max(60,spec.options.length*22):e.shiftKey?1500:180;onChange(fromFrac(spec,d.f+(d.y-e.clientY)/span));};
 const up=()=>{drag.current=null;};
 const key=e=>{const step=spec.options?1/(spec.options.length-1):e.shiftKey?0.004:0.02;
  if(e.key==='ArrowUp'||e.key==='ArrowRight'){e.preventDefault();onChange(fromFrac(spec,frac(spec,value)+step));}
  else if(e.key==='ArrowDown'||e.key==='ArrowLeft'){e.preventDefault();onChange(fromFrac(spec,frac(spec,value)-step));}
  else if(e.key==='Home'){e.preventDefault();onChange(spec.def);}};
 const f=frac(spec,value),angle=START+f*ARC,r=small?11:14,size=r*2+8,c=size/2;
 const ticks=spec.options?spec.options.map((_,i)=>START+(spec.options.length>1?i/(spec.options.length-1):0)*ARC):Array.from({length:11},(_,i)=>START+i/10*ARC);
 return <div className={'mk'+(small?' small':'')+(spec.options?' rot':'')} onPointerEnter={onHover} title={spec.label}>
  <svg ref={ref} width={size} height={size} viewBox={`0 0 ${size} ${size}`} tabIndex={0} role="slider" aria-label={spec.label}
   aria-valuemin={spec.options?0:spec.min} aria-valuemax={spec.options?spec.options.length-1:spec.max} aria-valuenow={value} aria-valuetext={spec.options?spec.options[value]:undefined}
   onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={()=>onChange(spec.def)} onKeyDown={key}>
   {ticks.map((a,i)=>{const t=(a-90)*Math.PI/180;return <line key={i} className="mk-tick" x1={c+Math.cos(t)*(r+1.5)} y1={c+Math.sin(t)*(r+1.5)} x2={c+Math.cos(t)*(r+3.5)} y2={c+Math.sin(t)*(r+3.5)}/>;})}
   <circle className="mk-skirt" cx={c} cy={c} r={r}/>
   <circle className="mk-cap" cx={c} cy={c} r={r*0.62}/>
   <line className="mk-line" x1={c} y1={c} x2={c} y2={c-r+1.5} transform={`rotate(${angle} ${c} ${c})`}/>
  </svg>
  <span className="mk-label">{spec.options?spec.options[value]:spec.label}</span>
  {spec.options&&<span className="mk-sub">{spec.label}</span>}
 </div>;
}

/** A lever switch: click the upper half to move up, the lower half to move down. Options are listed top to bottom. */
export function Lever({spec,value,onChange,onHover}){
 const n=spec.options.length,pos=n>1?value/(n-1):0;
 const click=e=>{const r=e.currentTarget.getBoundingClientRect(),upper=e.clientY<r.top+r.height/2;onChange(Math.max(0,Math.min(n-1,value+(upper?-1:1))));};
 return <div className="mlev" onPointerEnter={onHover} title={spec.label}>
  <button type="button" className="mlev-body" onClick={click} aria-label={`${spec.label}: ${spec.options[value]}`}
   onKeyDown={e=>{if(e.key==='ArrowUp'){e.preventDefault();onChange(Math.max(0,value-1));}else if(e.key==='ArrowDown'){e.preventDefault();onChange(Math.min(n-1,value+1));}}}>
   <i style={{top:`${4+pos*14}px`}}/>
  </button>
  <span className="mk-label">{spec.options[value]}</span>
  <span className="mk-sub">{spec.label}</span>
 </div>;
}

export function Push({spec,onPress,onHover}){
 return <div className="mbtn" onPointerEnter={onHover} title={spec.label}>
  <button type="button" onPointerDown={e=>{e.preventDefault();onPress();}} onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();onPress();}}} aria-label={spec.label}/>
  <span className="mk-label">{spec.label}</span>
 </div>;
}

export const Light=({spec,on})=><div className={'mled'+(on?' on':'')} title={spec.label}><i/><span className="mk-label">{spec.label}</span></div>;

export function Jack({id,spec,plugged,state,onPointerDown,onHover}){
 return <div className={'mjack '+spec.dir+(plugged?' plugged':'')+(state?' '+state:'')} onPointerEnter={onHover} data-drop={id} onPointerDown={onPointerDown}>
  <span className="mj-label">{spec.label}</span>
  <span className="mj-hole" data-jack={id} role="button" tabIndex={-1} aria-label={`${spec.label} (${spec.dir==='in'?'input':spec.dir==='out'?'output':'multiple'})`}/>
 </div>;
}
