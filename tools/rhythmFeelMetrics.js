// What rhythmFeel.audit.js counts, bar by bar. Beats are in the bar's units, with humanising and swing off.
import { groupStarts, beatStarts } from '../src/app/meter';

const EPS = 0.01, near = (a, b) => Math.abs(a - b) < EPS;
const attacks = (events) => [...new Set(events.map((e) => Math.round(e.beat * 1000) / 1000))].sort((a, b) => a - b);
export const addCounts = (into, counts) => { for (const [k, v] of Object.entries(counts ?? {})) into[k] = (into[k] ?? 0) + v; return into; };

/** One bar of the lead; null when it rests. */
export function leadFeel(bar, secondsPerBeat) {
    const notes = bar.events.filter((e) => e.role === 'lead'), at = attacks(notes), { meter } = bar;
    if (!at.length) return null;
    const beats = beatStarts(meter), onBeat = (t) => beats.some((b) => near(b, t)), half = meter.unitsPerBeat === 3 ? 1 : meter.unitsPerBeat / 2;
    const gaps = at.slice(1).map((t, i) => t - at[i]), seconds = gaps.map((g) => g * secondsPerBeat / meter.unitsPerBeat);
    return {
        leadBars: 1, leadNotes: at.length,
        // no attack on any beat: nothing in the tune says where the pulse is
        leadAdrift: at.length > 1 && !at.some(onBeat) ? 1 : 0,
        // two or more notes in a row off the beat, each left hanging over the next one
        leadHanging: at.some((t, i) => i > 0 && !onBeat(t) && !onBeat(at[i - 1]) && t - at[i - 1] >= meter.unitsPerBeat - EPS) ? 1 : 0,
        // finer than half a beat, away from the half-beat grid
        leadOffGrid: at.some((t) => !near(t / half, Math.round(t / half))) ? 1 : 0,
        // notes closer than a fifth of a second
        leadRushed: seconds.some((s) => s < 0.2) ? 1 : 0,
        // everything in the first half of the bar and then nothing
        leadCrammed: at.length > 2 && at.at(-1) < meter.units / 2 - EPS ? 1 : 0,
        // a run at least four times quicker than another gap in the same bar
        leadLurch: gaps.length > 1 && Math.max(...gaps) / Math.min(...gaps) >= 4 - EPS ? 1 : 0,
    };
}

/** One bar of a rhythmic chord part, beside the bar before it. */
export function chordFeel(bar, previous, role, secondsPerBeat) {
    const { meter } = bar, events = bar.events.filter((e) => e.role === role), at = attacks(events);
    const style = events[0]?.chordSource?.style;
    if (!['pulse', 'arpeggio', 'sequence'].includes(style)) return null;
    const struck = (t) => events.filter((e) => near(e.beat, t)).map((e) => e.midi).sort((a, b) => a - b).join(',');
    const gaps = at.slice(1).map((t, i) => t - at[i]), before = previous ? attacks(previous.events.filter((e) => e.role === role)) : [];
    const same = previous?.state.phrase.start === bar.state.phrase.start;
    // silence between one attack and the next, in units
    const holes = at.map((t, i) => (at[i + 1] ?? meter.units) - Math.max(...events.filter((e) => near(e.beat, t)).map((e) => e.beat + e.length)));
    const full = at.filter((t) => events.filter((e) => near(e.beat, t)).length >= 3);
    return {
        chordBars: 1,
        // the whole chord struck again unchanged, three times or more
        chordMachine: full.length >= 3 && new Set(full.map(struck)).size === 1 ? 1 : 0,
        // pairs of close attacks with a wait between them
        chordGallop: gaps.length > 1 && Math.max(...gaps) / Math.min(...gaps) >= 3 - EPS && Math.min(...gaps) <= meter.unitsPerBeat / 2 + EPS ? 1 : 0,
        // a hole of most of a beat in a part that is otherwise detached
        chordHole: at.length > 1 && holes.some((h) => h >= meter.unitsPerBeat * 0.7) ? 1 : 0,
        chordRushed: gaps.some((g) => g * secondsPerBeat / meter.unitsPerBeat < 0.12) ? 1 : 0,
        // the attack rate jumping threefold: inside a phrase, and at a phrase start
        chordJumpInside: same && before.length && Math.max(at.length / before.length, before.length / at.length) >= 1.9 ? 1 : 0,
        chordJumpPhrase: !same && before.length && Math.max(at.length / before.length, before.length / at.length) >= 3 ? 1 : 0,
        chordOffGroup: groupStarts(meter).slice(1).some((s) => !at.some((t) => near(t, s))) ? 1 : 0,
    };
}
