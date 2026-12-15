// The sample-by-sample cores of the /synths/modular modules (docs/MODULAR_SYSTEM55.md). Plain classes so they run in
// the AudioWorklet (modular.worklet.js) and in Node tests alike. Every signal is in volts: 1 V/oct pitch with 0 V at
// middle C, gates high above 1.5 V and low below 0.5 V, audio at about ±2 V.

export const C4 = 261.6256;
export const GATE_ON = 1.5, GATE_OFF = 0.5, GATE_HIGH = 5;
const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;

/** A Schmitt trigger: step(v) is 1 on a rising edge, -1 on a falling edge, else 0; `high` holds the state. */
export class Gate {
  constructor() { this.high = false; }
  step(v) {
    if (!this.high && v > GATE_ON) { this.high = true; return 1; }
    if (this.high && v < GATE_OFF) { this.high = false; return -1; }
    return 0;
  }
}

/** The knob of a time control: 0..1 to seconds, logarithmic from `lo` to `hi`. */
export const knobTime = (k, lo = 0.002, hi = 10) => lo * Math.pow(hi / lo, clamp(k, 0, 1));

// polyBLEP residual for a discontinuity at phase 0 (t in cycles, dt the phase step)
function blep(t, dt) {
  if (t < dt) { t /= dt; return t + t - t * t - 1; }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
  return 0;
}

/**
 * The oscillator core shared by the 921B and the 921: one phase, four phase-locked waves (sine, triangle, saw, rectangle)
 * at ±2 V, polyBLEP on the saw and rectangle edges, hard sync ("strong": reset on every rising zero crossing of the sync
 * input) and soft sync ("weak": reset only in the last half of the cycle, so the oscillator locks within about ±6
 * semitones and otherwise runs free), and a reset to a set phase (the 921's clamping point).
 */
export class Vco {
  constructor(sampleRate) { this.sr = sampleRate; this.phase = 0; this.lastSync = 0; this.out = [0, 0, 0, 0]; }
  /** hz: frequency; width: rectangle duty 0..1; sync: the sync input's sample; mode 0 off, 1 weak, 2 strong. */
  step(hz, width, sync = 0, mode = 0) {
    const dt = clamp(hz / this.sr, 0, 0.45);
    if (mode && this.lastSync < 0 && sync >= 0 && (mode === 2 || this.phase > 0.5)) this.phase = 0;
    this.lastSync = sync;
    const p = this.phase, out = this.out;
    out[0] = 2 * Math.sin(TAU * p);
    out[1] = 2 * (p < 0.5 ? 4 * p - 1 : 3 - 4 * p);
    out[2] = 2 * (2 * p - 1 - blep(p, dt));
    if (width <= 0.001 || width >= 0.999) out[3] = width <= 0.001 ? -2 : 2;
    else {
      let r = p < width ? 1 : -1;
      r += blep(p, dt);
      let q = p - width; if (q < 0) q += 1;
      r -= blep(q, dt);
      out[3] = 2 * r;
    }
    this.phase = p + dt; if (this.phase >= 1) this.phase -= 1;
    return out;
  }
  reset(to = 0) { this.phase = clamp(to, 0, 0.999); }
}

/** A one-pole DC blocker (the AC-coupled inputs). */
export class DcBlock {
  constructor(sampleRate, hz = 5) { this.a = Math.exp(-TAU * hz / sampleRate); this.x = 0; this.y = 0; }
  step(x) { const y = x - this.x + this.a * this.y; this.x = x; this.y = y; return y; }
}

/**
 * The 904A transistor ladder (4 one-pole stages with tanh, global feedback for regeneration), run at twice the sample
 * rate, and the 904B high-pass (4 one-pole high-pass stages, no regeneration, as on the original). Input is ±2 V audio.
 */
export class Ladder {
  constructor(sampleRate, highPass = false) { this.sr = sampleRate; this.hp = highPass; this.s = [0, 0, 0, 0]; this.y = 0; this.seed = 22222; }
  /** hz: cutoff; k: feedback 0..4.6 (self-oscillates from about 4). */
  step(input, hz, k = 0) {
    const f = clamp(hz, 1, this.sr * 0.45);
    const g = 1 - Math.exp(-Math.PI * f / this.sr); // per half-sample step
    const s = this.s;
    let out = 0;
    if (this.hp) {
      // a high-pass one-pole is the input minus its low-pass
      let x = input * 0.5;
      for (let n = 0; n < 2; n++) {
        let v = x;
        for (let i = 0; i < 4; i++) { s[i] += g * (v - s[i]); v = v - s[i]; }
        out = v;
      }
      return out * 2;
    }
    // the one-sample feedback path loses loop gain as the cutoff rises; scale the feedback so the ladder still
    // self-oscillates at the same knob setting high up
    // a whisper of circuit noise (about -110 dB) lets the ladder start oscillating with nothing at its input
    this.seed = (Math.imul(this.seed, 1103515245) + 12345) >>> 0;
    const x = input * 0.5 + (this.seed / 4294967296 - 0.5) * 6e-6, ke = k * (1 + 1.6 * g);
    for (let n = 0; n < 2; n++) {
      const u = Math.tanh(x - ke * this.y);
      s[0] += g * (u - Math.tanh(s[0]));
      s[1] += g * (Math.tanh(s[0]) - Math.tanh(s[1]));
      s[2] += g * (Math.tanh(s[1]) - Math.tanh(s[2]));
      s[3] += g * (Math.tanh(s[2]) - Math.tanh(s[3]));
      this.y = s[3];
    }
    // regeneration costs passband level on a ladder; give some back so the knob is not only a volume cut
    return this.y * 2 * (1 + 0.5 * k);
  }
}

/**
 * The 911 envelope: attack (T1) rises to 5 V, initial decay (T2) falls to the sustain level (Esus) while the trigger is
 * held, release (T3) falls to 0 when it is let go, from wherever the envelope is. RC-shaped segments: the attack aims
 * past the peak (as a capacitor charging to a higher rail) and the decays reach within 1 % in their set time.
 */
export class Envelope {
  constructor(sampleRate) { this.sr = sampleRate; this.v = 0; this.stage = 0; this.gate = new Gate(); }
  // stage: 0 idle, 1 attack, 2 decay/sustain, 3 release
  step(trig, t1, t2, sus, t3) {
    const edge = this.gate.step(trig);
    if (edge > 0) this.stage = 1; else if (edge < 0) this.stage = 3;
    const peak = 5, sr = this.sr;
    if (this.stage === 1) {
      const target = peak * 1.25, c = 1 - Math.exp(-Math.LN2 * 2.32 / (t1 * sr)); // 0 -> peak in t1 aiming at 1.25 * peak
      this.v += (target - this.v) * c;
      if (this.v >= peak) { this.v = peak; this.stage = 2; }
    } else if (this.stage === 2) {
      this.v += (sus - this.v) * (1 - Math.exp(-4.6 / (t2 * sr)));
    } else if (this.stage === 3) {
      this.v += (0 - this.v) * (1 - Math.exp(-4.6 / (t3 * sr)));
      if (this.v < 1e-5) { this.v = 0; this.stage = 0; }
    }
    return this.v;
  }
}

/** The 902 VCA response: control volts (fixed + inputs) to gain. Linear: 5 V is unity. Exponential: 12 dB per volt, unity at 5 V. */
export function vcaGain(volts, exponential) {
  if (exponential) return volts <= -5 ? 0 : Math.min(4, Math.pow(2, (volts - 5) * 2));
  return clamp(volts / 5, 0, 2);
}

/** The 960 oscillator ranges (Hz) from the Behringer guide, and the clock frequency for a range, vernier (0..10) and 1 V/oct input. */
export const SEQ_RANGES = [[0.04, 0.5], [0.17, 2], [0.7, 8], [2.75, 30], [11, 130], [44, 500]];
export function seqClockHz(range, vernier, cv = 0) {
  const [lo, hi] = SEQ_RANGES[clamp(range | 0, 0, 5)];
  return lo * Math.pow(hi / lo, clamp(vernier, 0, 10) / 10) * Math.pow(2, clamp(cv, -6, 6));
}
export const ROW_MAX = [2, 4, 8];

/**
 * The 960 sequential controller: a clock oscillator (90 % duty pulse), eight stages of three rows, a per-stage mode
 * (0 normal, 1 skip, 2 stop) and the ninth stage (mode 1 skip = wrap around, 2 stop = park on stage 9 and stop the
 * clock). Clock rising edges and shift edges advance; stage IN edges and SET buttons jump. Row outputs are the active
 * stage's knob (0..1) times the row's range (2, 4 or 8 V); stage 9 outputs 0 V.
 */
export class Sequencer {
  constructor(sampleRate) {
    this.sr = sampleRate; this.phase = 0; this.running = true; this.stage = 0;
    this.shift = new Gate(); this.on = new Gate(); this.off = new Gate(); this.ins = Array.from({ length: 8 }, () => new Gate());
    this.changed = true;
  }
  /** Moves to the next stage that is not skipped, honouring stop stages and the ninth stage. */
  advance(modes, ninth) {
    let s = this.stage;
    for (let tries = 0; tries < 10; tries++) {
      s = s >= 8 ? 0 : s + 1;
      if (s === 8) { if (ninth === 2) { this.go(8); this.running = false; return; } continue; }
      if (modes[s] === 1) continue;
      this.go(s); if (modes[s] === 2) this.running = false;
      return;
    }
  }
  go(s) { if (s !== this.stage) { this.stage = s; this.changed = true; } }
  set(s) { this.go(s); }
  start() { if (!this.running) { this.running = true; this.changed = true; if (this.stage === 8) this.phase = 0; } }
  stop() { if (this.running) { this.running = false; this.changed = true; } }
  /**
   * One sample. ins: {cv, on, off, shift, stage: [8]} input samples; p: {range, vernier, timing, modes, ninth, knobs[3][8], rows[3]}.
   * Returns the clock output (0 or 5 V); row values and stage gates are read from rowOut()/stage.
   */
  step(cv, onIn, offIn, shiftIn, stageIns, p) {
    if (this.on.step(onIn) > 0) this.start();
    if (this.off.step(offIn) > 0) this.stop();
    for (let i = 0; i < 8; i++) if (this.ins[i].step(stageIns[i]) > 0) this.go(i);
    if (this.shift.step(shiftIn) > 0) this.advance(p.modes, p.ninth);
    if (!this.running) return 0;
    let v = cv;
    if (p.timing && this.stage < 8) v += this.row(2, p) - ROW_MAX[p.rows[2]] / 2;
    const hz = seqClockHz(p.range, p.vernier, v);
    this.phase += hz / this.sr;
    if (this.phase >= 1) { this.phase -= Math.floor(this.phase); this.advance(p.modes, p.ninth); }
    return this.phase < 0.9 && this.running ? GATE_HIGH : 0;
  }
  row(r, p) { return this.stage >= 8 ? 0 : p.knobs[r][this.stage] * ROW_MAX[p.rows[r]]; }
}

/** The 962 sequential switch: `count` inputs (2, or 3 when input 3 is patched), stepped by SHIFT edges or chosen by trigger edges. */
export class SeqSwitch {
  constructor() { this.sel = 0; this.shift = new Gate(); this.trig = [new Gate(), new Gate(), new Gate()]; this.changed = true; }
  step(shiftIn, trigIns, count) {
    for (let i = 0; i < 3; i++) if (this.trig[i].step(trigIns[i]) > 0 && i < count) this.pick(i);
    if (this.shift.step(shiftIn) > 0) this.pick((this.sel + 1) % count);
    if (this.sel >= count) this.pick(0);
    return this.sel;
  }
  pick(i) { if (i !== this.sel) { this.sel = i; this.changed = true; } }
}

/** One half of the 911A: the output goes high once the input has been high for `delay` seconds, and falls with it. */
export class TriggerDelay {
  constructor(sampleRate) { this.sr = sampleRate; this.held = 0; }
  step(input, delay) {
    if (input > GATE_ON || (this.held > 0 && input > GATE_OFF)) this.held++; else this.held = 0;
    return this.held > 0 && this.held >= delay * this.sr ? GATE_HIGH : 0;
  }
}

/** The 961's one-shot (B inputs): a rising edge gives a pulse of `seconds`. */
export class OneShot {
  constructor(sampleRate) { this.sr = sampleRate; this.left = 0; this.gate = new Gate(); }
  step(input, seconds) {
    if (this.gate.step(input) > 0) this.left = Math.max(1, Math.round(seconds * this.sr));
    if (this.left > 0) { this.left--; return GATE_HIGH; }
    return 0;
  }
}

/** The 961's audio to V-trigger: a peak follower against a threshold set by the sensitivity (0..10, more is more sensitive). */
export class AudioTrigger {
  constructor(sampleRate) { this.sr = sampleRate; this.env = 0; this.high = false; this.release = Math.exp(-1 / (0.03 * sampleRate)); }
  step(input, sensitivity) {
    const a = Math.abs(input);
    this.env = a > this.env ? a : this.env * this.release;
    const threshold = 2 * Math.pow(0.02, clamp(sensitivity, 0, 10) / 10); // 2 V at 0 .. 0.04 V at 10
    if (!this.high && this.env > threshold) this.high = true;
    else if (this.high && this.env < threshold * 0.5) this.high = false;
    return this.high ? GATE_HIGH : 0;
  }
}

/** Pink noise (Paul Kellet's filter) into a buffer, and white noise, both scaled to about 1 V rms. */
export function noiseBuffer(length, pink, random = Math.random) {
  const out = new Float32Array(length);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < length; i++) {
    const w = random() * 2 - 1;
    if (!pink) { out[i] = w * 1.73; continue; }
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.55; b6 = w * 0.115926;
  }
  return out;
}

/** Oscillator frequency for an organ footage index (0 LO, 1 32' .. 5 2', 6 1') and volts. LO sits six octaves below 8'. */
export const FOOT_OCT = [-6, -2, -1, 0, 1, 2, 3];
export const vcoHz = (foot, volts) => C4 * Math.pow(2, FOOT_OCT[clamp(foot | 0, 0, 6)] + volts);
