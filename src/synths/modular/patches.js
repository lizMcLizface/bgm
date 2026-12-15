// Built-in patches for the System 55 rack of /synths/modular. Only the 960 + 962 24-step wiring is documented by
// Behringer (960 quick start guide); the others are reconstructions of well-known modular patches, not copies of a
// published patch sheet. A patch is knob settings over the defaults plus cables "module.jack>module.jack".
import { cleanPatch } from './rack.js';

const cable = s => { const [a, b] = s.split('>'), [am, aj] = a.split('.'), [bm, bj] = b.split('.'); return { from: { m: am, j: aj }, to: { m: bm, j: bj } }; };
const patch = (name, info, params, cables) => ({ name, info, wired: cables.length, ...cleanPatch({ name, params, cables: cables.map(cable) }) });
// semitones above the row's 0 V on a ×1 row (0..2 V): the knob value
const st = n => n / 24 * 10;

// The keyboard into driver 1 and its three oscillators, and the oscillators' link chains: shared by the voices.
const KEYS_TO_OSC = ['kbd.cv>ctl1.c1', 'ctl1.o1>drv1.f1', 'drv1.fOut>osc1.linkF', 'osc1.linkFo>osc2.linkF', 'osc2.linkFo>osc3.linkF', 'drv1.wOut>osc1.linkW', 'osc1.linkWo>osc2.linkW', 'osc2.linkWo>osc3.linkW'];
const ON = { s1: 1 };

export const PATCHES = [
  patch('Basic voice', 'Three oscillators slaved to one 921A, mixed into the ladder filter and a VCA. One envelope opens the VCA, a second sweeps the filter through the 992 attenuator, and the keyboard CV also tracks the filter.', {
    ctl1: ON, osc1: { range: 3 }, osc2: { range: 3, freq: 0.1 }, osc3: { range: 2 },
    mix1: { g1: 7, g2: 7, g3: 5, master: 6 }, lpf: { fixed: 0.5, range: 1, regen: 3.5 },
    cv: { s1: 1, s4: 1, att: 5 }, env1: { t1: 0.1, t2: 0.5, sus: 7, t3: 0.45 }, env2: { t1: 0.15, t2: 0.5, sus: 3, t3: 0.45 }, vca1: { fixed: 0 },
  }, [...KEYS_TO_OSC, 'osc1.saw>mix1.i1', 'osc2.saw>mix1.i2', 'osc3.rect>mix1.i3', 'mix1.p1>lpf.in', 'lpf.out>vca1.s1', 'vca1.o1>out.l',
    'kbd.trig>env1.trig', 'env1.out>vca1.c1', 'kbd.trig2>env2.trig', 'env2.out>cv.ext', 'kbd.cv2>cv.c1', 'cv.o1>lpf.c1']),

  patch('Glide lead', 'A singing portamento lead: saw and square an octave apart, the filter at high regeneration, slow attack on the filter envelope. Play legato to hear the glide.', {
    kbd: { glide: 2.5, retrig: 0 }, ctl1: ON, drv1: { width: 35 }, osc1: { range: 3 }, osc2: { range: 4, freq: -0.06 }, osc3: { range: 3, freq: 0.07 },
    mix1: { g1: 7, g2: 5, g3: 6, master: 6 }, lpf: { fixed: 0.8, range: 1, regen: 6.5 },
    cv: { s1: 1, s4: 1, att: 4 }, env1: { t1: 0.15, t2: 0.4, sus: 9, t3: 0.55 }, env2: { t1: 0.45, t2: 0.6, sus: 4, t3: 0.6 },
  }, [...KEYS_TO_OSC, 'osc1.saw>mix1.i1', 'osc2.rect>mix1.i2', 'osc3.saw>mix1.i3', 'mix1.p1>lpf.in', 'lpf.out>vca1.s1', 'vca1.o1>out.l',
    'kbd.trig>env1.trig', 'env1.out>vca1.c1', 'kbd.trig2>env2.trig', 'env2.out>cv.ext', 'kbd.cv2>cv.c1', 'cv.o1>lpf.c1']),

  patch('Berlin sequence', 'The 960 runs by itself: row A plays the notes through the oscillator controller, row B moves the filter, and every clock pulse retriggers short envelopes (the clock is high 90 % of each step).', {
    seq: { range: 2, vernier: 8.2, rowA: 0, rowB: 0, ...Object.fromEntries([0, 12, 7, 3, 10, 7, 15, 5].map((n, i) => ['k0' + i, st(n)])), ...Object.fromEntries([3, 8, 5, 2, 9, 4, 7, 6].map((v, i) => ['k1' + i, v])) },
    ctl1: { s1: 1 }, drv1: { freq: -1 / 6, scale: 1, width: 30 }, osc1: { range: 3 }, osc2: { range: 3, freq: 0.08 }, osc3: { range: 2 },
    mix1: { g1: 7, g2: 6, g3: 6, master: 6 }, lpf: { fixed: -0.5, range: 1, regen: 7 },
    cv: { s1: 1, s4: 1, att: 3 }, env1: { t1: 0.02, t2: 0.32, sus: 0, t3: 0.3 }, env2: { t1: 0.02, t2: 0.28, sus: 0, t3: 0.25 },
  }, ['seq.a1>ctl1.c1', 'ctl1.o1>drv1.f1', 'drv1.fOut>osc1.linkF', 'osc1.linkFo>osc2.linkF', 'osc2.linkFo>osc3.linkF', 'drv1.wOut>osc1.linkW', 'osc1.linkWo>osc2.linkW', 'osc2.linkWo>osc3.linkW',
    'osc1.saw>mix1.i1', 'osc2.saw>mix1.i2', 'osc3.rect>mix1.i3', 'mix1.p1>lpf.in', 'lpf.out>vca1.s1', 'vca1.o1>out.l',
    'seq.osc>env1.trig', 'env1.out>vca1.c1', 'seq.osc>env2.trig', 'env2.out>cv.ext', 'seq.b1>cv.c1', 'cv.o1>lpf.c1']),

  patch('24-step sequence', 'The wiring from the Behringer 960 guide: stage 1 out steps the 962, and the 962 picks row A, B and C in turn, so the three rows play as one 24-step line.', {
    seq: { range: 3, vernier: 1.5, ...Object.fromEntries([0, 3, 7, 10, 12, 10, 7, 3].map((n, i) => ['k0' + i, st(n)])), ...Object.fromEntries([5, 8, 12, 15, 17, 15, 12, 8].map((n, i) => ['k1' + i, st(n)])), ...Object.fromEntries([-2, 2, 5, 9, 10, 9, 5, 2].map((n, i) => ['k2' + i, st(n + 2)])) },
    ctl1: { s1: 1 }, drv1: { freq: -1 / 6, scale: 1 }, osc1: { range: 3 }, osc2: { range: 4, freq: 0.05 },
    mix1: { g1: 7, g2: 5, master: 6 }, lpf: { fixed: 1, range: 1, regen: 5 }, env1: { t1: 0.02, t2: 0.35, sus: 2, t3: 0.3 },
  }, ['seq.out0>sw.shift', 'seq.a1>sw.s1', 'seq.b1>sw.s2', 'seq.c1>sw.s3', 'sw.out1>ctl1.c1', 'ctl1.o1>drv1.f1', 'drv1.fOut>osc1.linkF', 'osc1.linkFo>osc2.linkF',
    'osc1.saw>mix1.i1', 'osc2.rect>mix1.i2', 'mix1.p1>lpf.in', 'lpf.out>vca1.s1', 'vca1.o1>out.l', 'seq.osc>env1.trig', 'env1.out>vca1.c1']),

  patch('Sync sweep', 'Oscillator 1 is hard-synced to oscillator 2 and an envelope sweeps its pitch through an attenuator: the classic tearing sync lead.', {
    ctl1: ON, osc1: { range: 4, sync: 2 }, osc2: { range: 3 }, att1: { a1: 4 }, mix1: { g1: 8, master: 6 }, lpf: { fixed: 2, range: 1, regen: 2 },
    env1: { t1: 0.05, t2: 0.5, sus: 8, t3: 0.4 }, env2: { t1: 0.05, t2: 0.55, sus: 0, t3: 0.4 },
  }, ['kbd.cv>ctl1.c1', 'ctl1.o1>drv1.f1', 'drv1.fOut>osc1.linkF', 'osc1.linkFo>osc2.linkF', 'osc2.saw>osc1.syncIn',
    'kbd.trig2>env2.trig', 'env2.out>att1.i1', 'att1.o1>osc1.dc', 'osc1.saw>mix1.i1', 'mix1.p1>lpf.in', 'lpf.out>vca1.s1', 'vca1.o1>out.l', 'kbd.trig>env1.trig', 'env1.out>vca1.c1']),

  patch('Filter as oscillator', 'No oscillator at all: the 904A at full regeneration rings as a sine, played from the keyboard through the 992 (1 V/oct into the cutoff).', {
    lpf: { fixed: -0.08, range: 1, regen: 10 }, cv: { s1: 1 }, env1: { t1: 0.1, t2: 0.5, sus: 8, t3: 0.5 },
  }, ['kbd.cv>cv.c1', 'cv.o1>lpf.c1', 'lpf.out>vca1.s1', 'vca1.o1>out.l', 'kbd.trig>env1.trig', 'env1.out>vca1.c1']),

  patch('Strum', 'The 911A delays the keyboard trigger: three oscillators a fifth and an octave apart each have their own envelope and VCA, entering one after another while the key is held.', {
    ctl1: ON, osc1: { range: 3 }, osc2: { range: 3, freq: 7 }, osc3: { range: 4 }, tdl: { d1: 0.45, d2: 0.45, coupling: 2 },
    env1: { t1: 0.08, t2: 0.6, sus: 5, t3: 0.6 }, env2: { t1: 0.08, t2: 0.6, sus: 5, t3: 0.6 }, env3: { t1: 0.08, t2: 0.6, sus: 5, t3: 0.6 },
    mix2: { g1: 6, g2: 6, g3: 6, master: 6 }, lpf: { fixed: 1.5, range: 1, regen: 2 },
  }, [...KEYS_TO_OSC, 'osc1.tri>vca1.s1', 'osc2.tri>vca2.s1', 'osc3.tri>vca3.s1', 'vca1.o1>mix2.i1', 'vca2.o1>mix2.i2', 'vca3.o1>mix2.i3', 'mix2.p1>lpf.in', 'lpf.out>out.l',
    'kbd.trig>env1.trig', 'kbd.trig2>tdl.i1', 'tdl.o1>env2.trig', 'tdl.o2>env3.trig', 'env1.out>vca1.c1', 'env2.out>vca2.c1', 'env3.out>vca3.c1']),

  patch('Wind and bands', 'Pink noise through the resonant ladder, its cutoff drifting on a very slow 921B (driver 2 holds it about five octaves down), then shaped by the 914 filter bank.', {
    lpf: { fixed: 0.5, range: 1, regen: 8.5 }, cv: { s1: 1 }, drv2: { freq: -0.8, scale: 1 }, osc4: { range: 0 },
    ffb: { lp: 2, b0: 3, b1: 4, b2: 6, b3: 8, b4: 9, b5: 7, b6: 5, b7: 6, b8: 8, b9: 4, b10: 3, b11: 2, hp: 1 }, out: { level: 5 },
  }, ['noise.pink>lpf.in', 'drv2.fOut>osc4.linkF', 'osc4.tri>cv.c1', 'cv.o1>lpf.c1', 'lpf.out>ffb.in', 'ffb.out>out.l']),

  patch('Empty', 'No cables: every module at its defaults.', {}, []),
];
