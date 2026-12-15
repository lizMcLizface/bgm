// Playing a song in time (pure; docs/PIANO_PRACTICE_PLAN.md 5b phase b). The notes fall towards the keys at the
// chosen tempo after a count-in, and each note is judged as it is played: a press matches the nearest note of
// that pitch due within the window; a note nobody played by the time its window closes is missed, and a press
// that matches nothing is an extra note. Per bar: missed, extra and off-time notes; a pass ends with the bars
// worth looping.

import { barLength } from './model';

/** How far from its time a press may land and still count for that note (seconds). */
export const WINDOW = 0.25;
/** Within these, a press is on time; beyond the second it counts against the bar as off time (seconds). */
export const ON_TIME = 0.06, CLOSE = 0.13;

/**
 * Where the song starts on the clock: one bar of count-in, plus the rest of the bar before an upbeat, so the
 * metronome's downbeats fall on the song's bar lines.
 * @returns {number} quarter notes from the metronome's beat 0 to the first note of the range
 */
export function leadIn(song, steps) {
    const len = barLength(song), first = steps[0]?.start ?? 0;
    const into = ((first - (song.pickup ? song.pickup - len : 0)) % len + len) % len; // how far into its bar the range starts
    return len + into;
}

/** The metronome for a song: one click per written beat (an eighth in 3/8), at `speed` of the song's tempo. */
export const metronomeFor = (song, speed) => ({ bpm: song.bpm * speed * ((song.unit ?? 4) / 4), beatsPerBar: song.beats });

/**
 * A judge for one pass over `steps`.
 * @param {object[]} steps - songSteps
 * @param {(q: number) => number} timeOf - clock time (s) of a song position in quarter notes
 */
export function createTimedJudge(steps, timeOf) {
    const notes = steps.flatMap((s, i) => s.midis.map((midi) => ({ step: i, bar: s.bar, start: s.start, midi, due: timeOf(s.start), hit: null, missed: false })));
    const bars = {};
    for (const s of steps) bars[s.bar] ??= { missed: 0, extra: 0, off: 0, notes: 0 };
    for (const n of notes) bars[n.bar].notes++;
    const extras = [];
    let closed = 0; // notes before this index are hit or missed
    const barNear = (t) => {
        let best = steps[0]?.bar ?? 0, d = Infinity;
        for (const n of notes) { const x = Math.abs(n.due - t); if (x < d) { d = x; best = n.bar; } }
        return best;
    };
    return {
        notes,
        bars,
        extras,
        /** A key press at clock time t: { note, offset } when it matched, else { extra: true }. */
        press(midi, t) {
            let best = null;
            for (let i = closed; i < notes.length; i++) {
                const n = notes[i];
                if (n.due > t + WINDOW) break;
                if (n.midi !== midi || n.hit || n.missed || Math.abs(n.due - t) > WINDOW) continue;
                if (!best || Math.abs(n.due - t) < Math.abs(best.due - t)) best = n;
            }
            if (!best) {
                const bar = barNear(t);
                if (bars[bar]) bars[bar].extra++;
                extras.push({ midi, t, bar });
                return { extra: true, bar };
            }
            best.hit = { t, offset: t - best.due };
            if (Math.abs(best.hit.offset) > CLOSE) bars[best.bar].off++;
            return { note: best, offset: best.hit.offset };
        },
        /** Closes every note whose window has passed by clock time t; returns the notes just missed. */
        close(t) {
            const missed = [];
            while (closed < notes.length && notes[closed].due + WINDOW < t) {
                const n = notes[closed++];
                if (!n.hit) { n.missed = true; bars[n.bar].missed++; missed.push(n); }
            }
            return missed;
        },
        get done() { return closed >= notes.length; },
    };
}

/** "on time", "late 80 ms", "early 150 ms" */
export const describeOffset = (offset) => (Math.abs(offset) <= ON_TIME ? 'on time' : `${offset > 0 ? 'late' : 'early'} ${Math.round(Math.abs(offset) * 1000)} ms`);

/**
 * A pass in numbers.
 * @returns {{ notes, hit, onTime, missed, extra, mean: number|null, spread: number|null, bars: number, clean: number,
 *   trouble: { bar: number, missed: number, extra: number, off: number }[] }} mean: average offset (s, + late);
 *   trouble: bar numbers 1-based, worst first, at most 3
 */
export function summarizeTimed(judge) {
    const hits = judge.notes.filter((n) => n.hit).map((n) => n.hit.offset);
    const mean = hits.length ? hits.reduce((a, b) => a + b, 0) / hits.length : null;
    const spread = hits.length > 1 ? Math.sqrt(hits.reduce((a, b) => a + (b - mean) ** 2, 0) / hits.length) : null;
    const entries = Object.entries(judge.bars).map(([bar, b]) => ({ bar: Number(bar) + 1, ...b, cost: b.missed * 2 + b.extra + b.off }));
    return {
        notes: judge.notes.length, hit: hits.length, onTime: hits.filter((o) => Math.abs(o) <= CLOSE).length,
        missed: judge.notes.filter((n) => n.missed).length, extra: judge.extras.length, mean, spread,
        bars: entries.length, clean: entries.filter((b) => b.cost === 0).length,
        trouble: entries.filter((b) => b.cost > 0).sort((a, b) => b.cost - a.cost || a.bar - b.bar).slice(0, 3).map(({ bar, missed, extra, off }) => ({ bar, missed, extra, off })),
    };
}

/** The trouble spot in words: "2 missed, 1 extra, 3 off time" */
export const describeBar = (b) => [b.missed && `${b.missed} missed`, b.extra && `${b.extra} extra`, b.off && `${b.off} off time`].filter(Boolean).join(', ');

/** The next speed up after a clean pass, or the same at the top. */
export const SPEEDS = [0.5, 0.6, 0.7, 0.8, 0.9, 1];
export const speedUp = (speed) => SPEEDS.find((s) => s > speed + 1e-6) ?? speed;
