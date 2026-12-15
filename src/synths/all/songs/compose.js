// Shared tools of the written songs (songs/*.js): melodies as note names, notes put into sequencer patterns as scale degrees, drum hits,
// and the mixer's fader in decibels. Pure.
import {midiToDegree} from '../../../seq/harmony';

export const STEPS_PER_BAR=16;
// drums (app/percussion.js DRUMS); a drum machine plays them on its own tracks (app/drumMappings.js), `track` picks another (mt, ht)
export const D={kick:0,shaker:2,rim:3,hat:4,open:5,tom:6,clap:7,ride:8,crash:9,snare:11};

const PC={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
export function noteMidi(name){
 const m=/^([A-G])([#b]?)(-?\d)$/.exec(name);if(!m)throw new Error('Bad note '+name);
 return 12*(Number(m[3])+1)+PC[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0);
}
/** The notes of a melody "A4:6 G4:2 r:4 | ..." (note or r, a length in sixteenths, ! for an accent; | between bars, each filling a bar): [{at, midi, len, accent}]. */
export function parseLine(text){
 const out=[];let at=0;
 text.split('|').forEach((bar,i)=>{
  const start=at;
  for(const token of bar.trim().split(/\s+/).filter(Boolean)){
   const m=/^([^:]+):(\d+)(!?)$/.exec(token);if(!m)throw new Error('Bad token '+token);
   const len=Number(m[2]);
   if(m[1]!=='r')out.push({at,midi:noteMidi(m[1]),len,accent:!!m[3]});
   at+=len;
  }
  if(at-start!==STEPS_PER_BAR)throw new Error(`Bar ${i+1} of "${text.slice(0,40)}…" is ${at-start} sixteenths long`);
 });
 return out;
}
export const rep=(items,n)=>Array.from({length:n},()=>items).flat();
export const emptyPattern=(length,mode,extra={})=>({mode,follow:'scale',length,steps:Array(length).fill(null),...extra});
export const drumPattern=length=>({mode:'drums',length,steps:Array(length).fill(null)});

/** A writer of notes in a key: put(pattern, step, midi or [midi], {len, vel, gate}); several notes at one step make a chord (a poly step). */
export function noteWriter(key){
 const deg=midi=>{const {d,a}=midiToDegree(key,midi);return {d,o:0,a};};
 return function put(pattern,at,midis,{len=1,vel=.8,gate}={}){
  const step=pattern.steps[at]??={n:[],vel:0};
  for(const midi of [].concat(midis)){const note=deg(midi);if(!step.n.some(x=>x.d===note.d&&x.a===note.a))step.n.push(note);}
  step.n.sort((x,y)=>x.d*12+x.a-(y.d*12+y.a));
  step.vel=Math.round(Math.max(step.vel,Math.min(1,vel))*100)/100;
  if(len>1)step.len=Math.max(step.len??1,len);
  if(gate!==undefined)step.gate=gate;
 };
}
/** A melody into a pattern from bar `bar`, at a velocity (accents a little louder); long notes legato. */
export function putLine(put,pattern,bar,text,vel){
 for(const note of parseLine(text))put(pattern,bar*STEPS_PER_BAR+note.at,note.midi,{len:note.len,vel:Math.min(1,vel+(note.accent?.08:0)),gate:note.len>=8?.95:.85});
}
export const hit=(steps,at,drum,velocity,track)=>{(steps[at]??={hits:[]}).hits.push({drum,velocity:Math.round(velocity*100)/100,duration:1,...(track?{track}:{})});};

/** The mixer fader for a level in dB (deskParts dbText: .75 is 0 dB, +10 dB at the top, -60 dB at the bottom). */
export const faderAt=db=>Math.round((db>=0?.75+db/40:.75*(1+db/60))*10000)/10000;

/** The chord list and the progressions (one per section) of a song: sections [{name, chords: [chord id per bar]}], CHORDS {id: {name, numeral, pcs}}. */
export function songChords(sections,CHORDS,key){
 const chords=[],progressions=[];let bar=0;
 for(const section of sections){
  const own=[];
  section.chords.forEach((id,i)=>{
   const c=CHORDS[id],entry={name:c.name,numeral:c.numeral,pitchClasses:c.pcs};
   if(id!==section.chords[i-1]){own.push({bar:i,...entry});chords.push({bar:bar+i,...entry});}
  });
  progressions.push({startBar:bar,bars:section.chords.length,key,chords:own,name:section.name});
  bar+=section.chords.length;
 }
 return {chords,progressions,bars:bar};
}
/** How many bars the chord at bar i of a section lasts (it is held while the same chord follows). */
export const runOf=(chords,i)=>{let n=1;while(chords[i+n]===chords[i])n++;return n;};
