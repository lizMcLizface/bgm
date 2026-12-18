// What the keybed deck does (KeybedDeck.jsx), after the 61/88-key MK4 controller's user guide: its scales and scale modes, the pad
// and encoder modes, Chord Map (chord banks, Adventure and Explore, Spread, the performance pads), user chords and chord names.
// The pads are two rows of eight: index 0–7 the top row, 8–15 the bottom, as the guide numbers them 1–16. A pad is
// { label, sub, notes? }; notes are MIDI notes, C3 = 48.
import {chordSymbol} from '../../app/theory';

export const NAMES=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
export const noteName=n=>NAMES[((n%12)+12)%12]+(Math.floor(n/12)-1);
const BLANK={label:'',sub:'',blank:true};

// ---- scales: the controller's thirty, in its order, each with the chord set Chord Map uses for it (the guide's table) ----
const SET={major:[0,2,4,5,7,9,11],minor:[0,2,3,5,7,8,10],dorian:[0,2,3,5,7,9,10],mixolydian:[0,2,4,5,7,9,10],lydian:[0,2,4,6,7,9,11],
 phrygian:[0,1,3,5,7,8,10],locrian:[0,1,3,5,6,8,10],harmonicMinor:[0,2,3,5,7,8,11],harmonicMajor:[0,2,4,5,7,8,11],phrygianDominant:[0,1,4,5,7,8,10]};
export const SCALES=[
 ['Major',SET.major,'major'],['Minor',SET.minor,'minor'],['Dorian',SET.dorian,'dorian'],['Mixolydian',SET.mixolydian,'mixolydian'],
 ['Lydian',SET.lydian,'lydian'],['Phrygian',SET.phrygian,'phrygian'],['Locrian',SET.locrian,'locrian'],['Whole Tone',[0,2,4,6,8,10],'major'],
 ['Half Whole Dim',[0,1,3,4,6,7,9,10],'phrygian'],['Whole Half Dim',[0,2,3,5,6,8,9,11],'harmonicMinor'],['Blues',[0,3,5,6,7,10],'minor'],
 ['Minor Pentatonic',[0,3,5,7,10],'minor'],['Major Pentatonic',[0,2,4,7,9],'major'],['Harmonic Minor',SET.harmonicMinor,'harmonicMinor'],
 ['Harmonic Major',SET.harmonicMajor,'harmonicMajor'],['Dorian ♯4',[0,2,3,6,7,9,10],'dorian'],['Phrygian Dominant',SET.phrygianDominant,'phrygianDominant'],
 ['Melodic Minor',[0,2,3,5,7,9,11],'minor'],['Lydian Augmented',[0,2,4,6,8,9,11],'lydian'],['Lydian Dominant',[0,2,4,6,7,9,10],'lydian'],
 ['Super Locrian',[0,1,3,4,6,8,10],'locrian'],['8-Tone Spanish',[0,1,3,4,5,6,8,10],'phrygianDominant'],['Bhairav',[0,1,4,5,7,8,11],'harmonicMinor'],
 ['Hungarian Minor',[0,2,3,6,7,8,11],'minor'],['Hirajoshi',[0,2,3,7,8],'minor'],['In-Sen',[0,1,5,7,10],'phrygian'],['Iwato',[0,1,5,6,10],'phrygian'],
 ['Kumoi',[0,2,3,7,9],'minor'],['Pelog-Selisir',[0,1,3,7,8],'phrygian'],['Pelog-Tembung',[0,1,5,7,8],'phrygianDominant'],
].map(([name,steps,set])=>({name,steps,set}));
/** The pitch classes of one of the thirty scales on a root, the root first. */
/** The seven-note chord set's steps (semitones from the tonic). */
export const setSteps=set=>SET[set]??SET.major;
/** The deck's scale for a page's key: the tonic and the first of the thirty scales with the same notes (Major or Minor otherwise). */
export function scaleFor(pcs){
 if(!pcs?.length)return {root:0,scale:0};
 const tonic=((pcs[0]%12)+12)%12,want=[...new Set(pcs.map(p=>((p-tonic)%12+12)%12))].sort((a,b)=>a-b).join();
 const i=SCALES.findIndex(x=>[...x.steps].sort((a,b)=>a-b).join()===want);
 return {root:tonic,scale:i>=0?i:(want.split(',').includes('3')?1:0)};
}
export const scalePcs=(scale,tonic)=>SCALES[scale].steps.map(s=>(s+tonic)%12);
/** The chord set (a seven-note scale) that fits seven pitch classes of the page's own scale, the root first. */
export function setForPcs(pcs){
 if(!pcs?.length)return 'major';
 const rel=pcs.map(p=>(p-pcs[0]+12)%12).sort((a,b)=>a-b).join();
 return Object.keys(SET).find(k=>SET[k].join()===rel)??(rel.split(',').includes('4')?'major':'minor');
}

/** How the keys play the scale in scale mode: the controller's three (Snap the default) and the degree mapping. */
export const KEY_MODES=[
 {id:'any',name:'Any key',about:'Every key plays its own note; the scale is shown on the keys and used by chords and auto play'},
 {id:'snap',name:'Snap',about:'A key outside the scale plays the nearest scale note (the lower on a tie)'},
 {id:'filter',name:'Filter',about:'Keys outside the scale are silent'},
 {id:'easy',name:'Easy',about:'The white keys play the scale from the root on C; the black keys are silent'},
 {id:'degree',name:'Degree',about:'A key outside the scale plays the scale note of the same degree (a major third becomes the minor third)'},
];
const isBlack=n=>[1,3,6,8,10].includes(((n%12)+12)%12);
const whiteIndex=n=>{const o=Math.floor(n/12),pc=n-12*o;return o*7+[0,0,1,1,2,3,3,4,4,5,5,6][pc];};

/** What a key plays: a note, or null for a silent key. `on` is scale mode; off, every key plays itself. */
export function keyNote(note,{on,mode='snap',tonic=0,pcs}){
 if(!on||mode==='any'||!pcs?.length)return note;
 const set=new Set(pcs.map(p=>((p%12)+12)%12)),pc=((note%12)+12)%12;
 if(mode==='easy'){
  // the scale on the white keys, its root on C; a scale of fewer than seven notes runs past the octaves (harp runs, as the guide says)
  if(isBlack(note))return null;
  const offs=[...set].map(p=>(p-tonic+12)%12).sort((a,b)=>a-b),w=whiteIndex(note)-whiteIndex(60),o=Math.floor(w/offs.length);
  return 60+(tonic>6?tonic-12:tonic)+12*o+offs[w-o*offs.length];
 }
 if(set.has(pc))return note;
 if(mode==='filter')return null;
 if(mode==='degree')return scaleNote(note,tonic,pcs);
 for(let d=1;d<12;d++){if(set.has(((pc-d)%12+12)%12))return note-d;if(set.has((pc+d)%12))return note+d;}
 return note;
}

// the degree mapping: a key between scale notes plays the scale note of the same degree, so major and minor intervals swap (2nds,
// 3rds, 6ths, 7ths), the tritone goes down to the fourth, and where the scale has no note of that degree the nearest one plays
const DEGREE=[1,2,2,3,3,4,4.5,5,6,6,7,7];
export function scaleNote(note,tonic,pcs){
 if(!pcs?.length)return note;
 const set=new Set(pcs.map(p=>((p%12)+12)%12)),pc=((note%12)+12)%12;
 if(set.has(pc))return note;
 const iv=((pc-tonic)%12+12)%12,deg=DEGREE[iv];
 for(const d of [-1,1]){const t=((iv+d)%12+12)%12;if(DEGREE[t]===deg&&set.has((tonic+t)%12))return note+d;}
 if(deg===4.5&&set.has((tonic+5)%12))return note-1;
 for(let d=1;d<12;d++){if(set.has(((pc-d)%12+12)%12))return note-d;if(set.has((pc+d)%12))return note+d;}
 return note;
}

// ---- pad and encoder modes (Shift + a pad) ----
/** Shift + pads 9–16: the pad modes. DAW needs a DAW and the custom modes the controller's editor, so neither is offered here. */
export const PAD_MODES=[
 {id:'daw',name:'DAW',off:true},{id:'drum',name:'Drum',about:'Each pad plays one note, C2 to E♭3'},
 {id:'userChord',name:'User Chord',about:'Hold a blank pad and play keys to store a chord'},
 {id:'arpPattern',name:'Arp Pattern',about:'Top row: the arp\'s steps. Bottom row: accent, ratchet or tie (Function)'},
 {id:'custom1',name:'Custom 1',off:true},{id:'custom2',name:'Custom 2',off:true},{id:'custom3',name:'Custom 3',off:true},{id:'custom4',name:'Custom 4',off:true},
];
/** Shift + pads 1–8: the encoder modes. Plugin is the page's synth (its main sound controls); Mixer, Sends and Transport need a DAW;
 * the custom modes are four banks of knobs, two pages each. */
export const ENCODER_MODES=[{id:'plugin',name:'Plugin'},{id:'mixer',name:'Mixer',off:true},{id:'sends',name:'Sends',off:true},{id:'transport',name:'Transport',off:true},
 {id:'custom1',name:'Custom 1'},{id:'custom2',name:'Custom 2'},{id:'custom3',name:'Custom 3'},{id:'custom4',name:'Custom 4'}];
/** The pads while Shift is held: encoder modes along the top row, pad modes along the bottom; what is not offered stays dark. */
export function shiftPads({padMode,encoderMode}){
 const pad=(m,cur,sub)=>m.off?BLANK:{label:m.name,sub,pick:m.id,on:m.id===cur};
 return [...ENCODER_MODES.map(m=>pad(m,encoderMode,'Encoders')),...PAD_MODES.map(m=>pad(m,padMode,'Pads'))];
}

/** The drum pads: C2 (MIDI 36, the guide's C1) at the bottom left to E♭3 at the top right. */
export function drumPads(shift=0){
 return Array.from({length:16},(_,i)=>{const n=Math.max(0,Math.min(127,36+(i<8?8+i:i-8)+shift));return {label:noteName(n),sub:'Note',notes:[n]};});
}
/** The user chord pads: stored chords (kept as notes, shown with the bank's transposition), blank pads to hold and fill. */
export function userChordPads(user=[],transpose=0){
 return Array.from({length:16},(_,i)=>user[i]?.notes?.length
  ?{label:chordName(user[i].notes.map(n=>n+transpose)),sub:'Chord',notes:user[i].notes.map(n=>n+transpose)}:{label:'Blank',sub:'Hold + keys',empty:true});
}

/** A name for any chord: an inversion is named from its root over the bass (F/C); each note is tried as the root, the bass first. */
export function chordName(notes){
 const ns=[...new Set(notes)].sort((a,b)=>a-b);if(!ns.length)return '';
 if(ns.length===1)return noteName(ns[0]);
 const bass=((ns[0]%12)+12)%12,pcs=[...new Set(ns.map(n=>((n%12)+12)%12))];
 if(pcs.length>=3&&pcs.length<=4)for(const r of [bass,...pcs.filter(p=>p!==bass)]){
  const offs=pcs.map(p=>(p-r+12)%12).sort((a,b)=>a-b),sym=chordSymbol(offs);
  if(!sym.includes('('))return NAMES[r]+sym+(r===bass?'':'/'+NAMES[bass]);
 }
 if(pcs.length===2){const iv=(pcs[1]-pcs[0]+12)%12;if(iv===7||iv===5)return NAMES[iv===7?pcs[0]:pcs[1]]+'5';}
 return NAMES[bass]+` +${ns.length-1}`;
}

// ---- Chord Map ----
// The guide gives each chord set forty banks of eight chords, a table of Adventure against Explore, the chords getting "more gnarly"
// as either rises, but not the chords themselves. Here Adventure runs 1–5: plain triads; sevenths, suspensions and added ninths;
// chords borrowed from the parallel major or minor and ninths; secondary dominants, elevenths and slash chords; tritone substitutes,
// chromatic mediants, altered dominants, quartal and cluster chords. Explore 1–8 picks the order of the scale degrees on the pads
// and, from a seed, which colour each pad takes. 5 × 8 = 40 banks per set, always the same for the same settings.
export const ADVENTURE_MAX=5,EXPLORE_MAX=8;
const ORDERS=[[1,2,3,4,5,6,7,8],[1,4,5,6,2,3,7,8],[1,6,4,5,3,2,7,8],[6,4,1,5,2,3,7,8],[1,5,6,3,4,2,7,8],[2,5,1,6,4,7,3,8],[1,3,6,2,5,4,7,8],[4,1,5,6,2,7,3,8]];
const rng=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
const hash=s=>[...s].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619),2166136261);
const PARALLEL={major:'minor',minor:'major',dorian:'major',mixolydian:'minor',lydian:'minor',phrygian:'major',locrian:'major',harmonicMinor:'major',harmonicMajor:'minor',phrygianDominant:'minor'};
const stack=(steps,degree,size)=>Array.from({length:size},(_,k)=>{const i=degree-1+2*k;return steps[i%7]+12*Math.floor(i/7);});

// one chord on a scale degree (1–7, up an octave with `up`), in the colours the Adventure allows; `plain` keeps it a triad
function chordAt(set,base,deg,up,adventure,r,plain){
 const steps=SET[set]??SET.major,pick=list=>list[Math.floor(r()*list.length)];
 const root=base+steps[deg-1]+up,on=o=>base+o+up;
 const tri=stack(steps,deg,3).map(on),sev=stack(steps,deg,4).map(on),nine=stack(steps,deg,5).map(on);
 const choices=[()=>tri];
 if(adventure>=2)choices.push(()=>sev,()=>[root,root+2,tri[2]],()=>[root,root+5,tri[2]],()=>[...tri,root+14]);
 if(adventure>=3){const p=SET[PARALLEL[set]];choices.push(()=>stack(p,deg,3).map(on),()=>stack(p,deg,4).map(on),()=>nine);}
 if(adventure>=4){const d=root+7>base+16?root-5:root+7;choices.push(()=>[d,d+4,d+7,d+10],()=>[...sev,root+17],()=>[root-10,...tri],()=>[...nine,root+17]);}
 if(adventure>=5){const m=root+pick([4,-4,8,-8]);choices.push(()=>[root+1,root+5,root+8,root+11],()=>[m,m+4,m+7],()=>[root,root+4,root+10,root+15],()=>[root,root+5,root+10,root+15],()=>[root,root+2,root+3,root+7],()=>[root,root+1,root+5,root+7]);}
 // the higher the Adventure, the more often a chord takes one of the newer colours
 const c=adventure===1||plain?choices[0]:r()<.25?choices[0]:pick(choices.slice(1));
 const notes=[...new Set(c())].sort((a,b)=>a-b);
 return {name:chordName(notes),notes,root};
}
/** The eight chords of a Chord Map bank: [{name, notes}] on the root `tonic`, around C3. Pad 8 is the tonic an octave up. */
export function chordMap(set,tonic,adventure=1,explore=1){
 const base=48+tonic,order=ORDERS[(explore-1)%ORDERS.length],r=rng(hash(`${set}:${adventure}:${explore}`));
 // the first pad stays the plain tonic
 return order.map((slot,i)=>{const {name,notes}=chordAt(set,base,slot===8?1:slot,slot===8?12:0,adventure,r,i===0);return {name,notes};});
}
/** Chord Map on the keys: one chord per scale degree (the tonic plain), in the same bank's colours, as offsets from the chord's root. */
export function degreeChords(set,tonic,adventure=1,explore=1){
 const base=48+tonic,r=rng(hash(`${set}:${adventure}:${explore}:keys`));
 return [1,2,3,4,5,6,7].map(deg=>{const c=chordAt(set,base,deg,0,adventure,r,deg===1);return {name:c.name,offsets:c.notes.map(n=>n-c.root)};});
}
/** What a key plays with Chord Map on the keys: the chord of its scale degree, built up from the key (a key between scale notes
 *  takes the degree below it, as the root it is played from). */
export function keyChord(note,{set,tonic,chords}){
 const steps=SET[set]??SET.major,pc=((note-tonic)%12+12)%12;
 let deg=steps.length-1;while(deg>0&&steps[deg]>pc)deg--;
 const root=note-(pc-steps[deg]);
 return chords[deg].offsets.map(o=>root+o);
}
/** Spread 0–4: the chord voiced from close to wide (the bass an octave down, then notes moved up an octave in turn). */
export function spread(notes,amount=0){
 const ns=[...notes].sort((a,b)=>a-b);
 if(amount>=1)ns[0]-=12;
 if(amount>=2&&ns.length>2)ns[1]+=12;
 if(amount>=3&&ns.length>3)ns[ns.length-1]+=12;
 if(amount>=4&&ns.length>3)ns[2]+=12;
 return [...new Set(ns)].sort((a,b)=>a-b);
}
// the chord pads are the leftmost four columns (pads 1–4 over 9–12); pads 6–8 and 14–16 are the performance pads; 5 and 13 stay dark
export const CHORD_PADS=[0,1,2,3,8,9,10,11];
export const PERFORMANCE=[
 {pad:5,id:'arpUp',name:'Arp ↑',about:'Each press plays the chord\'s next note, lowest first'},
 {pad:6,id:'invUp',name:'Inv ↑',about:'Each press raises one more note an octave, then back'},
 {pad:7,id:'bassChord',name:'Bass + ch',about:'The first press plays the bass, the second the rest'},
 {pad:13,id:'arpDown',name:'Arp ↓',about:'Each press plays the chord\'s next note, highest first'},
 {pad:14,id:'invDown',name:'Inv ↓',about:'Each press lowers one more note an octave, then back'},
 {pad:15,id:'leftRight',name:'L + R',about:'The first press plays the two lowest notes, the second the rest'},
];
/** What a chord pad plays under a performance pad on the `count`th press (0 = the first) of the same chord. */
export function perform(id,notes,count){
 const up=[...notes].sort((a,b)=>a-b),n=up.length;
 if(id==='arpUp')return [up[count%n]];
 if(id==='arpDown')return [up[n-1-count%n]];
 if(id==='invUp'){const k=count%(n+1)+1;return k>n?up:up.map((x,i)=>i<k?x+12:x).sort((a,b)=>a-b);}
 if(id==='invDown'){const k=count%(n+1)+1;return k>n?up:up.map((x,i)=>i>=n-k?x-12:x).sort((a,b)=>a-b);}
 if(id==='bassChord')return count%2===0?up.slice(0,1):up.slice(1);
 if(id==='leftRight')return count%2===0?up.slice(0,2):up.slice(2);
 return up;
}
/** The Chord Map pads: the bank's chords on the chord pads, the performance pads, the rest dark. */
export function chordMapPads(chords,{performance=null,latched=false}={}){
 const pads=Array.from({length:16},()=>BLANK);
 CHORD_PADS.forEach((p,i)=>{const c=chords[i];if(c)pads[p]={label:c.name,sub:'Chord '+(i+1),notes:c.notes,chord:i};});
 for(const m of PERFORMANCE)pads[m.pad]={label:m.name,sub:latched?'Latch':'Hold',performance:m.id,on:performance===m.id};
 return pads;
}

/** Shift + fader buttons 1–5: the fader modes (Volume: the synth's levels), and 6–9: the part modes. */
export const FADER_MODES=[{id:'volume',name:'Volume'},{id:'custom1',name:'Custom 1'},{id:'custom2',name:'Custom 2'},{id:'custom3',name:'Custom 3'},{id:'custom4',name:'Custom 4'}];
export const PART_MODES=[{id:'a',name:'Part A',short:'A'},{id:'b',name:'Part B',short:'B'},{id:'split',name:'Split',short:'Split'},{id:'layer',name:'Layer',short:'Layer'}];
/** Which part (or parts) a key plays: in Split, keys below the split point play Part A and the split point and above Part B. */
export function partsFor(mode,note,split=48){return mode==='b'?['b']:mode==='layer'?['a','b']:mode==='split'?[note<split?'a':'b']:['a'];}

// The synth's main controls for the knobs (Plugin mode) and its levels for the faders (Volume mode), found by name in any synth's
// parameters: the first key matching each role, unprefixed keys first (a layered synth's first layer otherwise).
const ROLES=[
 ['Cutoff',/^(cutoff|lpf|filterCutoff)$/],['Reso',/^(res|resonance|emphasis|lpRes|hpRes)$/],
 ['Env',/^(fEnv|env|envMod|envAmount|filterAmount|filterEnvAmount|filterEnv|contour|vcoModEnv)$/],
 ['Attack',/^(aAttack|attack|a|e1Attack|ampAttack)$/],['Decay',/^(aDecay|decay|d|e1Decay|ampDecay)$/],
 ['Sustain',/^(aSustain|sustain|s|e1Sustain|ampSustain)$/],['Release',/^(aRelease|release|r|e1Release|ampRelease)$/],
 ['Volume',/^(volume|master|gain)$/],
];
const LEVEL=/^(mix[A-Z0-9]\w*|mix\d|level[A-Z]?|levelA|levelB|osc\dMix|sourceMix|noise|sub|saw|square|pulse|sine|[a-z]{2}Level|oscMix|vcaLevel|level\d?)$/;
const tail=k=>k.split('.').pop(),depth=k=>k.split('.').length;
const usable=s=>s&&typeof s.min==='number'&&typeof s.max==='number'&&s.max>s.min;
const byDepth=specs=>Object.values(specs??{}).filter(usable).sort((a,b)=>depth(a.key)-depth(b.key));
/** Eight knobs for the synth: cutoff, resonance, filter envelope, the amp envelope and volume, then whatever else comes first. */
export function pluginControls(specs){
 const all=byDepth(specs),used=new Set(),out=[];
 for(const [label,re] of ROLES){const s=all.find(x=>!used.has(x.key)&&re.test(tail(x.key)));if(s){used.add(s.key);out.push({...s,label:s.label||label});}}
 for(const s of all){if(out.length>=8)break;if(!used.has(s.key)&&s.unit!=='choice'){used.add(s.key);out.push(s);}}
 return out.slice(0,8);
}
/** Up to eight levels for the faders (oscillator mix, or each drum's level), and the synth's volume for the master fader. */
export function levelControls(specs){
 const all=byDepth(specs),volume=all.find(x=>/^(volume|master|gain)$/.test(tail(x.key)))??null;
 return {faders:all.filter(x=>x!==volume&&x.unit!=='choice'&&LEVEL.test(tail(x.key))).slice(0,8),master:volume};
}
