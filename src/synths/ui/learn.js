// Learn: point at a control to choose its parameter. While learning, a press on any control that names its parameter (data-key, see
// controls.jsx) picks that parameter instead of moving the control. Controls `accept` takes are marked .learnable, the rest .unlearnable
// (dimmed by the page's CSS), and the page gets class .learning on <html>. Escape, or a press outside any control, ends it without a pick.
// Generic on purpose: a sequencer track's destination today, a controller's knob assignment later.

/**
 * @param {{accept:(key:string)=>boolean, onPick:(key:string)=>void, onEnd?:()=>void, ignore?:Element|null, root?:Document}} options
 *   `ignore` is a region (the box that started learning) whose presses act normally and do not end learning.
 * @returns {() => void} stops learning
 */
export function startLearn({accept,onPick,onEnd,ignore=null,root=document}){
 const marked=[...root.querySelectorAll('[data-key]')];
 for(const el of marked)el.classList.add(accept(el.dataset.key)?'learnable':'unlearnable');
 root.documentElement.classList.add('learning');
 let done=false;
 const stop=()=>{
  if(done)return;done=true;
  root.removeEventListener('pointerdown',down,true);
  root.removeEventListener('keydown',key,true);
  for(const el of marked)el.classList.remove('learnable','unlearnable');
  root.documentElement.classList.remove('learning');
  onEnd?.();
 };
 const down=e=>{
  if(ignore?.contains(e.target))return;
  const el=e.target.closest?.('[data-key]');
  // the press is the pick: the control itself must not move
  e.preventDefault();e.stopPropagation();
  if(el&&accept(el.dataset.key))onPick(el.dataset.key);
  stop();
 };
 const key=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();stop();}};
 root.addEventListener('pointerdown',down,true);
 root.addEventListener('keydown',key,true);
 return stop;
}
