// Monophonic pitch from a live input: the signal is low-passed and decimated to a rate that still holds
// the instrument's fundamentals, then YIN (de Cheveigné & Kawahara 2002) runs on the latest window
// every ~10 ms. Pure code on typed arrays, so tests can feed it synthetic plucks and recorded takes.

/** Fundamental ranges per instrument. `decimate` keeps the YIN cost low and the window short. */
export const INSTRUMENT_RANGES = {
    guitar: { minHz: 70, maxHz: 1500, decimate: 2 },
    bass: { minHz: 36, maxHz: 500, decimate: 4 },
};

export const hzToMidi = (hz) => 69 + 12 * Math.log2(hz / 440);
export const midiToHz = (midi) => 440 * 2 ** ((midi - 69) / 12);
export const toDb = (linear) => 20 * Math.log10(Math.max(linear, 1e-9));

/**
 * YIN on `x` (the newest samples, oldest first).
 * @returns {{hz:number, clarity:number}} clarity 0..1 is 1 minus the normalised difference at the chosen lag.
 */
export function yinEstimate(x, rate, { minHz, maxHz, threshold = 0.15 }, scratch = null) {
    const tauMax = Math.min(Math.floor(rate / minHz), Math.floor(x.length / 2) - 2);
    const tauMin = Math.max(2, Math.floor(rate / maxHz));
    const W = x.length - tauMax - 2;
    if (W < 8 || tauMax <= tauMin) return { hz: 0, clarity: 0 };
    const d = scratch && scratch.length >= tauMax + 2 ? scratch : new Float64Array(tauMax + 2);
    for (let tau = 1; tau <= tauMax + 1; tau++) {
        let s = 0;
        for (let j = 0; j < W; j++) { const v = x[j] - x[j + tau]; s += v * v; }
        d[tau] = s;
    }
    // cumulative mean normalised difference, in place
    d[0] = 1;
    let running = 0;
    for (let tau = 1; tau <= tauMax + 1; tau++) { running += d[tau]; d[tau] = running > 0 ? d[tau] * tau / running : 1; }
    let tau = -1;
    for (let t = tauMin; t <= tauMax; t++) {
        if (d[t] < threshold) { while (t + 1 <= tauMax && d[t + 1] < d[t]) t++; tau = t; break; }
    }
    if (tau < 0) { // nothing under the threshold: the best dip, reported with its (low) clarity
        tau = tauMin;
        for (let t = tauMin + 1; t <= tauMax; t++) if (d[t] < d[tau]) tau = t;
    }
    const a = d[tau - 1], b = d[tau], c = d[tau + 1], den = a - 2 * b + c;
    const shift = den > 0 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * den))) : 0;
    return { hz: rate / (tau + shift), clarity: Math.max(0, Math.min(1, 1 - b)) };
}

// RBJ biquad low-pass coefficients.
function lowpass(fc, rate, q) {
    const w = 2 * Math.PI * fc / rate, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
    return { b0: (1 - cos) / 2 / a0, b1: (1 - cos) / a0, b2: (1 - cos) / 2 / a0, a1: -2 * cos / a0, a2: (1 - alpha) / a0 };
}

/**
 * Feeds blocks of input in; every hop it hands back a frame:
 * `{ index, hz, clarity, rms, peak }` where `index` is the input sample count at the frame's end and
 * `rms`/`peak` (linear) are measured over that hop at the input rate.
 */
export class PitchTracker {
    constructor(sampleRate, range = INSTRUMENT_RANGES.guitar, { hopSeconds = 0.01, threshold = 0.15 } = {}) {
        this.sampleRate = sampleRate;
        this.hopSeconds = hopSeconds;
        this.threshold = threshold;
        this.setRange(range);
    }

    setRange(range) {
        this.range = range;
        this.factor = Math.max(1, range.decimate | 0);
        this.rate = this.sampleRate / this.factor;
        const fc = this.rate * 0.4;
        // 4th-order Butterworth as two sections (skipped when not decimating)
        this.sections = this.factor > 1 ? [lowpass(fc, this.sampleRate, 0.5412), lowpass(fc, this.sampleRate, 1.3066)].map((k) => ({ ...k, x1: 0, x2: 0, y1: 0, y2: 0 })) : [];
        const tauMax = Math.ceil(this.rate / range.minHz);
        this.size = Math.ceil(tauMax * 2.5) + 4;
        this.ring = new Float32Array(this.size);
        this.window = new Float32Array(this.size);
        this.scratch = new Float64Array(tauMax + 4);
        this.write = 0;
        this.filled = 0;
        this.phase = 0;
        this.hop = Math.max(1, Math.round(this.sampleRate * this.hopSeconds));
        this.sinceHop = 0;
        this.sumSq = 0;
        this.peak = 0;
        this.index = 0;
    }

    /** @param {Float32Array} block input samples; @returns frames completed during the block */
    push(block) {
        const frames = [];
        for (let i = 0; i < block.length; i++) {
            let v = block[i];
            const raw = v;
            for (const s of this.sections) {
                const y = s.b0 * v + s.b1 * s.x1 + s.b2 * s.x2 - s.a1 * s.y1 - s.a2 * s.y2;
                s.x2 = s.x1; s.x1 = v; s.y2 = s.y1; s.y1 = y; v = y;
            }
            if (++this.phase >= this.factor) {
                this.phase = 0;
                this.ring[this.write] = v;
                this.write = (this.write + 1) % this.size;
                if (this.filled < this.size) this.filled++;
            }
            this.sumSq += raw * raw;
            const a = Math.abs(raw);
            if (a > this.peak) this.peak = a;
            this.index++;
            if (++this.sinceHop >= this.hop) {
                const rms = Math.sqrt(this.sumSq / this.sinceHop), peak = this.peak;
                this.sinceHop = 0; this.sumSq = 0; this.peak = 0;
                let hz = 0, clarity = 0;
                if (this.filled === this.size && rms > 1e-5) {
                    for (let k = 0; k < this.size; k++) this.window[k] = this.ring[(this.write + k) % this.size];
                    ({ hz, clarity } = yinEstimate(this.window, this.rate, { ...this.range, threshold: this.threshold }, this.scratch));
                }
                frames.push({ index: this.index, hz, clarity, rms, peak });
            }
        }
        return frames;
    }
}
