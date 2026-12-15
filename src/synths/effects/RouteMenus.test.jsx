import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {NodeRoute,RoutingContext} from './RouteMenus';
import {graphFromParallel,addNode} from './patchGraph';
import {parallelPreset} from './parallelModel';

let container,root;
beforeEach(()=>{globalThis.IS_REACT_ACT_ENVIRONMENT=true;container=document.createElement('div');document.body.append(container);root=createRoot(container);});
afterEach(()=>{act(()=>root.unmount());container.remove();document.querySelectorAll('.route-pop').forEach(p=>p.remove());delete globalThis.IS_REACT_ACT_ENVIRONMENT;});
const show=(graph,ids,edit=vi.fn(()=>true))=>{act(()=>root.render(<RoutingContext.Provider value={{graph,edit}}><NodeRoute ids={ids}/></RoutingContext.Provider>));return edit;};
const jack=side=>container.querySelectorAll('.route-end')[side==='in'?0:1];
const rows=()=>[...document.querySelectorAll('.route-pop li label')];

it('marks both ends of the header label of an unconnected effect and wires it from the jack menus',()=>{
 const added=addNode(graphFromParallel(parallelPreset()),'delay'),edit=show(added.graph,['delay-2']);
 expect(jack('in').className).toContain('is-open');expect(jack('out').className).toContain('is-open');expect(jack('in').textContent).toBe('Nothing');expect(jack('in').getAttribute('aria-label')).toBe('Delay 2 input from Nothing: change');
 act(()=>jack('out').click());expect(rows().map(r=>r.textContent.trim())).toEqual(expect.arrayContaining(['Mixer · Wet','Master insert (return)']));
 act(()=>rows().find(r=>r.textContent.trim()==='Mixer · Wet').querySelector('input').click());
 const r=edit.mock.calls.at(-1)[0](added.graph);expect(r.graph.edges.some(e=>e.from.node==='delay-2'&&e.to.node==='strip.wet')).toBe(true);
});
it('names connected ends and unticks to disconnect; unknown boxes get no jacks',()=>{
 const g=graphFromParallel(parallelPreset()),edit=show(g,['wet.delay']);
 expect(jack('in').textContent).toBe('Wet · Vibrato');expect(jack('out').textContent).toBe('Mixer · Wet');expect(jack('out').className).not.toContain('is-open');
 act(()=>jack('in').click());const vib=rows().find(r=>r.textContent.trim()==='Wet · Vibrato').querySelector('input');expect(vib.checked).toBe(true);
 act(()=>vib.click());expect(edit.mock.calls.at(-1)[0](g).graph.edges.some(e=>e.from.node==='wet.vibrato'&&e.to.node==='wet.delay')).toBe(false);
 act(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})));expect(document.querySelector('.route-pop')).toBeNull();
 show(g,['main.delay']);expect(container.querySelector('.route-end')).toBeNull();expect(container.textContent).toBe('Not in chain');
});
