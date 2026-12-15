import { describe, it, expect } from 'vitest';
import { MODULES } from './modules.js';
import { SYSTEM55, RACK_MODULES, orient, closesLoop, addCable, cleanPatch, cableId } from './rack.js';
import { PATCHES } from './patches.js';

const end = (m, j) => ({ m, j });
const layoutIds = node => typeof node === 'string' ? [node] : node?.t !== undefined ? [] : (node.c ?? node.r ?? []).flatMap(layoutIds);

describe('module panels', () => {
  it('every layout item names a param, light or jack of its module, and every jack is placed once', () => {
    for (const [type, m] of Object.entries(MODULES)) {
      const ids = layoutIds(m.layout), known = { ...m.params, ...m.leds, ...m.jacks };
      for (const id of ids) expect(known[id], `${type}.${id}`).toBeDefined();
      for (const j of Object.keys(m.jacks)) expect(ids.filter(x => x === j), `${type} jack ${j}`).toHaveLength(1);
      for (const p of Object.keys(m.params)) expect(ids.includes(p), `${type} param ${p}`).toBe(true);
      const clash = Object.keys(m.params).filter(k => m.jacks[k] || m.leds?.[k]); expect(clash, type).toEqual([]);
    }
  });
  it('the rack holds the Behringer System 55 kit', () => {
    const count = t => RACK_MODULES.filter(m => m.type === t).length;
    expect([count('921B'), count('921A'), count('902'), count('911'), count('CP3A-O'), count('CP3A-M'), count('995')]).toEqual([6, 2, 5, 4, 3, 3, 2]);
    for (const t of ['960', '962', '961', '911A', '904A', '904B', '914', '923', '903A', '992', '921', 'CP35', 'CM1A']) expect(count(t), t).toBe(1);
    expect(new Set(RACK_MODULES.map(m => m.id)).size).toBe(RACK_MODULES.length);
    expect(SYSTEM55).toHaveLength(3);
  });
});

describe('cables', () => {
  it('orients output to input, refuses two outputs or two inputs, lets a multiple be either end', () => {
    expect(orient(end('lpf', 'in'), end('osc1', 'saw'))).toEqual({ from: end('osc1', 'saw'), to: end('lpf', 'in') });
    expect(orient(end('osc1', 'saw'), end('osc2', 'saw'))).toBeNull();
    expect(orient(end('lpf', 'in'), end('vca1', 's1'))).toBeNull();
    expect(orient(end('mix1', 'm1'), end('lpf', 'in'))).toEqual({ from: end('mix1', 'm1'), to: end('lpf', 'in') });
    expect(orient(end('osc1', 'saw'), end('mix1', 'm1'))).toEqual({ from: end('osc1', 'saw'), to: end('mix1', 'm1') });
    expect(orient(end('nope', 'x'), end('lpf', 'in'))).toBeNull();
  });
  it('a second cable into an input replaces the first; outputs fan out', () => {
    let cs = addCable([], { from: end('osc1', 'saw'), to: end('lpf', 'in') });
    cs = addCable(cs, { from: end('osc1', 'saw'), to: end('vca1', 's1') });
    cs = addCable(cs, { from: end('osc2', 'saw'), to: end('lpf', 'in') });
    expect(cs.map(cableId).sort()).toEqual(['osc1.saw>vca1.s1', 'osc2.saw>lpf.in']);
  });
  it('finds loops', () => {
    const cs = [{ from: end('osc1', 'saw'), to: end('lpf', 'in') }, { from: end('lpf', 'out'), to: end('vca1', 's1') }];
    expect(closesLoop(cs, 'vca1', 'osc1')).toBe(true);
    expect(closesLoop(cs, 'vca1', 'out')).toBe(false);
    expect(closesLoop(cs, 'seq', 'seq')).toBe(true);
  });
  it('cleans saved patches', () => {
    const p = cleanPatch({ params: { lpf: { regen: 99, bogus: 1 }, osc1: { range: 7.6 } }, cables: [{ from: end('lpf', 'in'), to: end('osc1', 'saw') }, { from: end('x', 'y'), to: end('lpf', 'in') }, null] });
    expect(p.params.lpf.regen).toBe(10); expect(p.params.lpf.bogus).toBeUndefined(); expect(p.params.osc1.range).toBe(5);
    expect(p.params.vca5).toEqual({ fixed: 0, exp: 0 });
    expect(p.cables.map(cableId)).toEqual(['osc1.saw>lpf.in']);
  });
});

describe('built-in patches', () => {
  it('every cable is valid and every patch reaches the output', () => {
    for (const p of PATCHES) {
      expect(p.cables.length, p.name).toBe(p.wired);
      if (p.name !== 'Empty') expect(p.cables.some(c => c.to.m === 'out'), p.name).toBe(true);
    }
  });
});
