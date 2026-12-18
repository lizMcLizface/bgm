import {vi} from 'vitest';
import {scaleFor,degreeChords,keyChord,SCALES,scalePcs,setForPcs,keyNote,scaleNote,shiftPads,drumPads,userChordPads,chordName,chordMap,spread,perform,chordMapPads,ADVENTURE_MAX,EXPLORE_MAX,pluginControls,levelControls,partsFor} from './keybed';
import {DeckLooper} from './keybedLooper';
import {SYNTHS} from '../models';
import {arpSequence,rhythmSteps,mutations,DeckArp,ARP_TYPES} from './keybedArp';

test('the thirty scales, in the controller\'s order, each with its chord set',()=>{
 expect(SCALES).toHaveLength(30);
 expect(SCALES.slice(0,3).map(s=>s.name)).toEqual(['Major','Minor','Dorian']);
 expect(SCALES.at(-1).name).toBe('Pelog-Tembung');
 expect(SCALES.find(s=>s.name==='Blues').set).toBe('minor');
 expect(scalePcs(1,9)).toEqual([9,11,0,2,4,5,7]);
 expect(setForPcs([9,11,0,2,4,5,7])).toBe('minor');expect(setForPcs([2,4,5,7,9,11,0])).toBe('dorian');
});

test('scale modes: snap to the nearest, filter out the rest, easy on the white keys, degree swaps major and minor',()=>{
 const cMajor={on:true,tonic:0,pcs:[0,2,4,5,7,9,11]},aMinor={on:true,tonic:9,pcs:[9,11,0,2,4,5,7]};
 expect(keyNote(61,{...cMajor,on:false})).toBe(61);
 expect(keyNote(61,{...cMajor,mode:'snap'})).toBe(60);
 expect(keyNote(61,cMajor)).toBe(60);
 expect(keyNote(61,{...cMajor,mode:'filter'})).toBe(null);expect(keyNote(62,{...cMajor,mode:'filter'})).toBe(62);
 expect(keyNote(61,{...cMajor,mode:'easy'})).toBe(null);
 expect([60,62,64,65,67,69,71,72].map(n=>keyNote(n,{...aMinor,mode:'easy'}))).toEqual([57,59,60,62,64,65,67,69]);
 expect([60,62,64,65,67,69,71,72].map(n=>keyNote(n,{on:true,tonic:0,pcs:[0,2,4,7,9],mode:'easy'}))).toEqual([60,62,64,67,69,72,74,76]);
 expect(keyNote(64,{on:true,tonic:0,pcs:[0,2,3,5,7,8,10],mode:'degree'})).toBe(63);
 expect(scaleNote(66,0,[0,2,4,5,7,9,11])).toBe(65);
});

test('Shift shows the encoder modes on top and the pad modes below, dark where they need a DAW or the editor',()=>{
 const pads=shiftPads({padMode:'drum',encoderMode:'custom1'});
 expect(pads[0]).toMatchObject({label:'Plugin',pick:'plugin'});expect(pads.slice(1,4).every(p=>p.blank)).toBe(true);
 expect(pads.slice(4,8).map(p=>p.label)).toEqual(['Custom 1','Custom 2','Custom 3','Custom 4']);expect(pads[4].on).toBe(true);
 expect(pads[8].blank).toBe(true);
 expect(pads.slice(9,12).map(p=>p.label)).toEqual(['Drum','User Chord','Arp Pattern']);expect(pads[9].on).toBe(true);
 expect(pads.slice(12).every(p=>p.blank)).toBe(true);
});

test('drum pads from C2 at the bottom left; user chord pads blank until filled, transposed as a bank',()=>{
 const d=drumPads();
 expect(d[8]).toMatchObject({label:'C2',notes:[36]});expect(d[7]).toMatchObject({notes:[51]});
 expect(userChordPads()[3]).toMatchObject({label:'Blank',empty:true});
 expect(userChordPads([{notes:[60,64,67]}],2)[0]).toMatchObject({label:'D',notes:[62,66,69]});
});

test('chord names, inversions over their bass',()=>{
 expect(chordName([64,60,67])).toBe('C');
 expect(chordName([57,60,64,67])).toBe('Am7');
 expect(chordName([48,53,57])).toBe('F/C');
 expect(chordName([60,64,69])).toBe('Am/C');
 expect(chordName([60])).toBe('C4');
 expect(chordName([60,61,62])).toBe('C +2');
});

test('Chord Map: forty banks per set, plain triads at Adventure 1, the same bank for the same settings, gnarlier higher up',()=>{
 const plain=chordMap('major',0,1,1);
 expect(plain.map(c=>c.name)).toEqual(['C','Dm','Em','F','G','Am','B°','C']);
 expect(plain[7].notes[0]).toBe(plain[0].notes[0]+12);
 expect(chordMap('minor',9,1,1)[0].name).toBe('Am');
 expect(chordMap('major',0,3,5)).toEqual(chordMap('major',0,3,5));
 const banks=new Set();for(let a=1;a<=ADVENTURE_MAX;a++)for(let e=1;e<=EXPLORE_MAX;e++)banks.add(JSON.stringify(chordMap('major',0,a,e)));
 expect(banks.size).toBe(40);
 const size=a=>{let s=0;for(let e=1;e<=8;e++)s+=chordMap('major',0,a,e).reduce((t,c)=>t+c.notes.length,0);return s;};
 expect(size(5)).toBeGreaterThan(size(1));
 expect(chordMap('major',0,5,3).every(c=>c.notes.length>=2&&c.name)).toBe(true);
});

test('spread voices a chord wider; performance pads arp, invert and split as the guide\'s tables show',()=>{
 expect(spread([48,52,55],0)).toEqual([48,52,55]);expect(spread([48,52,55],1)).toEqual([36,52,55]);expect(spread([48,52,55],2)).toEqual([36,55,64]);
 const c=[48,52,55];
 expect([0,1,2,3].map(k=>perform('arpUp',c,k)[0])).toEqual([48,52,55,48]);
 expect([0,1,2].map(k=>perform('arpDown',c,k)[0])).toEqual([55,52,48]);
 expect([0,1,2,3].map(k=>perform('invUp',c,k))).toEqual([[52,55,60],[55,60,64],[60,64,67],[48,52,55]]);
 expect([0,1,2,3].map(k=>perform('invDown',c,k))).toEqual([[43,48,52],[40,43,48],[36,40,43],[48,52,55]]);
 expect([perform('bassChord',c,0),perform('bassChord',c,1)]).toEqual([[48],[52,55]]);
 expect([perform('leftRight',[48,52,55,59],0),perform('leftRight',[48,52,55,59],1)]).toEqual([[48,52],[55,59]]);
 const pads=chordMapPads(chordMap('major',0,1,1),{performance:'invUp'});
 expect([0,1,2,3,8,9,10,11].map(i=>pads[i].label)).toEqual(['C','Dm','Em','F','G','Am','B°','C']);
 expect(pads[4].blank&&pads[12].blank).toBe(true);
 expect(pads[6]).toMatchObject({performance:'invUp',on:true});
});

test('arp note orders over octaves, the rhythm patterns and the mutate table',()=>{
 const t=n=>ARP_TYPES.indexOf(n);
 expect(arpSequence([64,60,67],t('Up'))).toEqual([[60],[64],[67]]);
 expect(arpSequence([64,60,67],t('Down'))).toEqual([[67],[64],[60]]);
 expect(arpSequence([60,64,67],t('Up/Down')).flat()).toEqual([60,64,67,64]);
 expect(arpSequence([60,64,67],t('Up/Down 2')).flat()).toEqual([60,64,67,67,64,60]);
 expect(arpSequence([64,60,67],t('As Played')).flat()).toEqual([64,60,67]);
 expect(arpSequence([60,64],t('Up'),2).flat()).toEqual([60,64,72,76]);
 expect(arpSequence([60,64],t('Chord'))).toEqual([[60,64]]);
 expect(rhythmSteps(0).every(s=>s.on)).toBe(true);
 expect(rhythmSteps(40).some(s=>!s.on)).toBe(true);expect(rhythmSteps(40)).toEqual(rhythmSteps(40));
 expect(mutations(0)).toEqual([0]);expect(mutations(10)).toEqual([0,12]);expect(mutations(120)).toHaveLength(25);
});

test('the arp plays held notes in time, rests on off steps, accents, ratchets, latches and stops when let go',()=>{
 vi.useFakeTimers();
 const log=[],arp=new DeckArp({down:(id,n,v)=>log.push(['on',n,v,Date.now()]),up:id=>log.push(['off',id,Date.now()])},{now:()=>Date.now()});
 const t0=Date.now();
 arp.set({bpm:120,rate:4,gate:50});                    // 1/16 at 120: a step every 125 ms
 arp.hold('k1',[60],90);arp.hold('k2',[64],90);
 vi.advanceTimersByTime(500);
 expect(log.filter(e=>e[0]==='on').map(e=>[e[1],e[3]-t0])).toEqual([[60,0],[64,125],[60,250],[64,375],[60,500]]);
 arp.release('k1');arp.release('k2');
 log.length=0;vi.advanceTimersByTime(500);expect(log.filter(e=>e[0]==='on')).toHaveLength(0);
 // an accent on step 1, a rest on step 2, a ratchet on step 3
 const steps=Array.from({length:8},()=>({on:true,accent:false,ratchet:false,tie:false}));steps[0].accent=true;steps[1].on=false;steps[2].ratchet=true;
 arp.setSteps(steps);arp.hold('k',[60],80);vi.advanceTimersByTime(320);
 const ons=log.filter(e=>e[0]==='on');
 expect(ons[0].slice(0,3)).toEqual(['on',60,110]);
 expect(ons.map(e=>Math.round(e[3]-ons[0][3]))).toEqual([0,250,312]);
 arp.release('k');
 // latch: the notes go on after the keys are let go, and a new key after that starts a new arpeggio
 arp.setSteps(Array.from({length:8},()=>({on:true})));arp.setLatch(true);arp.hold('a',[60]);arp.release('a');
 expect(arp.notes()).toEqual([60]);arp.hold('b',[67]);expect(arp.notes()).toEqual([67]);
 arp.setLatch(false);arp.release('b');expect(arp.notes()).toEqual([]);
 vi.useRealTimers();
});

test('Plugin knobs find each synth\'s main controls; Volume faders its levels and volume',()=>{
 const p8=pluginControls(SYNTHS.prophet08.params.BY_KEY).map(s=>s.key);
 expect(p8.slice(0,3)).toEqual(['cutoff','res','fEnv']);expect(p8).toContain('aAttack');expect(p8).toContain('volume');expect(p8).toHaveLength(8);
 for(const s of Object.values(SYNTHS)){const k=pluginControls(s.params.BY_KEY);expect(k.length,s.id).toBe(8);expect(new Set(k.map(x=>x.key)).size,s.id).toBe(8);}
 expect(levelControls(SYNTHS.tr808.params.BY_KEY).faders.map(s=>s.key).slice(0,3)).toEqual(['bdLevel','sdLevel','ltLevel']);
 expect(levelControls(SYNTHS.tr808.params.BY_KEY).master.key).toBe('master');
 expect(levelControls(SYNTHS.minimoog.params.BY_KEY).faders.map(s=>s.key)).toEqual(expect.arrayContaining(['mix1','mix2','mix3','noise']));
});

test('parts: A, B, both, or split at the split point (Part B from it up)',()=>{
 expect(partsFor('a',40)).toEqual(['a']);expect(partsFor('b',40)).toEqual(['b']);expect(partsFor('layer',40)).toEqual(['a','b']);
 expect([47,48,60].map(n=>partsFor('split',n,48)[0])).toEqual(['a','b','b']);
});

test('the looper records from the first note, plays back in time, loops, captures the last phrase and quantises',()=>{
 vi.useFakeTimers();const t0=Date.now(),at=()=>Date.now()-t0;
 const out=[],takes=[],L=new DeckLooper((p,id,n,v,down)=>out.push([p,n,down,at()]),{now:()=>Date.now(),onTake:(a,b)=>takes.push(b)});
 L.record();expect(L.state().armed).toBe(true);
 vi.advanceTimersByTime(300);L.note('a','k',60,.8,true);vi.advanceTimersByTime(100);L.note('a','k',60,0,false);
 vi.advanceTimersByTime(140);L.note('b','j',64,.7,true);vi.advanceTimersByTime(100);L.note('b','j',64,0,false);
 L.record();
 expect(L.state().take.notes.map(n=>[n.part,n.midi,n.time,n.length])).toEqual([['a',60,0,100],['b',64,240,100]]);
 const s=at();L.play();vi.advanceTimersByTime(400);
 expect(out.map(([p,n,d,t])=>[p,n,d,t-s])).toEqual([['a',60,true,0],['a',60,false,100],['b',64,true,240],['b',64,false,340]]);
 expect(L.state().playing).toBe(false);
 out.length=0;L.setLoop(true);L.play();vi.advanceTimersByTime(600);expect(out.filter(e=>e[2]).length).toBe(4);L.stop();
 L.quantise(125);expect(L.state().take.notes.map(n=>[n.time,n.length])).toEqual([[0,125],[250,125]]);
 // capture: the notes since the last pause of two seconds
 vi.advanceTimersByTime(3000);L.note('a','x',50,.5,true);vi.advanceTimersByTime(50);L.note('a','x',50,0,false);
 expect(L.capture()).toBe(true);expect(L.state().take.notes.map(n=>n.midi)).toEqual([50]);
 expect(takes).toHaveLength(3);
 vi.useRealTimers();
});

test('Chord Map on the keys: each key plays its scale degree\'s chord from the key, the tonic plain',()=>{
 const chords=degreeChords('major',0,1,1);
 expect(chords.map(c=>c.name)).toEqual(['C','Dm','Em','F','G','Am','B°']);
 expect(keyChord(60,{set:'major',tonic:0,chords})).toEqual([60,64,67]);
 expect(keyChord(74,{set:'major',tonic:0,chords})).toEqual([74,77,81]);
 expect(keyChord(61,{set:'major',tonic:0,chords})).toEqual([60,64,67]);
 expect(keyChord(57,{set:'minor',tonic:9,chords:degreeChords('minor',9,1,1)})).toEqual([57,60,64]);
 expect(degreeChords('major',0,4,2)).toEqual(degreeChords('major',0,4,2));
 expect(degreeChords('major',0,4,2)[0].name).toBe('C');
});

test('the arp\'s notes move with Octave and transpose, held and latched alike',()=>{
 const arp=new DeckArp({down(){},up(){}},{setTimer:()=>0,clearTimer:()=>{}});
 arp.setLatch(true);arp.hold('a',[60]);arp.hold('b',[64]);arp.release('a');
 arp.transpose(12);expect(arp.notes()).toEqual([72,76]);
 arp.setLatch(false);arp.release('b');expect(arp.notes()).toEqual([]);
});

test('auto play over the keys deck\'s scale: its tonic and seven-note set, every chord of the progression',async()=>{
 const {contextFromScale}=await import('../../app/harmonyContext');
 const {setSteps}=await import('./keybed');
 const c=contextFromScale({tonic:2,steps:setSteps('dorian'),name:'Dorian',progression:29},{limit:Infinity});
 expect(c.key).toBe('D Dorian');expect(c.scalePcs).toEqual([2,4,5,7,9,11,0]);
 const all=contextFromScale({tonic:0,steps:setSteps('major'),name:'Major',progression:20},{limit:Infinity});
 expect(all.chords.map(x=>x.name)).toEqual(['C','Em','Am','F','Dm','G']);
});

test('Any key plays every key; the deck\'s first scale is the page\'s',()=>{
 expect(keyNote(61,{on:true,mode:'any',tonic:0,pcs:[0,2,4,5,7,9,11]})).toBe(61);
 expect(scaleFor([9,11,0,2,4,5,7])).toEqual({root:9,scale:1});
 expect(scaleFor([2,4,5,7,9,11,0])).toEqual({root:2,scale:2});
 expect(scaleFor()).toEqual({root:0,scale:0});
});
