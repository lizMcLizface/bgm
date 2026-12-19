import React,{useEffect,useRef,useState} from 'react';
import {Dial,Fader} from './controls';
import {setSteps,scaleFor,NAMES,SCALES,KEY_MODES,scalePcs,setForPcs,shiftPads,drumPads,userChordPads,chordName,chordMap,spread,perform,chordMapPads,PERFORMANCE,PAD_MODES,ENCODER_MODES,FADER_MODES,PART_MODES,pluginControls,levelControls,noteName,ADVENTURE_MAX,EXPLORE_MAX} from './keybed';
import {DeckArp,ARP_TYPES,ARP_RATES,ARP_DEFAULTS,rhythmSteps} from './keybedArp';
import {DeckLooper} from './keybedLooper';
import {load,save} from '../storage';
import {startLearn} from './learn';
import '../drums/drums.css';

// The keybed's controller deck: the top panel of an MK4 61/88-key controller (brand-free), after its user guide, in one band along
// the top of the keyboard box. Left to right:
//   display        the screen, with Shift, Settings and Octave −/+ under it (Shift + Octave transposes by semitones)
//   six buttons    Track ◀ ▶, Scale, Chord Map, Arp (Shift + Arp: latch), Fixed Chord
//   encoders       eight knobs, with encoder bank ▲▼ beside them; what they do follows the last mode switched on: Scale (root, scale,
//                  scale mode), Chord Map (Adventure, Explore, Spread, Roll), Arp (tempo, swing, rate, gate, type, octaves, mutate,
//                  rhythm), else the custom mode picked with Shift + pads 5–8 (two pages each)
//   pads           pad bank ▲▼ on the left, sixteen pads, Scene launch > and Function on the right. Shift + pads 10–12 pick the
//                  pad mode: Drum, User Chord, Arp Pattern. Chord Map takes the pads over while it is on
//   transport      Stop, Loop, Play, Record: a one-take looper of what you play (keybedLooper.js), and the workflow buttons:
//                  Capture MIDI (the last phrase played), Quantise (the take, to the arp's rate), Metronome, Undo (Shift: Redo)
//   faders         eight faders and a master, each with a button; Shift + buttons 1–5 pick the fader mode (Volume: the synth's
//                  levels and volume), 6–9 the part mode (Part A, Part B, Split, Layer; Split listens for the split point key)
// Part A is the page's synth; Part B is a second copy of it with a sound picked in Settings (the shell runs it only while used).
// The deck tells the shell what the keys do through `onKeys` ({on, mode, tonic, pcs, fixed, octave, transpose, arp, part, split,
// arpPart, keyVelocity, partSound}), plays pads through `onPad(id, notes, down, velocity, part)` and its looper through
// `onNote(part, id, midi, velocity, down)`, hears the keys through `hear(note, rawNote)` (to store chords and the split point;
// true swallows the key), takes the keys for the arpeggiator through `arpIn` ({hold, release, mod}) and every sounding note through
// `tap` (for the looper). `sound` ({specs, values, change, tempoKey}) is the page's synth, for Plugin knobs, Volume faders and the
// tempo; `onClick(accent)` sounds the metronome; `partSounds` names the sounds Part B can take. Built from the pages' existing controls: the drum sequencer's labelled keys (.s8-keys),
// transport keys (.tp), step pads (.seq-cells .cell) and display window (.oled-window), and the panel's knobs and faders.
const ccSpec=(key,label)=>({key,label,min:0,max:127,default:0,unit:'n',curve:'step'});
const choice=(key,label,options,def=0)=>({key,label,min:0,max:options.length-1,default:def,unit:'choice',curve:'step',options});
const num=(key,label,min,max,def,unit='n')=>({key,label,min,max,default:def,unit,curve:'step'});
const ARP_SPECS=[num('bpm','Tempo',40,240,120,'bpm'),num('swing','Swing',-80,80,0),choice('rate','Rate',ARP_RATES.map(r=>r[0]),4),num('gate','Gate',0,95,50),
 choice('type','Type',ARP_TYPES,0),num('octaves','Oct',1,4,1),num('mutate','Mutate',0,127,0),num('rhythm','Rhythm',0,127,0)];
const MAP_SPECS=[num('adventure','Adventure',1,ADVENTURE_MAX,1),num('explore','Explore',1,EXPLORE_MAX,1),num('spread','Spread',0,4,0),num('roll','Roll',0,200,0,'ms'),choice('keys','Keys',['Notes','Chords'],1)];
const CURVES=['Soft','Normal','Hard','Fixed'];
const settingsList=partSounds=>[{key:'partSound',name:'Part B Sound',options:partSounds.length?partSounds:['—'],def:0},
 {key:'keyCurve',name:'Vel Curve (Keys)',options:CURVES,def:1},{key:'padCurve',name:'Vel Curve (Pads)',options:CURVES,def:1},
 {key:'fixedVel',name:'Fixed Velocity',min:1,max:127,def:120},{key:'arpVelocity',name:'Arp Velocity',options:['Off','On'],def:1},
 {key:'arpSource',name:'Arp Note Source',options:['Part A','Part B'],def:0},{key:'led',name:'LED Brightness',min:1,max:10,def:8},
 {key:'screen',name:'Screen Brightness',min:1,max:10,def:8},{key:'timeout',name:'Display Timeout',min:1,max:10,def:5}];
const SETTINGS_KEY='synths:keybed:settings',USER_KEY='synths:keybed:userChords',STATE_KEY='synths:keybed:state',LEARN_KEY='synths:keybed:learned',HOLD=400,MAX_NOTES=6;
const KEPT=['chordMap','arp','latch'];
const clampTempo=v=>Math.max(40,Math.min(240,Math.round(v)));
// pad colours, after the guide: drum and stored chords blue, playing white, deleting red, encoder modes pink, the arp's functions
// orange (accent), yellow (ratchet) and red (tie)
const C={blue:'#4f86d9',white:'#efece4',red:'#e0573d',pink:'#d96fa8',orange:'#e8873a',yellow:'#e3c52a',purple:'#9a6fd6',teal:'#4ec4b4'};
const FUNCTIONS=[['accent','Accent',C.orange],['ratchet','Ratchet',C.yellow],['tie','Tie',C.red]];

/** A labelled key: big text, small caption (the drum sequencer's key). Holds an on state when `on` is given. */
function Key({label,sub,on,onClick,title,disabled,className='',...pointer}){
 return <button type="button" className={className+(on?' on':'')} aria-pressed={on===undefined?undefined:on} onClick={onClick} title={title??label} disabled={disabled} {...pointer}><b>{label}</b>{sub&&<small>{sub}</small>}</button>;
}
const signed=v=>(v>0?'+':'')+v;

export default function KeybedDeck({autoplay=null,context,onKeys,onPad,onNote,hear,arpIn,tap,sound,onClick,partSounds=[]}){
 // what was set last time (modes, scale, Chord Map, arp, parts) comes back; held things (Shift, recording) do not
 const [kept]=useState(()=>load(STATE_KEY,{})??{});
 const [lit,setLit]=useState(()=>Object.fromEntries(KEPT.map(k=>[k,!!kept.lit?.[k]]))),[octave,setOctave]=useState(kept.octave??0),[transpose,setTranspose]=useState(kept.transpose??0),[pads,setPads]=useState(new Set());
 const [padMode,setPadMode]=useState(kept.padMode??'drum'),[encoderMode,setEncoderMode]=useState(kept.encoderMode??'plugin'),[customPage,setCustomPage]=useState(0),[encPage,setEncPage]=useState(kept.encPage??'custom');
 const [faderMode,setFaderMode]=useState(kept.faderMode??'volume'),[part,setPart]=useState(kept.part??'a'),[split,setSplit]=useState(kept.split??48);
 const [cc,setCc]=useState({}),[said,setSaid]=useState(null);
 // Learned Plugin knobs and Volume faders, per synth ({[sound.id]:{k:{slot:key},f:{slot:key}}}): Shift, then tap a knob or fader, then tap a
 // control on the synth's panel; tapping the same knob or fader again while learning puts its usual control back
 const [learned,setLearned]=useState(()=>load(LEARN_KEY,{})??{}),[learning,setLearning]=useState(null),deckRef=useRef(null);
 const mine=learned[sound?.id]??{},learnedSpec=(kind,i)=>{const key=mine[kind]?.[i],s=key&&sound?.specs?.[key];return s?{...s,label:s.label||key}:null;};
 const assign=(kind,i,key)=>{setLearned(all=>{const m={...all[sound.id]},slots={...m[kind]};if(key)slots[i]=key;else delete slots[i];const next={...all,[sound.id]:{...m,[kind]:slots}};save(LEARN_KEY,next);return next;});};
 const learnLatest=useRef(null);learnLatest.current={sound,assign};
 useEffect(()=>{
  if(!learning)return;
  return startLearn({
   accept:k=>!!learnLatest.current.sound?.specs?.[k],
   onPick:k=>{const {sound:snd,assign:put}=learnLatest.current;put(learning.kind,learning.i,k);const sp=snd.specs[k];setSaid(`${learning.kind==='k'?'Knob':'Fader'} ${learning.i+1} · ${sp.label||k}`);},
   onEnd:()=>setLearning(null),
   ignore:deckRef.current,
  });
 },[learning]);// eslint-disable-line react-hooks/exhaustive-deps
 const canLearn=kind=>!!sound?.id&&!!sound?.specs&&(kind==='k'?encPage==='custom'&&encoderMode==='plugin'&&!settingsOpen:faderMode==='volume');
 // with Shift on (or while learning), a press on a knob or fader starts or ends learning instead of moving it
 const learnPress=(kind,i)=>e=>{
  if(!canLearn(kind))return;
  const same=learning&&learning.kind===kind&&learning.i===i;
  if(!lit.shift&&!learning)return;
  e.preventDefault();e.stopPropagation();
  const what=kind==='k'?'Knob '+(i+1):'Fader '+(i+1);
  if(same){assign(kind,i,null);setLearning(null);setSaid(what+' · back to its usual control');return;}
  setLit(x=>({...x,shift:false}));setLearning({kind,i});setSaid(`Learn ${what} · tap a control on the synth (Esc cancels; this ${kind==='k'?'knob':'fader'} again resets it)`);
 };
 // the deck always has a key and scale: root (C..B), one of the thirty scales, and what the keys do with it (mode: Any key, the
 // default, plays every key and only shows the scale; Snap, Filter, Easy and Degree hold the keys to it). `last` is the mode the
 // Scale button goes back to. The first time, the key and scale are the page's; an older saved scale (root 0 = the page's, then
 // 1–12, its modes without Any key) is read over.
 const [scale,setScale]=useState(()=>{
  const k=kept.scale,v2=k?.v===2,fromPage=scaleFor(context?.scalePcs);
  if(v2)return {...k};
  const old=k&&k.root>0?{root:k.root-1,scale:k.scale??0}:fromPage,mode=k?(kept.lit?.scale?(k.mode??0)+1:0):0;
  return {v:2,...old,mode,last:Math.max(1,mode)};
 });
 const [map,setMap]=useState(()=>({adventure:1,explore:1,spread:0,roll:0,keys:1,...kept.map})),[perf,setPerf]=useState({held:null,latched:null,latch:false});
 const [arpParams,setArpParams]=useState(()=>({...ARP_DEFAULTS,...kept.arpParams})),[arpSteps,setArpSteps]=useState(()=>kept.arpSteps?.length===8?kept.arpSteps:rhythmSteps(0)),[arpStep,setArpStep]=useState(-1),[arpFn,setArpFn]=useState(0);
 const [user,setUser]=useState(()=>load(USER_KEY,[])),[userSemi,setUserSemi]=useState(0),[userOct,setUserOct]=useState(0),[deleting,setDeleting]=useState(false);
 const [fixed,setFixed]=useState([]),[settingsOpen,setSettingsOpen]=useState(false),[settingIdx,setSettingIdx]=useState(0);
 const SETTINGS=settingsList(partSounds);
 const [settings,setSettings]=useState(()=>({...Object.fromEntries(SETTINGS.map(s=>[s.key,s.def])),...load(SETTINGS_KEY,{})}));
 const [looping,setLooping]=useState({armed:false,recording:false,playing:false,loop:false,take:null}),[metronome,setMetronome]=useState(false);
 const history=useRef({back:[],forward:[]}),[,setHistoryAt]=useState(0);
 const recRef=useRef(null),[rec,setRec]=useState(null),sounding=useRef({}),holdTimer=useRef(null),perfCount=useRef({chord:-1,id:null,n:0});
 const onPadRef=useRef(onPad);onPadRef.current=onPad;const onNoteRef=useRef(onNote);onNoteRef.current=onNote;
 useEffect(()=>{save(STATE_KEY,{lit:Object.fromEntries(KEPT.map(k=>[k,!!lit[k]])),octave,transpose,padMode,encoderMode,encPage,faderMode,part,split,scale,map,arpParams,arpSteps});},
  [lit,octave,transpose,padMode,encoderMode,encPage,faderMode,part,split,scale,map,arpParams,arpSteps]);
 // Undo and Redo: the take, the user chords and the arp's steps, each change one step back
 const remember=(name,undo,redo)=>{const h=history.current;h.back.push({name,undo,redo});if(h.back.length>40)h.back.shift();h.forward=[];setHistoryAt(n=>n+1);};
 const undo=back=>{const h=history.current,from=back?h.back:h.forward,to=back?h.forward:h.back,e=from.pop();if(!e){setSaid(back?'Nothing to undo':'Nothing to redo');return;}
  (back?e.undo:e.redo)();to.push(e);setHistoryAt(n=>n+1);setSaid((back?'Undo · ':'Redo · ')+e.name);};
 const flip=k=>setLit(s=>({...s,[k]:!s[k]}));
 // the display's temporary messages go after the Display Timeout setting
 useEffect(()=>{if(!said)return;const t=setTimeout(()=>setSaid(null),settings.timeout*1000);return ()=>clearTimeout(t);},[said,settings.timeout]);

 // ---- the key and scale ----
 const tonic=scale.root,pcs=scalePcs(scale.scale,tonic),keyLabel=`${NAMES[tonic]} ${SCALES[scale.scale].name}`;
 const set=SCALES[scale.scale].set,km=KEY_MODES[scale.mode]??KEY_MODES[0],held=km.id!=='any';
 const chords=chordMap(set,tonic,map.adventure,map.explore);
 // the tempo is the synth's own where it has one (a drum machine's, the sequencer's), else the deck's
 const tempoKey=sound?.tempoKey,bpm=tempoKey&&typeof sound.values?.[tempoKey]==='number'?clampTempo(sound.values[tempoKey]):arpParams.bpm;

 // ---- the arpeggiator ----
 const arp=useRef(null);
 const arpPart=settings.arpSource?'b':'a',arpPartRef=useRef(arpPart);arpPartRef.current=arpPart;
 if(!arp.current){arp.current=new DeckArp({down:(id,n,v)=>onPadRef.current?.(id,[n],true,v/127,arpPartRef.current),up:id=>onPadRef.current?.(id,[0],false,0,arpPartRef.current)});}
 useEffect(()=>{arp.current.onStep=setArpStep;return ()=>arp.current.stop();},[]);
 useEffect(()=>{arp.current.set({...arpParams,bpm});},[arpParams,bpm]);
 useEffect(()=>{arp.current.setSteps(arpSteps);},[arpSteps]);
 useEffect(()=>{arp.current.setLatch(!!lit.latch);},[lit.latch]);
 // Octave and transpose move the arp's notes too (held and latched), so a running arpeggio jumps with them
 const pitchShift=12*octave+transpose,lastShift=useRef(pitchShift);
 useEffect(()=>{arp.current.transpose(pitchShift-lastShift.current);lastShift.current=pitchShift;},[pitchShift]);
 // keys and pads already held carry over when the arp is switched on or off (the shell does the keys)
 const arpWas=useRef(!!lit.arp);
 useEffect(()=>{
  if(arpWas.current===!!lit.arp)return;arpWas.current=!!lit.arp;
  for(const [i,s] of Object.entries(sounding.current)){
   if(lit.arp&&!s.arp){s.timers.forEach(clearTimeout);s.ids.forEach(id=>onPadRef.current?.(id,[0],false,0,'a'));arp.current.hold('pad'+i,s.notes,s.velocity);sounding.current[i]={arp:true,notes:s.notes,velocity:s.velocity};}
   else if(!lit.arp&&s.arp){delete sounding.current[i];padSoundRef.current(i,s.notes);}
  }
  if(!lit.arp)arp.current.clearNotes();
 },[lit.arp]);
 const velocity=()=>settings.arpVelocity?undefined:100;
 if(arpIn)arpIn.current=lit.arp?{hold:(k,ns,v)=>arp.current.hold(k,ns,velocity()??Math.round(v*127)),release:k=>arp.current.release(k),mod:v=>arp.current.mod(v)}:null;

 // ---- the looper and the metronome ----
 const looper=useRef(null);
 if(!looper.current)looper.current=new DeckLooper((p,id,n,v,down)=>onNoteRef.current?.(p,id,n,v,down),{onChange:setLooping,
  onTake:(before,after)=>remember('take',()=>looper.current.restore(before),()=>looper.current.restore(after))});
 useEffect(()=>()=>looper.current.stop(),[]);
 if(tap)tap.current=(p,key,n,v,down)=>looper.current.note(p,key,n,v,down);
 const onClickRef=useRef(onClick);onClickRef.current=onClick;
 useEffect(()=>{if(!metronome)return;let beat=0;const go=()=>{onClickRef.current?.(beat%4===0);beat++;};go();const t=setInterval(go,60000/bpm);return ()=>clearInterval(t);},[metronome,bpm]);
 const grid=()=>60000/bpm*ARP_RATES[arpParams.rate][1];
 const transport={
  Stop:()=>{looper.current.stop();setSaid('Stopped');},
  Loop:()=>{looper.current.setLoop(!looping.loop);setSaid('Loop · '+(looping.loop?'off':'on'));},
  Play:()=>{if(!looper.current.play())setSaid('Nothing recorded · Record or Capture first');},
  Record:()=>{const was=looping.armed||looping.recording;looper.current.record();setSaid(was?'Recorded':'Record · starts at your next note');},
  Capture:()=>setSaid(looper.current.capture()?'Captured the last phrase':'Nothing played yet'),
  Quantise:()=>setSaid(looper.current.quantise(grid())?'Quantised to '+ARP_RATES[arpParams.rate][0]:'Nothing recorded'),
  Metronome:()=>{setMetronome(m=>!m);setSaid('Metronome · '+(metronome?'off':'on')+' · '+bpm+' bpm');},
  Undo:()=>{undo(!lit.shift);if(lit.shift)setLit(s=>({...s,shift:false}));},
 };
 const transportOn={Loop:looping.loop,Play:looping.playing,Record:looping.armed||looping.recording,Metronome:metronome};

 // ---- what the keys do, for the shell ----
 const shape=lit.fixed&&fixed.length?fixed.map(n=>n-fixed[0]):null;
 const keyVelocity=settings.keyCurve===3?settings.fixedVel/127:null,keyCurve=['light','normal','firm'][settings.keyCurve]??null;
 // Chord Map on the keys: each key plays its scale degree's chord, with the bank's Spread and a held or latched performance pad
 const chordKeys=lit.chordMap&&map.keys?{set,tonic,adventure:map.adventure,explore:map.explore,spread:map.spread,perform:perf.held??perf.latched}:null;
 const keysKey=[scale.scale,set,JSON.stringify(chordKeys),km.id,tonic,(pcs??[]).join(),shape?.join(),octave,transpose,lit.arp,part,split,arpPart,keyVelocity,keyCurve,settings.partSound].join('|');
 useEffect(()=>{onKeys?.({on:held,mode:km.id,tonic,pcs,fixed:shape,octave,transpose,arp:!!lit.arp,part,split,arpPart,keyVelocity,keyCurve,partSound:settings.partSound,chordKeys,own:true,steps:setSteps(set),scaleName:SCALES[scale.scale].name});},[keysKey]);// eslint-disable-line react-hooks/exhaustive-deps

 // ---- the mode buttons and the encoders ----
 // the encoders show the page of the last of Scale, Chord Map and Arp pressed, or the encoder mode's (Plugin or a custom bank)
 // Scale, Chord Map and Arp: a press while another page's knobs show brings this one's knobs back (and leaves it as it is); a press
 // with its own knobs showing switches it (Scale: between Any key and the last mode that holds the keys to the scale)
 const isOn=k=>k==='scale'?held:!!lit[k];
 const toggleMode=k=>{
  setSaid(null);
  if(isOn(k)&&encPage!==k){setEncPage(k);return;}
  if(k==='scale'&&encPage!==k){setEncPage('scale');return;}
  const on=!isOn(k);
  if(k==='scale'){setScale(s=>({...s,mode:on?s.last||1:0}));setSaid(on?`${KEY_MODES[scale.last||1].name} · ${KEY_MODES[scale.last||1].about}`:KEY_MODES[0].name+' · every key plays');return;}
  setLit(s=>({...s,[k]:on}));
  if(on)setEncPage(k);else setEncPage(p=>p!==k?p:['arp','chordMap'].find(x=>x!==k&&lit[x])??'custom');
 };
 // Arp: a tap turns it on and off; Shift + Arp or a long press latches it, turning it on as well (and a latched arp off again: unlatched)
 const latchArp=()=>{
  const l=!(lit.latch&&lit.arp);setLit(s=>({...s,latch:l,arp:s.arp||l,shift:false}));if(l&&!lit.arp)setEncPage('arp');
  setSaid(l?'Arp latched · it plays on after you let go':'Arp latch · off');
 };
 const arpTimer=useRef(null),arpLong=useRef(false);
 const arpDown=()=>{arpLong.current=false;arpTimer.current=setTimeout(()=>{arpLong.current=true;latchArp();},HOLD);};
 const arpUp=()=>clearTimeout(arpTimer.current);
 const pressArp=()=>{if(arpLong.current){arpLong.current=false;return;}if(lit.shift)latchArp();else toggleMode('arp');};
 const pressOctave=d=>{
  if(lit.shift){const t=Math.max(-12,Math.min(12,transpose+d));setTranspose(t);setSaid('Transpose · '+signed(t));}
  else{const o=Math.max(-3,Math.min(3,octave+d));setOctave(o);setSaid('Octave · '+signed(o));}
 };
 // both Octave buttons together reset the octave (with Shift, the transposition); a long press on one does too, for a mouse
 const octHeld=useRef(new Set()),octSwallow=useRef(new Set()),octTimer=useRef(null);
 const resetOctave=()=>{octSwallow.current=new Set(octHeld.current);if(lit.shift){setTranspose(0);setSaid('Transpose · reset');}else{setOctave(0);setSaid('Octave · reset');}};
 const octDown=d=>{octHeld.current.add(d);clearTimeout(octTimer.current);if(octHeld.current.size===2)resetOctave();else octTimer.current=setTimeout(resetOctave,HOLD*2);};
 const octUp=d=>{octHeld.current.delete(d);clearTimeout(octTimer.current);};
 const octClick=d=>{if(octSwallow.current.has(d)){octSwallow.current.delete(d);return;}pressOctave(d);};
 const customKey=i=>`${encoderMode}p${customPage}k${i}`;
 const custom=i=>ccSpec(customKey(i),String(i+1+customPage*8));
 const plugin=encoderMode==='plugin'?pluginControls(sound?.specs):[];
 const settingSpec=s=>s.options?choice('setting',s.name.replace(/ \(.*\)/,''),s.options,s.def):num('setting',s.name.split(' ')[0],s.min,s.max,s.def);
 const encoders=Array.from({length:8},(_,i)=>{
  if(settingsOpen&&i===0)return settingSpec(SETTINGS[settingIdx]);
  if(encPage==='custom'&&encoderMode==='plugin')return learnedSpec('k',i)??plugin[i]??ccSpec('plugin'+i,'—');
  if(encPage==='scale'&&i<3)return [choice('root','Root',NAMES),choice('scale','Scale',SCALES.map(s=>s.name)),choice('mode','Mode',KEY_MODES.map(m=>m.name))][i];
  if(encPage==='chordMap'&&i<MAP_SPECS.length)return MAP_SPECS[i];
  if(encPage==='arp')return ARP_SPECS[i];
  return custom(i);
 });
 const isSynth=k=>!!sound?.specs?.[k]&&encPage==='custom'&&encoderMode==='plugin';
 const encValue=s=>s.key==='setting'?settings[SETTINGS[settingIdx].key]:isSynth(s.key)?sound.values?.[s.key]??s.default:s.key==='bpm'&&encPage==='arp'?bpm:s.key in scale&&encPage==='scale'?scale[s.key]:s.key in map&&encPage==='chordMap'?map[s.key]:s.key in arpParams&&encPage==='arp'?arpParams[s.key]:cc[s.key]??0;
 const turn=(k,v)=>{
  if(k==='setting'){setSetting(SETTINGS[settingIdx],v);return;}
  if(isSynth(k)){sound.change(k,v);return;}
  if(encPage==='arp'&&k==='bpm'&&tempoKey){sound.change(tempoKey,v);setSaid('Tempo · '+v);return;}
  if(encPage==='scale'&&k in scale){setScale(s=>({...s,[k]:v,...(k==='mode'&&v>0?{last:v}:{})}));setSaid(k==='root'?'Root · '+NAMES[v]:k==='scale'?'Scale · '+SCALES[v].name:km&&`${KEY_MODES[v].name} · ${KEY_MODES[v].about}`);return;}
  if(encPage==='chordMap'&&k in map){setMap(m=>({...m,[k]:v}));setSaid(k==='keys'?(v?'Keys · each plays its scale degree\'s chord':'Keys · single notes'):`${MAP_SPECS.find(s=>s.key===k).label} · ${v}${k==='roll'?' ms':''}`);return;}
  if(encPage==='arp'&&k in arpParams){
   setArpParams(p=>({...p,[k]:v}));if(k==='rhythm')setArpSteps(rhythmSteps(v));
   const s=ARP_SPECS.find(x=>x.key===k);setSaid(`${s.label} · ${s.options?s.options[v]:v}`);return;
  }
  setCc(s=>({...s,[k]:v}));setSaid(`${k.startsWith('fader')?'Fader '+k.slice(5):k==='master'?'Master':'Encoder '+(Number(k.slice(-1))+1+customPage*8)} · ${v}`);
 };

 // ---- storing a chord from the keys (user chord pads, the fixed chord) ----
 const startRec=(target,latched=false)=>{recRef.current={target,notes:[],latched,at:performance.now()};setRec({...recRef.current});};
 const endRec=()=>{
  const r=recRef.current;recRef.current=null;setRec(null);
  if(!r||!r.notes.length)return false;
  const notes=r.notes.slice(0,MAX_NOTES);
  if(r.target==='fixed'){
   // a single key clears the fixed chord, as on the controller
   if(notes.length===1){setFixed([]);setLit(s=>({...s,fixed:false}));setSaid('Fixed chord · cleared');}
   else{setFixed(notes);setLit(s=>({...s,fixed:true}));setSaid('Fixed chord · '+chordName(notes));}
  }else{const tr=userSemi+12*userOct;changeUser(u=>{const n=[...u];n[r.target]={notes:notes.map(x=>x-tr-12*octave-transpose)};return n;},'pad '+(r.target+1));setSaid(`Pad ${r.target+1} · ${chordName(notes)}`);}
  return true;
 };
 const changeUser=(fn,name)=>{const before=user,after=fn(user);setUser(after);save(USER_KEY,after);
  remember('chord '+name,()=>{setUser(before);save(USER_KEY,before);},()=>{setUser(after);save(USER_KEY,after);});};
 const changeSteps=(fn,name)=>{const before=arpSteps,after=fn(arpSteps);setArpSteps(after);remember(name,()=>setArpSteps(before),()=>setArpSteps(after));};
 // the keys as they come in: the split point (the key itself, before octave and scale), or a chord being stored
 if(hear)hear.current=(note,raw)=>{
  const r=recRef.current;
  if(r?.target==='split'){recRef.current=null;setRec(null);setSplit(raw);setPart('split');setSaid('Split point · '+noteName(raw)+' (Part B from here up)');return true;}
  if(!r||r.notes.includes(note)||r.notes.length>=MAX_NOTES)return false;r.notes.push(note);setRec({...r});return false;
 };
 useEffect(()=>()=>{if(hear)hear.current=null;if(arpIn)arpIn.current=null;if(tap)tap.current=null;},[]);// eslint-disable-line react-hooks/exhaustive-deps

 // Fixed Chord: every key plays one chord shape, from the key up. Setting it: with none stored a tap starts listening, a long press
 // always does; play the chord (its lowest key is the root), then tap again (or let go of the long press after playing). A single key
 // clears it. With one stored, a tap turns it on and off.
 const fixedDone=()=>{if(!endRec())setSaid('Fixed chord · nothing played, unchanged');};
 const fixedDown=()=>{
  const r=recRef.current;
  if(r?.target==='fixed'&&r.latched){fixedDone();recRef.current={done:true};return;}
  holdTimer.current=setTimeout(()=>{startRec('fixed');holdTimer.current=null;},HOLD);
 };
 const fixedUp=()=>{
  if(recRef.current?.done){recRef.current=null;return;}
  if(holdTimer.current){clearTimeout(holdTimer.current);holdTimer.current=null;
   if(fixed.length){const on=!lit.fixed;setLit(s=>({...s,fixed:on}));setSaid(on?`Fixed chord on · every key plays a ${chordName(fixed)} shape from that key`:'Fixed chord off · keys play single notes');}
   else startRec('fixed',true);
   return;}
  // let go of a long press: done if something was played, else keep listening until a tap
  const r=recRef.current;
  if(r?.target==='fixed'){if(r.notes.length)fixedDone();else{r.latched=true;setRec({...r});}}
 };

 // ---- the pads ----
 const padVelocity=()=>settings.padCurve===3?settings.fixedVel/127:[.6,.8,.95][settings.padCurve];
 const shift=12*octave+transpose,userTr=userSemi+12*userOct+shift; // the pads follow Octave and transpose, as the keys do
 const labels=settingsOpen?Array.from({length:16},()=>({label:'',sub:'',blank:true}))
  :lit.shift?shiftPads({padMode,encoderMode})
  :lit.chordMap?chordMapPads(chords,{performance:perf.held??perf.latched,latched:perf.latch})
  :padMode==='userChord'?userChordPads(user,userTr)
  :padMode==='arpPattern'?arpSteps.map((s,i)=>({label:String(i+1),sub:s.on?'Step':'Rest',step:i})).concat(arpSteps.map((s,i)=>({label:FUNCTIONS[arpFn][1],sub:s[FUNCTIONS[arpFn][0]]?'On':'Off',fn:i})))
  :drumPads(shift);
 const padSound=(i,notes)=>{
  const velocity=Math.round(padVelocity()*127);
  if(lit.arp){arp.current.hold('pad'+i,notes,velocity);sounding.current[i]={arp:true,notes,velocity};return;}
  // Roll: the chord's notes one after another, lowest first
  const roll=lit.chordMap?map.roll:0,timers=[],ids=notes.map((_,j)=>`pad${i}n${j}`);
  notes.forEach((n,j)=>{const go=()=>onPad?.(ids[j],[n],true,padVelocity(),'a');if(roll&&j)timers.push(setTimeout(go,roll*j));else go();});
  sounding.current[i]={ids,timers,notes,velocity};
 };
 const padSoundRef=useRef(null);padSoundRef.current=padSound;
 const release=i=>{
  const s=sounding.current[i];if(!s)return;delete sounding.current[i];
  if(s.arp){arp.current.release('pad'+i);return;}
  s.timers.forEach(clearTimeout);s.ids.forEach(id=>onPad?.(id,[0],false,0,'a'));
 };
 const pad=(i,down)=>{
  setPads(s=>{const n=new Set(s);if(down)n.add(i);else n.delete(i);return n;});
  const p=labels[i];
  if(!down){
   release(i);
   if(p?.performance&&!perf.latch){setPerf(x=>({...x,held:null}));perfCount.current={chord:-1,id:null,n:0};}
   const r=recRef.current;
   if(r&&r.target===i&&!r.latched){
    if(r.notes.length)endRec();
    else if(p?.empty&&performance.now()-r.at<HOLD){r.latched=true;setRec({...r});}
    else{recRef.current=null;setRec(null);}
   }
   return;
  }
  if(!p||p.blank)return;
  if(lit.shift){
   if(p.pick){if(i<8){setEncoderMode(p.pick);setEncPage('custom');setCustomPage(0);}else{setPadMode(p.pick);setDeleting(false);}setLit(s=>({...s,shift:false}));setSaid((i<8?'Encoders · ':'Pads · ')+p.label);}
   return;
  }
  if(p.performance){
   if(perf.latch){setPerf(x=>({...x,latched:x.latched===p.performance?null:p.performance}));}
   else setPerf(x=>({...x,held:p.performance}));
   perfCount.current={chord:-1,id:null,n:0};return;
  }
  if(p.chord!==undefined){
   const id=perf.held??perf.latched,c=perfCount.current;
   let notes=spread(p.notes,map.spread).map(n=>n+shift);
   if(id){const n=c.chord===p.chord&&c.id===id?c.n+1:0;perfCount.current={chord:p.chord,id,n};notes=perform(id,notes,n);}
   padSound(i,notes);setSaid(`${chordName(notes)}${id?' · '+PERFORMANCE.find(m=>m.id===id).name:''}`);return;
  }
  if(p.step!==undefined){changeSteps(s=>s.map((x,j)=>j===i?{...x,on:!x.on}:x),'step '+(i+1));return;}
  if(p.fn!==undefined){const k=FUNCTIONS[arpFn][0];changeSteps(s=>s.map((x,j)=>j===p.fn?{...x,[k]:!x[k]}:x),FUNCTIONS[arpFn][1].toLowerCase()+' '+(p.fn+1));return;}
  if(padMode==='userChord'){
   if(deleting){if(!p.empty){changeUser(u=>{const n=[...u];n[i]=null;return n;},'pad '+(i+1)+' deleted');setSaid(`Pad ${i+1} · deleted`);}return;}
   const r=recRef.current;
   if(r&&r.target===i&&r.latched){endRec();return;}
   if(r)endRec();
   startRec(i);
  }
  if(p.notes){padSound(i,p.notes);setSaid(`${p.label}${p.sub&&p.sub!=='Note'?' · '+p.sub:''}`);}
 };
 // pad bank ▲▼: in settings they move through the settings; in User Chord they transpose the bank (Shift: by octaves)
 const bankRole=settingsOpen?'Setting':!lit.chordMap&&padMode==='userChord'?(lit.shift?'Octave':'Transp.'):'';
 const bank=d=>{
  if(settingsOpen){setSettingIdx(i=>Math.max(0,Math.min(SETTINGS.length-1,i+d)));return;}
  if(lit.shift){const o=Math.max(-3,Math.min(3,userOct-d));setUserOct(o);setSaid('Chords octave · '+signed(o));}
  else{const t=Math.max(-12,Math.min(12,userSemi-d));setUserSemi(t);setSaid('Chords transpose · '+signed(t));}
 };
 const setting=SETTINGS[settingIdx],settingText=s=>s.options?s.options[settings[s.key]]:String(settings[s.key]);
 const setSetting=(s,v)=>{const max=s.options?s.options.length-1:s.max,min=s.options?0:s.min;
  setSettings(x=>{const n={...x,[s.key]:Math.max(min,Math.min(max,v))};save(SETTINGS_KEY,n);return n;});};
 const changeSetting=d=>setSetting(setting,settings[setting.key]+d);
 // Function: hold (or here, turn on) to delete user chords; in Arp Pattern it cycles accent, ratchet, tie
 const fnRole=lit.chordMap?'':padMode==='userChord'?'Delete':padMode==='arpPattern'?FUNCTIONS[arpFn][1]:'';
 const pressFunction=()=>{if(padMode==='userChord'){setDeleting(d=>!d);setSaid(null);}else{setArpFn(f=>(f+1)%FUNCTIONS.length);}};
 // Scene launch >: in Chord Map, latch for the performance pads
 const pressLaunch=()=>{if(lit.chordMap){setPerf(x=>({held:null,latched:null,latch:!x.latch}));setSaid('Performance latch · '+(perf.latch?'off':'on'));}};

 // ---- the faders: Volume (the synth's levels, its volume on the master) or a custom bank; Shift + buttons pick modes and parts ----
 const levels=faderMode==='volume'?levelControls(sound?.specs):{faders:[],master:null};
 const faders=[...Array.from({length:8},(_,i)=>(faderMode==='volume'?learnedSpec('f',i):null)??levels.faders[i]??ccSpec(faderMode==='volume'?'fader'+(i+1):`${faderMode}f${i}`,faderMode==='volume'?'—':String(i+1))),levels.master??ccSpec(faderMode==='volume'?'master':faderMode+'m','Master')];
 const synthFader=k=>!!sound?.specs?.[k]&&faderMode==='volume';
 const faderValue=s=>synthFader(s.key)?sound.values?.[s.key]??s.default:cc[s.key]??0;
 const slide=(k,v)=>{if(synthFader(k)){sound.change(k,v);return;}setCc(x=>({...x,[k]:v}));setSaid(`Fader ${k} · ${v}`);};
 const pickPart=id=>{
  setLit(s=>({...s,shift:false}));
  if(id==='split'){startRec('split',true);setSaid(null);return;}
  setPart(id);setSaid(PART_MODES.find(m=>m.id===id).name+(id==='a'?'':' · '+(partSounds[settings.partSound]??'')));
 };
 const faderButton=i=>{
  if(lit.shift){
   if(i<5){const m=FADER_MODES[i];return {label:m.name.replace('Custom ','C'),sub:'Faders',on:faderMode===m.id,onClick:()=>{setFaderMode(m.id);setLit(s=>({...s,shift:false}));setSaid('Faders · '+m.name);},title:'Fader mode: '+m.name};}
   const m=PART_MODES[i-5];return {label:m.short,sub:'Part',on:part===m.id,onClick:()=>pickPart(m.id),title:m.id==='split'?'Split: then play the first key of Part B':m.name};
  }
  const k='b'+faders[i].key;return {label:i<8?String(i+1):'Arm',sub:i===8?'':undefined,on:!!lit[k],onClick:()=>flip(k),title:`Fader button ${i+1}`};
 };

 // ---- the display ----
 const encName=encPage==='custom'?ENCODER_MODES.find(m=>m.id===encoderMode).name+(encoderMode==='plugin'?'':` · page ${customPage+1}`):{scale:'Scale',chordMap:'Chord Map',arp:'Arp'}[encPage];
 const padName=lit.chordMap?'Chord Map':PAD_MODES.find(m=>m.id===padMode).name;
 const top=settingsOpen?'SETTINGS':rec?(rec.target==='fixed'?'FIXED CHORD':rec.target==='split'?'SPLIT POINT':`USER CHORD · PAD ${rec.target+1}`)
  :deleting&&padMode==='userChord'?'DELETE CHORD!':lit.shift?'SHIFT':`PADS ${padName.toUpperCase()} · ENC ${encName.toUpperCase()}`;
 const recLine=rec&&(rec.target==='split'?`Play the first key of Part B · now ${noteName(split)}`:rec.target==='fixed'?(rec.notes.length?`${chordName(rec.notes)} · tap Fixed Chord when done`:'Play a chord (lowest key = root), then tap Fixed Chord'):rec.notes.length?`${chordName(rec.notes)} · ${rec.notes.map(n=>NAMES[n%12]).join(' ')}`:'Play keys (up to six)');
 const about=settingsOpen?`${setting.name} · ${settingText(setting)}`:recLine??(lit.shift?'Pads: encoder and pad modes · fader buttons: fader and part modes'
  :lit.chordMap?`Adventure ${map.adventure} · Explore ${map.explore}${perf.latch?' · latch':''}`:PAD_MODES.find(m=>m.id===padMode).about);
 const keysLine=settingsOpen?'▲▼ SETTING · KNOB 1 OR TRACK ◀ ▶ VALUE':rec?.target==='fixed'?'THEN EVERY KEY PLAYS THIS SHAPE · ONE KEY CLEARS IT'
  :`${km.name.toUpperCase()} · ${keyLabel.toUpperCase()}`+(chordKeys?' · KEYS PLAY CHORDS':shape?' · CHORD '+chordName(fixed).toUpperCase():'')+(lit.arp?` · ARP ${ARP_TYPES[arpParams.type].toUpperCase()}${lit.latch?' LATCH':''}`:'')+(part==='a'?'':' · '+(part==='split'?'SPLIT '+noteName(split):PART_MODES.find(m=>m.id===part).name.toUpperCase()));
 const colour=(p,i)=>{
  if(settingsOpen)return C.blue;
  if(lit.shift)return i<8?C.pink:C.blue;
  if(pads.has(i)&&p.step===undefined&&p.fn===undefined)return C.white;
  if(p.performance)return C.purple;
  if(p.step!==undefined)return arpStep===i?C.white:C.blue;
  if(p.fn!==undefined)return FUNCTIONS[arpFn][2];
  if(padMode==='userChord'&&!lit.chordMap)return deleting&&!p.empty?C.red:rec?.target===i?C.white:C.blue;
  return C.blue;
 };
 const lightOn=(p,i)=>pads.has(i)||p.on||rec?.target===i||(p.step!==undefined&&(arpSteps[i].on||arpStep===i))||(p.fn!==undefined&&arpSteps[p.fn][FUNCTIONS[arpFn][0]])
  ||(deleting&&!p.empty&&padMode==='userChord'&&!lit.chordMap)||(p.chord!==undefined);
 return <div className="kdeck" role="group" aria-label="Controller deck" ref={deckRef}>
  {autoplay}
  <div className="kdeck-display">
   <div className="oled-window kdeck-screen" role="status" style={{filter:`brightness(${settings.screen/8})`}}>
    <div className="oled-line l0">{top}</div>
    <div className="oled-line l1">{said&&!rec&&!settingsOpen?said:about}</div>
    <div className="oled-line l2">{keysLine}</div>
    <div className="oled-values">
     {[['Key',keyLabel.split(' ')[0]||'—'],['Octave',signed(octave)],['Transp.',signed(transpose)],['Tempo',String(bpm)],['Take',looping.recording?'Rec':looping.armed?'Armed':looping.take?(looping.take.length/1000).toFixed(1)+' s':'—']].map(([k,v])=><span key={k}><small>{k}</small><b>{v}</b></span>)}
    </div>
   </div>
   <div className="s8-keys kdeck-keys" role="group" aria-label="Shift, settings and octave">
    <Key label="Shift" on={!!lit.shift} onClick={()=>flip('shift')} title="Shift: second functions; the pads pick encoder and pad modes"/>
    <Key label="Settings" on={settingsOpen} onClick={()=>{setSettingsOpen(o=>!o);setSaid(null);}} title="Settings: ▲▼ choose, knob 1 or Track ◀ ▶ change"/>
    {[-1,1].map(d=><Key key={d} label={d<0?'−':'+'} sub={lit.shift?'Transp.':'Octave'} onClick={()=>octClick(d)} onPointerDown={()=>octDown(d)} onPointerUp={()=>octUp(d)} onPointerLeave={()=>octUp(d)} onPointerCancel={()=>octUp(d)}
     title={`Octave ${d<0?'down':'up'} (Shift: transpose a semitone); both together or a long press reset`}/>)}
   </div>
  </div>
  <div className="s8-keys kdeck-six" role="group" aria-label="Mode buttons">
   <Key label="◀" sub={settingsOpen?'Value':'Track'} disabled={!settingsOpen} onClick={()=>changeSetting(-1)} title="Track left (a DAW's); in Settings, the value down"/>
   <Key label="▶" sub={settingsOpen?'Value':'Track'} disabled={!settingsOpen} onClick={()=>changeSetting(1)} title="Track right (a DAW's); in Settings, the value up"/>
   <Key label="Scale" sub={`${NAMES[tonic]} · ${km.name}`} on={held} onClick={()=>toggleMode('scale')} title="The deck's key and scale: a press shows its knobs (root, scale, mode); pressed again, the keys go between Any key and held to the scale"/>
   <Key label="Chord Map" sub={lit.chordMap?`A${map.adventure} · E${map.explore}`:'Off'} on={!!lit.chordMap} onClick={()=>toggleMode('chordMap')} title="Chord Map: the scale's chords on the pads; the knobs set Adventure, Explore, Spread and Roll"/>
   <Key label="Arp" sub={lit.shift?'Latch':lit.arp?ARP_TYPES[arpParams.type]+(lit.latch?' · Latch':''):'Off'} on={!!lit.arp} onClick={pressArp}
    onPointerDown={arpDown} onPointerUp={arpUp} onPointerLeave={arpUp} onPointerCancel={arpUp} title="Arpeggiator: tap on and off; a long press (or Shift, then Arp) latches it"/>
   <Key label="Fixed Chord" className={rec?.target==='fixed'?'flash':''} sub={rec?.target==='fixed'?'Tap when done':fixed.length?`${chordName(fixed)} · ${shape?'On':'Off'}`:'Tap to set'} on={!!shape||rec?.target==='fixed'}
    onPointerDown={fixedDown} onPointerUp={fixedUp} onPointerCancel={fixedUp}
    title={fixed.length?'Fixed chord: a tap turns it on and off; a long press sets a new one (one key clears it)':'Fixed chord: tap, play a chord, tap again; then every key plays that shape'}/>
  </div>
  <div className="kdeck-centre">
   <div className="kdeck-encrow">
    <div className="kdeck-knobs" role="group" aria-label={'Encoders: '+encName}>
     {encoders.map((s,i)=><div key={i} className={'kdeck-learn'+(learning?.kind==='k'&&learning.i===i?' on':'')} onPointerDownCapture={learnPress('k',i)}><Dial spec={s} value={encValue(s)} onChange={turn} tone={encPage!=='custom'&&!s.key.startsWith('custom')?'amber':'cream'}/></div>)}
    </div>
    <div className="s8-keys kdeck-side" role="group" aria-label="Encoder bank">
     <Key label="▲" sub="Page" disabled={encPage==='custom'?customPage===0:true} onClick={()=>setCustomPage(0)} title="Encoders page 1 (custom modes)"/>
     {encPage==='arp'
      ?<Key label="Latch" sub={lit.latch?'On':'Off'} on={!!lit.latch} onClick={()=>{const l=!lit.latch;setLit(s=>({...s,latch:l}));setSaid('Arp latch · '+(l?'on':'off'));}} title="Arp latch: the arpeggio goes on after you let go (also Shift + Arp)"/>
      :<Key label="▼" sub="Page" disabled={encPage==='custom'?customPage===1:true} onClick={()=>setCustomPage(1)} title="Encoders page 2 (custom modes)"/>}
    </div>
   </div>
   <div className="kdeck-padrow">
    <div className="s8-keys kdeck-side" role="group" aria-label="Pad bank">
     <Key label="▲" sub={bankRole||'—'} disabled={!bankRole} onClick={()=>bank(-1)} title={bankRole?bankRole+' up':'Not used here'}/>
     <Key label="▼" sub={bankRole||'—'} disabled={!bankRole} onClick={()=>bank(1)} title={bankRole?bankRole+' down':'Not used here'}/>
    </div>
    <div className="seq-cells kdeck-pads" role="group" aria-label={'Pads: '+padName} style={{filter:`brightness(${settings.led/8})`}}>
     {labels.map((p,i)=>p.blank?<span key={i} className="cell void" aria-hidden="true"/>
      :<button type="button" key={i} className={'cell'+(lightOn(p,i)?' on':'')+(p.empty&&!deleting&&rec?.target!==i?' empty':'')+(p.label.length>8?' long':'')}
       style={{'--voice':colour(p,i)}} aria-label={`Pad ${i+1}: ${p.label}${p.sub?', '+p.sub:''}`} title={p.label}
       onPointerDown={()=>pad(i,true)} onPointerUp={()=>pad(i,false)} onPointerLeave={()=>pads.has(i)&&pad(i,false)} onPointerCancel={()=>pad(i,false)}>
       <b>{rec?.target===i&&rec.notes.length?chordName(rec.notes):p.label}</b><small>{rec?.target===i?'Listening':p.sub}</small>
      </button>)}
    </div>
    <div className="s8-keys kdeck-side" role="group" aria-label="Scene launch and function">
     <Key label=">" sub={lit.chordMap?'Latch':'Launch'} on={lit.chordMap&&perf.latch} disabled={!lit.chordMap} onClick={pressLaunch} title="Scene launch (a DAW's); in Chord Map, latch for the performance pads"/>
     <Key label="Fn" sub={fnRole||'Function'} on={deleting&&padMode==='userChord'} disabled={!fnRole} onClick={pressFunction} title="Function: in User Chord, delete chords; in Arp Pattern, accent, ratchet or tie"/>
    </div>
   </div>
  </div>
  <div className="kdeck-block s8-transport" role="group" aria-label="Transport and workflow">
   {[['■','Stop','Stop the take (and a recording)'],['⟲','Loop','Play the take over and over'],['▶','Play','Play the take'],['●','Record','Record a take, from your next note to Stop'],
    ['⤓','Capture','Keep the last phrase you played as the take'],['⌗','Quantise','Move the take\'s notes onto the arp\'s rate'],['♩','Metronome','A click at the tempo'],['↶','Undo','Undo (Shift: Redo): the take, user chords and arp steps']].map(([icon,name,title])=>{
    const label=name==='Undo'&&lit.shift?'Redo':name;
    return <button key={name} type="button" className={'tp'+(name==='Play'?' play':'')+(transportOn[name]?' on':'')} aria-pressed={name in transportOn?!!transportOn[name]:undefined} onClick={transport[name]} title={title}>
     <b>{name==='Undo'&&lit.shift?'↷':icon}</b><small>{label}</small></button>;})}
  </div>
  <div className="kdeck-faders" role="group" aria-label={'Faders: '+FADER_MODES.find(m=>m.id===faderMode).name}>
   {faders.map((s,i)=><div key={i} className={'kdeck-strip'+(learning?.kind==='f'&&learning.i===i?' learn-on':'')}>
    <div className="kdeck-learn" onPointerDownCapture={i<8?learnPress('f',i):undefined}><Fader spec={s} value={faderValue(s)} onChange={slide} tone={s.key==='master'||synthFader(s.key)?'amber':'cream'}/></div>
    <div className="s8-keys"><Key {...faderButton(i)}/></div>
   </div>)}
  </div>
 </div>;
}
