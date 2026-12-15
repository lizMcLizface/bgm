// Synthetic test signals for the detectors: Karplus-Strong plucks (string-like, with a decaying, slightly
// low-passed spectrum), silence and noise. Deterministic: the excitation noise is seeded.

const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 - 0.5; };

/** One plucked string at `hz` for `seconds`, peak about `amp`. */
export function pluck(hz, seconds, rate, { amp = 0.5, decay = 0.996, seed = 1, brightness = 0.5 } = {}) {
    const n = Math.round(seconds * rate), out = new Float32Array(n), random = rng(seed);
    // the loop's delay is the line minus the read fraction, plus half a sample for the averaging filter
    const delay = rate / hz - 0.5, len = Math.ceil(delay), frac = len - delay;
    const line = new Float32Array(len + 2);
    let prev = 0;
    for (let i = 0; i < line.length; i++) { const v = random(); prev = prev + brightness * (v - prev); line[i] = prev; }
    let p = 0, last = 0;
    for (let i = 0; i < n; i++) {
        const a = line[p], b = line[(p + 1) % len];
        const y = a * (1 - frac) + b * frac;
        const filtered = decay * 0.5 * (y + last);
        last = y;
        out[i] = a;
        line[p] = filtered;
        p = (p + 1) % len;
    }
    let max = 0;
    for (const v of out) max = Math.max(max, Math.abs(v));
    for (let i = 0; i < n; i++) out[i] *= amp / (max || 1);
    return out;
}

/** Signals placed at times (seconds) into one buffer of `seconds`. */
export function arrange(seconds, rate, parts) {
    const out = new Float32Array(Math.round(seconds * rate));
    for (const { at, signal } of parts) {
        const from = Math.round(at * rate);
        for (let i = 0; i < signal.length && from + i < out.length; i++) out[from + i] += signal[i];
    }
    return out;
}

export const midiHz = (midi) => 440 * 2 ** ((midi - 69) / 12);
