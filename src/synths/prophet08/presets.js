// Starting sounds for Oracle 8: original patches written for this engine in the Prophet '08 / Rev2 idiom,
// not copies of Sequential's programs (those stay a local import). Each is a set of overrides on the defaults.
import {sanitize,stepKey} from './params';
import {BOOK_SOUNDS} from './book';

/** Sequencer steps for a track, as step keys. */
const steps=(t,list)=>Object.fromEntries(list.map((v,i)=>[stepKey(t,i+1),v]));

const RAW=[
 {name:'Init',category:'init',styles:['neutral'],colour:'#c9c3b4',note:'Two saws a few cents apart into a half-open 4-pole filter. The mod wheel adds LFO 1 vibrato.',values:{}},
 {name:'Brass Section',category:'brass',styles:['detuned','velocity'],colour:'#e0a526',note:'Two saws with a little slop; the filter envelope swells with velocity.',values:{
  o2Fine:9,slop:.06,cutoff:420,res:.12,fEnv:.5,fVel:.6,fAttack:.07,fDecay:.9,fSustain:.45,fRelease:.35,aAttack:.03,aDecay:1,aSustain:.85,aRelease:.35,aVel:.35,reverbMix:.18,volume:.6}},
 {name:'Sync Sweep',category:'lead',styles:['sync','bright'],colour:'#c8452b',note:'Osc 1 synced to Osc 2 while Env 3 sweeps its pitch down from an octave and a half up.',values:{
  sync:1,o1Freq:5,o2Freq:0,oscMix:0,cutoff:3200,res:.15,fEnv:.2,e3Dest:1,e3Amt:.6,e3Attack:.0029,e3Decay:.7,e3Sustain:0,e3Release:.3,
  aAttack:.004,aDecay:1,aSustain:.9,aRelease:.25,o1Glide:.05,o2Glide:.05,voices:6,reverbMix:.15,volume:.55}},
 {name:'Width Strings',category:'pads',styles:['pwm','soft'],colour:'#7fd0c8',note:'Two pulses whose widths two slow LFOs move against each other.',values:{
  o1Shape:4,o2Shape:4,o1Mod:.3,o2Mod:.35,o2Fine:-7,cutoff:2600,res:.05,fEnv:.1,fAttack:.6,fDecay:2,fSustain:.8,fRelease:1.2,aAttack:.55,aDecay:2,aSustain:.9,aRelease:1.4,
  lfo1Dest:6,lfo1Rate:.45,lfo1Amt:.35,lfo2Dest:7,lfo2Rate:.6,lfo2Amt:.35,panSpread:.7,reverbMix:.32,volume:.46}},
 {name:'Dual Saw Pad',category:'pads',styles:['shape mod','wide'],colour:'#4a62b8',note:'Rev2 shape mod on both saws: a second, phase-shifted saw that an LFO slowly turns, under a slow filter.',values:{
  o1Mod:.4,o2Mod:.55,o2Fine:-5,lfo1Dest:8,lfo1Rate:.25,lfo1Amt:.4,lfo1Shape:0,cutoff:1300,res:.2,fEnv:.3,fAttack:1.5,fDecay:3,fSustain:.5,fRelease:2,
  aAttack:.9,aDecay:2,aSustain:.9,aRelease:2.4,panSpread:.8,slop:.08,reverbMix:.35,volume:.81}},
 {name:'Sub Bass',category:'bass',styles:['sub','tight'],colour:'#2f7a6d',note:'A saw with the Rev2 sub-octave square under it, and a quick filter snap.',values:{
  o1Freq:-12,o2Freq:-12,o2Shape:4,o2Fine:3,oscMix:.35,sub:.7,cutoff:180,res:.25,fEnv:.45,fAttack:.0029,fDecay:.3,fSustain:.1,fRelease:.15,
  aAttack:.0029,aDecay:.6,aSustain:.8,aRelease:.1,fVel:.5,panSpread:0,voices:4,volume:.53}},
 {name:'Wobble Bass',category:'bass',styles:['lfo','synced'],colour:'#3f6b4f',note:'LFO 1 synced to the tempo (two cycles a step… at 1/2 step) opening a resonant 4-pole.',values:{
  o1Freq:-12,o2Freq:-12,o2Shape:4,o2Fine:-4,cutoff:160,res:.45,fEnv:.1,lfo1Dest:9,lfo1Sync:1,lfo1Div:6,lfo1Shape:0,lfo1Amt:.35,lfo1Key:1,
  aAttack:.0029,aDecay:1,aSustain:1,aRelease:.12,wheelAmt:0,panSpread:0,unison:1,uniVoices:2,uniDetune:.15,bpm:120,volume:.81}},
 {name:'Repeat Pluck',category:'motion',styles:['repeat','rhythmic'],colour:'#e86a92',note:'Env 3 repeats its delay–attack–decay on the cutoff while the key is down: a pulsing pluck.',values:{
  o2Shape:3,o2Freq:12,oscMix:.3,cutoff:260,res:.4,fEnv:.2,e3Dest:9,e3Amt:.55,e3Delay:.04,e3Attack:.0029,e3Decay:.18,e3Sustain:0,e3Release:.2,e3Repeat:1,
  aAttack:.0029,aDecay:3,aSustain:.6,aRelease:.4,panSpread:.6,reverbMix:.25,volume:.66}},
 {name:'Step Bass',category:'motion',styles:['sequencer','bass'],colour:'#5fae7a',note:'Hold one key: track 1 plays a line from it (half a semitone per step value) and track 2 opens the filter on the off-beats.',values:{
  o1Freq:-12,o2Freq:-12,o2Shape:4,o2Fine:-4,oscMix:.4,cutoff:260,res:.35,fEnv:.45,fDecay:.18,fSustain:.1,fRelease:.1,aDecay:.25,aSustain:.5,aRelease:.08,panSpread:0,
  seq:1,seq1Dest:3,seq2Dest:9,bpm:116,clockDiv:6,...steps(1,[0,0,24,0,14,0,20,24,0,0,24,0,14,20,24,28]),...steps(2,[0,6,0,12,0,6,0,18,0,6,0,12,0,9,0,24]),volume:.6}},
 {name:'Arp Glass',category:'motion',styles:['arpeggio','bright'],colour:'#a7d0e0',note:'Rev2 arpeggio up and down over two octaves: hold a chord.',values:{
  o1Shape:3,o2Shape:4,o2Freq:12,o2Mod:.3,oscMix:.3,cutoff:2200,res:.15,fEnv:.3,fDecay:.3,fSustain:0,aDecay:.5,aSustain:0,aRelease:.3,
  arp:1,arpMode:2,arpRange:2,clockDiv:6,bpm:110,panSpread:.6,reverbMix:.3,volume:.6}},
 {name:'Swing Pulse',category:'motion',styles:['sequencer','swing'],colour:'#d98b4a',note:'Sixteenths with full swing; track 1 only places the rests, track 2 accents the amplifier envelope.',values:{
  o1Shape:4,o1Mod:.4,o2Shape:1,o2Fine:8,cutoff:900,res:.25,fEnv:.35,fDecay:.15,fSustain:0,aEnv:.7,aDecay:.2,aSustain:0,aRelease:.12,
  seq:1,seq2Dest:25,clockDiv:8,bpm:96,...steps(1,[0,0,127,0,0,127,0,0,0,0,127,0,0,127,0,0]),...steps(2,[40,0,0,20,30,0,10,0,40,0,0,20,30,0,10,0]),panSpread:.3,reverbMix:.2,volume:.6}},
 {name:'Audio-Mod Bell',category:'bells',styles:['metallic','audio mod'],colour:'#9b7fd1',note:'Osc 1 alone, a triangle, modulating the cutoff at audio rate: clangorous partials that fade with the envelope.',values:{
  o1Shape:3,o1Freq:12,oscMix:0,o2Shape:0,audioMod:.45,cutoff:700,res:.2,fEnv:.35,fAttack:.0029,fDecay:1.8,fSustain:0,fRelease:1.2,
  aAttack:.0029,aDecay:3.5,aSustain:0,aRelease:1.8,aVel:.5,fVel:.5,reverbMix:.35,volume:.74}},
 {name:'Unison Lead',category:'lead',styles:['unison','glide'],colour:'#f3d38a',note:'Six stacked voices, detuned, last-note priority, gliding at a fixed time between notes.',values:{
  o2Fine:7,cutoff:1800,res:.2,fEnv:.3,fAttack:.005,fDecay:.6,fSustain:.5,fRelease:.3,aAttack:.003,aDecay:.6,aSustain:.9,aRelease:.25,
  unison:1,uniVoices:6,uniDetune:.35,keyMode:4,glideMode:3,o1Glide:.12,o2Glide:.12,panSpread:.6,reverbMix:.18,volume:.6}},
 // The wide, broad poly sounds the instrument is known for: detuned oscillators with some slop, each voice panned across the
 // stereo field (Pan spread), the chorus thickening them, and slow filter and amp envelopes.
 {name:'Wide Saw Pad',category:'pads',styles:['wide','detuned'],colour:'#5b7fd6',note:'Two saws a dozen cents apart with plenty of slop, every voice panned wide, chorus on top, a slow filter rise.',values:{
  o2Fine:12,slop:.18,o1Mod:.2,o2Mod:.3,cutoff:1700,res:.12,fEnv:.3,fAttack:1.2,fDecay:3,fSustain:.6,fRelease:2.2,aAttack:.7,aDecay:2,aSustain:.9,aRelease:2.4,
  panSpread:1,chorusMix:.45,chorusRate:.35,chorusDepth:.6,reverbMix:.3,volume:0.66}},
 {name:'Analog Strings',category:'pads',styles:['ensemble','wide'],colour:'#8fb6e8',note:'Saws through an open filter with a quick bow, a light vibrato and a fast, deep chorus: a string machine section.',values:{
  o2Fine:-9,slop:.1,cutoff:3600,res:0,fEnv:.12,fAttack:.3,fDecay:1.5,fSustain:.8,fRelease:1.2,aAttack:.35,aDecay:1.5,aSustain:.95,aRelease:1.3,
  lfo1Dest:3,lfo1Rate:5.2,lfo1Amt:.06,wheelAmt:.1,panSpread:.9,chorusMix:.6,chorusRate:1.3,chorusDepth:.75,reverbMix:.32,volume:.5}},
 {name:'Sweep Pad',category:'pads',styles:['sweep','resonant'],colour:'#6b5bb8',note:'A resonant 4-pole that the filter envelope opens over three seconds and settles halfway, with a slow LFO breathing in the cutoff.',values:{
  o2Fine:8,slop:.12,cutoff:240,res:.38,fEnv:.7,fAttack:3,fDecay:5,fSustain:.4,fRelease:3,aAttack:1.2,aDecay:3,aSustain:.9,aRelease:3,
  lfo3Dest:9,lfo3Rate:.12,lfo3Amt:.18,panSpread:1,chorusMix:.4,chorusRate:.25,chorusDepth:.6,reverbMix:.4,volume:0.78}},
 {name:'Hollow Pulse Pad',category:'pads',styles:['pwm','wide'],colour:'#4fa9b8',note:'Two pulses whose width one slow LFO sweeps, detuned and spread across the stereo field: hollow and moving.',values:{
  o1Shape:4,o2Shape:4,o1Mod:.25,o2Mod:.3,o2Fine:9,slop:.1,lfo1Dest:8,lfo1Rate:.3,lfo1Amt:.45,cutoff:1500,res:.1,fEnv:.2,fAttack:.8,fDecay:2,fSustain:.7,fRelease:1.8,
  aAttack:.6,aDecay:2,aSustain:.9,aRelease:2,panSpread:.95,chorusMix:.5,chorusRate:.5,chorusDepth:.55,reverbMix:.3,volume:0.49}},
 {name:'Drift Pad',category:'pads',styles:['vintage','drift'],colour:'#9aa0c8',note:'Heavy slop and a slow random LFO on Osc 2 let the voices wander apart like an old, warm instrument.',values:{
  o2Fine:16,slop:.35,lfo2Dest:2,lfo2Shape:4,lfo2Rate:.2,lfo2Amt:.08,cutoff:1300,res:.15,fEnv:.25,fAttack:2,fDecay:4,fSustain:.7,fRelease:3,
  aAttack:1.4,aDecay:3,aSustain:.9,aRelease:3.5,panSpread:1,chorusMix:.35,chorusRate:.2,chorusDepth:.7,reverbMix:.42,volume:0.71}},
 {name:'Big Poly Brass',category:'brass',styles:['wide','swell'],colour:'#e8b43a',note:'Detuned saws with slop, the filter envelope swelling in over a tenth of a second, every voice panned and chorused: a whole section.',values:{
  o2Fine:11,slop:.14,cutoff:360,res:.1,fEnv:.62,fVel:.5,fAttack:.12,fDecay:1.2,fSustain:.5,fRelease:.4,aAttack:.05,aDecay:1,aSustain:.9,aRelease:.45,aVel:.3,
  panSpread:.85,chorusMix:.35,chorusRate:.45,chorusDepth:.5,reverbMix:.22,volume:.58}},
 {name:'Fat Stab',category:'keys',styles:['stab','wide'],colour:'#d9663a',note:'Wide detuned saws with a snappy filter: short, broad chords that sit on the beat.',values:{
  o2Fine:14,slop:.12,cutoff:560,res:.15,fEnv:.55,fVel:.5,fAttack:.0029,fDecay:.35,fSustain:.12,fRelease:.25,aAttack:.0029,aDecay:.55,aSustain:0,aRelease:.3,
  panSpread:.9,chorusMix:.4,chorusRate:.5,chorusDepth:.5,reverbMix:.2,volume:0.9}},
 {name:'Bright Poly Chords',category:'keys',styles:['bright','wide'],colour:'#f0d070',note:'Open saws, a little filter bite on the attack, chorus and full pan spread: big, bright chords.',values:{
  o2Fine:10,slop:.1,cutoff:4800,res:.08,fEnv:.2,fAttack:.0029,fDecay:.8,fSustain:.7,fRelease:.6,aAttack:.008,aDecay:1.5,aSustain:.85,aRelease:.7,
  panSpread:1,chorusMix:.45,chorusRate:.6,chorusDepth:.5,reverbMix:.25,volume:0.61}},
 {name:'Warm Poly Keys',category:'keys',styles:['soft','velocity'],colour:'#c98a5a',note:'Saw and triangle, the filter following velocity, decaying like a struck key; chorus and spread keep it broad.',values:{
  o1Shape:2,o2Shape:3,o2Fine:7,slop:.08,cutoff:1100,res:.1,fEnv:.35,fVel:.6,fAttack:.0029,fDecay:1.6,fSustain:.25,fRelease:.6,aAttack:.004,aDecay:2.4,aSustain:.3,aRelease:.7,aVel:.45,
  panSpread:.7,chorusMix:.35,chorusRate:.5,chorusDepth:.5,reverbMix:.25,volume:0.79}},
 {name:'Glass Poly',category:'keys',styles:['bright','airy'],colour:'#a8d8e8',note:'A saw with a triangle an octave up, decaying to a soft sustain, chorused and spread: shimmering chords.',values:{
  o2Shape:3,o2Freq:12,oscMix:.45,o2Fine:4,slop:.06,cutoff:3800,res:.12,fEnv:.25,fDecay:1.4,fSustain:.3,fRelease:1.2,aAttack:.004,aDecay:2.5,aSustain:.4,aRelease:1.5,
  panSpread:.9,chorusMix:.5,chorusRate:.4,chorusDepth:.6,reverbMix:.35,volume:.6}},
 {name:'Stack Lead',category:'lead',styles:['unison','wide'],colour:'#f5b06a',note:'Eight unison voices detuned wide and spread across the stereo field: a huge single line.',values:{
  o2Fine:6,cutoff:2400,res:.18,fEnv:.3,fAttack:.005,fDecay:.7,fSustain:.6,fRelease:.3,aAttack:.004,aDecay:.6,aSustain:.9,aRelease:.3,
  unison:1,uniVoices:8,uniDetune:.5,keyMode:4,o1Glide:.06,o2Glide:.06,panSpread:1,chorusMix:.3,chorusRate:.4,chorusDepth:.4,reverbMix:.2,volume:0.55}},
 {name:'Noise Drone',category:'fx',styles:['drone','noise'],colour:'#a7c4d9',note:'The VCA held open, so released notes keep sounding: resonant noise swept by two slow LFOs. Panic stops it.',values:{
  o1Shape:0,o2Shape:0,noise:.8,cutoff:500,res:.7,vcaLevel:.35,aEnv:.4,lfo1Dest:9,lfo1Rate:.08,lfo1Amt:.25,lfo2Dest:13,lfo2Rate:.11,lfo2Amt:.6,lfo2Shape:4,
  aAttack:1.5,aRelease:3,panSpread:.8,reverbMix:.45,volume:.94}},
];

/** This synth's sound categories, in picker order (each sound names one). */
export const CATEGORIES=[
 {id:'brass',label:'Brass',blurb:'Swelling saws'},
 {id:'lead',label:'Leads',blurb:'Sync, unison and glide'},
 {id:'pads',label:'Pads & strings',blurb:'Wide, detuned and slow'},
 {id:'bass',label:'Bass',blurb:'Sub, pluck, acid and wobble'},
 {id:'keys',label:'Keys & chords',blurb:'Stabs, poly keys and big chords'},
 {id:'bells',label:'Bells & mallets',blurb:'Glass, chimes, vibes and audio-rate metal'},
 {id:'motion',label:'Motion',blurb:'Sequences, arpeggios and repeating envelopes'},
 {id:'fx',label:'Effects & drones',blurb:'Wind, risers, zaps and drones'},
 {id:'init',label:'Init',blurb:'Neutral starting points'},
];

export const PRESETS=[...RAW,...BOOK_SOUNDS].map(p=>({...p,values:sanitize(p.values)}));
