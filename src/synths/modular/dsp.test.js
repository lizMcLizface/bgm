import { describe, it, expect } from 'vitest';
import { Vco, Ladder, Envelope, Sequencer, SeqSwitch, TriggerDelay, OneShot, AudioTrigger, vcaGain, seqClockHz, vcoHz, knobTime, noiseBuffer, C4 } from './dsp.js';

const SR = 48000;
// zero crossings upward per second of a signal
const freqOf = (xs, sr = SR) => { let n = 0; for (let i = 1; i < xs.length; i++) if (xs[i - 1] < 0 && xs[i] >= 0) n++; return n * sr / xs.length; };
const run = (n, f) => Array.from({ length: n }, (_, i) => f(i));

describe('oscillator', () => {
  it('tracks 1 V/oct from middle C at 8 feet', () => {
    expect(vcoHz(3, 0)).toBeCloseTo(C4, 3);
    expect(vcoHz(3, 1)).toBeCloseTo(2 * C4, 3);
    expect(vcoHz(2, 0)).toBeCloseTo(C4 / 2, 3); // 16'
    expect(vcoHz(0, 0)).toBeLessThan(5); // LO is an LFO
  });
  it('makes the asked frequency on all four waves at about ±2 V', () => {
    const v = new Vco(SR), waves = [[], [], [], []];
    for (let i = 0; i < SR; i++) { const o = v.step(440, 0.5); o.forEach((x, k) => waves[k].push(x)); }
    for (const w of waves) { expect(freqOf(w)).toBeGreaterThan(437); expect(freqOf(w)).toBeLessThan(443); expect(Math.max(...w)).toBeLessThan(2.3); expect(Math.max(...w)).toBeGreaterThan(1.7); }
  });
  it('sets the rectangle duty from the width', () => {
    const v = new Vco(SR), xs = run(SR, () => v.step(100, 0.25)[3]);
    expect(xs.filter(x => x > 0).length / xs.length).toBeCloseTo(0.25, 1);
  });
  it('hard sync locks the slave to the master frequency', () => {
    const master = new Vco(SR), slave = new Vco(SR);
    const xs = run(SR, () => { const m = master.step(200, 0.5)[2]; return slave.step(530, 0.5, m, 2)[0]; });
    // the waveform repeats at the master's period: compare one period with the next
    const P = SR / 200, a = xs.slice(10 * P, 11 * P), b = xs.slice(11 * P, 12 * P);
    expect(Math.max(...a.map((x, i) => Math.abs(x - b[i])))).toBeLessThan(0.2);
  });
  it('weak sync locks a nearby oscillator but lets a far one run free', () => {
    const lockAt = slaveHz => { const m = new Vco(SR), s = new Vco(SR); const xs = run(SR, () => s.step(slaveHz, 0.5, m.step(200, 0.5)[2], 1)[2]); return freqOf(xs); };
    expect(lockAt(190)).toBeCloseTo(200, -1);
    expect(Math.abs(lockAt(330) - 200)).toBeGreaterThan(50);
  });
});

describe('ladder filter', () => {
  const rms = xs => Math.sqrt(xs.reduce((t, x) => t + x * x, 0) / xs.length);
  const through = (hz, cutoff, k = 0, hp = false) => { const f = new Ladder(SR, hp); const xs = run(SR / 2, i => f.step(Math.sin(2 * Math.PI * hz * i / SR), cutoff, k)); return rms(xs.slice(SR / 4)); };
  it('passes below cutoff and cuts 24 dB per octave above', () => {
    const pass = through(100, 2000), oneOct = through(8000, 2000), twoOct = through(16000, 2000);
    expect(pass).toBeGreaterThan(0.6);
    expect(20 * Math.log10(oneOct / twoOct)).toBeGreaterThan(15);
    expect(oneOct / pass).toBeLessThan(0.12);
  });
  it('self-oscillates at full regeneration near the cutoff', () => {
    const f = new Ladder(SR); const xs = run(SR, i => f.step(i === 0 ? 1 : 0, 1000, 4.6));
    const tail = xs.slice(SR / 2);
    expect(rms(tail)).toBeGreaterThan(0.2);
    const hz = freqOf(tail, SR);
    expect(hz).toBeGreaterThan(700); expect(hz).toBeLessThan(1200);
  });
  it('the 904B is a high pass', () => { expect(through(100, 2000, 0, true)).toBeLessThan(0.01); expect(through(8000, 500, 0, true)).toBeGreaterThan(0.6); });
});

describe('911 envelope', () => {
  it('rises to 5 V in T1, settles at Esus, releases in T3', () => {
    const e = new Envelope(SR), t1 = 0.01, t2 = 0.05, t3 = 0.1;
    let peakAt = -1; const xs = [];
    for (let i = 0; i < SR * 0.5; i++) { const v = e.step(5, t1, t2, 2.5, t3); xs.push(v); if (peakAt < 0 && v >= 5) peakAt = i; }
    expect(peakAt / SR).toBeCloseTo(t1, 2);
    expect(xs.at(-1)).toBeCloseTo(2.5, 1);
    let i = 0; while (e.step(0, t1, t2, 2.5, t3) > 0.025) i++;
    expect(i / SR).toBeGreaterThan(0.07); expect(i / SR).toBeLessThan(0.13);
  });
  it('releases from the attack when the trigger ends early', () => {
    const e = new Envelope(SR);
    for (let i = 0; i < SR * 0.01; i++) e.step(5, 1, 1, 5, 0.01);
    const mid = e.v; expect(mid).toBeLessThan(1);
    for (let i = 0; i < SR * 0.1; i++) e.step(0, 1, 1, 5, 0.01);
    expect(e.v).toBeLessThan(0.01);
  });
});

describe('902 VCA', () => {
  it('linear: 5 V is unity, 0 V is off; exponential: unity at 5 V, 12 dB per volt', () => {
    expect(vcaGain(5, false)).toBe(1); expect(vcaGain(0, false)).toBe(0); expect(vcaGain(-3, false)).toBe(0);
    expect(vcaGain(5, true)).toBe(1); expect(20 * Math.log10(vcaGain(4, true))).toBeCloseTo(-12, 0);
  });
});

describe('960 sequencer', () => {
  const params = (over = {}) => ({ range: 5, vernier: 10, timing: 0, modes: Array(8).fill(0), ninth: 1, rows: [0, 0, 0], knobs: [Array.from({ length: 8 }, (_, i) => i / 10), Array(8).fill(0.5), Array(8).fill(0.5)], ...over });
  const steps = (s, p, n, shift = () => 0) => { const seen = []; const z = Array(8).fill(0); for (let i = 0; i < n; i++) { s.step(0, 0, 0, shift(i), z, p); if (seen.at(-1) !== s.stage) seen.push(s.stage); } return seen; };
  it('clock ranges follow the guide', () => { expect(seqClockHz(0, 0)).toBeCloseTo(0.04); expect(seqClockHz(5, 10)).toBeCloseTo(500); expect(seqClockHz(5, 10, -1)).toBeCloseTo(250); });
  it('steps through eight stages and wraps (ninth on skip)', () => {
    const s = new Sequencer(SR); expect(steps(s, params(), SR * 0.04)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3]);
  });
  it('skips skip stages and stops on stop stages', () => {
    const modes = [0, 1, 0, 0, 2, 0, 0, 0], s = new Sequencer(SR);
    expect(steps(s, params({ modes }), SR * 0.02)).toEqual([0, 2, 3, 4]);
    expect(s.running).toBe(false);
  });
  it('the ninth stage on stop parks and stops the clock', () => {
    const s = new Sequencer(SR); expect(steps(s, params({ ninth: 2 }), SR * 0.05)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(s.running).toBe(false); expect(s.row(0, params())).toBe(0);
  });
  it('row outputs scale by ×1 ×2 ×4 and shift edges advance', () => {
    const s = new Sequencer(SR), p = params({ rows: [2, 0, 0] }); s.running = false; s.set(5);
    expect(s.row(0, p)).toBeCloseTo(0.5 * 8);
    const z = Array(8).fill(0); s.step(0, 0, 0, 5, z, p); expect(s.stage).toBe(6);
  });
  it('the clock is high 90 % of the time', () => {
    const s = new Sequencer(SR), p = params({ range: 4, vernier: 5 }), z = Array(8).fill(0); let hi = 0;
    for (let i = 0; i < SR; i++) if (s.step(0, 0, 0, 0, z, p) > 0) hi++;
    expect(hi / SR).toBeCloseTo(0.9, 1);
  });
});

describe('962, 911A, 961', () => {
  it('962 shifts through two inputs, or three when the third is patched', () => {
    const s = new SeqSwitch(), seq = [];
    for (const v of [0, 5, 0, 5, 0, 5, 0]) seq.push(s.step(v, [0, 0, 0], 2));
    expect(seq).toEqual([0, 1, 1, 0, 0, 1, 1]);
    const t = new SeqSwitch(), out = []; for (const v of [5, 0, 5, 0, 5, 0]) out.push(t.step(v, [0, 0, 0], 3));
    expect(out).toEqual([1, 1, 2, 2, 0, 0]);
  });
  it('911A fires once the trigger has been held for the delay', () => {
    const d = new TriggerDelay(SR); let first = -1;
    for (let i = 0; i < SR; i++) if (d.step(5, 0.1) > 0 && first < 0) first = i;
    expect(first / SR).toBeCloseTo(0.1, 2); expect(d.step(0, 0.1)).toBe(0);
  });
  it('961 one-shot and audio trigger', () => {
    const o = new OneShot(SR); let n = 0; for (let i = 0; i < SR; i++) if (o.step(i < 10 ? 5 : 0, 0.2) > 0) n++;
    expect(n / SR).toBeCloseTo(0.2, 2);
    const a = new AudioTrigger(SR); expect(a.step(0.01, 5)).toBe(0); expect(a.step(1, 5)).toBeGreaterThan(0);
  });
  it('knob times span 2 ms to 10 s', () => { expect(knobTime(0)).toBeCloseTo(0.002); expect(knobTime(1)).toBeCloseTo(10); });
  it('noise is about 1 V rms', () => {
    for (const pink of [false, true]) { const b = noiseBuffer(SR, pink); const r = Math.sqrt(b.reduce((t, x) => t + x * x, 0) / b.length); expect(r).toBeGreaterThan(0.6); expect(r).toBeLessThan(1.4); }
  });
});
