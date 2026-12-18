// @vitest-environment jsdom
import React,{act,useState} from 'react';
import {createRoot} from 'react-dom/client';
import Routing from './Routing';
import {defaultValues} from './params';

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
let container,root,latest;
function Harness({start}){
 const [values,setValues]=useState(()=>({...defaultValues(),...start}));latest=values;
 return <Routing values={values} change={(k,v)=>setValues(x=>({...x,[k]:v}))}/>;
}
const mount=start=>{container=document.createElement('div');document.body.append(container);root=createRoot(container);act(()=>root.render(<Harness start={start}/>));};
afterEach(()=>{act(()=>root.unmount());container.remove();});
const tier=name=>container.querySelector(`[role=group][aria-label="${name}"]`);
const pick=(label,v)=>{const s=container.querySelector(`select[aria-label="${label}"]`);act(()=>{s.value=String(v);s.dispatchEvent(new Event('change',{bubbles:true}));});};

test('every route is on show, in tiers: modulators, inputs and the 8 general routes',()=>{
 mount({});
 expect(['Modulators','Inputs','Routes'].map(t=>tier(t).querySelectorAll('.o8-route').length)).toEqual([7,5,8]);
 expect(tier('Sequencer')).toBeNull();
 // every source; destinations up to Osc slop (the effect ones wait for the effects)
 const src=[...container.querySelector('select[aria-label="Route 1 source"]').options].map(o=>o.text);
 expect(src.some(t=>/Audio out/.test(t))).toBe(true);
 expect(container.querySelector('select[aria-label="LFO 1 destination"]').querySelectorAll('option').length).toBe(50);
});

test('filling in a row makes the route: it lights once it has a source, a destination and an amount',()=>{
 mount({});
 const row=()=>container.querySelector('[aria-label="Route 1 amount"]').closest('.o8-route');
 pick('Route 1 source',6);pick('Route 1 destination',9);
 expect(latest.mod1Src).toBe(6);expect(latest.mod1Dest).toBe(9);expect(row().classList.contains('live')).toBe(false);
 const bar=container.querySelector('[aria-label="Route 1 amount"]');
 act(()=>bar.dispatchEvent(new KeyboardEvent('keydown',{key:'PageUp',bubbles:true})));
 expect(latest.mod1Amt).toBeCloseTo(.2,5);expect(row().classList.contains('live')).toBe(true);
 act(()=>bar.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',bubbles:true})));
 expect(latest.mod1Amt).toBe(0);
 // the wired envelope routes edit the filter and amp envelope amounts
 const fenv=container.querySelector('[aria-label="Filter envelope to cutoff"]');
 act(()=>fenv.dispatchEvent(new KeyboardEvent('keydown',{key:'PageDown',bubbles:true})));
 expect(latest.fEnv).toBeCloseTo(.15,5);
});
