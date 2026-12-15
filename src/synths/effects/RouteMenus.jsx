import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {useDesk} from '../ui/Desk';
import {BLOCKS} from './rackParts';
import {addEdge,connectSources,connectTargets,edgeKey,nodeLabel,paletteKinds,removeEdge} from './patchGraph';

// The routing graph and its editor, for the from → to labels on every box. A context and not props: the effect boxes are memoized for their
// meters and would not re-render when only their connections change.
export const RoutingContext=createContext(null);
// names as the boxes show them: the serial rack's units by their box name ("Equalizer"), everything else by its graph label
const BOX_NAMES=Object.fromEntries(BLOCKS.map(b=>[b.id,b.name]));
const NAME=n=>n.kind==='master.insert'?'Master insert':n.id.startsWith('main.')&&BOX_NAMES[n.kind]?BOX_NAMES[n.kind]:nodeLabel(n);
// the rack's own trims and dry path are wiring, not boxes: the label looks through them to the next real box
const through=(graph,id,side,seen=new Set())=>{
 const next=graph.edges.filter(e=>side==='in'?e.to.node===id:e.from.node===id).map(e=>graph.nodes.find(n=>n.id===(side==='in'?e.from.node:e.to.node))).filter(Boolean);
 return next.flatMap(n=>n.kind!=='gain'?[n]:seen.has(n.id)?[]:(seen.add(n.id),through(graph,n.id,side,seen)));
};

// A small floating menu in the page (not inside the zoomed desk), closed by Escape or a click elsewhere.
function Popover({at,onClose,label,children}){
 const ref=useRef(null);
 useEffect(()=>{
  const away=e=>{if(!ref.current?.contains(e.target))onClose();},key=e=>{if(e.key==='Escape')onClose();};
  document.addEventListener('pointerdown',away,true);document.addEventListener('keydown',key);
  return ()=>{document.removeEventListener('pointerdown',away,true);document.removeEventListener('keydown',key);};
 },[onClose]);
 useEffect(()=>{ref.current?.querySelector('button,input')?.focus();},[]);
 const x=Math.min(at.x,window.innerWidth-260),y=Math.min(at.y,window.innerHeight-40);
 return createPortal(<div ref={ref} className="route-pop" role="dialog" aria-label={label} style={{left:Math.max(4,x),top:Math.max(4,y)}}>{children}</div>,document.body);
}

/**
 * The box header's "from → to" label, made clickable: the left name is what feeds the effect, the right name where it goes. Clicking
 * either side lists what may be connected there; ticking a row connects it, unticking removes it. A side with nothing connected
 * reads "Nothing" in the warning colour (the effect is silent).
 */
export function NodeRoute({ids,name=null}){
 const routing=useContext(RoutingContext),[open,setOpen]=useState(null);
 const node=routing&&ids.map(id=>routing.graph.nodes.find(n=>n.id===id)).find(Boolean);
 // a box whose unit is not in the graph (the catalog's spare pedals) keeps the plain label it always had
 if(!node)return <div className="effect-box-route" title="Not in chain"><span>Not in chain</span></div>;
 const {graph,edit}=routing,id=node.id;
 const into=graph.edges.filter(e=>e.to.node===id),out=graph.edges.filter(e=>e.from.node===id);
 const title=name??nodeLabel(node);
 const end=side=>{
  const others=[...new Map(through(graph,id,side).map(n=>[n.id,n])).values()],on=others.length>0,text=on?others.map(NAME).join(' + '):'Nothing';
  return <button type="button" className={`route-end${on?'':' is-open'}`} aria-label={`${title} ${side==='in'?'input from':'output to'} ${text}: change`} title={`${side==='in'?'From':'To'} ${text} · click to change`}
   onClick={e=>{const r=e.currentTarget.getBoundingClientRect();setOpen({side,at:{x:side==='in'?r.left:r.right-240,y:r.bottom+4}});}}><b>{text}</b></button>;
 };
 let menu=null;
 if(open){
  const inSide=open.side==='in';
  // candidates that would pass validation, plus whatever is connected now (always removable)
  const valid=inSide?connectSources(graph).filter(n=>n.id!==id&&!addEdge(graph,n.id,id).error):connectTargets(graph,id);
  const current=(inSide?into:out).map(e=>({edge:e,node:graph.nodes.find(n=>n.id===(inSide?e.from.node:e.to.node))}));
  const rows=[...current,...valid.filter(n=>!current.some(c=>c.node.id===n.id)).map(n=>({node:n,edge:null}))];
  const toggle=row=>edit(g=>row.edge?removeEdge(g,edgeKey(row.edge)):inSide?addEdge(g,row.node.id,id):addEdge(g,id,row.node.id));
  menu=<Popover at={open.at} onClose={()=>setOpen(null)} label={`${nodeLabel(node)} ${inSide?'input':'output'}`}>
   <b>{inSide?`Into ${nodeLabel(node)} from`:`${nodeLabel(node)} out to`}</b>
   {rows.length?<ul>{rows.map(row=><li key={row.node.id}><label><input type="checkbox" checked={!!row.edge} onChange={()=>toggle(row)}/> {NAME(row.node)}{row.node.kind==='master.insert'?inSide?' (send)':' (return)':''}</label></li>)}</ul>:<p>Nothing can be connected here without making a loop.</p>}
  </Popover>;
 }
 return <div className="effect-box-route" aria-label={`${title} chain neighbours`}>{end('in')}<em aria-hidden="true">→</em>{end('out')}{menu}</div>;
}

/**
 * Right-click on empty desk: a menu of effects; the chosen one is added unconnected where the menu was opened (its label then shows
 * it is not wired yet). Rendered inside the Desk so it can turn the click into desk coordinates.
 */
export function DeskAddMenu({onAdd}){
 const desk=useDesk(),[open,setOpen]=useState(null);
 useEffect(()=>{
  const view=desk.el?.closest('.desk-view');if(!view)return;
  const menu=e=>{
   if(!e.target.matches('.desk-view,.desk,.desk-home'))return; // only the background; boxes keep their own right-drag rotation
   e.preventDefault();const o=desk.origin(),z=desk.zoom||1;
   setOpen({at:{x:e.clientX,y:e.clientY},pos:{x:Math.round((e.clientX-o.left)/z),y:Math.round((e.clientY-o.top)/z)}});
  };
  view.addEventListener('contextmenu',menu);return ()=>view.removeEventListener('contextmenu',menu);
 },[desk,desk.el]);
 if(!open)return null;
 return <Popover at={open.at} onClose={()=>setOpen(null)} label="Add an effect here">
  <b>Add an effect here</b>
  <div className="route-pop-grid">{paletteKinds().map(kind=><button type="button" key={kind} onClick={()=>{onAdd(kind,open.pos);setOpen(null);}}>{nodeLabel({id:kind,kind})}</button>)}</div>
  <p>It arrives unconnected: click the names in its header to wire it in.</p>
 </Popover>;
}
