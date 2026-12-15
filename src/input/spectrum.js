// Checking a chord against the one asked for. The input's spectrum gives each expected note a presence
// (harmonic sum at its partials, against the strongest note anywhere in the instrument's range) and the
// whole sound a chroma, compared with the expected pitch classes. This checks, it does not recognise.

import { fft } from '../app/engine/pianoModel/dsp';
import { midiToHz } from './pitch';

export const SPECTRUM_SIZE = 16384; // 340 ms at 48 kHz: shorter windows blur a semitone below ~250 Hz
const HARMONIC_WEIGHTS = [1, 0.8, 0.6, 0.45, 0.35, 0.25];

/** Hann-windowed magnitude spectrum of the last `size` samples, zero-padded twice. */
export class Spectrum {
    constructor(size = SPECTRUM_SIZE) {
        this.size = size;
        this.n = size * 2;
        this.re = new Float64Array(this.n);
        this.im = new Float64Array(this.n);
        this.mag = new Float32Array(this.n / 2);
        this.window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1)));
    }

    /** @param {Float32Array} x at least `size` samples; the newest are used */
    analyse(x) {
        const from = x.length - this.size;
        this.re.fill(0); this.im.fill(0);
        for (let i = 0; i < this.size; i++) this.re[i] = x[from + i] * this.window[i];
        fft(this.re, this.im);
        const scale = 4 / this.size;
        for (let k = 0; k < this.mag.length; k++) this.mag[k] = Math.hypot(this.re[k], this.im[k]) * scale;
        return this.mag;
    }
}

/** The largest magnitude within ±`cents` of `hz`. */
export function peakNear(mag, rate, hz, cents = 35) {
    const binHz = rate / (mag.length * 2), lo = Math.floor(hz * 2 ** (-cents / 1200) / binHz), hi = Math.ceil(hz * 2 ** (cents / 1200) / binHz);
    let best = 0;
    for (let k = Math.max(1, lo); k <= Math.min(mag.length - 1, hi); k++) if (mag[k] > best) best = mag[k];
    return best;
}

/** The peak at `hz` less the larger of its semitone neighbours' (window leakage, or the wrong note). */
export function contrast(mag, rate, hz) {
    const here = peakNear(mag, rate, hz, 30), side = Math.max(peakNear(mag, rate, hz * 2 ** (1 / 12), 30), peakNear(mag, rate, hz * 2 ** (-1 / 12), 30));
    return Math.max(0, here - side);
}

/** Weighted sum of a note's first partials (square-root compressed so one loud partial does not swamp it). */
export function salience(mag, rate, midi) {
    const f0 = midiToHz(midi);
    let s = 0;
    for (let h = 0; h < HARMONIC_WEIGHTS.length; h++) {
        const f = f0 * (h + 1);
        if (f > rate * 0.45) break;
        s += HARMONIC_WEIGHTS[h] * Math.sqrt(peakNear(mag, rate, f));
    }
    return s;
}

/** 12-bin chroma: the energy of the peak at each note's frequency between `lo` and `hi` (MIDI), folded to pitch classes. */
export function chroma(mag, rate, lo = 28, hi = 100) {
    const c = new Float64Array(12);
    for (let m = lo; m <= hi; m++) { const p = peakNear(mag, rate, midiToHz(m), 25); c[m % 12] += p * p; }
    const max = Math.max(...c);
    return Array.from(c, (v) => (max > 0 ? v / max : 0));
}

/** The chroma a grip should give: each note with its first partials (whose energy falls off), folded. */
export function expectedChroma(notes, rate) {
    const c = new Float64Array(12);
    for (const m of notes) {
        for (let h = 0; h < HARMONIC_WEIGHTS.length; h++) {
            const f = midiToHz(m) * (h + 1);
            if (f > rate * 0.45) break;
            const pc = ((Math.round(m + 12 * Math.log2(h + 1)) % 12) + 12) % 12;
            c[pc] += HARMONIC_WEIGHTS[h] ** 2;
        }
    }
    const max = Math.max(...c);
    return Array.from(c, (v) => (max > 0 ? v / max : 0));
}

const cosine = (a, b) => {
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
    return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
};

/**
 * @param {number[]} expected MIDI notes of the grip
 * @param {{lo:number, hi:number}} range MIDI range the instrument can sound
 * @returns {{ presence:number[], chroma:number[], template:number[], match:number, outside:number }}
 *   presence 0..1 per expected note, against the strongest of them; match: cosine of the chroma with the grip's expected chroma (partials
 *   included); outside: share of chroma energy on pitch classes neither the notes nor their partials explain.
 */
export function checkChord(mag, rate, expected, range = { lo: 28, hi: 88 }) {
    // presence: the note's own fundamental and octave (higher partials are shared with the other strings'),
    // each less what leaks in from a semitone either side, against the strongest expected note
    const own = expected.map((m) => contrast(mag, rate, midiToHz(m)) + 0.5 * contrast(mag, rate, midiToHz(m) * 2));
    const max = Math.max(...own);
    const presence = own.map((v) => (max > 0 ? v / max : 0));
    const c = chroma(mag, rate, range.lo, range.hi + 24);
    const template = expectedChroma(expected, rate);
    const total = c.reduce((a, v) => a + v, 0);
    const outside = total > 0 ? c.reduce((a, v, i) => a + (template[i] < 0.08 ? v : 0), 0) / total : 0;
    return { presence, chroma: c, template, match: cosine(c, template), outside };
}
