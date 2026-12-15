// "Neon Coastline": a written synthwave song for /synths/all, about four minutes (128 bars at 120 bpm), in A minor.
// Unlike the generated songs it is through-composed: sections (intro, verses, pre-choruses, choruses, an instrumental interlude, a bridge
// and an outro) each have their own chords, melody, bass figure and drum programming. Each section is one progression of the project,
// so the sequencer's song chain plays them in order. Pure: it builds the project the page plays, in the format of seq/capture.js.
import {makeKey} from '../../../seq/harmony';
import {STEPS_PER_BAR,D,rep,emptyPattern,drumPattern,noteWriter,putLine,hit,faderAt,songChords,runOf} from './compose';

export {STEPS_PER_BAR,noteMidi,parseLine} from './compose';
const KEY=makeKey('Major-6',9);// A aeolian
const put=noteWriter(KEY);

// chords: the pad's voicing, the stab voicing, the bass root (octave 2) and the arpeggio's root
const CHORDS={
 Am:{name:'Am',numeral:'i',pcs:[9,0,4],pad:[57,64,69,72],stab:[64,69,72],bass:45,arp:57,third:3},
 F:{name:'Fmaj7',numeral:'VImaj7',pcs:[5,9,0,4],pad:[53,60,64,69],stab:[65,69,72],bass:41,arp:53,third:4},
 C:{name:'C',numeral:'III',pcs:[0,4,7],pad:[55,60,64,67],stab:[64,67,72],bass:48,arp:60,third:4},
 G:{name:'G',numeral:'VII',pcs:[7,11,2],pad:[55,59,62,67],stab:[62,67,71],bass:43,arp:55,third:4},
 Dm:{name:'Dm',numeral:'iv',pcs:[2,5,9],pad:[57,62,65,69],stab:[62,65,69],bass:38,arp:62,third:3},
 Em:{name:'Em',numeral:'v',pcs:[4,7,11],pad:[55,59,64,67],stab:[64,67,71],bass:40,arp:52,third:3},
 E:{name:'E',numeral:'V',pcs:[4,8,11],pad:[56,59,64,68],stab:[64,68,71],bass:40,arp:52,third:4},
};

// --- the melodies -------------------------------------------------------------------------------------------------------------------
const VERSE_A='r:4 E4:2 A4:2 C5:4 B4:2 A4:2 | A4:6 G4:2 A4:4 C5:4 | E5:6 D5:2 C5:4 G4:4 | B4:8 r:4 D5:2 B4:2';
const VERSE_A2='r:4 E4:2 A4:2 C5:4 E5:4 | F5:6 E5:2 C5:4 A4:4 | G4:4 C5:4 E5:4 D5:4 | D5:12 r:4';
const VERSE_B='E5:3 D5:3 C5:2 r:2 C5:2 D5:2 E5:2 | F5:4 E5:4 D5:2 C5:2 A4:4 | G5:3 E5:3 C5:2 r:2 C5:2 D5:2 E5:2 | D5:6 B4:2 G4:8';
const VERSE_END='r:4 E4:2 A4:2 C5:4 B4:2 A4:2 | A4:6 G4:2 A4:4 C5:4 | E5:6 D5:2 C5:4 G4:4 | D5:4 B4:4 G4:4 B4:4';
const PRE='A4:4 D5:4 F5:8 | E5:4 D5:4 A4:8 | B4:4 E5:4 G5:8 | G5:4 E5:4 B4:8 | C5:4 F5:4 A5:8 | G5:4 F5:4 C5:8 | D5:4 G5:4 B5:8 | E5:4 G#5:4 B5:8!';
const HOOK='A5:6! G5:2 A5:4 C6:4 | C6:4 A5:4 G5:4 F5:4 | G5:6! F5:2 G5:4 B5:4 | D6:8 B5:4 G5:4 | B5:6! A5:2 G5:4 E5:4 | G5:8 B5:4 A5:4';
const CHORUS=`${HOOK} | A5:12 C6:2 B5:2 | A5:8 r:8 | ${HOOK} | A5:4 E5:4 C6:4 B5:4 | A5:12 r:4`;
const FINAL_CHORUS=`${HOOK} | A5:12 C6:2 B5:2 | A5:8 r:8 | ${HOOK} | A5:4 E5:4 C6:4 B5:4 | A5:16!`;
const INTERLUDE='A5:6! G5:2 E5:4 C5:4 | F5:6 E5:2 C5:4 A4:4 | G5:6 F5:2 E5:4 C5:4 | D5:8 B4:4 D5:4 | A5:6! G5:2 E5:4 C5:4 | F5:6 E5:2 C5:4 A4:4 | G5:6 F5:2 E5:4 G5:4 | D5:4 G5:4 B5:8';
const BRIDGE='F5:16 | E5:8 D5:8 | C5:16 | A4:8 C5:8 | E5:16 | C5:8 E5:8 | D5:8 B4:8 | G#4:8 B4:8';
const OUTRO='r:4 E4:2 A4:2 C5:4 B4:2 A4:2 | A4:6 G4:2 A4:4 C5:4 | E5:6 D5:2 C5:4 G4:4 | B4:12 r:4 | r:16 | r:16 | r:16 | r:16';

// --- the form ----------------------------------------------------------------------------------------------------------------------
// each section: its chords bar by bar and what every part plays in it
export const SECTIONS=[
 {name:'Intro',chords:['Am','Am','F','F','C','C','G','G'],pad:'swell',arp:'fade',drums:'intro'},
 {name:'Groove',chords:rep(['Am','F','C','G'],2),pad:'hold',arp:'soft',bass:'eighths',drums:'groove'},
 {name:'Verse 1',chords:rep(['Am','F','C','G'],4),pad:'hold',arp:'soft',bass:'eighths',drums:'verse',lead:[VERSE_A,VERSE_A2,VERSE_B,VERSE_END].join(' | '),leadVel:.72},
 {name:'Pre-chorus 1',chords:['Dm','Dm','Em','Em','F','F','G','E'],pad:'hold',arp:'full',bass:'drive',drums:'pre',lead:PRE,leadVel:.78},
 {name:'Chorus 1',chords:rep(['F','F','G','G','Em','Em','Am','Am'],2),pad:'hold',arp:'full',bass:'octave',stabs:true,drums:'chorus',lead:CHORUS,leadVel:.86},
 {name:'Interlude',chords:rep(['Am','F','C','G'],2),pad:'hold',arp:'full',bass:'octave',stabs:true,drums:'verse',lead:INTERLUDE,leadVel:.8},
 {name:'Verse 2',chords:rep(['Am','F','C','G'],2),pad:'hold',arp:'soft',bass:'eighths',drums:'verse',lead:[VERSE_A,VERSE_B.replace('D5:6 B4:2 G4:8','D5:4 B4:4 G4:4 B4:4')].join(' | '),leadVel:.74},
 {name:'Pre-chorus 2',chords:['Dm','Dm','Em','Em','F','F','G','E'],pad:'hold',arp:'full',bass:'drive',drums:'pre',lead:PRE,leadVel:.8},
 {name:'Chorus 2',chords:rep(['F','F','G','G','Em','Em','Am','Am'],2),pad:'hold',arp:'full',bass:'octave',stabs:true,drums:'chorus',lead:CHORUS,leadVel:.88},
 {name:'Bridge',chords:['Dm','Dm','F','F','Am','Am','G','E'],pad:'swell',arp:'half',bass:'whole',drums:'bridge',lead:BRIDGE,leadVel:.62},
 {name:'Final chorus',chords:rep(['F','F','G','G','Em','Em','Am','Am'],2),pad:'hold',arp:'full',bass:'octave',stabs:true,drums:'chorus',lead:FINAL_CHORUS,leadVel:.92},
 {name:'Outro',chords:['Am','F','C','G','Am','F','C','Am'],pad:'outro',arp:'outro',bass:'outro',drums:'outro',lead:OUTRO,leadVel:.6},
];

// --- the parts ---------------------------------------------------------------------------------------------------------------------
function drumBar(steps,base,style,bar,bars){
 const last=bar===bars-1,phraseEnd=bar%8===7,k=v=>s=>hit(steps,base+s,D.kick,v),sn=(s,v=.9)=>{hit(steps,base+s,D.snare,v);hit(steps,base+s,D.clap,v*.7);};
 const hats=(every,vel=.42)=>{for(let s=0;s<16;s+=every)hit(steps,base+s,D.hat,s%4===0?vel:s%4===2?vel*.85:vel*.6);};
 const fill=()=>{[12,13].forEach(s=>hit(steps,base+s,D.tom,.75,'ht'));[14].forEach(s=>hit(steps,base+s,D.tom,.8,'mt'));hit(steps,base+15,D.tom,.85);};
 const roll=(from,to)=>{for(let s=0;s<16;s++){const v=from+(to-from)*s/15;hit(steps,base+s,D.snare,v);}};
 switch(style){
  case 'intro':
   if(bar===bars-2){hit(steps,base+8,D.snare,.3);hit(steps,base+12,D.snare,.4);}
   if(last){for(let s=0;s<16;s+=2)hit(steps,base+s,D.snare,.3+.5*s/14);hit(steps,base+14,D.tom,.7,'mt');hit(steps,base+15,D.tom,.8);}
   break;
  case 'groove':
   [0,4,8,12].forEach(k(.95));hats(2,.38);
   if(bar===0)hit(steps,base,D.crash,.8);
   if(bar>=4){sn(4,.8);sn(12,.85);}
   if(last)fill();
   break;
  case 'verse':
   [0,8,10].forEach(k(.95));sn(4);sn(12);hats(2);
   if(bar%2===1)hit(steps,base+14,D.open,.4);
   if(bar===0)hit(steps,base,D.crash,.75);
   if(phraseEnd||last)fill();
   break;
  case 'pre':
   [0,4,8,12].forEach(k(.95));hats(1,.36);
   if(bar===0)hit(steps,base,D.crash,.75);
   if(last){[0,8].forEach(k(.9));roll(.35,.95);}
   else{sn(4);sn(12);if(bar===bars-2)[14,15].forEach(s=>hit(steps,base+s,D.snare,.55));}
   break;
  case 'chorus':
   [0,4,8,12].forEach(k(1));sn(4,.95);sn(12,.95);hats(1,.32);
   for(const s of [2,6,10,14])hit(steps,base+s,D.open,.38);
   for(let s=0;s<16;s+=2)hit(steps,base+s,D.shaker,s%4===2?.4:.25);
   if(bar%8===0)hit(steps,base,D.crash,.9);
   if(phraseEnd)fill();
   break;
  case 'bridge':
   if(bar>=4){k(.9)(0);if(bar%2===1)k(.7)(10);sn(8,.85);for(const s of [0,4,8,12])hit(steps,base+s,D.hat,.3);}
   if(last){roll(.3,.9);hit(steps,base+15,D.tom,.85);}
   break;
  case 'outro':
   if(bar<4){[0,8,10].forEach(k(.9));sn(4,.8);sn(12,.8);hats(2,.36);if(bar===0)hit(steps,base,D.crash,.85);}
   if(bar===4)hit(steps,base,D.crash,.6);
   break;
 }
}

/** The whole song as a project of the sequencers: { key, bars, stepsPerBar, meter, bpm, chords, progressions, patterns }. */
export function buildProject(){
 const {chords,progressions,bars}=songChords(SECTIONS,CHORDS,KEY),length=bars*STEPS_PER_BAR;
 const lead=emptyPattern(length,'note'),counter=emptyPattern(length,'note',{gate:.55}),rhythm=emptyPattern(length,'poly',{gate:.6}),pad=emptyPattern(length,'poly'),bass=emptyPattern(length,'note',{gate:.7});
 const perc=drumPattern(length);
 let barAt=0;
 for(const section of SECTIONS){
  const n=section.chords.length;
  section.chords.forEach((id,i)=>{
   const c=CHORDS[id],bar=barAt+i,base=bar*STEPS_PER_BAR,prev=section.chords[i-1];
   // pad: one held chord per run of the same chord
   if(id!==prev){
    const run=runOf(section.chords,i);
    const fade=section.pad==='swell'?.42+.2*i/n:section.pad==='outro'?Math.max(.3,.55-.03*i):.5;
    put(pad,base,c.pad,{len:run*STEPS_PER_BAR,vel:fade,gate:1});
   }
   // arpeggio: root, fifth, octave, tenth, twelfth, tenth, octave, fifth in sixteenths
   const arp=[0,7,12,12+c.third,19,12+c.third,12,7];
   if(section.arp){
    const every=section.arp==='half'?2:1,quiet=section.arp==='soft'?.42:section.arp==='fade'?.25+.3*i/n:section.arp==='outro'?Math.max(.18,.5-.045*i):section.arp==='half'?.36:.52;
    for(let s=0;s<16;s+=every)put(counter,base+s,c.arp+arp[(s/every)%8],{vel:quiet*(s%4===0?1:.82)});
   }
   // bass
   const lo=c.bass;
   switch(section.bass){
    case 'eighths':for(let s=0;s<16;s+=2)put(bass,base+s,lo,{len:2,vel:s%4===0?.85:.7});break;
    case 'drive':for(let s=0;s<16;s+=(i===n-1?1:2))put(bass,base+s,lo,{len:i===n-1?1:2,vel:.75+.15*(s%4===0)});break;
    case 'octave':for(let s=0;s<16;s+=2)put(bass,base+s,s%4===0?lo:lo+12,{len:2,vel:s%4===0?.9:.72});break;
    case 'whole':if(id!==prev)put(bass,base,lo,{len:runOf(section.chords,i)*STEPS_PER_BAR,vel:.75,gate:1});break;
    case 'outro':if(i<4)for(let s=0;s<16;s+=2)put(bass,base+s,lo,{len:2,vel:.8});else put(bass,base,lo,{len:16,vel:.7,gate:1});break;
   }
   // stabs: the dotted figure of the eighties, on the chord's upper voicing
   if(section.stabs)for(const [s,len] of [[0,2],[3,2],[6,2],[8,2],[11,2],[14,2]])put(rhythm,base+s,c.stab,{len,vel:s===0?.78:.62});
   drumBar(perc.steps,base,section.drums,i,n);
  });
  if(section.lead)putLine(put,lead,barAt,section.lead,section.leadVel);
  barAt+=n;
 }
 return {key:KEY,bars,stepsPerBar:STEPS_PER_BAR,meter:'4/4',bpm:SONG_BPM,chords,progressions,patterns:{lead,counter,rhythm,pad,bass,perc}};
}

export const SONG_BPM=120;
/** The song as the page loads it: the scene it starts from, the voice of every sequencer, their effects and mix, and the project. */
export const NEON_COASTLINE={
 name:'Neon Coastline',
 genre:'Synthwave',
 scene:'Outrun After Midnight',
 bpm:SONG_BPM,
 sounds:{
  lead:{synth:'calmbgm',name:'Outrun Lead'},
  counter:{synth:'calmbgm',name:'Arp Pluck'},
  rhythm:{synth:'calmbgm',name:'Supersaw Stab'},
  pad:{synth:'calmbgm',name:'Neon Saw Pad'},
  bass:{synth:'calmbgm',name:'Neon Pulse Bass'},
  perc:{synth:'tr707',name:'Room'},
 },
 // mixer strips: fader (balanced by ear on 2026-11-20) and pan
 mix:{
  lead:{vol:faderAt(-.6),pan:.5},
  counter:{vol:faderAt(1.8),pan:.38},
  rhythm:{vol:faderAt(-13.6),pan:.62},
  pad:{vol:faderAt(2.5),pan:.5},
  bass:{vol:faderAt(-2.7),pan:.5},
  perc:{vol:faderAt(-.8),pan:.5},
 },
 // each channel's space on the mixer (the role's rack: reverb and delay, the delay synced to the tempo): big halls, a dotted-eighth echo on the lead
 space:{
  lead:{'effects.reverb':.3,'effects.reverbType':2,'effects.decay':4.5,'effects.size':.8,'effects.delay':.26,'master.sync':3,'effects.feedback':.4,'effects.pingPong':1},
  counter:{'effects.reverb':.22,'effects.reverbType':2,'effects.decay':3.5,'effects.delay':.16,'master.sync':3,'effects.feedback':.3,'effects.pingPong':1},
  rhythm:{'effects.reverb':.26,'effects.reverbType':3,'effects.decay':2.8},
  pad:{'effects.reverb':.34,'effects.reverbType':2,'effects.decay':5.5,'effects.size':.9},
  bass:{'effects.reverb':0,'effects.delay':0},
  perc:{'effects.reverb':.18,'effects.reverbType':1,'effects.decay':1.2},
 },
 build:buildProject,
};
