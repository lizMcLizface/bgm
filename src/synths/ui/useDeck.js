// The controller deck's part of a page: every key (on screen, MIDI or the computer keys) goes through the deck: heard by it first (to
// store a chord, or as the split point), moved by its octave and transposition, played through its scale mode (null: a silent key),
// turned into the fixed chord's shape or the key's chord (Chord Map, Keys: Chords), sent to Part A, Part B or both, and with the
// arpeggiator on, the arp's part handed to the arpeggiator. The page gives how a part plays a note (`a`, and `b` where it has a second
// engine; without one, Part B plays on Part A), the velocity curve for the pads and an audio context for the metronome.
import {useEffect,useMemo,useRef,useState} from 'react';
import {keyNote,partsFor,degreeChords,keyChord,spread,perform as performChord} from './keybed';
import {contextFromScale} from '../../app/harmonyContext';

/** The phrases' chords over the deck's key and scale (it always has one while shown), else the page's own context. */
export function deckContext(deck,base,progression=0){
 if(!deck?.own)return base;
 return contextFromScale({tonic:deck.tonic,steps:deck.steps,name:deck.scaleName,progression,scalePcs:deck.pcs},{limit:Infinity});
}

export function useDeck({shown,a,b=null,velocity=v=>v,audioContext=()=>null}){
 const [deckKeys,setDeckKeys]=useState(null);
 const deck=shown?deckKeys:null;
 const keyFor=deck?.on?n=>keyNote(n,deck):null;
 const io=useRef({a,b,velocity,audioContext});io.current={a,b,velocity,audioContext};
 const to=p=>p==='b'&&io.current.b?io.current.b:io.current.a;
 const ck0=deck?.chordKeys,keyChords=useMemo(()=>ck0?degreeChords(ck0.set,ck0.tonic,ck0.adventure,ck0.explore):null,[ck0?.set,ck0?.tonic,ck0?.adventure,ck0?.explore]);// eslint-disable-line react-hooks/exhaustive-deps
 const keyPerform=useRef({note:null,id:null,n:0});
 const hear=useRef(null),arpIn=useRef(null),tap=useRef(null),sounding=useRef(new Map());
 // the keys held into the arpeggiator, lit on the keyboard while the arp's own notes get a lighter mark
 const [arpHeld,setArpHeld]=useState({});
 const route=(key,note,v)=>{
  const at=note+(deck?12*(deck.octave??0)+(deck.transpose??0):0),n=keyFor?keyFor(at):at;
  if(n==null||n<0||n>127)return [];
  if(deck&&hear.current?.(n,note))return [];
  const ck=deck?.chordKeys;
  let ns=deck?.fixed?.length?deck.fixed.map(o=>n+o):[n];
  if(ck){
   ns=spread(keyChord(n,{set:ck.set,tonic:ck.tonic,chords:keyChords}),ck.spread);
   // a performance pad: each press of the same key goes one step further (the next arp note, the next inversion)
   if(ck.perform){const c=keyPerform.current,k=c.note===n&&c.id===ck.perform?c.n+1:0;keyPerform.current={note:n,id:ck.perform,n:k};ns=performChord(ck.perform,ns,k);}
  }
  // with no second engine, Split and Layer have one part to play
  const parts=deck?[...new Set(partsFor(deck.part,note,deck.split).map(p=>io.current.b?p:'a'))]:['a'];
  return parts.flatMap(p=>{
   if(deck?.arp&&arpIn.current&&p===(deck.arpPart??'a')){arpIn.current.hold(key,ns,v);setArpHeld(h=>({...h,[key]:ns}));return [];}
   return ns.map(m=>[p,m]);
  });
 };
 // one note to a part, and to the deck's looper (Capture and Record hear everything that sounds)
 const sound=(p,id,n,v,down)=>{const t=to(p);if(down)t.down(id,n,v);else t.up(id);tap.current?.(p,id,n,v,down);};
 const play=(key,note,v)=>{
  if(!deck){to('a').down(key,note,v);return;}
  if(deck.keyVelocity!=null)v=deck.keyVelocity;
  const out=route(key,note,v);sounding.current.set(key,{v,notes:out.map(([p,n],j)=>[p,j?key+'#'+j:key,n])});
  out.forEach(([p,n],j)=>sound(p,j?key+'#'+j:key,n,v,true));
 };
 const stop=key=>{
  arpIn.current?.release(key);setArpHeld(h=>{if(!(key in h))return h;const n={...h};delete n[key];return n;});
  const s=sounding.current.get(key);sounding.current.delete(key);
  if(!s){to('a').up(key);return;}
  s.notes.forEach(([p,id])=>sound(p,id,0,0,false));
 };
 // the keys lit for the arp follow its notes when Octave or transpose moves them
 const deckShift=deck?12*(deck.octave??0)+(deck.transpose??0):0,lastDeckShift=useRef(deckShift);
 useEffect(()=>{const d=deckShift-lastDeckShift.current;lastDeckShift.current=deckShift;if(d)setArpHeld(h=>Object.fromEntries(Object.entries(h).map(([k,ns])=>[k,ns.map(n=>n+d)])));},[deckShift]);
 // keys already held when the arp is switched on go into it, and back to sounding when it is switched off
 const arpHeldRef=useRef(arpHeld);arpHeldRef.current=arpHeld;
 const arpOn=!!deck?.arp,arpOnBefore=useRef(arpOn);
 useEffect(()=>{
  if(arpOnBefore.current===arpOn)return;arpOnBefore.current=arpOn;
  const part=io.current.b?deck?.arpPart??'a':'a';
  if(arpOn&&arpIn.current){
   const moved={};
   for(const [key,s] of sounding.current){
    const mine=s.notes.filter(x=>x[0]===part);if(!mine.length)continue;
    mine.forEach(([p,id])=>sound(p,id,0,0,false));s.notes=s.notes.filter(x=>x[0]!==part);
    moved[key]=mine.map(x=>x[2]);arpIn.current.hold(key,moved[key],s.v);
   }
   if(Object.keys(moved).length)setArpHeld(h=>({...h,...moved}));
  }else if(!arpOn){
   for(const [key,ns] of Object.entries(arpHeldRef.current)){
    const s=sounding.current.get(key)??{v:.75,notes:[]};
    ns.forEach((n,j)=>{const id=key+'~'+j;sound(part,id,n,s.v,true);s.notes.push([part,id,n]);});sounding.current.set(key,s);
   }
   setArpHeld({});
  }
 },[arpOn]);// eslint-disable-line react-hooks/exhaustive-deps
 // the deck's pads and arpeggiator (a velocity through the page's curve), and its looper (the velocity as it was played)
 const onPad=(id,notes,down,v=.8,p='a')=>notes.forEach((n,j)=>sound(p,id+'#'+j,n,down?io.current.velocity(v):0,down));
 const onNote=(p,id,n,v,down)=>{const t=to(p);if(down)t.down(id,n,v);else t.up(id);};
 // the metronome: a short click on the page's audio, louder on the bar
 const onClick=accent=>{
  const ctx=io.current.audioContext();if(!ctx)return;
  const t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=accent?1760:1320;
  g.gain.setValueAtTime(accent?.35:.2,t);g.gain.exponentialRampToValueAtTime(.001,t+.05);o.connect(g).connect(ctx.destination);o.start(t);o.stop(t+.06);
 };
 /** What the keyboard lights: with the arp on, the keys held into it, and the arp's own notes as a lighter echo. */
 const lit=sounding=>deck?.arp?{notes:Object.values(arpHeld).flat(),echo:sounding}:{notes:sounding,echo:[]};
 // play and stop stay the same functions from render to render (MIDI and the computer keys bind them once), calling the latest
 const latest=useRef(null);latest.current={play,stop};
 const stable=useMemo(()=>({play:(...x)=>latest.current.play(...x),stop:(...x)=>latest.current.stop(...x)}),[]);
 return {deck,keyFor,play:stable.play,stop:stable.stop,lit,mod:v=>arpIn.current?.mod(v),panic:()=>{arpIn.current?.clearNotes?.();sounding.current.clear();setArpHeld({});},
  deckProps:{onKeys:setDeckKeys,onPad,onNote,hear,arpIn,tap,onClick}};
}
