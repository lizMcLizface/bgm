// @vitest-environment node
import fs from 'node:fs';
import {createOfflineSynth,MODELS,rms,peak,pitchHz} from './offline';
import {PARAMS,BY_KEY,toPairs,sanitize,DESTINATIONS,SOURCES,stepKey} from '../prophet08/params';
import {PRESETS} from '../prophet08/presets';

const module=new WebAssembly.Module(fs.readFileSync('public/synths/classics.wasm'));
const synth=(values={},sampleRate=48000)=>createOfflineSynth(module,{sampleRate,model:MODELS.prophet08,params:toPairs(sanitize(values))});
// Osc 1 alone through an open, untracked filter: steady, centred, no drift
const CLEAN={o2Shape:0,o2Fine:0,oscMix:0,cutoff:25000,res:0,fEnv:0,fKey:0,aAttack:.0029,aSustain:1,aRelease:.01,slop:0,aVel:0,fVel:0,panSpread:0,reverbMix:0,chorusMix:0,wheelAmt:0};
const SINE={...CLEAN,o1Shape:3,cutoff:500};
const cents=(hz,ref)=>Math.abs(1200*Math.log2(hz/ref));
const hold=(values,note=69,s=.4,sr=48000)=>{const v=synth(values,sr);v.k.syn_note_on(1,note,1);v.seconds(.2);return v.seconds(s)[0];};
// RMS in consecutive windows
const envelope=(x,win=240)=>{const out=[];for(let i=0;i+win<=x.length;i+=win)out.push(rms(x.subarray(i,i+win)));return out;};
const db=x=>20*Math.log10(x);
// cycles of a square-wave level modulation: rising crossings of the mean of the windowed level
const cycles=env=>{const m=env.reduce((a,b)=>a+b,0)/env.length;let n=0;for(let i=1;i<env.length;i++)if(env[i-1]<m&&env[i]>=m)n++;return n;};

test('the table fits the kernel ABI with unique ids and in-range defaults',()=>{
 const k=synth().k;expect(k.syn_param_count()).toBe(137);
 const ids=PARAMS.map(p=>p.id);expect(new Set(ids).size).toBe(ids.length);
 for(const p of PARAMS){expect(p.id<137||(p.id>=180&&p.id<196)||(p.id>=200&&p.id<216)||(p.id>=512&&p.id<576)).toBe(true);expect(p.default).toBeGreaterThanOrEqual(p.min);expect(p.default).toBeLessThanOrEqual(p.max);}
 expect(DESTINATIONS).toHaveLength(53);expect(DESTINATIONS[43]).toBe('Mod 4 amount');expect(SOURCES).toHaveLength(23);expect(SOURCES[20]).toBe('Noise');
 expect(BY_KEY.lfo1Dest.options).toBe(DESTINATIONS);
});

test('every sound plays: finite, within full scale and audible',()=>{
 for(const p of PRESETS){
  const v=synth(p.values);for(const [i,n] of [48,55,60,64].entries())v.k.syn_note_on(i+1,n,.8);
  const [l]=v.seconds(1.2);
  expect(l.every(Number.isFinite),p.name).toBe(true);expect(peak(l),p.name).toBeLessThanOrEqual(1);expect(rms(l),p.name).toBeGreaterThan(1e-3);
 }
});

test('oscillators are in tune at every sample rate; fine, freq and key tracking behave',()=>{
 for(const sr of [44100,48000,96000])expect(cents(pitchHz(hold(SINE,69,.4,sr),sr),440)).toBeLessThan(1);
 expect(cents(pitchHz(hold({...SINE,o1Freq:-12}),48000),220)).toBeLessThan(1);
 expect(cents(pitchHz(hold({...SINE,o1Fine:50}),48000),440*2**(50/1200))).toBeLessThan(1.5);
 const two={...SINE,o1Shape:0,o2Shape:3,oscMix:1};
 expect(cents(pitchHz(hold(two),48000),440)).toBeLessThan(1);
 // key tracking off: the oscillator stays at middle C whatever the key
 expect(cents(pitchHz(hold({...two,o2Key:0},81),48000),261.63)).toBeLessThan(2);
});

test('amplifier attack and release follow the Prophet-5 law: the stage times are the times',()=>{
 const v=synth({...CLEAN,o1Shape:1,cutoff:25000,aAttack:1,aRelease:1});v.k.syn_note_on(1,57,1);
 const on=envelope(v.seconds(1.6)[0]),top=Math.max(...on);
 const reached=on.findIndex(x=>x>=.97*top)*240/48000;
 expect(reached).toBeGreaterThan(.85);expect(reached).toBeLessThan(1.15);
 v.k.syn_note_off(1);const off=envelope(v.seconds(1.2)[0]);
 // decay and release fall about 43 dB in their time
 const at1=off[Math.round(1*48000/240)];expect(db(at1/top)).toBeGreaterThan(-48);expect(db(at1/top)).toBeLessThan(-38);
});

test('the amplifier delay holds the note back',()=>{
 const v=synth({...CLEAN,o1Shape:1,aDelay:.25});v.k.syn_note_on(1,57,1);
 const [l]=v.seconds(.5);
 expect(rms(l.subarray(0,48000*.2))).toBeLessThan(1e-4);expect(rms(l.subarray(48000*.3))).toBeGreaterThan(.02);
});

test('LFOs: a free rate in Hz, and synced rates as divisions of the tempo',()=>{
 const pulse={...CLEAN,o1Shape:1,vcaLevel:.5,aEnv:0,lfo1Dest:12,lfo1Amt:.5,lfo1Shape:3};
 const count=values=>{const v=synth(values);v.k.syn_note_on(1,81,1);v.seconds(.1);return cycles(envelope(v.seconds(2)[0],480));};
 expect(Math.abs(count({...pulse,lfo1Rate:4})-8)).toBeLessThanOrEqual(1);
 expect(Math.abs(count({...pulse,lfo1Rate:9})-18)).toBeLessThanOrEqual(1);
 // one cycle per step: a sixteenth note at 120 BPM is 8 Hz; four steps per cycle at 150 BPM is 2.5 Hz
 expect(Math.abs(count({...pulse,lfo1Sync:1,lfo1Div:8,bpm:120})-16)).toBeLessThanOrEqual(1);
 expect(Math.abs(count({...pulse,lfo1Sync:1,lfo1Div:4,bpm:150})-5)).toBeLessThanOrEqual(1);
});

test('Env 3 repeat loops delay-attack-decay while the key is held',()=>{
 const base={...CLEAN,o1Shape:1,aEnv:0,e3Dest:12,e3Amt:1,e3Attack:.0029,e3Decay:.08,e3Sustain:0,e3Delay:.1};
 const peaks=values=>{const v=synth(values);v.k.syn_note_on(1,57,1);return cycles(envelope(v.seconds(2)[0],240));};
 expect(peaks(base)).toBeLessThanOrEqual(1);
 expect(peaks({...base,e3Repeat:1})).toBeGreaterThanOrEqual(6);
});

test('the mod bus: a slot moves its destination, and one route can scale another',()=>{
 // velocity → VCA level through slot 1, with the amplifier envelope off: the note sounds only through the slot
 const level=values=>{const v=synth({...CLEAN,o1Shape:1,aEnv:0,...values});v.k.syn_note_on(1,57,1);v.seconds(.2);return rms(v.seconds(.3)[0]);};
 expect(level({})).toBeLessThan(1e-4);
 expect(level({mod1Src:18,mod1Amt:1,mod1Dest:12})).toBeGreaterThan(.05);
 // slot 2 (DC) turns slot 1's amount to nothing
 expect(level({mod1Src:18,mod1Amt:.5,mod1Dest:12,mod2Src:21,mod2Amt:-.5,mod2Dest:40})).toBeLessThan(1e-3);
});

test('the full set is always there: the sub, eight slots, the DC source and sixteen voices',()=>{
 const level=values=>rms(hold({...CLEAN,...values}));
 expect(level({o1Shape:0,sub:1})).toBeGreaterThan(.02);
 expect(level({o1Shape:1,aEnv:0,mod5Src:18,mod5Amt:1,mod5Dest:12})).toBeGreaterThan(.02);
 expect(level({o1Shape:1,aEnv:0,mod1Src:21,mod1Amt:1,mod1Dest:12})).toBeGreaterThan(.02);
 const v=synth({...CLEAN,o1Shape:1,voices:16});for(let i=0;i<12;i++)v.k.syn_note_on(i+1,48+i,.8);v.seconds(.1);expect(v.k.syn_stat(0)).toBe(12);
});

test('unison stacks the chosen number of voices; fixed-time glide reaches the note in its time',()=>{
 const v=synth({...CLEAN,o1Shape:1,unison:1,uniVoices:5});v.k.syn_note_on(1,57,1);v.seconds(.1);expect(v.k.syn_stat(0)).toBe(5);
 const g=synth({...SINE,voices:1,glideMode:2,o1Glide:.4});g.k.syn_note_on(1,57,1);g.seconds(.3);g.k.syn_note_off(1);g.k.syn_note_on(2,69,1);
 const mid=pitchHz(g.seconds(.15)[0].subarray(2400),48000);g.seconds(.3);
 expect(mid).toBeGreaterThan(240);expect(mid).toBeLessThan(400);
 expect(cents(pitchHz(g.seconds(.3)[0],48000),440)).toBeLessThan(2);
});

test('Audio Mod runs the voice at twice the rate and stays clean and finite',()=>{
 const x=hold({...CLEAN,o1Shape:3,audioMod:.6,cutoff:800,res:.2},69,.5);
 expect(x.every(Number.isFinite)).toBe(true);expect(peak(x)).toBeLessThanOrEqual(1);expect(rms(x)).toBeGreaterThan(.01);
});

// Phase 2: clock, gated sequencer, arpeggiator.
const steps=(t,list)=>Object.fromEntries(list.map((v,i)=>[stepKey(t,i+1),v]));
// a near-sine that stops at once when its gate shuts: pitch and gates read cleanly
const GATED={...SINE,aRelease:.01,aDecay:.01,aSustain:1};
/** Pitch in the sounding first half of each step, from `from` seconds. */
const stepPitches=(x,stepS,n,from=0)=>Array.from({length:n},(_,i)=>{const a=Math.round((from+i*stepS+.2*stepS)*48000),b=Math.round((from+i*stepS+.45*stepS)*48000);return pitchHz(x.subarray(a,b),48000);});
/** Start times (s) of the sound coming on, from a windowed level. */
const onsets=(x,win=96)=>{const e=envelope(x,win),top=Math.max(...e),out=[];for(let i=0;i<e.length;i++)if((e[i-1]??0)<.2*top&&e[i]>=.2*top)out.push(i*win/48000);return out;};

test('the sequencer plays a line from the held key, half a semitone per step value, and Reset shortens it',()=>{
 // 60 BPM in eighths: half-second steps
 const v=synth({...GATED,seq:1,seq1Dest:3,bpm:60,clockDiv:2,...steps(1,[0,24,14,126])});v.k.syn_note_on(1,57,1);
 const notes=stepPitches(v.seconds(3)[0],.5,6).map(hz=>Math.round(12*Math.log2(hz/220)));
 expect(notes).toEqual([0,12,7,0,12,7]);
});

test('each step opens the gate for half the step; Rest on track 1 keeps it shut; No gate leaves the key in charge',()=>{
 const gates=values=>{const v=synth({...GATED,seq:1,bpm:60,clockDiv:2,...values});v.k.syn_note_on(1,57,1);return onsets(v.seconds(2.4)[0]);};
 const on=gates({});expect(on).toHaveLength(5);
 for(let i=1;i<on.length;i++)expect(Math.abs(on[i]-on[i-1]-.5)).toBeLessThan(.01);
 // the second half of each step is silent
 const v=synth({...GATED,seq:1,bpm:60,clockDiv:2});v.k.syn_note_on(1,57,1);const [x]=v.seconds(1);
 expect(rms(x.subarray(48000*.3,48000*.45))).toBeLessThan(1e-3);expect(rms(x.subarray(48000*.55,48000*.7))).toBeGreaterThan(.02);
 expect(gates(steps(1,[0,127,0,127]))).toHaveLength(3);
 expect(gates({seqTrigger:2})).toHaveLength(1);
});

test('clock divisions and swing: sixteenths at 120 BPM are 8 a second; full swing makes pairs of 2:1',()=>{
 const on=values=>{const v=synth({...GATED,seq:1,bpm:120,...values});v.k.syn_note_on(1,81,1);return onsets(v.seconds(1.02)[0],96);};
 expect(on({clockDiv:6})).toHaveLength(9);
 expect(on({clockDiv:2})).toHaveLength(5);
 const sw=on({clockDiv:8}),gaps=sw.slice(1).map((t,i)=>t-sw[i]);
 expect(Math.abs(gaps[0]-1/6)).toBeLessThan(.006);expect(Math.abs(gaps[1]-1/12)).toBeLessThan(.006);
 // a synced LFO counts in the same steps: one cycle a step in eighths at 120 BPM is 4 Hz
 const pulse={...CLEAN,o1Shape:1,vcaLevel:.5,aEnv:0,lfo1Dest:12,lfo1Amt:.5,lfo1Shape:3,lfo1Sync:1,lfo1Div:8,bpm:120,clockDiv:2};
 const v=synth(pulse);v.k.syn_note_on(1,81,1);v.seconds(.1);expect(Math.abs(cycles(envelope(v.seconds(2)[0],480))-8)).toBeLessThanOrEqual(1);
});

test('the arpeggiator plays the held keys up, down, up-down or in the order played, at the clock',()=>{
 const arp=(values,keys=[57,61,64],n=6)=>{const v=synth({...GATED,arp:1,bpm:60,clockDiv:2,...values});keys.forEach((k,i)=>v.k.syn_note_on(i+1,k,1));return stepPitches(v.seconds(.5*n+.1)[0],.5,n).map(hz=>Math.round(12*Math.log2(hz/220)));};
 expect(arp({arpMode:0})).toEqual([0,4,7,0,4,7]);
 expect(arp({arpMode:1})).toEqual([7,4,0,7,4,0]);
 expect(arp({arpMode:2})).toEqual([0,4,7,4,0,4]);
 expect(arp({arpMode:3},[64,57,61])).toEqual([7,0,4,7,0,4]);
 // two octaves, and each note twice
 expect(arp({arpMode:0,arpRange:2},[57,61,64],6)).toEqual([0,4,7,12,16,19]);
 expect(arp({arpMode:0,arpRepeats:2},[57,64],6)).toEqual([0,0,7,7,0,0]);
});

test('latch keeps the arpeggio going after the keys are let go; without it the arpeggio stops',()=>{
 const after=latch=>{const v=synth({...GATED,arp:1,arpLatch:latch,bpm:60,clockDiv:2});v.k.syn_note_on(1,57,1);v.k.syn_note_on(2,64,1);v.seconds(.6);v.k.syn_note_off(1);v.k.syn_note_off(2);v.seconds(.5);return rms(v.seconds(1)[0]);};
 expect(after(1)).toBeGreaterThan(.02);expect(after(0)).toBeLessThan(1e-4);
});

test('the engine reports the sequencer step while it runs',()=>{
 const v=synth({...GATED,seq:1,bpm:60,clockDiv:2,...steps(2,[0,0,126])});v.k.syn_note_on(1,57,1);v.seconds(1.25);
 expect(v.k.syn_stat(4)).toBe(2);expect(v.k.syn_stat(5)&15).toBe(0);expect(v.k.syn_stat(6)).toBe(1);
 v.k.syn_note_off(1);v.seconds(.1);expect(v.k.syn_stat(6)).toBe(0);
});
