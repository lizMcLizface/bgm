import {POLY} from '../diy/patches';

// Reuse factory and translated library sounds; only the desk's source changes.
export const BENCH_SOUNDS=['Starmap Void','Chip Bass','Bell Lead','Pitched Rain','Warm Organ','Neon Blues Lead','LFO Motion'].map(name=>POLY.presets.find(p=>p.name===name));

/** Seven sounds that show what a synth does: DI-Poly's bench picks, else the first sound of each of its categories (Init left out),
 *  then the second of each, and so on, until there are seven. */
export function benchSoundsFor(synth){
 if(synth.id==='poly')return BENCH_SOUNDS;
 const cats=(synth.categories??[]).map(c=>c.id).filter(id=>id!=='init');
 const by=cats.map(id=>synth.presets.filter(p=>p.category===id)).filter(list=>list.length);
 const out=[];
 for(let round=0;out.length<7&&by.some(list=>list.length>round);round++)for(const list of by)if(list[round]&&out.length<7)out.push(list[round]);
 for(const p of synth.presets)if(out.length<7&&!out.includes(p))out.push(p);
 return out;
}
