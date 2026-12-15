// AudioWorklet processors of /synths/modular. Every input and output is one mono channel of volts. Parameters come in
// as {params} messages (a module's whole knob state), button presses as {action}; modules with lights post {state}.
import { C4, Vco, DcBlock, Ladder, Envelope, vcaGain, Sequencer, SeqSwitch, TriggerDelay, OneShot, AudioTrigger, Gate, knobTime, vcoHz, GATE_HIGH } from './dsp.js';

const ZERO = new Float32Array(128);
const input = (inputs, i) => inputs[i]?.[0] ?? ZERO;

class Base extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.p = { ...(options.processorOptions?.params ?? {}) };
    this.port.onmessage = e => {
      const d = e.data;
      if (d.params) this.p = { ...this.p, ...d.params };
      if (d.action !== undefined) this.action(d.action);
    };
  }
  action() {}
}

// 921B: inputs link freq, link width, sync, AC mod, DC mod; outputs sine, triangle, saw, rectangle
class Osc921B extends Base {
  constructor(o) { super(o); this.vco = new Vco(sampleRate); this.ac = new DcBlock(sampleRate); }
  process(inputs, outputs) {
    const f = input(inputs, 0), w = input(inputs, 1), sy = input(inputs, 2), ac = input(inputs, 3), dc = input(inputs, 4);
    const [o0, o1, o2, o3] = outputs.map(o => o[0]);
    const { freq = 0, range = 3, sync = 1 } = this.p, mode = sync === 0 ? 1 : sync === 2 ? 2 : 0;
    for (let i = 0; i < o0.length; i++) {
      let hz = vcoHz(range, freq / 12 + f[i] + dc[i]);
      hz *= 1 + 0.5 * this.ac.step(ac[i]);
      const out = this.vco.step(hz < 0 ? 0 : hz, 0.5 + 0.16 * w[i], sy[i], mode);
      o0[i] = out[0]; o1[i] = out[1]; o2[i] = out[2]; o3[i] = out[3];
    }
    return true;
  }
}

// 921: inputs frequency CV (summed), width CV (summed), V-trig, S-trig; outputs sine, triangle, saw, rectangle, aux
const AUX = [(o) => o[0], (o) => o[1], (o) => -o[2], (o) => o[2], (o) => o[3], (o) => -o[3]];
class Osc921 extends Base {
  constructor(o) { super(o); this.vco = new Vco(sampleRate); this.v = new Gate(); this.s = new Gate(); }
  process(inputs, outputs) {
    const f = input(inputs, 0), w = input(inputs, 1), tv = input(inputs, 2), ts = input(inputs, 3);
    const [o0, o1, o2, o3, o4] = outputs.map(o => o[0]);
    const { freq = 0, scale = 1, coarse = 1, range = 3, width = 50, clamp = 50, auxWave = 0, auxLevel = 5 } = this.p;
    const knob = scale ? freq : freq / 6; // ±6 octaves or ±12 semitones (±1 V)
    const sub = coarse ? 0 : -Math.log2(100);
    const aux = AUX[auxWave | 0] ?? AUX[0], auxGain = auxLevel / 10 * 2.5; // up to about ±5 V
    for (let i = 0; i < o0.length; i++) {
      if (this.v.step(tv[i]) > 0 | this.s.step(ts[i]) > 0) this.vco.reset(clamp / 100);
      const hz = vcoHz(range + 1, knob + f[i] + sub);
      const out = this.vco.step(hz, width / 100 + 0.15 * w[i]);
      o0[i] = out[0]; o1[i] = out[1]; o2[i] = out[2]; o3[i] = out[3]; o4[i] = aux(out) * auxGain;
    }
    return true;
  }
}

// 904A / 904B: inputs audio, cutoff CV (summed); output audio
const FILTER_BASE = [70.7, 283, 1131];
class Filter904 extends Base {
  constructor(o) { super(o); this.f = new Ladder(sampleRate, !!o.processorOptions?.highPass); }
  process(inputs, outputs) {
    const a = input(inputs, 0), cv = input(inputs, 1), out = outputs[0][0];
    const { fixed = 0, range = 1, regen = 0 } = this.p, base = FILTER_BASE[range] ?? 283, k = regen / 10 * 4.6;
    for (let i = 0; i < out.length; i++) out[i] = this.f.step(a[i], base * Math.pow(2, fixed + cv[i]), k);
    return true;
  }
}

// 902: inputs signal 1, signal 2, control (summed); outputs two copies
class Vca902 extends Base {
  process(inputs, outputs) {
    const a = input(inputs, 0), b = input(inputs, 1), cv = input(inputs, 2), o0 = outputs[0][0], o1 = outputs[1][0];
    const { fixed = 0, exp = 0 } = this.p;
    for (let i = 0; i < o0.length; i++) { const v = (a[i] + b[i]) * vcaGain(fixed + cv[i], !!exp); o0[i] = v; o1[i] = v; }
    return true;
  }
}

// 911: input trigger; output envelope. Posts the stage when it changes (the panel's light).
class Env911 extends Base {
  constructor(o) { super(o); this.e = new Envelope(sampleRate); this.lit = false; }
  process(inputs, outputs) {
    const t = input(inputs, 0), out = outputs[0][0];
    const { t1 = 0.2, t2 = 0.4, sus = 6, t3 = 0.4 } = this.p, a = knobTime(t1), d = knobTime(t2), r = knobTime(t3), s = sus / 10 * 5;
    for (let i = 0; i < out.length; i++) out[i] = this.e.step(t[i], a, d, s, r);
    const lit = this.e.gate.high; if (lit !== this.lit) { this.lit = lit; this.port.postMessage({ state: { gate: lit } }); }
    return true;
  }
}

// 911A: inputs trigger 1, trigger 2; outputs 1, 2
class Delay911A extends Base {
  constructor(o) { super(o); this.a = new TriggerDelay(sampleRate); this.b = new TriggerDelay(sampleRate); }
  process(inputs, outputs) {
    const i1 = input(inputs, 0), i2 = input(inputs, 1), o0 = outputs[0][0], o1 = outputs[1][0];
    const { d1 = 0.3, d2 = 0.3, coupling = 0 } = this.p, t1 = knobTime(d1), t2 = knobTime(d2);
    for (let i = 0; i < o0.length; i++) {
      const x = this.a.step(i1[i], t1); o0[i] = x;
      o1[i] = this.b.step(coupling === 1 ? i1[i] : coupling === 2 ? x : i2[i], t2);
    }
    return true;
  }
}

// 960: inputs CV, ON, OFF, SHIFT, stage IN 1..8 (12); outputs OSC, rows A B C, stage OUT 1..8 (12)
class Seq960 extends Base {
  constructor(o) { super(o); this.s = new Sequencer(sampleRate); }
  action(a) {
    const s = this.s, p = this.params();
    if (a === 'on') s.start(); else if (a === 'off') s.stop(); else if (a === 'shift') s.advance(p.modes, p.ninth);
    else if (typeof a === 'string' && a.startsWith('set')) s.set(Number(a.slice(3)));
  }
  params() {
    const p = this.p, knobs = [0, 1, 2].map(r => Array.from({ length: 8 }, (_, i) => (p[`k${r}${i}`] ?? 0) / 10));
    return { range: p.range ?? 3, vernier: p.vernier ?? 5, timing: p.timing ?? 0, modes: Array.from({ length: 8 }, (_, i) => p[`m${i}`] ?? 0), ninth: (p.ninth ?? 0) + 1, rows: [p.rowA ?? 0, p.rowB ?? 0, p.rowC ?? 0], knobs };
  }
  process(inputs, outputs) {
    const p = this.params(), s = this.s, cv = input(inputs, 0), on = input(inputs, 1), off = input(inputs, 2), sh = input(inputs, 3);
    const ins = Array.from({ length: 8 }, (_, k) => input(inputs, 4 + k)), sample = new Float32Array(8);
    const osc = outputs[0][0], rows = [outputs[1][0], outputs[2][0], outputs[3][0]], outs = outputs.slice(4).map(o => o[0]);
    for (let i = 0; i < osc.length; i++) {
      for (let k = 0; k < 8; k++) sample[k] = ins[k][i];
      osc[i] = s.step(cv[i], on[i], off[i], sh[i], sample, p);
      for (let r = 0; r < 3; r++) rows[r][i] = s.row(r, p);
      for (let k = 0; k < 8; k++) outs[k][i] = s.stage === k ? GATE_HIGH : 0;
    }
    if (s.changed) { s.changed = false; this.port.postMessage({ state: { stage: s.stage, running: s.running } }); }
    return true;
  }
}

// 962: inputs signal 1..3, trigger 1..3, shift; outputs signal, trigger 1..3
class Switch962 extends Base {
  constructor(o) { super(o); this.s = new SeqSwitch(); this.pending = -1; }
  action(a) { if (typeof a === 'string' && a.startsWith('pick')) this.s.pick(Number(a.slice(4))); }
  process(inputs, outputs) {
    const sig = [0, 1, 2].map(k => input(inputs, k)), tr = [3, 4, 5].map(k => input(inputs, k)), sh = input(inputs, 6);
    const out = outputs[0][0], touts = [outputs[1][0], outputs[2][0], outputs[3][0]], count = this.p.three ? 3 : 2, t = [0, 0, 0];
    for (let i = 0; i < out.length; i++) {
      t[0] = tr[0][i]; t[1] = tr[1][i]; t[2] = tr[2][i];
      const sel = this.s.step(sh[i], t, count);
      out[i] = sig[sel][i];
      for (let k = 0; k < 3; k++) touts[k][i] = sel === k ? GATE_HIGH : 0;
    }
    if (this.s.changed) { this.s.changed = false; this.port.postMessage({ state: { sel: this.s.sel } }); }
    return true;
  }
}

// 961: inputs A (summed), B (summed), S, audio; outputs A, B, V, audio trigger
class Interface961 extends Base {
  constructor(o) { super(o); this.b = new OneShot(sampleRate); this.at = new AudioTrigger(sampleRate); }
  process(inputs, outputs) {
    const a = input(inputs, 0), b = input(inputs, 1), s = input(inputs, 2), au = input(inputs, 3);
    const [oa, ob, ov, ot] = outputs.map(o => o[0]);
    const { time = 0.5, sens = 5 } = this.p, secs = knobTime(time, 0.037, 5);
    for (let i = 0; i < oa.length; i++) {
      oa[i] = a[i] > 1.5 ? GATE_HIGH : 0;
      ob[i] = this.b.step(b[i], secs);
      ov[i] = s[i] > 1.5 ? 4 : 0;
      ot[i] = this.at.step(au[i], sens);
    }
    return true;
  }
}

// The output module's meter: input audio, posts the peak level about 15 times a second.
class Meter extends Base {
  constructor(o) { super(o); this.peak = 0; this.n = 0; }
  process(inputs) {
    const a = input(inputs, 0), b = input(inputs, 1);
    for (let i = 0; i < a.length; i++) { const v = Math.max(Math.abs(a[i]), Math.abs(b[i])); if (v > this.peak) this.peak = v; }
    if (++this.n >= Math.round(sampleRate / 128 / 15)) { this.port.postMessage({ state: { peak: this.peak } }); this.peak = 0; this.n = 0; }
    return true;
  }
}

registerProcessor('m-921b', Osc921B);
registerProcessor('m-921', Osc921);
registerProcessor('m-904', Filter904);
registerProcessor('m-902', Vca902);
registerProcessor('m-911', Env911);
registerProcessor('m-911a', Delay911A);
registerProcessor('m-960', Seq960);
registerProcessor('m-962', Switch962);
registerProcessor('m-961', Interface961);
registerProcessor('m-meter', Meter);
export { C4 };
