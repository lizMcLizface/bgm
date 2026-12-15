import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import RoutesPanel from './RoutesPanel';
import {graphFromParallel,addNode,removeEdge,addEdge} from './patchGraph';
import {parallelPreset} from './parallelModel';

let container,root;
const button=name=>[...container.querySelectorAll('button')].find(b=>b.textContent.trim()===name||b.getAttribute('aria-label')===name);
const options=name=>[...container.querySelector(`select[aria-label="${name}"]`).options].map(o=>o.textContent);
beforeEach(()=>{globalThis.IS_REACT_ACT_ENVIRONMENT=true;vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});container=document.createElement('div');document.body.append(container);root=createRoot(container);});
afterEach(()=>{act(()=>root.unmount());container.remove();vi.unstubAllGlobals();delete globalThis.IS_REACT_ACT_ENVIRONMENT;});
const show=(graph,props={})=>act(()=>root.render(<RoutesPanel graph={graph} notice="" onEdit={vi.fn(()=>true)} onDeleteUnit={vi.fn()} {...props}/>));

it('lists connections in words and offers only valid ports in its menus',()=>{
 const g=graphFromParallel(parallelPreset());show(g);
 const items=[...container.querySelectorAll('ul[aria-label="Connections"] li span')].map(s=>s.textContent);
 expect(items).toContain('Wet · Delay → Mixer · Wet');expect(items).toContain('Master insert → Master insert · Delay');expect(items).toContain('Master insert · Reverb → Master insert');
 expect(options('Connect from')).toEqual(expect.arrayContaining(['DI-Poly','Wet · Delay','Master insert (send)']));expect(options('Connect from')).not.toContain('Mixer · Wet');
 expect(options('Connect to')).toEqual(expect.arrayContaining(['Wet · Chorus','Mixer · Input 4','Master insert (return)']));expect(options('Connect to')).not.toContain('DI-Poly');
 expect(options('Effect to add')).toEqual(expect.arrayContaining(['Delay','Reverb','Overdrive','Z-plane']));expect(options('Effect to add')).not.toContain('Level');
});
it('sends every edit through onEdit and shows a refusal with its reason',()=>{
 const g=graphFromParallel(parallelPreset()),onEdit=vi.fn(op=>{op(g);return true;});show(g,{onEdit,notice:'Wet · Delay → Mixer · Wet is already connected.'});
 expect(container.querySelector('[role=status]').textContent).toBe('Wet · Delay → Mixer · Wet is already connected.');
 act(()=>button('Remove connection Wet · Delay → Mixer · Wet').click());expect(onEdit).toHaveBeenCalledOnce();
 const result=onEdit.mock.calls[0][0](g);expect(result.graph.edges).toHaveLength(g.edges.length-1);
 act(()=>button('Connect').click());expect(onEdit).toHaveBeenCalledTimes(2);expect(onEdit.mock.calls[1][0](g).graph.edges.length).toBe(g.edges.length+1);
});
it('adds an effect into a chosen connection, shows where every effect sits and leaves rack units to their own view',()=>{
 const g0=graphFromParallel(parallelPreset()),added=addNode(g0,'delay'),onEdit=vi.fn(()=>true),onDeleteUnit=vi.fn(),onShowNode=vi.fn();show(added.graph,{onEdit,onDeleteUnit,onShowNode});
 expect(container.textContent).toContain('How routing works');
 const row=name=>[...container.querySelectorAll('ul[aria-label="Effects"] li')].find(li=>li.querySelector('b')?.textContent===name);
 expect(row('Delay 2').textContent).toContain('silent: not connected');expect(row('Wet · Delay').textContent).toContain('Wet · Vibrato → Mixer · Wet');
 act(()=>button('Show pedal').click());expect(onShowNode).toHaveBeenCalledWith('delay-2');
 expect(options('Connection to insert it into')).toEqual(expect.arrayContaining(['Wet · Delay → Mixer · Wet','Nowhere yet (I will connect it)']));
 act(()=>{const el=container.querySelector('select[aria-label="Connection to insert it into"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,'wet.delay:audio.out>strip.wet:audio.in');el.dispatchEvent(new Event('change',{bubbles:true}));});
 act(()=>button('Add').click());const r=onEdit.mock.calls.at(-1)[0](added.graph);
 expect(r.graph.edges.map(e=>`${e.from.node}>${e.to.node}`)).toEqual(expect.arrayContaining(['wet.delay>delay-3','delay-3>strip.wet']));expect(onShowNode).toHaveBeenLastCalledWith('delay-3');
 act(()=>button('Delete Wet · Delay').click());expect(onDeleteUnit).toHaveBeenCalledWith(expect.objectContaining({id:'wet.delay'}));
 act(()=>button('Delete Delay 2').click());expect(onEdit.mock.calls.at(-1)[0](added.graph).graph.nodes.some(n=>n.id==='delay-2')).toBe(false);
 const wired=addEdge(removeEdge(g0,'wet.delay:audio.out>strip.wet:audio.in').graph,'wet.chorus','strip.wet').graph;show(wired);expect(container.textContent).toContain('Wet · Chorus → Mixer · Wet');
});
