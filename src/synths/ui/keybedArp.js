// The keybed deck's arpeggiator, after the MK4 controller's user guide: eight controls on the encoders (tempo, swing, rate, gate,
// type, octaves, mutate, rhythm), latch, and the Arp Pattern steps (on/off, accent, ratchet, tie). It runs on its own clock and plays
// through `out.down(id, note, velocity)` / `out.up(id)`; the deck gives it the held notes from the keys and the chord pads.
export const ARP_TYPES=['Up','Down','Up/Down','Up/Down 2','As Played','Random','Chord','Strum'];
export const ARP_RATES=[['1/4',1],['1/4T',2/3],['1/8',1/2],['1/8T',1/3],['1/16',1/4],['1/16T',1/6],['1/32',1/8],['1/32T',1/12]];
export const ARP_DEFAULTS={bpm:120,swing:0,rate:4,gate:50,type:0,octaves:1,mutate:0,rhythm:0};
export const ARP_STEPS=8;
const rng=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};

/** The notes the arp steps through, one array per step (Chord: all at once), over `octaves` octaves. `played` is in the order the
 * keys went down. Random is shuffled at each pass by the engine; Strum is played from the modulation wheel. */
export function arpSequence(played,type=0,octaves=1){
 if(!played.length)return [];
 const up=[...new Set(played)].sort((a,b)=>a-b),spanned=list=>Array.from({length:octaves},(_,o)=>list.map(n=>n+12*o)).flat();
 const name=ARP_TYPES[type];
 if(name==='Chord')return Array.from({length:octaves},(_,o)=>up.map(n=>n+12*o));
 const rising=spanned(up);
 if(name==='Down')return [...rising].reverse().map(n=>[n]);
 if(name==='Up/Down')return [...rising,...[...rising].reverse().slice(1,-1)].map(n=>[n]);
 if(name==='Up/Down 2')return [...rising,...[...rising].reverse()].map(n=>[n]);
 if(name==='As Played')return spanned([...new Set(played)]).map(n=>[n]);
 return rising.map(n=>[n]);
}

/** The rhythm encoder's step pattern: 0 plays every step; any other value a pattern of rests of its own (the same for the same value). */
export function rhythmSteps(value=0){
 const r=rng(value*7919+13);
 return Array.from({length:ARP_STEPS},(_,i)=>({on:value===0||i===0||r()>.4,accent:false,ratchet:false,tie:false}));
}

/** The guide's mutate table: from the encoder value, the semitone offsets a note may be moved by. */
export function mutations(value){
 if(value<=0)return [0];
 if(value<20)return [0,12];
 if(value<64)return [0,12,-12,-7];
 if(value<101)return [0,12,-12,-7,7];
 if(value<116)return [0,12,-12,-7,7,3,4,10];
 return Array.from({length:25},(_,i)=>i-12);
}

export class DeckArp{
 constructor(out,{now=()=>performance.now(),setTimer=(f,ms)=>setTimeout(f,ms),clearTimer=t=>clearTimeout(t)}={}){
  Object.assign(this,{out,now,setTimer,clearTimer});
  this.params={...ARP_DEFAULTS};this.steps=rhythmSteps(0);this.latch=false;
  this.held=new Map();this.order=[];this.velocity=100;this.timer=null;this.offTimers=new Set();this.k=0;this.at=0;this.serial=0;this.mutSeed=1;this.strumAt=-1;
  this.onStep=null;
 }
 /** Settings: any of ARP_DEFAULTS' keys. A new rhythm value rewrites the step pattern, as on the controller. */
 set(changes){
  const p=this.params;
  if('rhythm' in changes&&changes.rhythm!==p.rhythm)this.steps=rhythmSteps(changes.rhythm);
  if('mutate' in changes&&changes.mutate!==p.mutate)this.mutSeed++;
  this.params={...p,...changes};
 }
 setSteps(steps){this.steps=steps;}
 // latch off: only the keys still held go on
 setLatch(on){this.latch=on;if(on)return;const still=new Set([...this.held.values()].flat());this.order=this.order.filter(n=>still.has(n));if(!this.order.length)this.clearNotes();}
 /** Keys down: `key` holds `notes`. With latch on, the first key after all were let go starts a new arpeggio. */
 hold(key,notes,velocity=100){
  if(this.latch&&!this.held.size&&!this.pressing)this.order=[];
  this.pressing=true;this.held.set(key,notes);this.velocity=velocity;this.mutSeed++;
  for(const n of notes)if(!this.order.includes(n))this.order.push(n);
  this.start();
 }
 release(key){
  const notes=this.held.get(key);if(!notes)return;
  this.held.delete(key);if(!this.held.size)this.pressing=false;
  if(this.latch)return;
  const still=new Set([...this.held.values()].flat());
  this.order=this.order.filter(n=>still.has(n)||!notes.includes(n));
  if(!this.order.length)this.clearNotes();
 }
 clearNotes(){this.order=[];this.stop();}
 /** Octave or transpose changed: the notes it holds (and latched ones) move with it, from the next step. */
 transpose(d){if(!d)return;this.order=this.order.map(n=>Math.max(0,Math.min(127,n+d)));for(const [k,ns] of this.held)this.held.set(k,ns.map(n=>Math.max(0,Math.min(127,n+d))));}
 /** The notes it is playing from, lowest first. */
 notes(){return [...this.order];}
 sequence(){
  const {type,octaves,mutate}=this.params,seq=arpSequence(this.order,type,octaves);
  if(ARP_TYPES[type]==='Random'){const r=rng(this.serial*31+7);for(let i=seq.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[seq[i],seq[j]]=[seq[j],seq[i]];}}
  if(mutate>0){const m=mutations(mutate),r=rng(this.mutSeed);return seq.map(step=>step.map(n=>Math.max(0,Math.min(127,n+m[Math.floor(r()*m.length)]))));}
  return seq;
 }
 stepMs(){const {bpm,rate}=this.params;return 60000/bpm*ARP_RATES[rate][1]*4/4;}
 start(){
  if(this.timer!=null||ARP_TYPES[this.params.type]==='Strum')return;
  this.k=0;this.index=0;this.at=this.now();this.tick();
 }
 stop(){
  if(this.timer!=null)this.clearTimer(this.timer);this.timer=null;
  for(const t of this.offTimers)this.clearTimer(t);this.offTimers.clear();
  for(const id of this.sounding??[])this.out.up(id);this.sounding=new Set();
  this.onStep?.(-1);
 }
 play(note,velocity,ms,delay=0){
  const id='arp'+(++this.serial);this.sounding??=new Set();
  const on=()=>{this.out.down(id,note,velocity);this.sounding.add(id);
   const t=this.setTimer(()=>{this.offTimers.delete(t);this.out.up(id);this.sounding.delete(id);},ms);this.offTimers.add(t);};
  if(delay>0){const t=this.setTimer(()=>{this.offTimers.delete(t);on();},delay);this.offTimers.add(t);}else on();
 }
 tick(){
  this.timer=null;
  if(!this.order.length){this.stop();return;}
  const d=this.stepMs(),{gate,swing}=this.params,s=this.k%ARP_STEPS,step=this.steps[s];
  this.onStep?.(s);
  if(step.on){
   const seq=this.sequence(),notes=seq[this.index%seq.length]??[];this.index++;
   const vel=Math.min(127,this.velocity+(step.accent?30:0)),len=d*(step.tie?1.1:Math.max(.05,gate/100));
   for(const n of notes){
    if(step.ratchet){this.play(n,vel,len/2);this.play(n,vel,len/2,d/2);}
    else this.play(n,vel,len);
   }
  }
  // the grid moves on by one step; an even step (the offbeat) is pushed later by positive swing, earlier by negative
  this.k++;this.at+=d;
  const next=this.at+(this.k%2===1?swing/100*d/2:0);
  this.timer=this.setTimer(()=>this.tick(),Math.max(0,next-this.now()));
 }
 /** Strum: the modulation wheel (0–1) plays the held notes as it passes them, up or down. */
 mod(value){
  if(ARP_TYPES[this.params.type]!=='Strum'||!this.order.length)return;
  const seq=arpSequence(this.order,0,this.params.octaves),i=Math.min(seq.length-1,Math.floor(value*seq.length));
  if(i!==this.strumAt){this.strumAt=i;this.play(seq[i][0],this.velocity,400);}
 }
}
