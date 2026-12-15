// "Ash Garden": a written darkwave song for /synths/all, four minutes (120 bars at 120 bpm) in E minor.
// The genre's marks: the bass carries the tune in eighths high up (post-punk), a chorused bell part picks arpeggios like a guitar, a cold pad and
// a choir under a mournful lead, a drum machine in a big room with a heavy snare, Phrygian turns (E to F major) in the interlude, and tribal
// floor toms in the bridge. Built from the shared song tools (compose.js), one progression per section.
import {makeKey} from '../../../seq/harmony';
import {STEPS_PER_BAR,D,rep,emptyPattern,drumPattern,noteWriter,putLine,hit,faderAt,songChords,runOf} from './compose';

const KEY=makeKey('Major-6',4);// E aeolian
const put=noteWriter(KEY);
export const ASH_BPM=120;

// chords: the pad voicing (low and close), the choir's (higher), the bass root, the arpeggio's root (octave 4) and its third
const CHORDS={
 Em:{name:'Em',numeral:'i',pcs:[4,7,11],pad:[52,59,64,67],choir:[64,67,71],bass:40,arp:64,third:3},
 C:{name:'Cmaj7',numeral:'VImaj7',pcs:[0,4,7,11],pad:[48,55,59,64],choir:[64,67,72],bass:36,arp:60,third:4},
 G:{name:'G',numeral:'III',pcs:[7,11,2],pad:[50,55,59,62],choir:[62,67,71],bass:43,arp:67,third:4},
 D:{name:'D',numeral:'VII',pcs:[2,6,9],pad:[50,57,62,66],choir:[62,66,69],bass:38,arp:62,third:4},
 Am:{name:'Am',numeral:'iv',pcs:[9,0,4],pad:[45,57,60,64],choir:[64,69,72],bass:45,arp:69,third:3},
 F:{name:'F',numeral:'bII',pcs:[5,9,0],pad:[53,57,60,65],choir:[65,69,72],bass:41,arp:65,third:4},
 B:{name:'B',numeral:'V',pcs:[11,3,6],pad:[54,59,63,66],choir:[63,66,71],bass:47,arp:71,third:4},
};

// --- melodies ---------------------------------------------------------------------------------------------------------------------
const V_A='r:4 B4:4 G4:4 E4:4 | E4:8 r:4 G4:2 A4:2 | B4:6 A4:2 G4:4 D5:4 | D5:8 C5:4 B4:4';
const V_A2='r:4 B4:4 G4:4 E4:4 | E4:8 r:4 G4:2 A4:2 | B4:6 A4:2 G4:4 B4:4 | A4:12 r:4';
const V_B='E5:6 D5:2 B4:4 G4:4 | G4:4 E5:4 D5:4 C5:4 | B4:6 A4:2 G4:4 B4:4 | A4:4 F#4:4 D4:8';
const V_END='r:4 B4:4 G4:4 E4:4 | E4:8 r:4 G4:2 A4:2 | B4:6 A4:2 G4:4 D5:4 | F#5:8 E5:4 D5:4';
const VERSE=[V_A,V_A2,V_B,V_END].join(' | ');
const HOOK='C5:6! B4:2 A4:4 E5:4 | E5:8 D5:4 C5:4 | B4:6! G4:2 E4:4 B4:4 | G5:12 F#5:2 E5:2 | E5:6! D5:2 C5:4 G5:4 | G5:8 E5:4 C5:4';
const CHORUS=`${HOOK} | D5:6 F#5:2 A5:4 F#5:4 | D5:16 | ${HOOK} | D5:6 F#5:2 A5:4 B5:4 | A5:8 F#5:4 D5:4`;
// the last chorus turns home: its final bars are C D Em Em
const FINAL=`${HOOK} | D5:6 F#5:2 A5:4 F#5:4 | D5:16 | C5:6! B4:2 A4:4 E5:4 | E5:8 D5:4 C5:4 | B4:6! G4:2 E4:4 B4:4 | G5:12 F#5:2 E5:2 | E5:6! D5:2 C5:4 G5:4 | F#5:8 E5:4 D5:4 | E5:16! | r:16`;
const BRIDGE='G5:16 | E5:8 C5:8 | F#5:16 | A5:8 F#5:8 | G5:16 | E5:8 B4:8 | D#5:16 | F#5:8 B4:8';
const OUTRO_LEAD='r:4 B4:4 G4:4 E4:4 | E4:8 r:4 G4:2 A4:2 | B4:6 A4:2 G4:4 D5:4 | D5:16 | r:16 | r:16 | r:16 | r:16';
// the bell's motif (intro and outro): over Em Em C C Em Em F F
const BELL_MOTIF='B4:4 E5:4 G5:4 E5:4 | B4:8 r:8 | C5:4 E5:4 G5:4 E5:4 | C5:8 r:8 | B4:4 E5:4 G5:4 E5:4 | B5:8 G5:8 | A5:4 F5:4 C5:4 A4:4 | F5:16';
// the bass hook over Em C G D: root, fifth and octave, walking up to the next chord
const BASS_HOOK='E2:2 E2:2 B2:2 E3:2 D3:2 B2:2 G2:2 B2:2 | C3:2 C3:2 G3:2 C3:2 E3:2 G3:2 E3:2 C3:2 | G2:2 G2:2 D3:2 G3:2 B3:2 G3:2 D3:2 B2:2 | D3:2 D3:2 A3:2 D3:2 F#3:2 A3:2 F#3:2 E3:2';

// --- form ---------------------------------------------------------------------------------------------------------------------------
const VERSE_CHORDS=rep(['Em','C','G','D'],4),CHORUS_CHORDS=rep(['Am','Am','Em','Em','C','C','D','D'],2);
export const SECTIONS=[
 {name:'Intro',chords:['Em','Em','C','C','Em','Em','F','F'],pad:.4,bell:'motif',bass:'pedal',drums:'intro'},
 {name:'Bass hook',chords:rep(['Em','C','G','D'],2),pad:.38,bass:'hook',drums:'verse',bell:'arp-soft'},
 {name:'Verse 1',chords:VERSE_CHORDS,pad:.36,bass:'hook',drums:'verse',lead:VERSE,leadVel:.7},
 {name:'Chorus 1',chords:CHORUS_CHORDS,pad:.46,choir:.5,bell:'arp',bass:'pump',drums:'chorus',lead:CHORUS,leadVel:.84},
 {name:'Interlude',chords:['Em','F','Em','F','Em','F','G','B'],pad:.44,choir:.42,bell:'arp',bass:'pump',drums:'half'},
 {name:'Verse 2',chords:VERSE_CHORDS,pad:.38,bass:'hook',bell:'arp-soft',drums:'verse',lead:VERSE,leadVel:.72},
 {name:'Chorus 2',chords:CHORUS_CHORDS,pad:.46,choir:.55,bell:'arp',bass:'pump',drums:'chorus',lead:CHORUS,leadVel:.86},
 {name:'Bridge',chords:['C','C','D','D','Em','Em','B','B'],pad:.5,choir:.5,bass:'whole',drums:'toms',lead:BRIDGE,leadVel:.66},
 {name:'Final chorus',chords:['Am','Am','Em','Em','C','C','D','D','Am','Am','Em','Em','C','D','Em','Em'],pad:.48,choir:.58,bell:'arp',bass:'pump',drums:'chorus',lead:FINAL,leadVel:.9},
 {name:'Outro',chords:['Em','C','G','D','Em','Em','F','Em'],pad:.4,bell:'outro',bass:'outro',drums:'outro',lead:OUTRO_LEAD,leadVel:.58},
];

// --- drums --------------------------------------------------------------------------------------------------------------------------
function drumBar(steps,base,style,bar,bars){
 const last=bar===bars-1,phraseEnd=bar%8===7,kick=(s,v=.95)=>hit(steps,base+s,D.kick,v);
 const snare=(s,v=.92)=>{hit(steps,base+s,D.snare,v);hit(steps,base+s,D.clap,v*.55);};
 const hats=(every,vel=.4)=>{for(let s=0;s<16;s+=every)hit(steps,base+s,D.hat,s%4===0?vel:s%4===2?vel*.8:vel*.55);};
 const fill=()=>{hit(steps,base+12,D.snare,.6);hit(steps,base+13,D.snare,.7);hit(steps,base+14,D.tom,.85,'mt');hit(steps,base+15,D.tom,.9);};
 switch(style){
  case 'intro':
   if(bar>=4){kick(0,.7);kick(8,.6);hats(2,.28);}
   if(last){for(const s of [8,10,12,13,14,15])hit(steps,base+s,D.snare,.35+.04*s);}
   break;
  case 'verse':
   kick(0);kick(6,.8);kick(8);snare(4);snare(12);hats(bar<2?2:1);
   if(bar%2===1)hit(steps,base+14,D.open,.38);
   if(bar===0)hit(steps,base,D.crash,.7);
   if(phraseEnd||last)fill();
   break;
  case 'chorus':
   for(const s of [0,4,8,12])kick(s,1);snare(4,.95);snare(12,.95);hats(2,.36);
   for(let s=0;s<16;s+=2)hit(steps,base+s,D.shaker,s%4===2?.42:.26);
   if(bar%8===0)hit(steps,base,D.crash,.85);
   if(phraseEnd)fill();
   break;
  case 'half':
   kick(0);if(bar%2)kick(10,.7);snare(8,.95);for(const s of [0,4,8,12])hit(steps,base+s,D.hat,.32);
   hit(steps,base+12,D.tom,.55,'mt');
   if(last){hit(steps,base+12,D.tom,.75,'ht');hit(steps,base+14,D.tom,.8,'mt');hit(steps,base+15,D.tom,.85);}
   break;
  case 'toms':
   if(bar>=4){for(const s of [0,4,8,12])hit(steps,base+s,D.tom,s%8===0?.85:.65);hit(steps,base+10,D.tom,.55,'mt');kick(0,.8);}
   if(last){for(let s=8;s<16;s++)hit(steps,base+s,D.snare,.4+.06*(s-8));}
   break;
  case 'outro':
   if(bar<4){kick(0);kick(6,.8);kick(8);snare(4,.85);snare(12,.85);hats(2,.34);if(bar===0)hit(steps,base,D.crash,.8);}
   if(bar===4)hit(steps,base,D.crash,.55);
   break;
 }
}

/** The whole song as a project of the sequencers. */
export function buildProject(){
 const {chords,progressions,bars}=songChords(SECTIONS,CHORDS,KEY),length=bars*STEPS_PER_BAR;
 const lead=emptyPattern(length,'note'),counter=emptyPattern(length,'note',{gate:.6}),rhythm=emptyPattern(length,'poly'),pad=emptyPattern(length,'poly'),bass=emptyPattern(length,'note',{gate:.7});
 const perc=drumPattern(length);
 let barAt=0;
 for(const section of SECTIONS){
  const n=section.chords.length;
  section.chords.forEach((id,i)=>{
   const c=CHORDS[id],base=(barAt+i)*STEPS_PER_BAR,held=id!==section.chords[i-1],run=runOf(section.chords,i);
   if(held)put(pad,base,c.pad,{len:run*STEPS_PER_BAR,vel:section.pad,gate:1});
   if(section.choir&&held)put(rhythm,base,c.choir,{len:run*STEPS_PER_BAR,vel:section.choir,gate:1});
   // the bell, picked like a chorused guitar: root, fifth, tenth, octave up and back, in eighths
   if(section.bell?.startsWith('arp')||(section.bell==='outro'&&i<4)){
    const shape=[0,7,12+c.third,12,19,12,12+c.third,7],vel=section.bell==='arp'?.5:section.bell==='outro'?.42-.03*i:.38;
    for(let s=0;s<16;s+=2)put(counter,base+s,c.arp+shape[s/2],{len:2,vel:vel*(s%8===0?1:.85)});
   }
   const lo=c.bass;
   switch(section.bass){
    case 'pedal':if(i>=4&&held)put(bass,base,40,{len:run*STEPS_PER_BAR,vel:.6,gate:1});break;
    case 'pump':for(let s=0;s<16;s+=2)put(bass,base+s,s===6||s===14?lo+12:lo,{len:2,vel:s%4===0?.86:.72});break;
    case 'whole':if(held)put(bass,base,lo,{len:run*STEPS_PER_BAR,vel:.72,gate:1});break;
    case 'outro':if(i>=4&&held)put(bass,base,lo,{len:run*STEPS_PER_BAR,vel:.6,gate:1});break;
   }
   drumBar(perc.steps,base,section.drums,i,n);
  });
  // the bass hook repeats every four bars of Em C G D
  if(section.bass==='hook')for(let b=0;b<n;b+=4)putLine(put,bass,barAt+b,BASS_HOOK,.8);
  if(section.bass==='outro')putLine(put,bass,barAt,BASS_HOOK,.74);
  if(section.bell==='motif')putLine(put,counter,barAt,BELL_MOTIF,.52);
  if(section.bell==='outro')putLine(put,counter,barAt+4,'B4:4 E5:4 G5:4 E5:4 | B4:16 | A5:4 F5:4 C5:4 A4:4 | E5:16',.4);
  if(section.lead)putLine(put,lead,barAt,section.lead,section.leadVel);
  barAt+=n;
 }
 return {key:KEY,bars,stepsPerBar:STEPS_PER_BAR,meter:'4/4',bpm:ASH_BPM,chords,progressions,patterns:{lead,counter,rhythm,pad,bass,perc}};
}

export const ASH_GARDEN={
 name:'Ash Garden',
 genre:'Darkwave',
 // the scene only lends the generator's role levels; Neon Coastline's faders were balanced by ear on the same ones
 scene:'Outrun After Midnight',
 bpm:ASH_BPM,
 sounds:{
  lead:{synth:'calmbgm',name:'Lament Lead'},
  counter:{synth:'calmbgm',name:'Haunted Celesta'},
  rhythm:{synth:'calmbgm',name:'Choir Ah'},
  pad:{synth:'calmbgm',name:'Void Pad'},
  bass:{synth:'calmbgm',name:'Analog Saw Bass'},
  perc:{synth:'tr909',name:'Room'},
 },
 mix:{
  lead:{vol:faderAt(-1),pan:.5},
  counter:{vol:faderAt(0),pan:.34},
  rhythm:{vol:faderAt(-8),pan:.6},
  pad:{vol:faderAt(-1),pan:.5},
  bass:{vol:faderAt(-2),pan:.5},
  perc:{vol:faderAt(-1),pan:.5},
 },
 // each channel's space: long dark halls, the bell's ping-pong echo in dotted eighths, a plate on the snare
 space:{
  lead:{'effects.reverb':.34,'effects.reverbType':2,'effects.decay':6,'effects.size':.9,'effects.delay':.2,'master.sync':1,'effects.feedback':.35,'effects.pingPong':0},
  counter:{'effects.reverb':.3,'effects.reverbType':2,'effects.decay':5,'effects.delay':.28,'master.sync':3,'effects.feedback':.45,'effects.pingPong':1},
  rhythm:{'effects.reverb':.4,'effects.reverbType':2,'effects.decay':7,'effects.size':.95},
  pad:{'effects.reverb':.36,'effects.reverbType':2,'effects.decay':7,'effects.size':.95},
  bass:{'effects.reverb':.06,'effects.reverbType':1,'effects.decay':1,'effects.delay':0},
  perc:{'effects.reverb':.26,'effects.reverbType':3,'effects.decay':2.2},
 },
 // effects in the voices' own racks: the chorused bass and bell of the genre
 racks:{
  bass:{units:['chorus'],values:{'inserts.chorus':.4,'inserts.chorusRate':.35,'inserts.chorusDepth':4}},
  counter:{units:['chorus'],values:{'inserts.chorus':.45,'inserts.chorusRate':.25,'inserts.chorusDepth':5}},
 },
 build:buildProject,
};
