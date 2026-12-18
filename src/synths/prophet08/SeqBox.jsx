import React,{useEffect,useRef,useState} from 'react';
import useFloating from '../ui/useFloating';
import {Fader,Choice} from '../ui/controls';
import {PickButtons} from '../diy/DiyControls';
import {startLearn} from '../ui/learn';
import {BY_KEY,ARP_MODES,DEST_OF_KEY,LAST_DESTINATION} from './params';
import SeqGrid from './SeqGrid';

// The Oracle 8's clock, arpeggiator and gated sequencer in a box of their own that floats on the desk beside the instrument (the header's
// Sequencer button opens it), drawn with the panel's own controls. They are the sound's own settings, saved with it and running whether
// or not the box is open. The four tracks are a grid of the routing matrix's cells (SeqGrid.jsx).
// The Off/On switches sit above each other (Arp over Latch, Run over Trigger), each only as tall as its buttons, to keep the box as wide as the instrument.
// Learn: holding a track's Send knob, then a touch on a panel control, sends that track to the control's destination (DEST_OF_KEY).

const SHORT_TRIGGERS=['Normal','No reset','No gate','No gate · no reset','Key step'];
const TRIGGER_TITLES=['Each step triggers the envelopes; a new note starts from step 1','Each step triggers the envelopes; carries on from where it was',
 'The keys trigger the envelopes, not the steps; a new note starts from step 1','The keys trigger the envelopes; carries on from where it was','Each key moves one step on'];

export default function SeqBox({values,change,listen,onClose,posKey='synths:prophet08:seq-pos'}){
 const float=useFloating(posKey,s=>({x:s.w+24,y:0}));
 const [learning,setLearning]=useState(0),[play,setPlay]=useState(null);
 const box=useRef(null);
 const lastDest=LAST_DESTINATION;
 const fader=(k,label,tone,spec=BY_KEY[k])=><Fader key={k} spec={spec} value={values[k]} onChange={change} tone={tone} label={label}/>;
 const choice=(k,label,tone)=><Choice key={k} spec={BY_KEY[k]} options={BY_KEY[k].options} value={values[k]} onChange={change} tone={tone} label={label}/>;
 // the engine reports where each track is; keep only changes
 useEffect(()=>{
  if(!listen)return;
  let last='';
  listen.current=d=>{const packed=d.pattern|0,pos=d.running?[d.step|0,packed&15,(packed>>4)&15,(packed>>8)&15]:null,key=pos?pos.join():'';if(key!==last){last=key;setPlay(pos);}};
  return ()=>{listen.current=null;};
 },[listen]);
 // learning: the next press on a panel control picks the destination; presses in this box act as usual
 const latest=useRef({change,lastDest,learning});latest.current={change,lastDest,learning};
 useEffect(()=>{
  if(!learning)return;
  return startLearn({
   accept:k=>DEST_OF_KEY[k]!=null&&DEST_OF_KEY[k]<=latest.current.lastDest,
   onPick:k=>latest.current.change(`seq${latest.current.learning}Dest`,DEST_OF_KEY[k]),
   onEnd:()=>setLearning(0),
   ignore:box.current,
  });
 },[learning]);
 const setRef=el=>{box.current=el;float.ref.current=el;};
 return <section className="o8-seqbox" data-desk-item="" aria-label="Sequencer" ref={setRef} style={float.style} onPointerDownCapture={float.raise}>
  <header className="o8-seqbox-head" {...float.handle}>
   <h2>Sequencer</h2>
   <span className="o8-seqbox-state">{values.arp||values.seq?[values.arp&&'Arpeggiator on',values.seq&&'Sequencer on'].filter(Boolean).join(' · ')+': hold keys to hear it':'Both off'}</span>
   <button type="button" className="close" onClick={onClose} aria-label="Close the sequencer">×</button>
  </header>
  <div className="o8-sb-row">
   <section className="group"><h3>Clock</h3><div className="group-controls">
    {fader('bpm','BPM','amber')}
    {fader('clockDiv','Step','amber',{...BY_KEY.clockDiv,unit:'choice'})}
   </div></section>
   <section className="group"><h3>Arpeggiator</h3><div className="group-controls">
    <div className="o8-stack">{choice('arp','Arp','green')}{choice('arpLatch','Latch','green')}</div>
    <PickButtons label="Mode" options={ARP_MODES} value={values.arpMode} onChange={i=>change('arpMode',i)} tone="green" columns={1}/>
    {fader('arpRange','Octaves','green')}{fader('arpRepeats','Repeats','green')}
   </div></section>
   <section className="group"><h3>Gated sequencer</h3><div className="group-controls">
    <div className="o8-stack">{choice('seq','Run','violet')}
    <PickButtons label="Trigger" options={SHORT_TRIGGERS} titles={TRIGGER_TITLES} value={values.seqTrigger} onChange={i=>change('seqTrigger',i)} tone="violet" columns={1}/></div>
   </div></section>
  <section className="group o8-sb-tracks"><h3>Tracks</h3><div className="group-controls">
   <SeqGrid values={values} change={change} play={play} lastDest={lastDest} learning={learning} onLearn={setLearning}/>
  </div></section>
  </div>
 </section>;
}
