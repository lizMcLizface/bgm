// The modules of /synths/modular: each a panel (params, jacks, layout) and a builder that makes its Web Audio subgraph.
// Panels follow the Behringer System 55 quick start guides (docs/MODULAR_SYSTEM55.md). Units on cables are volts.
import { knobTime, SEQ_RANGES, seqClockHz } from './dsp.js';

// ---- panel vocabulary ----
const knob = (label, min, max, def, fmt) => ({ k: 'knob', label, min, max, def, fmt });
const rot = (label, options, def = 0) => ({ k: 'rot', label, options, def });
const sw = (label, options, def = 0) => ({ k: 'sw', label, options, def });
const btn = (label, action) => ({ k: 'btn', label, action });
const led = (label, on) => ({ k: 'led', label, on });
const jin = (label, sig = 'cv') => ({ dir: 'in', label, sig });
const jout = (label, sig = 'cv') => ({ dir: 'out', label, sig });
const mult = label => ({ dir: 'mult', label, sig: 'cv' });

const num = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
const sign = (v, d = 1) => (v > 0 ? '+' : '') + num(v, d);
const volts = v => sign(v, 2) + ' V';
const secs = s => s < 1 ? Math.round(s * 1000) + ' ms' : num(s, 2) + ' s';
const time = k => secs(knobTime(k));
const tenth = v => num(v, 1);
const hz = f => f >= 1000 ? num(f / 1000, 2) + ' kHz' : f >= 10 ? Math.round(f) + ' Hz' : num(f, 2) + ' Hz';
const range = n => Array.from({ length: n }, (_, i) => i);

// ---- building helpers ----
const worklet = (h, name, nIn, nOut, params, extra = {}) => {
  const node = h.worklet(name, nIn, nOut, { params, ...extra });
  return { node, set: p => node.port.postMessage({ params: p }), action: a => node.port.postMessage({ action: a }) };
};
// a knob that is a constant voltage summed into a node
const offset = (h, into, v) => { const c = h.constant(v); c.connect(into); return c; };

/** The 914's twelve band centres (Behringer manual). */
export const FFB_BANDS = [125, 175, 250, 350, 500, 700, 1000, 1400, 2000, 2800, 4000, 5600];

/** Modules by type. */
export const MODULES = {
  // ---------- interface ----------
  CM1A: {
    name: 'MIDI-CV', hp: 8, info: 'Keyboard, MIDI and computer keys to 1 V/oct pitch (0 V = middle C) and a gate. Glide and retrigger as on a 951 keyboard.',
    params: { glide: knob('Glide', 0, 10, 0, v => secs(v / 10 * 1.5)), retrig: sw('Retrig', ['Off', 'On'], 1), octave: rot('Octave', ['-2', '-1', '0', '+1', '+2'], 2) },
    jacks: { cv: jout('CV'), cv2: jout('CV'), trig: jout('Trig', 'gate'), trig2: jout('Trig', 'gate'), vel: jout('Velocity'), mod: jout('Mod wheel') },
    leds: { gate: led('Gate', s => s.gate) },
    layout: { c: [{ t: 'Keys' }, 'gate', 'glide', 'octave', 'retrig', { r: ['cv', 'cv2'] }, { r: ['trig', 'trig2'] }, { r: ['vel', 'mod'] }] },
    build(h, p) {
      const cv = h.constant(0), gate = h.constant(0), vel = h.constant(0), mod = h.constant(0);
      h.outlet('cv', cv); h.outlet('cv2', cv); h.outlet('trig', gate); h.outlet('trig2', gate); h.outlet('vel', vel); h.outlet('mod', mod);
      let params = p, held = false, base = 0, bend = 0;
      const octave = () => (params.octave ?? 2) - 2;
      return {
        set: q => { params = q; },
        keys: {
          on(note, velocity, legato) {
            const t = h.ctx.currentTime, g = (params.glide ?? 0) / 10 * 1.5;
            base = (note - 60) / 12 + octave(); const v = base + bend / 12;
            cv.offset.cancelScheduledValues(t);
            if (g > 0 && held) cv.offset.setTargetAtTime(v, t, g / 3); else cv.offset.setValueAtTime(v, t);
            vel.offset.setValueAtTime(velocity * 5, t);
            gate.offset.cancelScheduledValues(t);
            if (legato && params.retrig) { gate.offset.setValueAtTime(0, t); gate.offset.setValueAtTime(5, t + 0.004); }
            else gate.offset.setValueAtTime(5, t);
            held = true; h.state({ gate: true });
          },
          off() { const t = h.ctx.currentTime; gate.offset.cancelScheduledValues(t); gate.offset.setValueAtTime(0, t); held = false; h.state({ gate: false }); },
          mod(v) { mod.offset.setTargetAtTime(v * 5, h.ctx.currentTime, 0.01); },
          // pitch bend in semitones (the ribbon and a MIDI bend wheel), added to the key's pitch
          bend(semis) { bend = semis; const t = h.ctx.currentTime; cv.offset.cancelScheduledValues(t); cv.offset.setTargetAtTime(base + bend / 12, t, 0.004); },
        },
      };
    },
  },
  'CP3A-O': {
    name: 'Oscillator controller', hp: 8, info: 'Routes up to four control voltages (three inputs and an attenuated EXT input) to the oscillators. Switch up to use an input.',
    params: { s1: sw('1', ['Off', 'On'], 0), s2: sw('2', ['Off', 'On'], 0), s3: sw('3', ['Off', 'On'], 0), s4: sw('4', ['Off', 'On'], 0), att: knob('Atten', 0, 10, 10, tenth) },
    jacks: { c1: jin('Control 1'), c2: jin('Control 2'), c3: jin('Control 3'), ext: jin('Ext'), o1: jout('To osc'), o2: jout('To osc'), o3: jout('To osc') },
    layout: { c: [{ t: 'Routing' }, { r: ['s1', 's2', 's3', 's4'] }, 'att', 'ext', { r: ['c1', 'c2', 'c3'] }, { t: 'To osc' }, { r: ['o1', 'o2', 'o3'] }] },
    build: (h, p) => controller(h, p, false),
  },
  992: {
    name: 'Control voltages', hp: 8, info: 'Routes control voltages to the filter: three inputs and an EXT input with an inverting attenuator (centre is off).',
    params: { s1: sw('1', ['Off', 'On'], 0), s2: sw('2', ['Off', 'On'], 0), s3: sw('3', ['Off', 'On'], 0), s4: sw('4', ['Off', 'On'], 0), att: knob('Atten', -10, 10, 0, sign) },
    jacks: { c1: jin('Control 1'), c2: jin('Control 2'), c3: jin('Control 3'), ext: jin('Ext'), o1: jout('To LPF'), o2: jout('To LPF'), o3: jout('To LPF') },
    layout: { c: [{ t: 'Routing' }, { r: ['s1', 's2', 's3', 's4'] }, 'att', 'ext', { r: ['c1', 'c2', 'c3'] }, { t: 'To LPF' }, { r: ['o1', 'o2', 'o3'] }] },
    build: (h, p) => controller(h, p, true),
  },
  // ---------- oscillators ----------
  '921A': {
    name: 'Oscillator driver', hp: 8, info: 'Sets frequency and pulse width for the 921B oscillators linked to it. Two summed frequency inputs (1 V/oct) and two width inputs.',
    params: { freq: knob('Frequency', -1, 1, 0, null), scale: sw('Steps', ['Semi', 'Oct'], 0), width: knob('Width', 10, 90, 50, v => Math.round(v) + ' %') },
    jacks: { f1: jin('Freq 1'), f2: jin('Freq 2'), w1: jin('Width 1'), w2: jin('Width 2'), fOut: jout('Freq to 921B'), wOut: jout('Width to 921B') },
    layout: { c: [{ t: 'Frequency' }, 'freq', 'scale', { r: ['f1', 'f2'] }, { t: 'Width' }, 'width', { r: ['w1', 'w2'] }, { t: 'To 921B' }, { r: ['fOut', 'wOut'] }] },
    format: { freq: (v, p) => p.scale ? sign(v * 6, 2) + ' oct' : sign(v * 12, 2) + ' st' },
    build(h, p) {
      const f = h.gain(1), w = h.gain(1);
      h.inlet('f1', f); h.inlet('f2', f); h.inlet('w1', w); h.inlet('w2', w); h.outlet('fOut', f); h.outlet('wOut', w);
      const kf = offset(h, f, 0), kw = offset(h, w, 0);
      const set = q => { h.param(kf.offset, (q.freq ?? 0) * (q.scale ? 6 : 1)); h.param(kw.offset, ((q.width ?? 50) - 50) / 16); };
      set(p); return { set };
    },
  },
  '921B': {
    name: 'Oscillator', hp: 8, info: 'Sine, triangle, saw and rectangle. Range in organ footage (LO is a slow LFO); frequency and width come from the linked 921A. DC mod is 1 V/oct, AC mod is linear FM.',
    params: { freq: knob('Frequency', -12, 12, 0, v => sign(v, 2) + ' st'), range: rot('Range', ['LO', "32'", "16'", "8'", "4'", "2'"], 3), sync: sw('Sync', ['Weak', 'Off', 'Strong'], 1) },
    jacks: { linkF: jin('Link freq'), linkFo: jout('Link freq thru'), linkW: jin('Link width'), linkWo: jout('Link width thru'), syncIn: jin('Sync in', 'audio'), ac: jin('AC mod', 'audio'), dc: jin('DC mod'), sine: jout('Sine', 'audio'), tri: jout('Triangle', 'audio'), saw: jout('Saw', 'audio'), rect: jout('Rectangle', 'audio') },
    layout: { c: [{ t: '921B' }, { r: ['freq', 'range'] }, { r: ['sync', 'syncIn'] }, { r: ['linkF', 'linkFo'] }, { r: ['linkW', 'linkWo'] }, { r: ['ac', 'dc'] }, { r: ['sine', 'tri'] }, { r: ['saw', 'rect'] }] },
    build(h, p) {
      const w = worklet(h, 'm-921b', 5, 4, p);
      const lf = h.inlet('linkF', w.node, 0), lw = h.inlet('linkW', w.node, 1);
      h.outlet('linkFo', lf); h.outlet('linkWo', lw);
      h.inlet('syncIn', w.node, 2); h.inlet('ac', w.node, 3); h.inlet('dc', w.node, 4);
      ['sine', 'tri', 'saw', 'rect'].forEach((id, i) => h.outlet(id, w.node, i));
      return { set: w.set };
    },
  },
  921: {
    name: 'Voltage controlled oscillator', hp: 14, info: 'A complete oscillator: ±6 octave or ±12 semitone frequency knob, audio or sub-audio range, pulse width, a clamping point that resets the wave on a trigger, and an auxiliary output with a choice of waveform and level.',
    params: {
      freq: knob('Frequency', -6, 6, 0, null), scale: sw('Scale', ['±12 st', '±6 oct'], 0), coarse: sw('Coarse', ['Sub', 'Audio'], 1), range: rot('Range', ["32'", "16'", "8'", "4'", "2'", "1'"], 2),
      width: knob('Width', 10, 90, 50, v => Math.round(v) + ' %'), clamp: knob('Clamp', 10, 90, 50, v => Math.round(v) + ' %'),
      auxWave: rot('Aux wave', ['Sine', 'Tri', '-Saw', 'Saw', 'Rect', '-Rect'], 0), auxLevel: knob('Aux level', 0, 10, 5, tenth),
    },
    jacks: { f1: jin('Freq 1'), f2: jin('Freq 2'), f3: jin('Freq 3'), w1: jin('Width 1'), w2: jin('Width 2'), tv: jin('Clamp V-trig', 'gate'), ts: jin('Clamp S-trig', 'gate'), sine: jout('Sine', 'audio'), tri: jout('Triangle', 'audio'), saw: jout('Saw', 'audio'), rect: jout('Rectangle', 'audio'), aux: jout('Aux out', 'audio') },
    format: { freq: (v, p) => p.scale ? sign(v, 2) + ' oct' : sign(v * 2, 2) + ' st' },
    layout: { c: [{ t: '921 VCO' }, { r: ['freq', 'range', 'scale', 'coarse'] }, { r: ['width', 'clamp'] }, { r: ['w1', 'w2', 'tv', 'ts'] }, { r: ['auxWave', 'auxLevel', 'aux'] }, { r: ['f1', 'f2', 'f3'] }, { r: ['sine', 'tri', 'saw', 'rect'] }] },
    build(h, p) {
      const w = worklet(h, 'm-921', 4, 5, p);
      ['f1', 'f2', 'f3'].forEach(id => h.inlet(id, w.node, 0)); ['w1', 'w2'].forEach(id => h.inlet(id, w.node, 1));
      h.inlet('tv', w.node, 2); h.inlet('ts', w.node, 3);
      ['sine', 'tri', 'saw', 'rect', 'aux'].forEach((id, i) => h.outlet(id, w.node, i));
      return { set: w.set };
    },
  },
  '903A': {
    name: 'Random signal generator', hp: 4, info: 'White and pink noise.',
    params: {}, jacks: { white: jout('White', 'audio'), pink: jout('Pink', 'audio') },
    layout: { c: [{ t: 'Noise' }, 'white', 'pink'] },
    build(h) { h.outlet('white', h.noise(false)); h.outlet('pink', h.noise(true)); return {}; },
  },
  // ---------- filters ----------
  '904A': {
    name: 'Low pass filter', hp: 8, info: 'The 24 dB/oct transistor ladder. Fixed control voltage sets the cutoff in one of three ranges; control inputs add 1 V/oct; regeneration resonates and self-oscillates.',
    params: { fixed: knob('Cutoff', -6, 6, 0, volts), range: rot('Range', ['1', '2', '3'], 1), regen: knob('Regen', 0, 10, 0, tenth) },
    jacks: { in: jin('Signal in', 'audio'), out: jout('Signal out', 'audio'), c1: jin('Control 1'), c2: jin('Control 2'), c3: jin('Control 3') },
    format: { fixed: (v, p) => volts(v) + ' · ' + hz([70.7, 283, 1131][p.range ?? 1] * 2 ** v) },
    layout: { c: [{ t: '904A LPF' }, 'fixed', 'range', 'regen', { r: ['in', 'out'] }, { t: 'Control' }, { r: ['c1', 'c2', 'c3'] }] },
    build: (h, p) => filter(h, p, false),
  },
  '904B': {
    name: 'High pass filter', hp: 8, info: 'The 24 dB/oct high-pass companion of the 904A, with the same control scheme and no regeneration.',
    params: { fixed: knob('Cutoff', -6, 6, 0, volts), range: rot('Range', ['1', '2', '3'], 1) },
    jacks: { in: jin('Signal in', 'audio'), out: jout('Signal out', 'audio'), c1: jin('Control 1'), c2: jin('Control 2'), c3: jin('Control 3') },
    format: { fixed: (v, p) => volts(v) + ' · ' + hz([70.7, 283, 1131][p.range ?? 1] * 2 ** v) },
    layout: { c: [{ t: '904B HPF' }, 'fixed', 'range', { r: ['in', 'out'] }, { t: 'Control' }, { r: ['c1', 'c2', 'c3'] }] },
    build: (h, p) => filter(h, p, true),
  },
  914: {
    name: 'Fixed filter bank', hp: 28, info: 'Twelve band-pass filters (Q 7) and a low and high pass in parallel; each knob is the level of its band.',
    params: Object.fromEntries([['lp', knob('LP 100', 0, 10, 7, tenth)], ...FFB_BANDS.map((f, i) => ['b' + i, knob(f >= 1000 ? f / 1000 + 'k' : String(f), 0, 10, 7, tenth)]), ['hp', knob('HP 7.6k', 0, 10, 7, tenth)]]),
    jacks: { in: jin('Signal in', 'audio'), out: jout('Signal out', 'audio') },
    layout: { c: [{ t: '914 Fixed filter bank' }, { r: ['lp', 'b0', 'b1', 'b2', 'b3', 'b4', 'b5'] }, { r: ['b6', 'b7', 'b8', 'b9', 'b10', 'b11', 'hp'] }, { r: ['in', 'out'] }] },
    build(h, p) {
      const input = h.inlet('in'), sum = h.gain(1); h.outlet('out', sum);
      const gains = {};
      const band = (id, nodes) => { let n = input; for (const f of nodes) { n.connect(f); n = f; } const g = h.gain(0); n.connect(g); g.connect(sum); gains[id] = g; };
      band('lp', [h.biquad('lowpass', 100, 0.54), h.biquad('lowpass', 100, 1.31)]);
      FFB_BANDS.forEach((f, i) => band('b' + i, [h.biquad('bandpass', f, 7)]));
      band('hp', [h.biquad('highpass', 7600, 0.54), h.biquad('highpass', 7600, 1.31)]);
      const set = q => { for (const [id, g] of Object.entries(gains)) h.param(g.gain, ((q[id] ?? 7) / 10) ** 2 * (id === 'lp' || id === 'hp' ? 1 : 2.2)); };
      set(p); return { set };
    },
  },
  923: {
    name: 'Filters', hp: 8, info: 'Noise, plus a low-pass and a high-pass with manual cutoffs (12 dB/oct). Modelled after the Moog 923; the Behringer panel was not verified.',
    params: { lp: knob('Low pass', 0, 10, 7, v => hz(20 * 1000 ** (v / 10))), hp: knob('High pass', 0, 10, 2, v => hz(20 * 1000 ** (v / 10))) },
    jacks: { white: jout('White', 'audio'), pink: jout('Pink', 'audio'), lpIn: jin('LP in', 'audio'), lpOut: jout('LP out', 'audio'), hpIn: jin('HP in', 'audio'), hpOut: jout('HP out', 'audio') },
    layout: { c: [{ t: '923' }, { r: ['white', 'pink'] }, 'lp', { r: ['lpIn', 'lpOut'] }, 'hp', { r: ['hpIn', 'hpOut'] }] },
    build(h, p) {
      h.outlet('white', h.noise(false)); h.outlet('pink', h.noise(true));
      const lp = h.biquad('lowpass', 1000, 0.707), hp = h.biquad('highpass', 100, 0.707);
      h.inlet('lpIn', lp); h.outlet('lpOut', lp); h.inlet('hpIn', hp); h.outlet('hpOut', hp);
      const set = q => { h.param(lp.frequency, 20 * 1000 ** ((q.lp ?? 7) / 10)); h.param(hp.frequency, 20 * 1000 ** ((q.hp ?? 2) / 10)); };
      set(p); return { set };
    },
  },
  // ---------- amplifiers and envelopes ----------
  902: {
    name: 'Voltage controlled amplifier', hp: 8, info: 'Two summed signal inputs, three summed control inputs plus a fixed control voltage. Linear: 5 V is unity. Exponential: 12 dB per volt.',
    params: { fixed: knob('Fixed CV', 0, 6, 0, volts), exp: sw('Mode', ['Lin', 'Exp'], 0) },
    jacks: { s1: jin('Signal 1', 'audio'), s2: jin('Signal 2', 'audio'), o1: jout('Out', 'audio'), o2: jout('Out', 'audio'), c1: jin('Control 1'), c2: jin('Control 2'), c3: jin('Control 3') },
    layout: { c: [{ t: '902 VCA' }, 'exp', 'fixed', { t: 'Signal' }, { r: ['s1', 's2'] }, { r: ['o1', 'o2'] }, { t: 'Control' }, { r: ['c1', 'c2', 'c3'] }] },
    build(h, p) {
      const w = worklet(h, 'm-902', 3, 2, p);
      h.inlet('s1', w.node, 0); h.inlet('s2', w.node, 1); ['c1', 'c2', 'c3'].forEach(id => h.inlet(id, w.node, 2));
      h.outlet('o1', w.node, 0); h.outlet('o2', w.node, 1);
      return { set: w.set };
    },
  },
  911: {
    name: 'Envelope generator', hp: 8, info: 'Attack (T1) to 5 V, initial decay (T2) to the sustain level (Esus) while the trigger is held, release (T3) when it ends.',
    params: { t1: knob('T1 attack', 0, 1, 0.15, time), t2: knob('T2 decay', 0, 1, 0.45, time), t3: knob('T3 release', 0, 1, 0.45, time), sus: knob('Esus', 0, 10, 6, v => volts(v / 2)) },
    jacks: { trig: jin('S-trig in', 'gate'), out: jout('Out') },
    leds: { gate: led('Trigger', s => s.gate) },
    layout: { c: [{ t: '911 Envelope' }, 't1', 't2', 't3', 'sus', 'gate', { r: ['trig', 'out'] }] },
    build(h, p) { const w = worklet(h, 'm-911', 1, 1, p); h.inlet('trig', w.node, 0); h.outlet('out', w.node, 0); return { set: w.set }; },
  },
  '911A': {
    name: 'Dual trigger delay', hp: 8, info: 'Each output fires once its trigger has been held for the delay time. Coupling: off (independent), parallel (the top trigger starts both), series (the top output starts the bottom).',
    params: { d1: knob('Delay 1', 0, 1, 0.3, time), d2: knob('Delay 2', 0, 1, 0.3, time), coupling: sw('Coupling', ['Off', 'Par', 'Ser'], 0) },
    jacks: { i1: jin('S-trig in 1', 'gate'), o1: jout('S-trig out 1', 'gate'), i2: jin('S-trig in 2', 'gate'), o2: jout('S-trig out 2', 'gate') },
    layout: { c: [{ t: '911A Delay' }, 'd1', { r: ['i1', 'o1'] }, 'coupling', 'd2', { r: ['i2', 'o2'] }] },
    build(h, p) {
      const w = worklet(h, 'm-911a', 2, 2, p);
      h.inlet('i1', w.node, 0); h.inlet('i2', w.node, 1); h.outlet('o1', w.node, 0); h.outlet('o2', w.node, 1);
      return { set: w.set };
    },
  },
  // ---------- sequencer ----------
  960: {
    name: 'Sequential controller', hp: 56, info: 'Eight stages of three rows. The oscillator steps through the stages; a stage set to Skip is passed over and Stop halts it. Row outputs are ×1, ×2 or ×4 (2, 4 or 8 V at full). With 3rd-row timing on, row C sets each stage\'s length.',
    params: {
      range: rot('Range', ['1', '2', '3', '4', '5', '6'], 3), vernier: knob('Vernier', 0, 10, 5, null), timing: sw('3rd row timing', ['Off', 'On'], 0),
      rowA: rot('Range A', ['×1', '×2', '×4'], 0), rowB: rot('Range B', ['×1', '×2', '×4'], 0), rowC: rot('Range C', ['×1', '×2', '×4'], 0), ninth: sw('Stage 9', ['Skip', 'Stop'], 0),
      ...Object.fromEntries(range(8).flatMap(i => [
        ['k0' + i, knob(`A${i + 1}`, 0, 10, 5, tenth)], ['k1' + i, knob(`B${i + 1}`, 0, 10, 5, tenth)], ['k2' + i, knob(`C${i + 1}`, 0, 10, 5, tenth)],
        ['m' + i, sw(`Mode ${i + 1}`, ['Norm', 'Skip', 'Stop'], 0)], ['set' + i, btn(`Set ${i + 1}`, 'set' + i)],
      ])),
      on: btn('On', 'on'), off: btn('Off', 'off'), shiftBtn: btn('Shift', 'shift'),
    },
    jacks: {
      cv: jin('Control in'), onIn: jin('On', 'gate'), offIn: jin('Off', 'gate'), shift: jin('Shift', 'gate'), osc: jout('Osc out', 'gate'),
      a1: jout('Row A'), a2: jout('Row A'), b1: jout('Row B'), b2: jout('Row B'), c1: jout('Row C'), c2: jout('Row C'),
      ...Object.fromEntries(range(8).flatMap(i => [['in' + i, jin(`Stage ${i + 1} in`, 'gate')], ['out' + i, jout(`Stage ${i + 1} out`, 'gate')]])),
    },
    leds: { ...Object.fromEntries(range(8).map(i => ['st' + i, led(`Stage ${i + 1}`, s => s.stage === i)])), run: led('Running', s => s.running), st8: led('Stage 9', s => s.stage === 8) },
    format: { vernier: (v, p) => hz(seqClockHz(p.range ?? 3, v)) },
    layout: { r: [
      { c: [{ t: 'Oscillator' }, 'range', 'vernier', 'run', { r: ['on', 'off'] }, { r: ['onIn', 'offIn'] }, { r: ['cv', 'osc'] }, 'timing'], w: 1.4 },
      ...range(8).map(i => ({ c: ['st' + i, 'k0' + i, 'k1' + i, 'k2' + i, 'm' + i, 'set' + i, { r: ['in' + i, 'out' + i] }] })),
      { c: [{ t: 'Outputs' }, { r: ['rowA', 'a1', 'a2'] }, { r: ['rowB', 'b1', 'b2'] }, { r: ['rowC', 'c1', 'c2'] }, { r: ['ninth', 'st8'] }, { r: ['shiftBtn', 'shift'] }], w: 1.6 },
    ] },
    build(h, p) {
      const w = worklet(h, 'm-960', 12, 12, p);
      ['cv', 'onIn', 'offIn', 'shift', ...range(8).map(i => 'in' + i)].forEach((id, i) => h.inlet(id, w.node, i));
      h.outlet('osc', w.node, 0);
      [['a1', 'a2'], ['b1', 'b2'], ['c1', 'c2']].forEach((ids, r) => ids.forEach(id => h.outlet(id, w.node, 1 + r)));
      range(8).forEach(i => h.outlet('out' + i, w.node, 4 + i));
      return { set: w.set, action: w.action };
    },
  },
  962: {
    name: 'Sequential switch', hp: 8, info: 'Passes one of its signal inputs to the output; each SHIFT trigger moves to the next. Two-way until input 3 is patched. With a 960: stage 1 out to SHIFT and rows A, B, C to the inputs makes a 24-step sequence.',
    params: { p0: btn('1', 'pick0'), p1: btn('2', 'pick1'), p2: btn('3', 'pick2') },
    jacks: { t1o: jout('Trigger out 1', 'gate'), t2o: jout('Trigger out 2', 'gate'), t3o: jout('Trigger out 3', 'gate'), t1i: jin('Trigger in 1', 'gate'), t2i: jin('Trigger in 2', 'gate'), t3i: jin('Trigger in 3', 'gate'), shift: jin('Shift', 'gate'), s1: jin('Signal 1'), s2: jin('Signal 2'), s3: jin('Signal 3'), out1: jout('Output'), out2: jout('Output') },
    leds: { l0: led('1', s => s.sel === 0), l1: led('2', s => s.sel === 1), l2: led('3', s => s.sel === 2) },
    layout: { c: [{ t: '962 Switch' }, { r: ['t1o', 't2o', 't3o'] }, { r: ['l0', 'l1', 'l2'] }, { r: ['p0', 'p1', 'p2'] }, { r: ['t1i', 't2i', 't3i'] }, 'shift', { r: ['s1', 'out1'] }, { r: ['s2', 'out2'] }, 's3'] },
    build(h, p) {
      const w = worklet(h, 'm-962', 7, 4, { ...p, three: 0 });
      ['s1', 's2', 's3', 't1i', 't2i', 't3i', 'shift'].forEach((id, i) => h.inlet(id, w.node, i));
      h.outlet('out1', w.node, 0); h.outlet('out2', w.node, 0); ['t1o', 't2o', 't3o'].forEach((id, i) => h.outlet(id, w.node, 1 + i));
      return { set: w.set, action: w.action, patched: (id, on) => { if (id === 's3') w.set({ three: on ? 1 : 0 }); } };
    },
  },
  961: {
    name: 'Interface', hp: 8, info: 'Trigger converters. A: passes a held trigger. B: a trigger edge gives a pulse of the switch-on time. S to V: a held trigger as a 4 V V-trigger. Audio: a trigger whenever the audio is louder than the sensitivity.',
    params: { time: knob('Switch on', 0, 1, 0.5, k => secs(knobTime(k, 0.037, 5))), sens: knob('Sensitivity', 0, 10, 5, tenth) },
    jacks: { a1: jin('V-trig A', 'gate'), a2: jin('V-trig A', 'gate'), aOut: jout('S-trig A', 'gate'), b1: jin('V-trig B', 'gate'), b2: jin('V-trig B', 'gate'), bOut: jout('S-trig B', 'gate'), sIn: jin('S-trig in', 'gate'), vOut: jout('V-trig out', 'gate'), audio: jin('Audio in', 'audio'), tOut: jout('V-trig out', 'gate') },
    layout: { c: [{ t: '961 Interface' }, { r: ['a1', 'a2', 'aOut'] }, 'time', { r: ['b1', 'b2', 'bOut'] }, { r: ['sIn', 'vOut'] }, 'sens', { r: ['audio', 'tOut'] }] },
    build(h, p) {
      const w = worklet(h, 'm-961', 4, 4, p);
      h.inlet('a1', w.node, 0); h.inlet('a2', w.node, 0); h.inlet('b1', w.node, 1); h.inlet('b2', w.node, 1); h.inlet('sIn', w.node, 2); h.inlet('audio', w.node, 3);
      ['aOut', 'bOut', 'vOut', 'tOut'].forEach((id, i) => h.outlet(id, w.node, i));
      return { set: w.set };
    },
  },
  // ---------- utilities ----------
  995: {
    name: 'Attenuators', hp: 8, info: 'Three attenuators. The top input also feeds the middle and bottom ones, and the middle input the bottom one, until those are patched.',
    params: { a1: knob('1', 0, 10, 10, tenth), a2: knob('2', 0, 10, 10, tenth), a3: knob('3', 0, 10, 10, tenth) },
    jacks: { i1: jin('In 1'), o1: jout('Out 1'), i2: jin('In 2'), o2: jout('Out 2'), i3: jin('In 3'), o3: jout('Out 3') },
    layout: { c: [{ t: '995' }, 'a1', { r: ['i1', 'o1'] }, 'a2', { r: ['i2', 'o2'] }, 'a3', { r: ['i3', 'o3'] }] },
    build(h, p) {
      const ins = [1, 2, 3].map(n => h.inlet('i' + n)), g = [1, 2, 3].map(n => { const a = h.gain(1); ins[n - 1].connect(a); h.outlet('o' + n, a); return a; });
      // normals: 1 -> 2 -> 3, each broken by a plug in the lower jack
      const normal = [h.gain(1), h.gain(1)]; ins[0].connect(normal[0]); normal[0].connect(ins[1]); ins[1].connect(normal[1]); normal[1].connect(ins[2]);
      const set = q => g.forEach((a, i) => h.param(a.gain, (q['a' + (i + 1)] ?? 10) / 10));
      set(p);
      return { set, patched: (id, on) => { if (id === 'i2') h.param(normal[0].gain, on ? 0 : 1); if (id === 'i3') h.param(normal[1].gain, on ? 0 : 1); } };
    },
  },
  CP35: {
    name: 'Attenuators', hp: 8, info: 'Four independent attenuators (the Behringer CP35 panel was not verified).',
    params: { a1: knob('1', 0, 10, 10, tenth), a2: knob('2', 0, 10, 10, tenth), a3: knob('3', 0, 10, 10, tenth), a4: knob('4', 0, 10, 10, tenth) },
    jacks: { i1: jin('In 1'), o1: jout('Out 1'), i2: jin('In 2'), o2: jout('Out 2'), i3: jin('In 3'), o3: jout('Out 3'), i4: jin('In 4'), o4: jout('Out 4') },
    layout: { c: [{ t: 'CP35' }, { r: ['a1', 'i1', 'o1'] }, { r: ['a2', 'i2', 'o2'] }, { r: ['a3', 'i3', 'o3'] }, { r: ['a4', 'i4', 'o4'] }] },
    build(h, p) {
      const g = [1, 2, 3, 4].map(n => { const a = h.gain(1); h.inlet('i' + n, a); h.outlet('o' + n, a); return a; });
      const set = q => g.forEach((a, i) => h.param(a.gain, (q['a' + (i + 1)] ?? 10) / 10));
      set(p); return { set };
    },
  },
  'CP3A-M': {
    name: 'Mixer', hp: 14, info: 'Four inputs with their own gain into a master gain, with in-phase and inverted outputs, and a four-jack multiple.',
    params: { g1: knob('1', 0, 10, 7, tenth), g2: knob('2', 0, 10, 7, tenth), g3: knob('3', 0, 10, 7, tenth), g4: knob('4', 0, 10, 7, tenth), master: knob('Master', 0, 10, 7, tenth) },
    jacks: { i1: jin('In 1', 'audio'), i2: jin('In 2', 'audio'), i3: jin('In 3', 'audio'), i4: jin('In 4', 'audio'), p1: jout('Out +', 'audio'), p2: jout('Out +', 'audio'), n1: jout('Out −', 'audio'), n2: jout('Out −', 'audio'), m1: mult('Mult'), m2: mult('Mult'), m3: mult('Mult'), m4: mult('Mult') },
    layout: { c: [{ t: 'CP3A-M Mixer' }, { r: ['g1', 'g2'] }, { r: ['g3', 'g4'] }, { r: ['i1', 'i2', 'i3', 'i4'] }, 'master', { r: ['p1', 'p2', 'n1', 'n2'] }, { t: 'Multiple' }, { r: ['m1', 'm2', 'm3', 'm4'] }] },
    build(h, p) {
      const sum = h.gain(1), neg = h.gain(-1); sum.connect(neg);
      const g = [1, 2, 3, 4].map(n => { const a = h.gain(0); h.inlet('i' + n, a); a.connect(sum); return a; });
      h.outlet('p1', sum); h.outlet('p2', sum); h.outlet('n1', neg); h.outlet('n2', neg);
      const m = h.gain(1); ['m1', 'm2', 'm3', 'm4'].forEach(id => h.mult(id, m));
      const set = q => { g.forEach((a, i) => h.param(a.gain, (q['g' + (i + 1)] ?? 7) / 10)); h.param(sum.gain, (q.master ?? 7) / 10 * 1.4); };
      set(p); return { set };
    },
  },
  OUT: {
    name: 'Output', hp: 8, info: 'To the speakers. R takes L until it is patched. ±5 V is full scale; a limiter keeps it from clipping.',
    params: { level: knob('Level', 0, 10, 6, tenth) },
    jacks: { l: jin('Left', 'audio'), r: jin('Right', 'audio') },
    leds: { sig: led('Signal', s => (s.peak ?? 0) > 0.05), hot: led('Hot', s => (s.peak ?? 0) > 5) },
    layout: { c: [{ t: 'Output' }, 'level', { r: ['sig', 'hot'] }, 'l', 'r'] },
    build(h, p) {
      const l = h.inlet('l'), r = h.inlet('r'), normal = h.gain(1); l.connect(normal); normal.connect(r);
      const merge = h.merger(), gl = h.gain(0), gr = h.gain(0); l.connect(gl); r.connect(gr); gl.connect(merge, 0, 0); gr.connect(merge, 0, 1);
      merge.connect(h.master);
      const meter = h.worklet('m-meter', 2, 0, {}); l.connect(meter, 0, 0); r.connect(meter, 0, 1);
      const set = q => { const g = ((q.level ?? 6) / 10) ** 2 * 0.6; h.param(gl.gain, g); h.param(gr.gain, g); };
      set(p);
      return { set, patched: (id, on) => { if (id === 'r') h.param(normal.gain, on ? 0 : 1); } };
    },
  },
};

function controller(h, p, invertingAtt) {
  const sum = h.gain(1), sw = [1, 2, 3, 4].map(() => { const g = h.gain(0); g.connect(sum); return g; }), att = h.gain(1);
  h.inlet('c1', sw[0]); h.inlet('c2', sw[1]); h.inlet('c3', sw[2]); h.inlet('ext', att); att.connect(sw[3]);
  ['o1', 'o2', 'o3'].forEach(id => h.outlet(id, sum));
  const set = q => { sw.forEach((g, i) => h.param(g.gain, q['s' + (i + 1)] ? 1 : 0)); h.param(att.gain, (q.att ?? (invertingAtt ? 0 : 10)) / 10); };
  set(p); return { set };
}

function filter(h, p, highPass) {
  const w = worklet(h, 'm-904', 2, 1, p, { highPass });
  h.inlet('in', w.node, 0); ['c1', 'c2', 'c3'].forEach(id => h.inlet(id, w.node, 1)); h.outlet('out', w.node, 0);
  return { set: w.set };
}

/** Default values of a module type's params. */
export const defaults = type => Object.fromEntries(Object.entries(MODULES[type].params).filter(([, s]) => s.k !== 'btn').map(([id, s]) => [id, s.def]));
/** A param's value as text, e.g. for the status line. */
export function formatParam(type, id, value, params = {}) {
  const m = MODULES[type], s = m.params[id];
  if (!s) return '';
  if (m.format?.[id]) return m.format[id](value, params);
  if (s.options) return s.options[value] ?? '';
  return s.fmt ? s.fmt(value) : num(value, 2);
}
export { SEQ_RANGES };
