import React,{useRef,useState} from 'react';
import SynthShell from '../ui/SynthShell';
import {SYNTHS} from '../models';
import {OledPicker,waveIcon} from '../diy/DiyControls';
import {Fader} from '../ui/controls';
import {KEY_MODES,BY_KEY} from './params';
import Routing from './Routing';
import SeqBox from './SeqBox';
import {load,save} from '../storage';

// Laid out after the Prophet '08 / Rev2 front panels: the sources (both oscillators, mixer), the shaping
// (filter, amplifier), the modulators and playing (LFOs, Env 3, glide and keys) with the output, then every route in one tiered table (see Routing.jsx).
// The clock, arpeggiator and gated sequencer have a floating box of their own (SeqBox.jsx), opened from the header.
// Always the Rev2's full set: there is no '08 mode.
const dadsr=(p,shape)=>({keys:[[p+'Delay','Dly'],[p+'Attack','A'],[p+'Decay','D'],[p+'Sustain','S'],[p+'Release','R']],...(shape?{shape:{env:shape,a:p+'Attack',d:p+'Decay',s:p+'Sustain',r:p+'Release'}}:{})});

/** A list choice (destinations, sources, divisions): too many entries for buttons. */
function Pick({k,label,values,change,options}){
 return <label className="diy-select o8-pick">{label}<select aria-label={label} value={values[k]} onChange={e=>change(k,Number(e.target.value))}>
  {options.map((o,i)=><option key={i} value={i}>{o}</option>)}
 </select></label>;
}

// LFO shapes as DI-Poly draws them: its Saw icon falls (the '08's reverse saw), so the rising saw is drawn here the same way
const RISING_SAW=<svg viewBox="8 9 34 32" aria-hidden="true"><path d="M 10 32 L 25 18 L 25 32 L 40 18 L 40 32"/></svg>;
const LFO_ICONS=[waveIcon('Triangle'),waveIcon('Saw'),RISING_SAW,waveIcon('Square'),waveIcon('Sample & hold')];
const LFO_TITLES=['Triangle','Reverse saw (falling)','Saw (rising)','Square','Random (sample and hold)'];

/** The four LFOs in one box: their rate faders side by side (a synced LFO's becomes a stepped fader over the clock divisions), their
 *  shapes as a matrix (a column per LFO, a row per shape) and sync and key sync as a column of buttons each, one per LFO. */
function lfoBox(values,change){
 const N=[1,2,3,4];
 const col=(k,label,title)=><div className="pick tone-violet o8-lfo-col" role="group" aria-label={label}>
  <div className="pick-grid">{N.map(n=>{const key=`lfo${n}${k}`,on=values[key]===1;
   return <button type="button" key={n} data-key={key} role="switch" aria-checked={on} aria-label={`LFO ${n} ${title}`} title={`LFO ${n}: ${title}`} className={on?'on':''} onClick={()=>change(key,on?0:1)}>{n}</button>;})}</div>
  <span className="fader-label">{label}</span>
 </div>;
 return <section className="group o8-lfo-group" key="lfos"><h3>LFOs</h3><div className="group-controls">
  {N.map(n=>{const L='lfo'+n;return values[L+'Sync']===1
   ?<Fader key={n} spec={{...BY_KEY[L+'Div'],unit:'choice'}} value={values[L+'Div']} onChange={change} tone="violet" label={`${n} ⟳`}/>
   :<Fader key={n} spec={BY_KEY[L+'Rate']} value={values[L+'Rate']} onChange={change} tone="violet" label={String(n)}/>;})}
  <div className="pick icons tone-violet o8-shape-matrix" role="group" aria-label="LFO shapes">
   <div className="pick-grid">{LFO_ICONS.map((icon,s)=>N.map(n=>{const key=`lfo${n}Shape`,on=values[key]===s;
    return <button type="button" key={`${s}-${n}`} role="radio" aria-checked={on} aria-label={`LFO ${n}: ${LFO_TITLES[s]}`} title={`LFO ${n}: ${LFO_TITLES[s]}`} className={on?'on':''} onClick={()=>change(key,s)}>{icon}</button>;}))}</div>
   <span className="fader-label">Shape 1–4</span>
  </div>
  {col('Sync','Sync','synced to the clock')}
  {col('Key','Key','restarts on each key')}
 </div></section>;
}

function Panel({values,control,group,change}){
 const box=(title,tone,tabs,body)=><section className="group o8-box" key={title}><h3>{title}{tabs}</h3><div className="group-controls">{body}</div></section>;
 const osc=n=>({title:`Oscillator ${n}`,tone:'cream',keys:[[`o${n}Freq`,'Freq'],[`o${n}Fine`,'Fine'],[`o${n}Shape`,'Shape'],[`o${n}Mod`,'Shape mod'],[`o${n}Glide`,'Glide'],[`o${n}Key`,'Key']]});
 const rows=[
  [
   group(osc(1)),
   group(osc(2)),
   group({title:'Mixer',tone:'teal',keys:[['oscMix','1 ↔ 2'],'sub','noise','slop','sync',['oscReset','Reset']]}),
  ],
  [
   group({title:'Low-pass filter',tone:'red',...dadsr('f','filter'),keys:['cutoff','res','poles',['fEnv','Env amt'],['fVel','Vel'],['fKey','Key'],['audioMod','Audio mod'],...dadsr('f').keys]}),
   group({title:'Amplifier',tone:'amber',...dadsr('a','amp'),keys:[['vcaLevel','VCA'],['aEnv','Env amt'],['aVel','Vel'],['panSpread','Pan'],...dadsr('a').keys]}),
  ],
  [
   lfoBox(values,change),
   box('Envelope 3','violet',null,<>
    {control(['e3Vel','Vel'],'violet')}{dadsr('e3').keys.map(k=>control(k,'violet'))}{control('e3Repeat','violet')}
   </>),
   box('Glide · keys','blue',null,<>
    {control(['glideMode','Glide'],'blue')}{control(['bendRange','Bend'],'blue')}{control('unison','blue')}{control(['uniVoices','Uni voices'],'blue')}{control(['uniDetune','Detune'],'blue')}
    <div className="o8-picks"><Pick k="keyMode" label="Key mode" values={values} change={change} options={KEY_MODES}/></div>
   </>),
   group({title:'Voices · output',tone:'amber',keys:['voices','volume',['oversample','2× rate']]}),
   group({title:'Chorus',tone:'blue',keep:true,keys:[['chorusMix','Mix'],['chorusRate','Rate'],['chorusDepth','Depth']]}),
  ],
  [
   <section className="group o8-box o8-routing-box" key="routing"><h3>Routing</h3><Routing values={values} change={change}/></section>,
  ],
 ];
 return rows.map((row,i)=><div className="panel-row" key={i}>{row}</div>);
}

const SEQ_OPEN='synths:prophet08:seq-open';

export default function Prophet08Page(){
 const listen=useRef(null);
 const [seqOpen,setSeqOpen]=useState(()=>load(SEQ_OPEN,false)===true);
 const toggleSeq=()=>setSeqOpen(v=>{save(SEQ_OPEN,!v);return !v;});
 return <SynthShell synth={SYNTHS.prophet08} hosted className="prophet08" panelClassName="complete" helpInBar picker={OledPicker} onStats={d=>listen.current?.(d)}
  headerExtras={({values})=><button type="button" aria-pressed={seqOpen} onClick={toggleSeq} title="Clock, arpeggiator and gated sequencer">Sequencer{values.arp||values.seq?' ●':''}</button>}
  desk={({values,change,bound})=>seqOpen&&<SeqBox values={values} change={change} listen={listen} onClose={toggleSeq} posKey={bound?'synths:prophet08:seq-pos-hosted':undefined}/>}>
  {kit=><Panel {...kit}/>}
 </SynthShell>;
}
