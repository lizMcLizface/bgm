// The deck's transport without a DAW: a one-take looper for what you play, with the controller's workflow buttons.
//   Record   arms a take: it starts at the next note and ends at Stop (or Record again)
//   Play     plays the take (once, or over and over with Loop on)
//   Capture  keeps the last phrase played even when nothing was recording (the notes since the last pause of two seconds or more)
//   Quantise moves the take's notes onto a grid (the arp's rate at the deck's tempo)
//   (Undo and Redo are the deck's: a take's change is reported through `onTake(before, after)`, and `restore(take)` puts one back)
// Notes come in as they sound (`note(part, key, midi, velocity, down)`), and go out through `out(part, id, midi, velocity, down)`.
export const CAPTURE_GAP=2000,CAPTURE_MAX=256;

export class DeckLooper{
 constructor(out,{now=()=>performance.now(),setTimer=(f,ms)=>setTimeout(f,ms),clearTimer=t=>clearTimeout(t),onChange=()=>{},onTake=()=>{}}={}){
  Object.assign(this,{out,now,setTimer,clearTimer,onChange,onTake});
  this.take=null;this.recording=null;this.armed=false;this.loop=false;this.playing=false;
  this.recent=[];this.open=new Map();this.timers=[];this.sounding=new Map();this.serial=0;
 }
 state(){return {armed:this.armed,recording:!!this.recording,playing:this.playing,loop:this.loop,take:this.take};}
 changed(){this.onChange(this.state());}
 /** A note as it sounds (from the keys, the pads or the arp). */
 note(part,key,midi,velocity,down){
  const t=this.now();
  if(down){
   if(this.armed&&!this.recording){this.recording={start:t,notes:[]};this.armed=false;this.changed();}
   const last=this.recent.at(-1);
   if(last&&!this.open.size&&t-(last.at+(last.length??0))>CAPTURE_GAP)this.recent=[];
   const n={part,midi,velocity,at:t,length:null};this.open.set(part+'|'+key,n);this.recent.push(n);if(this.recent.length>CAPTURE_MAX)this.recent.shift();
   if(this.recording)this.recording.notes.push(n);
  }else{
   const n=this.open.get(part+'|'+key);if(!n)return;this.open.delete(part+'|'+key);n.length=t-n.at;
  }
 }
 /** Turns a list of timed notes into a take: times from its first note, lengths for any still held. */
 static takeOf(notes,now){
  if(!notes.length)return null;
  const start=notes[0].at,list=notes.map(n=>({part:n.part,midi:n.midi,velocity:n.velocity,time:n.at-start,length:Math.max(30,n.length??now-n.at)}));
  const end=Math.max(...list.map(n=>n.time+n.length));
  return {notes:list,length:end};
 }
 setTake(take){const before=this.take;this.take=take;this.onTake(before,take);this.changed();}
 restore(take){this.take=take;this.changed();}
 record(){
  if(this.recording){this.finish();return;}
  this.stop();this.armed=!this.armed;this.changed();
 }
 finish(){
  const r=this.recording;this.recording=null;this.armed=false;
  if(r){const take=DeckLooper.takeOf(r.notes,this.now());if(take)this.setTake(take);else this.changed();}
 }
 capture(){const take=DeckLooper.takeOf(this.recent,this.now());if(take)this.setTake(take);return !!take;}
 /** Onto a grid of `grid` ms: start times to the nearest line, lengths to at least one line. The take keeps a whole number of lines. */
 quantise(grid){
  if(!this.take||!(grid>0))return false;
  const notes=this.take.notes.map(n=>({...n,time:Math.round(n.time/grid)*grid,length:Math.max(1,Math.round(n.length/grid))*grid}));
  this.setTake({notes,length:Math.max(grid,Math.ceil(this.take.length/grid)*grid)});return true;
 }
 setLoop(on){this.loop=on;this.changed();}
 play(){
  if(this.recording)this.finish();
  if(!this.take)return false;
  this.halt();this.playing=true;this.changed();
  const pass=()=>{
   for(const n of this.take.notes){
    const id='loop'+(++this.serial);
    this.timers.push(this.setTimer(()=>{this.sounding.set(id,n.part);this.out(n.part,id,n.midi,n.velocity,true);},n.time));
    this.timers.push(this.setTimer(()=>{this.sounding.delete(id);this.out(n.part,id,n.midi,0,false);},n.time+n.length));
   }
   this.timers.push(this.setTimer(()=>{if(this.loop)pass();else{this.playing=false;this.changed();}},this.take.length));
  };
  pass();return true;
 }
 halt(){this.timers.forEach(this.clearTimer);this.timers=[];for(const [id,part] of this.sounding)this.out(part,id,0,0,false);this.sounding.clear();}
 stop(){if(this.recording)this.finish();this.armed=false;this.halt();this.playing=false;this.changed();}
}
