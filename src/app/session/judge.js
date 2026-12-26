// The judge: compares what was played with what was asked for. Pure functions only; the page feeds it
// note events. Phase 0 of docs/PIANO_PRACTICE_PLAN.md: wait mode (order only, no clock) for chords.
//
// Two ways to match a chord:
// - 'exact': these keys and no others (the lit-keys tier).
// - 'pcs':   these pitch classes, in any octave, voicing or inversion, doublings allowed (every tier above).
// - 'inversion': these pitch classes in close position (within an octave, each once) with `bass` lowest.
// - 'hands': the lowest key is the left hand and must be the pitch class `left` (a key an octave above it
//   may double it); every key above is the right hand, judged by the `right` target ('pcs' or 'inversion').
//
// A chord attempt starts at the first key down. It passes as soon as the held keys match; a wrong key
// lifted while the right ones stay down still passes, but not cleanly. It fails when every key is up
// without a match, and the judgement says what was missing and what was extra.

const pc = (midi) => ((midi % 12) + 12) % 12;

/**
 * @param {{ mode: 'exact'|'pcs'|'inversion', midis?: number[], pcs?: number[], bass?: number }} target
 * @param {Iterable<number>} played - MIDI notes
 * @returns {{ match: boolean, missing: number[], extra: number[], bass?: number|null, wide?: boolean }} missing / extra: MIDI notes for 'exact',
 *   pitch classes otherwise; for 'inversion', bass: the pitch class played lowest when it is the wrong one, wide: notes spread an octave or more
 */
export function compareChord(target, played) {
    const notes = [...played];
    if (target.mode === 'hands') return compareHands(target, notes);
    if (target.mode === 'exact') {
        const want = new Set(target.midis), got = new Set(notes);
        const missing = [...want].filter((m) => !got.has(m)).sort((a, b) => a - b);
        const extra = [...got].filter((m) => !want.has(m)).sort((a, b) => a - b);
        return { match: missing.length === 0 && extra.length === 0 && want.size > 0, missing, extra };
    }
    const want = new Set(target.pcs.map(pc)), got = new Set(notes.map(pc));
    const missing = [...want].filter((p) => !got.has(p)).sort((a, b) => a - b);
    const extra = [...got].filter((p) => !want.has(p)).sort((a, b) => a - b);
    const pcsMatch = missing.length === 0 && extra.length === 0 && want.size > 0;
    if (target.mode !== 'inversion' || !notes.length) return { match: pcsMatch, missing, extra };
    const low = Math.min(...notes), high = Math.max(...notes);
    const bass = pc(low) === pc(target.bass) ? null : pc(low), wide = high - low >= 12;
    return { match: pcsMatch && bass === null && !wide, missing, extra, bass, wide };
}

/**
 * Two hands. Adds to compareChord's answer: lowHand, the pitch class played lowest when it is not the left
 * hand's note; noLeft, the right hand's chord was played with nothing below it. missing / extra / bass / wide
 * are about the right hand, with the left hand's note in missing when no key has it.
 */
function compareHands(target, notes) {
    const right = target.right;
    if (!notes.length) return { match: false, missing: [...new Set([target.left, ...right.pcs].map(pc))].sort((a, b) => a - b), extra: [], lowHand: null, noLeft: false };
    const sorted = [...new Set(notes)].sort((a, b) => a - b), low = sorted[0];
    // the left hand may play its note in octaves: try the right hand both with and without the key above
    const splits = [sorted.slice(1)];
    if (sorted[1] === low + 12) splits.push(sorted.slice(2));
    const tries = splits.map((rh) => compareChord(right, rh));
    const res = tries.find((r) => r.match) ?? tries[0];
    const lowHand = pc(low) === pc(target.left) ? null : pc(low);
    const noLeft = !res.match && compareChord(right, sorted).match;
    const missing = [...res.missing];
    if (!sorted.some((m) => pc(m) === pc(target.left)) && !missing.includes(pc(target.left))) missing.push(pc(target.left));
    // the right hand alone: its lowest note is not a wrong left-hand note, the left hand is just absent
    if (noLeft) return { match: false, missing: [], extra: [], bass: null, wide: false, lowHand: null, noLeft };
    return { match: res.match && lowHand === null, missing: missing.sort((a, b) => a - b), extra: res.extra, bass: res.bass ?? null, wide: !!res.wide, lowHand, noLeft };
}

// ---- timed mode -------------------------------------------------------------------------------------------
// A chord is due on a beat. Its SLOT runs from half a beat before that beat to half a beat before the next
// chord is due, so a chord struck a little early still belongs to it. Within the slot the judge asks:
// did the held keys come to match the chord, how far from the beat was the first key (offset), and how long
// did it take from the first key to the last one the chord needed (spread: 0 for a struck chord, large for
// a rolled or groped one). Keys still held from the previous chord count (a common tone may be held over),
// but at least one key must be pressed in the slot.

/** Timing windows in beats, so they scale with the tempo. */
export const TIMING = { onBeat: 0.1, close: 0.25, tightSpread: 0.12, looseSpread: 0.25 };

/**
 * @param {object} target - as compareChord takes it
 * @param {Array<{ type: 'on'|'off', midi: number, time: number }>} events - in the slot, time in seconds, in order
 * @param {{ due: number, beatSec: number, carried?: number[] }} slot - due: the beat's time; carried: keys held as the slot began
 * @returns {{ ok: boolean, clean: boolean, played: number[], missing: number[], extra: number[], offset: number|null, spread: number|null, timing: string, together: string|null }}
 *   offset / spread in beats; timing: 'on' | 'early' | 'late' (by up to `close`) | 'way early' | 'way late' | 'missed';
 *   together: 'struck' | 'rolled' | 'loose' (how long the chord took to complete), null if it never did
 */
export function judgeChordSlot(target, events, { due, beatSec, carried = [] }) {
    const held = new Set(carried), pressed = [];
    let first = null, matchedAt = null, cleanAtMatch = false, sounding = [];
    for (const e of events) {
        if (e.type === 'on') { held.add(e.midi); pressed.push(e.midi); if (first === null) first = e.time; }
        else if (e.type === 'off') held.delete(e.midi);
        if (matchedAt === null && pressed.length && compareChord(target, held).match) {
            matchedAt = e.time;
            sounding = [...held]; // with any note held over from the last chord
            cleanAtMatch = compareChord(target, pressed).extra.length === 0;
        }
    }
    const all = compareChord(target, [...pressed, ...held]);
    const offset = first === null ? null : (first - due) / beatSec;
    const spread = matchedAt === null ? null : (matchedAt - first) / beatSec;
    const timing = offset === null ? 'missed'
        : Math.abs(offset) <= TIMING.onBeat ? 'on'
            : Math.abs(offset) <= TIMING.close ? (offset < 0 ? 'early' : 'late')
                : offset < 0 ? 'way early' : 'way late';
    const together = spread === null ? null : spread <= TIMING.tightSpread ? 'struck' : spread <= TIMING.looseSpread ? 'rolled' : 'loose';
    const ok = matchedAt !== null;
    // clean: the right keys only, near the beat, struck together
    const clean = ok && cleanAtMatch && Math.abs(offset) <= TIMING.close && spread <= TIMING.looseSpread;
    return { ok, clean, played: pressed, sounding, missing: ok ? [] : all.missing, extra: ok ? compareChord(target, pressed).extra : all.extra, offset, spread, timing, together };
}

/** A fresh attempt at one chord. */
export const startChordAttempt = (target) => ({ target, held: [], pressed: [], peak: [], result: null });

/**
 * Feeds one note event to an attempt and returns the new attempt (the old one is not changed).
 * Once `result` is set the attempt is over and further events are ignored.
 * result: { ok, clean, missing, extra, played } - `played`: every key pressed during the attempt, in order.
 */
export function chordAttemptStep(attempt, event) {
    if (attempt.result) return attempt;
    let held = attempt.held, pressed = attempt.pressed;
    if (event.type === 'on') {
        if (!held.includes(event.midi)) held = [...held, event.midi];
        pressed = [...pressed, event.midi];
    } else if (event.type === 'off') {
        held = held.filter((m) => m !== event.midi);
    } else return attempt;
    // peak: the most keys held at once, which is what an inversion's lowest note and spread are judged on
    const next = { ...attempt, held, pressed, peak: held.length >= (attempt.peak?.length ?? 0) ? held : attempt.peak };
    if (held.length) {
        const now = compareChord(attempt.target, held);
        if (now.match) {
            const clean = compareChord(attempt.target, pressed).extra.length === 0;
            next.result = { ok: true, clean, sounding: held, missing: [], extra: clean ? [] : compareChord(attempt.target, pressed).extra, played: pressed };
        }
    } else if (pressed.length) {
        const all = compareChord(attempt.target, pressed);
        // every key up: judged on everything pressed, so a chord played one note at a time without holding
        // still shows what was right; it was not held together, so it does not pass
        const shape = compareChord(attempt.target, next.peak);
        next.result = { ok: false, clean: false, missing: all.missing, extra: all.extra, played: pressed, notTogether: all.match, bass: shape.bass ?? null, wide: !!shape.wide, lowHand: shape.lowHand ?? null, noLeft: !!shape.noLeft };
    }
    return next;
}
