// @vitest-environment jsdom
import React,{act,useState} from 'react';
import {createRoot} from 'react-dom/client';
import SeqGrid,{trackLength,lengthEdits} from './SeqGrid';
import {Fader} from '../ui/controls';
import {startLearn} from '../ui/learn';
import {defaultValues,stepKey,STEP_RESET,STEP_REST,BY_KEY,DEST_OF_KEY,DESTINATIONS} from './params';

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
let container,root,latest;
function Harness({start}){
 const [values,setValues]=useState(()=>({...defaultValues(),...start}));latest=values;
 const change=(k,v)=>setValues(x=>({...x,[k]:v}));
 return <><Fader spec={BY_KEY.cutoff} value={values.cutoff} onChange={change}/><Fader spec={BY_KEY.volume} value={values.volume} onChange={change}/>
  <SeqGrid values={values} change={change} lastDest={49} learning={0} onLearn={()=>{}}/></>;
}
const mount=start=>{container=document.createElement('div');document.body.append(container);root=createRoot(container);act(()=>root.render(<Harness start={start}/>));};
afterEach(()=>{if(root)act(()=>root.unmount());container?.remove();root=container=null;});

test('a track is as long as the steps before its Reset; setting a length moves the Reset and keeps the other values',()=>{
 const v={...defaultValues(),[stepKey(2,4)]:30,[stepKey(2,6)]:STEP_RESET,[stepKey(2,9)]:STEP_RESET};
 expect(trackLength(v,2)).toBe(5);expect(trackLength(v,1)).toBe(16);
 const edits=lengthEdits(v,2,8),next={...v,...edits};
 expect(trackLength(next,2)).toBe(8);expect(next[stepKey(2,6)]).toBe(0);expect(next[stepKey(2,9)]).toBe(STEP_RESET);expect(next[stepKey(2,4)]).toBe(30);
 expect(Object.values(lengthEdits(next,2,16))).toEqual([0]);
});

test('track cells: only steps before the end are cells; on track 1 a step goes below zero to a rest, Delete clears it; the Length knob moves the end',()=>{
 mount({[stepKey(1,5)]:STEP_RESET});
 const row=container.querySelectorAll('.o8-seq .rmx-row')[0];
 const cells=[...row.querySelectorAll('button.rmx-cell')];
 expect(cells).toHaveLength(4);expect(row.querySelectorAll('.rmx-cell.off')).toHaveLength(12);
 const keyOn=(el,key)=>act(()=>el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true})));
 keyOn(cells[2],'ArrowUp');expect(latest[stepKey(1,3)]).toBe(1);
 keyOn(cells[2],'ArrowDown');keyOn(cells[2],'ArrowDown');expect(latest[stepKey(1,3)]).toBe(STEP_REST);
 keyOn(cells[2],'Delete');expect(latest[stepKey(1,3)]).toBe(0);
 // a big step down from a value stops at zero; only a step down from zero makes a rest
 keyOn(cells[2],'PageUp');keyOn(cells[2],'ArrowDown');keyOn(cells[2],'PageDown');expect(latest[stepKey(1,3)]).toBe(0);
 // track 2 has no rests: it stops at zero
 const two=container.querySelectorAll('.o8-seq .rmx-row')[1].querySelector('button.rmx-cell');
 keyOn(two,'ArrowDown');expect(latest[stepKey(2,1)]).toBe(0);
 const len=container.querySelector('[aria-label="Track 1 length"]');expect(len.getAttribute('aria-valuenow')).toBe('4');
 keyOn(len,'End');expect(trackLength(latest,1)).toBe(16);
});

test('learn: a press on a panel control sends the track there instead of moving the control; a control with no destination is refused',()=>{
 mount({});
 const picked=[];let ended=0;
 const stop=startLearn({accept:k=>DEST_OF_KEY[k]!=null,onPick:k=>picked.push(k),onEnd:()=>ended++});
 const [cutoff,volume]=container.querySelectorAll('.fader');
 expect(cutoff.classList.contains('learnable')).toBe(true);expect(volume.classList.contains('unlearnable')).toBe(true);
 expect(document.documentElement.classList.contains('learning')).toBe(true);
 const before=latest.cutoff;
 act(()=>cutoff.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,button:0})));
 expect(picked).toEqual(['cutoff']);expect(DESTINATIONS[DEST_OF_KEY.cutoff]).toBe('Cutoff');expect(latest.cutoff).toBe(before);
 expect(ended).toBe(1);expect(cutoff.classList.contains('learnable')).toBe(false);expect(document.documentElement.classList.contains('learning')).toBe(false);
 // Escape ends it with no pick; the volume fader is not a destination
 startLearn({accept:k=>DEST_OF_KEY[k]!=null,onPick:k=>picked.push(k),onEnd:()=>ended++});
 act(()=>volume.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,button:0})));
 expect(picked).toEqual(['cutoff']);expect(ended).toBe(2);
 stop();
});

test('every learnable control names a real destination',()=>{
 for(const [k,d] of Object.entries(DEST_OF_KEY)){expect(BY_KEY[k],k).toBeTruthy();expect(d>0&&d<DESTINATIONS.length).toBe(true);}
 expect(DESTINATIONS[DEST_OF_KEY.lfo3Rate]).toBe('LFO 3 freq');expect(DESTINATIONS[DEST_OF_KEY.mod6Amt]).toBe('Mod 6 amount');expect(DESTINATIONS[DEST_OF_KEY.e3Release]).toBe('Env 3 release');
});
