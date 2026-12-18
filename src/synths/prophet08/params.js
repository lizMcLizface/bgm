// Oracle 8 (Prophet '08 / Rev2-style) parameter table, one layer. Ids must match
// synth-engine/classics/src/prophet08.rs; the shared space effects (ids from 200) come from
// ../params. Append-only: saved patches use keys. Row format: see defineParams.
// Times and rates are in seconds and Hz on the Oracle 5's Prophet-5 laws (docs/PROPHET08_RESEARCH.md §4):
// a log fader between the law's ends is the original knob.
import {defineParams,SPACE_DRY} from '../params';
import {shapeRows} from '../ui/envShape';

const ON=['Off','On'];
export const SHAPES=['Off','Saw','Saw+Tri','Tri','Pulse'];
export const LFO_SHAPES=['Tri','Rev saw','Saw','Square','Random'];
export const DIVISIONS=['32 steps','16 steps','8 steps','6 steps','4 steps','3 steps','2 steps','1.5 steps','1 step','2/3 step','1/2 step','1/3 step','1/4 step','1/6 step','1/8 step','1/16 step'];
export const GLIDE_MODES=['Fixed rate','Rate legato','Fixed time','Time legato'];
export const KEY_MODES=['Low','Low retrig','High','High retrig','Last','Last retrig'];

// Modulation destinations: 0–43 numbered as the '08 numbers them, then the Rev2's (FX ones wait for the effects).
export const DESTINATIONS=['Off','Osc 1 freq','Osc 2 freq','Osc 1+2 freq','Osc mix','Noise level','Osc 1 shape','Osc 2 shape','Osc 1+2 shape',
 'Cutoff','Resonance','Audio mod','VCA level','Pan',
 'LFO 1 freq','LFO 2 freq','LFO 3 freq','LFO 4 freq','All LFO freq','LFO 1 amount','LFO 2 amount','LFO 3 amount','LFO 4 amount','All LFO amount',
 'Filter env amount','Amp env amount','Env 3 amount','All env amount','Filter env attack','Amp env attack','Env 3 attack','All attacks',
 'Filter env decay','Amp env decay','Env 3 decay','All decays','Filter env release','Amp env release','Env 3 release','All releases',
 'Mod 1 amount','Mod 2 amount','Mod 3 amount','Mod 4 amount',
 'Mod 5 amount','Mod 6 amount','Mod 7 amount','Mod 8 amount','Sub osc','Osc slop','FX mix','FX param 1','FX param 2'];
/** The last destination offered: Osc slop (the effect destinations after it wait for the effects). */
export const LAST_DESTINATION=49;
export const DESTINATION_GROUPS=[['Oscillators',[1,2,3,4,5,6,7,8,48,49]],['Filter · amp',[9,10,11,12,13]],['LFOs',[14,15,16,17,18,19,20,21,22,23]],
 ['Envelopes',[24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39]],['Mod slots',[40,41,42,43,44,45,46,47]]];
/** The destination a panel control stands for, for learn (sequencer tracks): a control with none (volume, chorus, voices…) cannot be learned. */
export const DEST_OF_KEY={o1Freq:1,o1Fine:1,o2Freq:2,o2Fine:2,oscMix:4,noise:5,o1Mod:6,o2Mod:7,cutoff:9,res:10,audioMod:11,vcaLevel:12,panSpread:13,
 fEnv:24,aEnv:25,e3Amt:26,fAttack:28,aAttack:29,e3Attack:30,fDecay:32,aDecay:33,e3Decay:34,fRelease:36,aRelease:37,e3Release:38,sub:48,slop:49,
 ...Object.fromEntries([1,2,3,4].flatMap(n=>[[`lfo${n}Rate`,13+n],[`lfo${n}Div`,13+n],[`lfo${n}Amt`,18+n]])),
 ...Object.fromEntries([1,2,3,4,5,6,7,8].map(n=>[`mod${n}Amt`,39+n]))};
export const SOURCES=['Off','Seq 1','Seq 2','Seq 3','Seq 4','LFO 1','LFO 2','LFO 3','LFO 4','Filter env','Amp env','Env 3','Pitch bend','Mod wheel',
 'Pressure','Breath','Foot','Expression','Velocity','Note number','Noise','DC','Audio out'];
/** The last source offered. */
export const LAST_SOURCE=22;
// Clock divisions in the '08's order; arpeggiator modes (Random is the Rev2's); sequencer trigger modes.
export const CLOCK_DIVS=['1/2','1/4','1/8','1/8 half swing','1/8 swing','1/8 triplet','1/16','1/16 half swing','1/16 swing','1/16 triplet','1/32','1/32 triplet','1/64 triplet'];
export const ARP_MODES=['Up','Down','Up-down','Assign','Random'];
export const SEQ_TRIGGERS=['Normal','No reset','No gate','No gate, no reset','Key step'];
/** Step values past 125: Reset (back to step 1) and, on track 1 only, Rest (no gate). */
export const STEP_RESET=126,STEP_REST=127;
/** The key of a sequencer step (track and step from 1); ids 512–575 sit above the shared effects. */
export const stepKey=(t,s)=>`step${t}_${s}`;
export const CONTROLLERS=[['wheel','Mod wheel'],['press','Pressure'],['breath','Breath'],['vel','Velocity'],['foot','Foot']];

const delays=(p,id,label)=>[
 [p+'Delay',id,'Delay',0,30,0,'s','sq'],
 [p+'Attack',id+1,'A',.0029,29.3,.0029,'s','log'],
 [p+'Decay',id+2,'D',.01,100,.6,'s','log'],
 [p+'Sustain',id+3,'S',0,1,.3,'%','lin'],
 [p+'Release',id+4,'R',.01,100,.4,'s','log'],
];
const lfo=n=>{
 const id=52+7*(n-1),p='lfo'+n;
 return [
  [p+'Rate',id,'Rate',.03,500,[5,.4,.15,7][n-1],'Hz','log'],
  [p+'Sync',id+1,'Sync',0,1,0,'','step',ON],
  [p+'Div',id+2,'Division',0,15,8,'','step',DIVISIONS],
  [p+'Shape',id+3,'Shape',0,4,0,'','step',LFO_SHAPES],
  [p+'Amt',id+4,'Amount',0,1,0,'%','sq'],
  [p+'Dest',id+5,'Destination',0,52,n===1?3:0,'','step',DESTINATIONS],
  [p+'Key',id+6,'Key sync',0,1,0,'','step',ON],
 ];
};
const slot=n=>{
 const id=80+3*(n-1),p='mod'+n;
 return [[p+'Src',id,'Source',0,22,0,'','step',SOURCES],[p+'Amt',id+1,'Amount',-1,1,0,'%','lin'],[p+'Dest',id+2,'Destination',0,52,0,'','step',DESTINATIONS]];
};

export const {PARAMS,BY_KEY,defaultValues,clampValue,sanitize,toPairs}=defineParams([
 // oscillators (freq in semitones from the played key; the '08's C3 is 0)
 ['o1Freq',1,'Freq',-36,84,0,'st','step'],
 ['o1Fine',2,'Fine',-50,50,0,'ct','lin'],
 ['o1Shape',3,'Shape',0,4,1,'','step',SHAPES],
 ['o1Mod',4,'Shape mod',0,1,0,'%','lin'],
 ['o1Glide',5,'Glide',0,5,0,'s','sq'],
 ['o1Key',6,'Key',0,1,1,'','step',ON],
 ['o2Freq',7,'Freq',-36,84,0,'st','step'],
 ['o2Fine',8,'Fine',-50,50,6,'ct','lin'],
 ['o2Shape',9,'Shape',0,4,1,'','step',SHAPES],
 ['o2Mod',10,'Shape mod',0,1,0,'%','lin'],
 ['o2Glide',11,'Glide',0,5,0,'s','sq'],
 ['o2Key',12,'Key',0,1,1,'','step',ON],
 ['sync',13,'Sync 2→1',0,1,0,'','step',ON],
 ['sub',14,'Sub',0,1,0,'%','lin'],
 ['oscMix',15,'Mix',0,1,.5,'%','lin'],
 ['noise',16,'Noise',0,1,0,'%','lin'],
 ['slop',17,'Slop',0,1,.02,'%','sq'],
 ['glideMode',18,'Glide mode',0,3,0,'','step',GLIDE_MODES],
 ['oscReset',19,'Reset',0,1,0,'','step',ON],
 ['bendRange',20,'Bend',0,12,2,'n','step'],
 // low-pass filter (key amount: 50% steps it a semitone per note, as 64 does on the original)
 ['cutoff',21,'Cutoff',10,25000,2400,'Hz','log'],
 ['res',22,'Res',0,1,.1,'%','lin'],
 ['poles',23,'Poles',0,1,1,'','step',['2','4']],
 ['fEnv',24,'Env amt',-1,1,.35,'%','lin'],
 ['fVel',25,'Velocity',0,1,.4,'%','lin'],
 ['fKey',26,'Key amt',0,1,.5,'%','lin'],
 ['audioMod',27,'Audio mod',0,1,0,'%','sq'],
 ...delays('f',28),
 // amplifier
 ['vcaLevel',33,'VCA level',0,1,0,'%','lin'],
 ['aEnv',34,'Env amt',0,1,1,'%','lin'],
 ['aVel',35,'Velocity',0,1,.4,'%','lin'],
 ['panSpread',36,'Pan spread',0,1,.3,'%','lin'],
 ['volume',37,'Volume',0,1,.6,'%','lin'],
 ...delays('a',38).map(r=>r[0]==='aDecay'?[...r.slice(0,5),.8,...r.slice(6)]:r[0]==='aSustain'?[...r.slice(0,5),.9,...r.slice(6)]:r[0]==='aRelease'?[...r.slice(0,5),.35,...r.slice(6)]:r),
 // envelope 3
 ['e3Dest',43,'Destination',0,52,0,'','step',DESTINATIONS],
 ['e3Amt',44,'Amount',-1,1,0,'%','lin'],
 ['e3Vel',45,'Velocity',0,1,0,'%','lin'],
 ...delays('e3',46).map(r=>r[0]==='e3Sustain'?[...r.slice(0,5),0,...r.slice(6)]:r),
 ['e3Repeat',51,'Repeat',0,1,0,'','step',ON],
 ...lfo(1),...lfo(2),...lfo(3),...lfo(4),
 ...[1,2,3,4,5,6,7,8].flatMap(slot),
 // controller routes: amount and destination (the mod wheel brings in LFO 1)
 ...CONTROLLERS.flatMap(([p,label],i)=>[[p+'Amt',104+2*i,label,-1,1,p==='wheel'?.1:0,'%','lin'],[p+'Dest',105+2*i,'Destination',0,52,p==='wheel'?19:0,'','step',DESTINATIONS]]),
 // keys
 ['unison',114,'Unison',0,1,0,'','step',ON],
 ['uniVoices',115,'Voices',1,16,4,'n','step'],
 ['uniDetune',116,'Detune',0,1,.25,'%','lin'],
 ['keyMode',117,'Key mode',0,5,4,'','step',KEY_MODES],
 ['voices',118,'Voices',1,16,8,'n','step'],
 ['oversample',119,'2× rate',0,2,1,'','step',['Off','Auto','On']],
 ['bpm',120,'BPM',30,250,120,'n','step'],
 // clock, arpeggiator and gated sequencer (phase 2)
 ['clockDiv',121,'Clock',0,12,6,'','step',CLOCK_DIVS],
 ['arp',122,'Arp',0,1,0,'','step',ON],
 ['arpMode',123,'Mode',0,4,0,'','step',ARP_MODES],
 ['arpRange',124,'Octaves',1,3,1,'n','step'],
 ['arpRepeats',125,'Repeats',1,3,1,'n','step'],
 ['arpLatch',126,'Latch',0,1,0,'','step',ON],
 ['seq',127,'Sequencer',0,1,0,'','step',ON],
 ['seqTrigger',128,'Trigger',0,4,0,'','step',SEQ_TRIGGERS],
 ...[1,2,3,4].map(t=>[`seq${t}Dest`,128+t,'Destination',0,52,0,'','step',DESTINATIONS]),
 ...[1,2,3,4].map(t=>[`seq${t}Slew`,132+t,'Slew',0,1,0,'%','lin']),
 ...[1,2,3,4].flatMap(t=>Array.from({length:16},(_,s)=>[stepKey(t,s+1),512+16*(t-1)+s,`Track ${t} step ${s+1}`,0,127,0,'n','step'])),
 ...shapeRows('amp'),
 ...shapeRows('filter'),
 ...SPACE_DRY,
]);

// The reverb is the rack's Reverb (effects/params.js moves it): the engine's own stays at nothing.
const REVERB_MIX=BY_KEY.reverbMix.id;
export const toEnginePairs=values=>toPairs(values).map(([id,v])=>id===REVERB_MIX?[id,0]:[id,v]);
