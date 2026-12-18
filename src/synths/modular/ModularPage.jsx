import React,{useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {LabMidi,bindLabKeyboard,mapVelocity} from '../../labs/input';
import StageKeys from '../ui/StageKeys';
import SetupPopover from '../ui/SetupPopover';
import {AutoPlay,ChordChips,AutoPlayBox} from '../ui/PhraseDock';
import KeybedDeck from '../ui/KeybedDeck';
import {useDeck,deckContext} from '../ui/useDeck';
import {createPhraseRunner,phraseForCode} from '../ui/phraseRunner';
import {SETUP,SETUP_KEY,CURVES,computerKeyVelocity,migrateSetup} from '../ui/setup';
import {Ribbon,TouchPad} from '../ui/controls';
import {recalledContext} from '../../app/auditionPhrases';
import {buildContext,DEFAULT_HARMONY} from '../../app/harmonyContext';
import {load,save} from '../storage';
import {MODULES} from './modules.js';
import {SYSTEM55,orient,addCable,cleanPatch,cableId,pluggedJacks,jackSpec} from './rack.js';
import {PATCHES} from './patches.js';
import {ModularEngine} from './engine.js';
import {Panel,HP,PANEL_H} from './Panel';
import './modular.css';

const CURRENT_KEY='synths:modular:patch',MINE_KEY='synths:modular:mine',VIEW_KEY='synths:modular:view';
const ROW_GAP=14,RACK_PAD=12;
const COLORS={audio:['#e8b23a','#f08a3c','#e6d34a'],cv:['#3fa9e0','#4fc3b0','#7d8cf0'],gate:['#e0525f','#d55bb0','#f07070']};
const pick=list=>list[Math.floor(Math.random()*list.length)];
const cableColor=from=>pick(COLORS[jackSpec(from.m,from.j)?.sig]??COLORS.cv);
// a cable saved without a colour gets one from its signal type, the same one every time
const autoColor=c=>{const list=COLORS[jackSpec(c.from.m,c.from.j)?.sig]??COLORS.cv,id=cableId(c);let h=0;for(const ch of id)h=(h*31+ch.charCodeAt(0))>>>0;return list[h%list.length];};
const RACK_W=Math.max(...SYSTEM55.map(row=>row.reduce((t,m)=>t+MODULES[m.type].hp,0)))*HP+RACK_PAD*2;
const RACK_H=SYSTEM55.length*PANEL_H+(SYSTEM55.length-1)*ROW_GAP+RACK_PAD*2;

// a cable hanging between two points: it sags more the longer it is
function cablePath(a,b){const d=Math.hypot(b.x-a.x,b.y-a.y),sag=Math.min(180,30+d*0.3);return `M${a.x} ${a.y} C${a.x} ${a.y+sag} ${b.x} ${b.y+sag} ${b.x} ${b.y}`;}

export default function ModularPage(){
 const [patch,setPatch]=useState(()=>cleanPatch(load(CURRENT_KEY,null)??PATCHES[0]));
 const [mine,setMine]=useState(()=>load(MINE_KEY,[])||[]);
 const [view,setView]=useState(()=>({zoom:0,cables:'solid',...(load(VIEW_KEY,{})||{})}));
 const [power,setPower]=useState(false),[error,setError]=useState('');
 const [lights,setLights]=useState({});
 const [status,setStatus]=useState('Drag from a jack to another to patch. Drag a plugged input away to unplug. Click a cable and press Delete to remove it.');
 const [drag,setDrag]=useState(null),[selected,setSelected]=useState(null),[midi,setMidi]=useState('');
 const [pos,setPos]=useState({}),[fit,setFit]=useState(1),[held,setHeld]=useState([]);
 const engine=useRef(null),inner=useRef(null),scroller=useRef(null),patchRef=useRef(patch),notes=useRef([]),fileRef=useRef(null);
 patchRef.current=patch;

 const zoom=view.zoom||fit;

 useEffect(()=>{save(CURRENT_KEY,patch);},[patch]);
 useEffect(()=>{save(VIEW_KEY,view);},[view]);
 useEffect(()=>()=>engine.current?.close(),[]);

 // the zoom that fits the rack's width in the window
 useLayoutEffect(()=>{const el=scroller.current;if(!el)return;const ro=new ResizeObserver(()=>setFit(Math.max(0.35,Math.min(1.5,(el.clientWidth-4)/RACK_W))));ro.observe(el);return ()=>ro.disconnect();},[]);
 // where every jack sits, in unscaled rack coordinates
 const measure=useCallback(()=>{
  const root=inner.current;if(!root)return;const r=root.getBoundingClientRect(),z=r.width/RACK_W,out={};
  for(const el of root.querySelectorAll('[data-jack]')){const b=el.getBoundingClientRect();out[el.dataset.jack]={x:(b.left+b.width/2-r.left)/z,y:(b.top+b.height/2-r.top)/z};}
  setPos(out);
 },[]);
 useLayoutEffect(()=>{measure();},[measure,zoom]);
 useEffect(()=>{document.fonts?.ready.then(measure);window.addEventListener('resize',measure);return ()=>window.removeEventListener('resize',measure);},[measure]);

 const startAudio=useCallback(async()=>{
  if(engine.current?.ctx){await engine.current.resume();setPower(true);return engine.current;}
  const e=engine.current=new ModularEngine({onState:(id,s)=>setLights(l=>({...l,[id]:{...l[id],...s}}))});
  try{await e.start(patchRef.current);setPower(true);setError('');}
  catch(err){setError(String(err?.message||err));engine.current=null;return null;}
  return e;
 },[]);
 const togglePower=async()=>{if(power){await engine.current?.suspend();setPower(false);}else{await startAudio();connectMidi();}};

 // ---- keyboard: last-note priority, as a monophonic Moog keyboard. The keybed, its setup, the phrases and the chord strip
 // are the ones every /synths page shares.
 const [setup,setSetup]=useState(()=>({...SETUP,...migrateSetup(load(SETUP_KEY,{}))}));
 const setupRef=useRef(setup);setupRef.current=setup;
 useEffect(()=>{save(SETUP_KEY,{...load(SETUP_KEY,{}),...setup});},[setup]);
 const [showSetup,setShowSetup]=useState(false);
 const [audition,setAudition]=useState(()=>({follow:true,...DEFAULT_HARMONY,...load('synths:audition',{})}));
 // the controller deck: every key goes through it (useDeck.js); one voice, so its chords and parts end in last-note priority
 const decked=useDeck({shown:!!setup.keysDeck,a:{down:(id,n,v)=>press(id,n,v),up:id=>release(id)},velocity:v=>mapVelocity(v,CURVES[setupRef.current.velocity]??CURVES.normal),audioContext:()=>engine.current?.ctx});
 const deckKey=decked.deck?.own?`${decked.deck.tonic}|${decked.deck.steps?.join()}|${decked.deck.scaleName}`:'';
 const context=useMemo(()=>deckContext(decked.deck,audition.follow?recalledContext():buildContext(audition,{limit:Infinity}),audition.progression),[audition,deckKey]);// eslint-disable-line react-hooks/exhaustive-deps
 const contextRef=useRef(context);contextRef.current=context;
 const changeAudition=next=>{setAudition(next);save('synths:audition',next);};
 const [chordPick,setChordPick]=useState(0),[phrasePlaying,setPhrasePlaying]=useState(null);
 // the keybox keeps its own width (at least its header row); in a narrower window it is scaled down to fit, as the other pages' desks do
 const footRef=useRef(null),[keyZoom,setKeyZoom]=useState(1);
 useLayoutEffect(()=>{
  const foot=footRef.current;if(!foot)return;
  const fitKeys=()=>{const box=foot.querySelector('.keybox');if(!box)return;const avail=foot.clientWidth-24,natural=box.offsetWidth+40;setKeyZoom(Math.max(0.4,Math.min(1,avail/natural)));};
  const ro=new ResizeObserver(fitKeys);ro.observe(foot);const box=foot.querySelector('.keybox');if(box)ro.observe(box);fitKeys();return ()=>ro.disconnect();
 },[setup.keysSize]);
 const velocity=useCallback(v=>mapVelocity(v,CURVES[setupRef.current.velocity]??CURVES.normal),[]);

 const press=useCallback(async(id,note,velocity=0.7)=>{
  const e=engine.current?.ctx?engine.current:await startAudio();if(!e)return;
  const legato=notes.current.length>0;notes.current=[...notes.current.filter(n=>n.id!==id),{id,note,velocity}];
  e.keys()?.on(note,velocity??0.7,legato);setHeld(notes.current.map(n=>n.note));
 },[startAudio]);
 const release=useCallback(id=>{
  if(!notes.current.some(n=>n.id===id))return;
  notes.current=notes.current.filter(n=>n.id!==id);setHeld(notes.current.map(n=>n.note));
  const k=engine.current?.keys();if(!k)return;
  const top=notes.current.at(-1);if(top)k.on(top.note,top.velocity,true);else k.off();
 },[]);
 const panic=useCallback(()=>{notes.current=[];setHeld([]);engine.current?.keys()?.off();},[]);
 // bends add (ribbon + MIDI wheel), modulation takes the larger of the wheel and the pad
 const sources=useRef({ribbon:0,wheel:0,wheelMod:0,padMod:0});
 const source=useCallback((name,v)=>{const s=sources.current;s[name]=v;const k=engine.current?.keys();k?.bend?.(s.ribbon+s.wheel);k?.mod(Math.max(s.wheelMod,s.padMod));},[]);
 const performer=useMemo(()=>({down:(id,n,v)=>press(id,n,v),up:id=>release(id)}),[press,release]);
 const phrases=useMemo(()=>createPhraseRunner(performer,{context:()=>contextRef.current,onState:setPhrasePlaying}),[performer]);
 const playPhrase=useCallback(async id=>{if(!engine.current?.ctx&&!await startAudio())return;phrases.play(id);},[phrases,startAudio]);
 useEffect(()=>{
  const keyboard=bindLabKeyboard(window,{on:(id,n)=>decked.play(id,n,computerKeyVelocity(setupRef.current)),off:decked.stop,panic,
   octave:()=>Math.floor(setupRef.current.keysLow/12)-1,shift:d=>setSetup(s=>({...s,keysLow:Math.min(84,Math.max(24,s.keysLow+12*d))}))});
  // 1-5 play the phrases, Escape stops them
  const phraseKey=e=>{
   if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.target?.closest?.('input,select,textarea,[contenteditable=true]'))return;
   const id=phraseForCode(e.code);
   if(id){e.preventDefault();playPhrase(id);}else if(e.key==='Escape')phrases.stop();
  };
  window.addEventListener('keydown',phraseKey);
  return ()=>{keyboard();window.removeEventListener('keydown',phraseKey);phrases.stop();};
 },[press,release,panic,phrases,playPhrase]);
 const midiRef=useRef(null);
 const [midiInfo,setMidiInfo]=useState({inputs:[],status:'Not connected.'});
 const connectMidi=useCallback(async()=>{
  if(!midiRef.current){
   const m=midiRef.current=new LabMidi({on:(id,n,v)=>decked.play(id,n,velocity(v)),off:decked.stop,sustain:()=>{},panic,
    control:(kind,v)=>{if(kind==='motion')source('wheelMod',v);else if(kind==='bend')source('wheel',v/2*setupRef.current.wheelRange);},
    onStatus:inputs=>{setMidiInfo({inputs,status:inputs.length?`${inputs.length} MIDI input${inputs.length>1?'s':''} connected.`:'MIDI ready · plug in your piano.'});setMidi(inputs.length?inputs.map(i=>i.name).join(', '):'');}});
   m.selected=setupRef.current.midiDevice;m.channel=setupRef.current.midiChannel;
  }
  try{await midiRef.current.connect();}catch(e){setMidiInfo(s=>({...s,status:e.message}));}
 },[press,release,panic,velocity,source]);
 useEffect(()=>()=>midiRef.current?.dispose(),[]);
 const updateSetup=(key,value)=>{
  setSetup(s=>({...s,[key]:value}));
  if(key==='midiDevice'&&midiRef.current){panic();midiRef.current.selected=value;}
  if(key==='midiChannel'&&midiRef.current){panic();midiRef.current.channel=value;}
 };

 // ---- params and patches
 const onParam=useCallback((id,key,value)=>{
  setPatch(p=>{const params={...p.params,[id]:{...p.params[id],[key]:value}};engine.current?.set(id,params[id]);return {...p,params};});
 },[]);
 const onAction=useCallback((id,a)=>{engine.current?.action(id,a);},[]);
 const setCables=useCallback(fn=>setPatch(p=>{const cables=fn(p.cables);engine.current?.sync(cables);return {...p,cables};}),[]);
 const loadPatch=next=>{
  const p=cleanPatch(next);setPatch(p);setSelected(null);setLights({});
  const e=engine.current;if(e?.ctx){for(const [id,v] of Object.entries(p.params))e.set(id,v);e.sync(p.cables);}
  setStatus(next.info??p.name);
 };
 const choose=e=>{const v=e.target.value;if(v.startsWith('f:'))loadPatch(PATCHES[Number(v.slice(2))]);else if(v.startsWith('m:'))loadPatch(mine[Number(v.slice(2))]);};
 const saveMine=()=>{const name=window.prompt('Name this patch',patch.name==='Untitled'||PATCHES.some(p=>p.name===patch.name)?'My patch':patch.name);if(!name)return;
  const entry={...patch,name},list=[...mine.filter(m=>m.name!==name),entry];setMine(list);save(MINE_KEY,list);setPatch(entry);setStatus(`Saved "${name}" in this browser.`);};
 const exportPatch=()=>{const blob=new Blob([JSON.stringify({format:'calmbgm-modular',version:1,rack:'system55',...patch},null,1)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(patch.name||'patch').replace(/[^\w-]+/g,'_')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
 const importPatch=async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{loadPatch(JSON.parse(await f.text()));}catch{setStatus('That file is not a patch.');}};

 // ---- cables
 const plugged=useMemo(()=>pluggedJacks(patch.cables),[patch.cables]);
 const toEnd=k=>{const [m,j]=k.split('.');return {m,j};};
 // the jack at a point, looking through any cable drawn over it (cables hang above the panels)
 const jackAt=(x,y)=>{for(const el of document.elementsFromPoint(x,y)){const d=el.closest?.('[data-drop]');if(d)return d;}return null;};
 const rackPoint=e=>{const r=inner.current.getBoundingClientRect(),z=r.width/RACK_W;return {x:(e.clientX-r.left)/z,y:(e.clientY-r.top)/z};};
 const onJackDown=useCallback((e,end)=>{
  if(e.button>0)return;e.preventDefault();e.stopPropagation();setSelected(null);
  const spec=jackSpec(end.m,end.j);let fixed=end,color=null;
  // pulling the plug out of an input picks up that cable by its other end
  if(spec.dir==='in'){const c=patchRef.current.cables.find(x=>x.to.m===end.m&&x.to.j===end.j);if(c){fixed=c.from;color=c.color;setCables(cs=>cs.filter(x=>cableId(x)!==cableId(c)));}}
  const d={fixed,color:color??(spec.dir==='in'?pick(COLORS.cv):cableColor(end)),at:rackPoint(e)};
  setDrag(d);
  // the window listeners go on now, not after the next render, so a quick drag cannot let go before they listen
  const move=ev=>setDrag(x=>x&&{...x,at:rackPoint(ev)});
  const up=ev=>{
   window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);
   setDrag(null);
   const el=ev.type==='pointerup'?jackAt(ev.clientX,ev.clientY):null;
   if(!el)return;
   const c=orient(d.fixed,toEnd(el.dataset.drop));
   if(c){setCables(cs=>addCable(cs,{...c,color:d.color}));const a=jackSpec(c.from.m,c.from.j),b=jackSpec(c.to.m,c.to.j);setStatus(`Patched ${c.from.m} ${a.label} → ${c.to.m} ${b.label}`);}
  };
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
 },[setCables]);
 const jackState=useCallback(k=>{if(!drag)return '';const fk=drag.fixed.m+'.'+drag.fixed.j;if(k===fk)return 'from';return orient(drag.fixed,toEnd(k))?'ok':'no';},[drag]);
 useEffect(()=>{
  const key=e=>{if(!selected||e.target.closest?.('input,textarea,select'))return;if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();setCables(cs=>cs.filter(c=>cableId(c)!==selected));setSelected(null);}else if(e.key==='Escape')setSelected(null);};
  window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);
 },[selected,setCables]);

 const onHover=useCallback(t=>setStatus(t),[]);
 const cablesClass='mc-layer '+view.cables;
 const setZoom=z=>setView(v=>({...v,zoom:z}));
 const current=PATCHES.findIndex(p=>p.name===patch.name),mineIndex=mine.findIndex(m=>m.name===patch.name);

 return <div className="modular">
  <header className="mod-head">
   <a className="mod-back" href={import.meta.env.BASE_URL+'synths/'}>‹ Synths</a>
   <h1>System 55 <small>modular</small></h1>
   <button type="button" className={'mod-power'+(power?' on':'')} onClick={togglePower} aria-pressed={power} title="Start or pause audio">{power?'Power on':'Power'}</button>
   <label className="mod-patch">Patch <select value={current>=0?'f:'+current:mineIndex>=0?'m:'+mineIndex:''} onChange={choose}>
    {current<0&&mineIndex<0&&<option value="">{patch.name} (edited)</option>}
    <optgroup label="Built in">{PATCHES.map((p,i)=><option key={p.name} value={'f:'+i}>{p.name}</option>)}</optgroup>
    {mine.length>0&&<optgroup label="Saved">{mine.map((p,i)=><option key={p.name} value={'m:'+i}>{p.name}</option>)}</optgroup>}
   </select></label>
   <button type="button" onClick={saveMine}>Save</button>
   <button type="button" onClick={exportPatch}>Export</button>
   <button type="button" onClick={()=>fileRef.current?.click()}>Import</button><input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={importPatch}/>
   <button type="button" aria-pressed={showSetup} aria-label="Setup" title="Setup: MIDI, the keybed and the computer keys" onClick={()=>setShowSetup(v=>!v)}>⚙</button>
   <button type="button" onClick={()=>{phrases.stop();panic();}} title="Silence the keys (Esc stops a phrase)">Panic</button>
   <span className="mod-view">
    <button type="button" onClick={()=>setView(v=>({...v,cables:v.cables==='solid'?'faded':v.cables==='faded'?'hidden':'solid'}))} title="Cable visibility">Cables: {view.cables}</button>
    <button type="button" onClick={()=>setZoom(Math.max(0.35,zoom/1.15))} aria-label="Zoom out">−</button>
    <button type="button" onClick={()=>setZoom(0)} className={view.zoom?'':'on'}>Fit</button>
    <button type="button" onClick={()=>setZoom(Math.min(2.5,zoom*1.15))} aria-label="Zoom in">+</button>
   </span>
  </header>
  <p className="mod-status" aria-live="polite">{error?<span className="err">{error}</span>:status}</p>
  <div className="mod-scroll" ref={scroller} onPointerDown={e=>{if(!e.target.closest('.mc-hit'))setSelected(null);}}>
   <div className="mod-sizer" style={{width:RACK_W*zoom,height:RACK_H*zoom}}>
    <div className={'mod-rack'+(drag?' dragging':'')} ref={inner} style={{width:RACK_W,height:RACK_H,transform:`scale(${zoom})`}}>
     {SYSTEM55.map((row,r)=><div className="mod-row" key={r} style={{top:RACK_PAD+r*(PANEL_H+ROW_GAP),height:PANEL_H}}>
      {row.map(mod=><Panel key={mod.id} mod={mod} params={patch.params[mod.id]} lights={lights[mod.id]} plugged={plugged} dragging={!!drag} jackState={jackState}
       onParam={onParam} onAction={onAction} onJackDown={onJackDown} onHover={onHover}/>)}
     </div>)}
     <svg className={cablesClass} width={RACK_W} height={RACK_H} viewBox={`0 0 ${RACK_W} ${RACK_H}`}>
      {patch.cables.map(c=>{const a=pos[c.from.m+'.'+c.from.j],b=pos[c.to.m+'.'+c.to.j];if(!a||!b)return null;const id=cableId(c),d=cablePath(a,b),sel=selected===id;
       return <g key={id} className={'mc'+(sel?' sel':'')} style={{'--c':c.color??autoColor(c)}}>
        <path className="mc-shadow" d={d}/><path className="mc-wire" d={d}/>
        <path className="mc-hit" d={d} onPointerMove={e=>{const j=jackAt(e.clientX,e.clientY);e.currentTarget.style.cursor=j?'grab':'';}}
         onPointerDown={e=>{const j=jackAt(e.clientX,e.clientY);if(j){onJackDown(e,toEnd(j.dataset.drop));return;}e.stopPropagation();setSelected(id);setStatus(`Cable ${c.from.m} ${jackSpec(c.from.m,c.from.j).label} → ${c.to.m} ${jackSpec(c.to.m,c.to.j).label}. Delete to remove.`);}} onDoubleClick={e=>{if(jackAt(e.clientX,e.clientY))return;setCables(cs=>cs.filter(x=>cableId(x)!==id));setSelected(null);}}/>
        <circle className="mc-plug" cx={a.x} cy={a.y} r={5}/><circle className="mc-plug" cx={b.x} cy={b.y} r={5}/>
       </g>;})}
      {drag&&pos[drag.fixed.m+'.'+drag.fixed.j]&&<g className="mc live" style={{'--c':drag.color}}><path className="mc-shadow" d={cablePath(pos[drag.fixed.m+'.'+drag.fixed.j],drag.at)}/><path className="mc-wire" d={cablePath(pos[drag.fixed.m+'.'+drag.fixed.j],drag.at)}/><circle className="mc-plug" cx={drag.at.x} cy={drag.at.y} r={5}/></g>}
     </svg>
    </div>
   </div>
  </div>
  {showSetup&&<SetupPopover midi={midiInfo} setup={setup} updateSetup={updateSetup} connectMidi={connectMidi} audio={{state:power?'on':'off',message:''}} start={togglePower} onClose={()=>setShowSetup(false)}/>}
  <footer className="perform mod-perform" ref={footRef}>
   <div className="mod-keyscale" style={{zoom:keyZoom}}><StageKeys size={setup.keysSize} controls={setup.keysControls} low={setup.keysLow} onLow={v=>updateSetup('keysLow',v)} onLayout={updateSetup}
    {...decked.lit(held)} context={context} chord={chordPick} keyFor={decked.keyFor} deckShown={!!setup.keysDeck}
    deck={<KeybedDeck autoplay={<AutoPlayBox inDeck playing={phrasePlaying} onPlay={playPhrase} onStop={()=>phrases.stop()} context={context} audition={audition} onAudition={changeAudition} deckScale={decked.deck?.own?decked.deck:null} chordPick={chordPick} onChordPick={i=>setChordPick(p=>p===i?0:i)}/>} context={context} {...decked.deckProps}/>}
    onDown={(id,n,v)=>decked.play(id,n,velocity(v??.75))} onUp={decked.stop} onMod={v=>{source('wheelMod',v);decked.mod(v);}}
    left={<Ribbon vertical range={setup.ribbonRange} onBend={b=>source('ribbon',b)}/>}
    right={<TouchPad onTouch={(pressure,mod)=>source('padMod',mod)}/>}
    head={setup.keysDeck?null:<>
     <AutoPlay playing={phrasePlaying} onPlay={playPhrase} onStop={()=>phrases.stop()}/>
     <ChordChips context={context} chordPick={chordPick} onChordPick={i=>setChordPick(p=>p===i?0:i)} audition={audition} onAudition={changeAudition}/>
    </>}/></div>
   <p className="dock-keys stage-help">Keys: 1–5 phrases · Esc stops · A S D F G H J K play notes (W E T Y U black keys) · Z X octave{midi?` · MIDI: ${midi}`:' · your MIDI keyboard plays too'}</p>
  </footer>
 </div>;
}
