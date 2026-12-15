// The System 55 rack of /synths/modular: which modules sit where, in three rows of 3U panels, and the pure patch logic
// (which cable may go where, cycle detection, cleaning a saved patch). The engine and the page both use these.
import { MODULES, defaults } from './modules.js';

const m = (id, type, label) => ({ id, type, label: label ?? type });
/** Rows of the rack, left to right. Module ids are what patches refer to. */
export const SYSTEM55 = [
  [m('kbd', 'CM1A'), m('seq', '960'), m('sw', '962'), m('iface', '961'), m('tdl', '911A'), m('cv', '992'), m('noise', '903A'), m('flt', '923'), m('att1', '995'), m('att2', '995'), m('out', 'OUT')],
  [m('ctl1', 'CP3A-O'), m('drv1', '921A'), m('osc1', '921B'), m('osc2', '921B'), m('osc3', '921B'), m('ctl2', 'CP3A-O'), m('drv2', '921A'), m('osc4', '921B'), m('osc5', '921B'), m('osc6', '921B'), m('ctl3', 'CP3A-O'), m('vco', '921'), m('mix1', 'CP3A-M'), m('cp35', 'CP35')],
  [m('lpf', '904A'), m('hpf', '904B'), m('ffb', '914'), m('vca1', '902'), m('vca2', '902'), m('vca3', '902'), m('vca4', '902'), m('vca5', '902'), m('env1', '911'), m('env2', '911'), m('env3', '911'), m('env4', '911'), m('mix2', 'CP3A-M'), m('mix3', 'CP3A-M')],
];
export const RACK_MODULES = SYSTEM55.flat();
export const MODULE_BY_ID = Object.fromEntries(RACK_MODULES.map(x => [x.id, x]));

/** The spec of jack `jack` on module `id`, or undefined. */
export const jackSpec = (id, jack) => MODULES[MODULE_BY_ID[id]?.type]?.jacks[jack];

/**
 * Orders two jack ends {m, j} into a cable {from, to} (output to input), or null if they cannot be joined: two outputs,
 * two inputs, the same jack. A multiple is passive and may be either end.
 */
export function orient(a, b) {
  const sa = jackSpec(a.m, a.j), sb = jackSpec(b.m, b.j);
  if (!sa || !sb || (a.m === b.m && a.j === b.j)) return null;
  const outA = sa.dir !== 'in', inA = sa.dir !== 'out', outB = sb.dir !== 'in', inB = sb.dir !== 'out';
  if (outA && inB && !(sa.dir === 'mult' && sb.dir === 'out')) return { from: a, to: b };
  if (outB && inA) return { from: b, to: a };
  return null;
}

const key = e => e.m + '.' + e.j;
export const cableId = c => key(c.from) + '>' + key(c.to);

/** True when a cable from module `from` to module `to` would close a loop (any input of a module is taken to reach all its outputs). */
export function closesLoop(cables, from, to) {
  if (from === to) return true;
  const next = new Map();
  for (const c of cables) { if (!next.has(c.from.m)) next.set(c.from.m, new Set()); next.get(c.from.m).add(c.to.m); }
  const seen = new Set([to]), stack = [to];
  while (stack.length) { const x = stack.pop(); if (x === from) return true; for (const y of next.get(x) ?? []) if (!seen.has(y)) { seen.add(y); stack.push(y); } }
  return false;
}

/**
 * Adds a cable to a list: an input holds one plug, so a cable into an occupied input replaces the one there (a
 * multiple, being passive, takes any number). Returns the new list.
 */
export function addCable(cables, cable) {
  const spec = jackSpec(cable.to.m, cable.to.j);
  const kept = cables.filter(c => cableId(c) !== cableId(cable) && !(spec?.dir === 'in' && key(c.to) === key(cable.to)));
  return [...kept, cable];
}

/** A clean patch: params for every rack module (defaults filled, unknown dropped, values clamped) and only valid cables. */
export function cleanPatch(patch = {}) {
  const params = {};
  for (const { id, type } of RACK_MODULES) {
    const spec = MODULES[type].params, saved = patch.params?.[id] ?? {}, p = defaults(type);
    for (const [k, v] of Object.entries(saved)) {
      const s = spec[k]; if (!s || s.k === 'btn' || typeof v !== 'number' || !Number.isFinite(v)) continue;
      p[k] = s.options ? Math.max(0, Math.min(s.options.length - 1, Math.round(v))) : Math.max(s.min, Math.min(s.max, v));
    }
    params[id] = p;
  }
  let cables = [];
  for (const c of patch.cables ?? []) {
    if (!c?.from || !c?.to) continue;
    const o = orient(c.from, c.to); if (!o) continue;
    cables = addCable(cables, { ...o, color: typeof c.color === 'string' ? c.color : undefined });
  }
  return { name: typeof patch.name === 'string' ? patch.name : 'Untitled', params, cables };
}

/** Jacks with a plug in them, as "module.jack" keys. */
export const pluggedJacks = cables => new Set(cables.flatMap(c => [key(c.from), key(c.to)]));
