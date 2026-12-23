// A line of notes played against the metronome, whatever plays it (docs/PIANO_PRACTICE_PLAN.md phase 2 and
// section 6). Pure: the caller runs the clock (practice/useTimedLine.js).
//
// A LINE is a list of steps `{ midis, at, places? }`: the pitches due together and the beat they are due on. Extra
// fields are left alone, so a guitar run can carry the string and fret each note is shown at. Only pitch and time
// are judged: where a note was fretted is the player's business.
//
// Every note is matched to the nearest press of its pitch inside the window; a note nobody played is missed, a
// press that fits nothing is extra. With `anyOctave` the whole line may be played in any octave: it is judged in
// every one side by side and the best fitting one speaks. An audio source may take a note back after reporting it
// (input/notes.js: a ghost touch, a misread attack): `withdraw` undoes that press.

const SHIFTS = [0, -12, 12, -24, 24, -36, 36];

/** Puts a run of steps on the beat, evenly: `notesPerBeat` of them to each. */
export const evenLine = (steps, notesPerBeat) => steps.map((s, i) => ({ ...(Array.isArray(s) ? { midis: s } : s), at: i / notesPerBeat }));

/**
 * How far off a press may be, in seconds, for notes `spacing` seconds apart: `window` to count for a note at all,
 * `close` to count as in time, `on` to be called on the beat. Tighter for fast notes, where a fixed window would
 * reach over the neighbours.
 */
export function tolerances(spacing) {
    const close = Math.max(0.04, Math.min(0.13, 0.4 * spacing));
    return { window: Math.max(close, Math.min(0.25, 0.9 * spacing)), close, on: Math.min(0.06, close) };
}

function judgeAt(steps, timeOf, shift, tol) {
    const notes = steps.flatMap((s, step) => s.midis.map((m) => ({ step, midi: m + shift, due: timeOf(s.at), hit: null, missed: false })));
    let extras = [], closed = 0, hits = 0;
    const nearestStep = (t) => notes.reduce((best, n) => (Math.abs(n.due - t) < Math.abs(best.due - t) ? n : best), notes[0]).step;
    return {
        notes, shift,
        get extras() { return extras; },
        get score() { return hits - extras.length; },
        get hits() { return hits; },
        get done() { return closed >= notes.length || hits === notes.length; },
        press(midi, t, velocity) {
            let best = null;
            for (let i = closed; i < notes.length && notes[i].due <= t + tol.window; i++) {
                const n = notes[i];
                if (n.midi !== midi || n.hit || t - n.due > tol.window) continue;
                if (!best || Math.abs(n.due - t) < Math.abs(best.due - t)) best = n;
            }
            if (!best) { const extra = { midi, t, step: nearestStep(t) }; extras.push(extra); return { extra: true, step: extra.step }; }
            best.hit = { t, offset: t - best.due, velocity };
            hits++;
            return { step: best.step, offset: best.hit.offset };
        },
        withdraw(midi, t) {
            const same = (x) => Math.abs(x - t) < 1e-3;
            const i = notes.findIndex((n) => n.midi === midi && n.hit && same(n.hit.t));
            if (i >= 0) { notes[i].hit = null; hits--; if (i < closed) notes[i].missed = true; return true; }
            const kept = extras.filter((e) => e.midi !== midi || !same(e.t)), found = kept.length < extras.length;
            extras = kept;
            return found;
        },
        close(t) { while (closed < notes.length && notes[closed].due + tol.window < t) { const n = notes[closed++]; if (!n.hit) n.missed = true; } },
    };
}

/**
 * @param {{ midis: number[], at: number }[]} steps - in order of `at`
 * @param {{ timeOf: (beat: number) => number, spacing: number, anyOctave?: boolean }} options - timeOf: clock time (s)
 *   of a beat of the line; spacing: seconds between steps (tolerances)
 */
export function createLineJudge(steps, { timeOf, spacing, anyOctave = false }) {
    const tol = tolerances(spacing);
    const all = (anyOctave ? SHIFTS : [0]).map((shift) => judgeAt(steps, timeOf, shift, tol));
    const best = () => all.reduce((b, j) => (j.score > b.score ? j : b), all[0]);
    return {
        steps, tol,
        get best() { return best(); },
        get done() { return best().done; },
        /** A press at clock time t (s): { step, offset } where it fits, { extra: true, step } where it does not. */
        press(midi, t, velocity = null) { const said = all.map((j) => j.press(midi, t, velocity)); return said[all.indexOf(best())]; },
        /** Takes back a press reported earlier with the same pitch and time. */
        withdraw(midi, t) { all.forEach((j) => j.withdraw(midi, t)); },
        /** Notes whose window has passed by clock time t are missed. */
        close(t) { all.forEach((j) => j.close(t)); },
    };
}

/** Steps looked at together for a trouble spot. */
const SPOT = 4;

/**
 * A pass in numbers.
 * @returns {{ notes, hit, inTime, missed, extra, mean: number|null, lean: 'late'|'early'|null, steps: { offset: number|null, status: string, velocity: number|null }[],
 *   extras: number[], spot: { from: number, to: number }|null, outcome: 'clean'|'fair'|'rough' }}
 *   steps[i].status: 'on' | 'close' | 'off' | 'missed'; extras: the step nearest each extra press; mean: average
 *   offset in seconds (+ late); lean: played evenly but all to one side of the beat; spot: the few steps in a row where most went wrong
 */
export function summarizeLine(judge) {
    const { notes, extras } = judge.best, { on, close } = judge.tol;
    const steps = judge.steps.map((_, i) => {
        const own = notes.filter((n) => n.step === i), played = own.filter((n) => n.hit);
        if (played.length < own.length) return { offset: null, status: 'missed', velocity: null };
        // the note furthest off speaks for the step: two hands are in time when both are
        const worst = played.reduce((a, b) => (Math.abs(b.hit.offset) > Math.abs(a.hit.offset) ? b : a)), off = Math.abs(worst.hit.offset);
        return { offset: worst.hit.offset, status: off <= on ? 'on' : off <= close ? 'close' : 'off', velocity: played[0].hit.velocity };
    });
    const offsets = notes.filter((n) => n.hit).map((n) => n.hit.offset);
    const hit = offsets.length, inTime = offsets.filter((o) => Math.abs(o) <= close).length, missed = notes.length - hit, extra = extras.length;
    const cost = steps.map((s, i) => (s.status === 'missed' ? 2 : s.status === 'off' ? 1 : 0) + extras.filter((e) => e.step === i).length);
    let spot = null, worst = 1;
    for (let i = 0; i < steps.length; i++) {
        const sum = cost.slice(i, i + SPOT).reduce((a, b) => a + b, 0);
        if (cost[i] && sum > worst) { worst = sum; let to = Math.min(steps.length, i + SPOT) - 1; while (!cost[to]) to--; spot = { from: i, to }; }
    }
    const n = notes.length, mean = hit ? offsets.reduce((a, b) => a + b, 0) / hit : null;
    // even, but all to one side of the beat: a delay in the setup, or a habit; not a tempo too fast to follow
    const uneven = hit ? Math.sqrt(offsets.reduce((a, b) => a + (b - mean) ** 2, 0) / hit) : 0;
    const lean = hit >= 0.85 * n && Math.abs(mean) >= Math.max(on, 1.5 * uneven) ? (mean > 0 ? 'late' : 'early') : null;
    const outcome = !missed && !extra && inTime >= 0.9 * n ? 'clean' : hit < 0.85 * n || extra > 0.15 * n || (inTime < 0.6 * n && !lean) ? 'rough' : 'fair';
    return { notes: n, hit, inTime, missed, extra, mean, lean, steps, extras: extras.map((e) => e.step), spot, outcome };
}
