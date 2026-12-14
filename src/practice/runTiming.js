// Timed mode for the chord drill (docs/PIANO_PRACTICE_PLAN.md phase 2): chords come on the beat with a
// metronome and are judged against it (judge.js judgeChordSlot). Pure parts only: when each chord is due,
// the log of played notes the slots are judged from, and the run's summary. The page runs the clock.

/** Beat numbers for the k-th chord of a run (k from 0), after `countIn` beats of count-in. */
export function slotBeats(k, { countIn, beatsPerChord }) {
    const due = countIn + k * beatsPerChord;
    return { due, start: due - 0.5, end: due + beatsPerChord - 0.5 };
}

/**
 * Played notes in context time, kept for judging slots after the fact: which keys were held as a slot
 * began, and what happened inside it.
 */
export function createEventLog() {
    let events = [];
    return {
        push(e) { events.push(e); },
        /** Keys held at time t. */
        heldAt(t) {
            const held = new Set();
            for (const e of events) {
                if (e.time >= t) break;
                if (e.type === 'on') held.add(e.midi); else held.delete(e.midi);
            }
            return [...held];
        },
        /** Events with start <= time < end. */
        between: (start, end) => events.filter((e) => e.time >= start && e.time < end),
        /** Forgets events before t, keeping what is needed to know what was held then. */
        trim(t) {
            const held = this.heldAt(t);
            events = [...held.map((midi) => ({ type: 'on', midi, time: t - 1e-6 })), ...events.filter((e) => e.time >= t)];
        },
        get size() { return events.length; },
    };
}

/** One result in words: 'on the beat', 'late 60 ms', 'early 120 ms, rolled' ... */
export function describeTiming(r, beatSec) {
    if (r.timing === 'missed') return 'missed';
    const ms = Math.round(Math.abs(r.offset) * beatSec * 1000);
    const when = r.timing === 'on' ? 'on the beat' : `${r.offset < 0 ? 'early' : 'late'} ${ms} ms`;
    const how = r.together && r.together !== 'struck' ? `, ${r.together} (${Math.round(r.spread * beatSec * 1000)} ms)` : '';
    return (r.ok ? '' : 'wrong notes, ') + when + how;
}

/**
 * A run's summary. Offsets and spreads are averaged over the chords that were played at all.
 * tendency: 'rushing' / 'dragging' when the mean offset is more than a twentieth of a beat off, else 'steady'.
 */
export function summarize(results, beatSec) {
    const played = results.filter((r) => r.offset !== null);
    const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    const meanOffset = mean(played.map((r) => r.offset));
    const spreads = played.filter((r) => r.spread !== null).map((r) => r.spread);
    return {
        count: results.length,
        right: results.filter((r) => r.ok).length,
        clean: results.filter((r) => r.clean).length,
        onBeat: results.filter((r) => r.timing === 'on').length,
        missed: results.filter((r) => r.timing === 'missed').length,
        meanOffsetMs: meanOffset === null ? null : Math.round(meanOffset * beatSec * 1000),
        meanSpreadMs: spreads.length ? Math.round(mean(spreads) * beatSec * 1000) : null,
        tendency: meanOffset === null ? null : meanOffset < -0.05 ? 'rushing' : meanOffset > 0.05 ? 'dragging' : 'steady',
    };
}

// ---- key delay -------------------------------------------------------------------------------------------
// Tap along to a click and the median gap between taps and clicks is the player's key delay: the keyboard,
// its driver, the browser, and the player's own habit (most people tap a little ahead of a click). Timed
// judging subtracts it, per input (MIDI, computer keys, on-screen keys), so "on the beat" means on the beat
// for this player on this setup.

const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * @param {number[]} taps - tap times, context seconds (as heard: metronome.js heardContextTime)
 * @param {number[]} beats - click times in the same clock
 * @param {number} beatSec
 * @returns {{ ms: number, spreadMs: number, count: number }|null} ms: the typical delay (positive: late);
 *   spreadMs: the median distance from it, how steady the taps were; null with fewer than 6 usable taps
 */
export function calibrate(taps, beats, beatSec) {
    // each tap against its nearest click; a tap more than a third of a beat from any click is a stray
    const offsets = taps.map((t) => beats.reduce((best, b) => (best === null || Math.abs(t - b) < Math.abs(best) ? t - b : best), null))
        .filter((d) => d !== null && Math.abs(d) <= beatSec / 3);
    if (offsets.length < 6) return null;
    const mid = median(offsets);
    return { ms: Math.round(mid * 1000), spreadMs: Math.round(median(offsets.map((d) => Math.abs(d - mid))) * 1000), count: offsets.length };
}
