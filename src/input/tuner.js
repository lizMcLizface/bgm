// A steady pitch reading out of the detector's trace, against the nearest note or the nearest open string.

/** Seconds of trace a reading is the median of, how long the last one stays up, and the cents that count as in tune. */
const SPAN = 0.25, HOLD = 2, MIN_FRAMES = 5;
export const IN_TUNE = 5;

/**
 * @param {{ t: number, midi: number|null, clarity: number, db: number, gate?: number }[]} trace
 * @param {{ clarity: number, strings?: number[]|null }} options - strings: the open strings' notes, to tune to them
 * @returns {{ midi: number, cents: number, hz: number, string: number|null, stale: boolean }|null} midi: the note aimed at;
 *   string: its index in `strings`; stale: the string has gone quiet, this was the last reading
 */
export function readTuning(trace, { clarity, strings = null }) {
    const now = trace.at(-1)?.t;
    if (now == null) return null;
    const good = (f) => f.midi != null && f.clarity >= clarity && f.db >= (f.gate ?? -Infinity);
    let last = trace.length - 1;
    while (last >= 0 && !good(trace[last])) last--;
    if (last < 0 || now - trace[last].t > HOLD) return null;
    const until = trace[last].t, heard = [];
    for (let i = last; i >= 0 && trace[i].t >= until - SPAN; i--) if (good(trace[i])) heard.push(trace[i].midi);
    if (heard.length < MIN_FRAMES) return null;
    const at = heard.sort((a, b) => a - b)[heard.length >> 1];
    const string = strings ? strings.reduce((best, s, i) => (Math.abs(s - at) < Math.abs(strings[best] - at) ? i : best), 0) : null;
    const midi = strings ? strings[string] : Math.round(at);
    return { midi, cents: (at - midi) * 100, hz: 440 * 2 ** ((at - 69) / 12), string, stale: now - until > 0.3 };
}

/** What to do about it, in words. */
export function tuningWords({ cents }) {
    if (Math.abs(cents) <= IN_TUNE) return 'In tune';
    const far = Math.abs(cents) >= 100 ? `${(Math.abs(cents) / 100).toFixed(1)} semitones` : `${Math.abs(cents).toFixed(0)} cents`;
    return cents < 0 ? `${far} low: tighten` : `${far} high: loosen`;
}
