// How smoothly a progression is played: how far the hand's notes move from each chord to the next, against the
// least the next chord allows from where the hand was. Only where the voicing is the player's own to choose (not
// for named inversions). Pure functions; the page keeps a round's state and one record per key.

import { describeChord, movement, voiceLead, PROGRESSIONS } from './chords';

const sorted = (keys) => [...new Set(keys)].sort((a, b) => a - b);

/** The chord's voicing closest to `from`: every inversion, in every octave it could be reached. */
export function closest(chord, from) {
    let best = voiceLead(chord, from), least = movement(from, best);
    const n = chord.pcs.length;
    for (let start = Math.min(...from) - 12; start <= Math.max(...from) + 12; start++) {
        const inv = chord.pcs.indexOf(((start % 12) + 12) % 12);
        if (inv < 0) continue;
        const keys = [start];
        for (let k = 1; k < n; k++) { const pc = chord.pcs[(inv + k) % n]; let m = keys[k - 1] + 1; while (m % 12 !== pc) m++; keys.push(m); }
        const d = movement(from, keys);
        if (d < least) { least = d; best = keys; }
    }
    return { keys: best, least };
}

/** The voicing's share of the smoothest possible, 0..1: 1 when nothing could move less. */
export const smoothness = (moved, least) => (moved <= least ? 1 : least / moved);
/** At this much or better a round counts as smooth. */
export const SMOOTH = 0.75;

/** The right hand of what was played: without the lowest key where the left hand has one. */
export const handKeys = (keys, left) => { const s = sorted(keys); return left != null && s.length > 1 ? s.slice(1) : s; };

/**
 * One chord of a progression played.
 * @param {object|null} state - what this returned last, null at the start
 * @param {{ item: object, keys: number[], ok: boolean, clean: boolean, id: string }} play - item: from progressionItem (with `step`); keys: the hand's keys, when it was right
 * @returns {object} the new state: { keys, step, tonic, moved, least, clean, last: { moved, least, keys: the closest voicing }|null, round: { smooth: 0..1, clean, tonic }|null }
 *   round: when this chord finished the progression, played through from its first chord
 */
export function playedChord(state, { item, keys, ok, clean, id }) {
    if (!ok || item.step === undefined) return null;
    const len = PROGRESSIONS[id]?.degrees.length ?? 0, chord = describeChord(item);
    const follows = state && item.step === (state.step + 1) % len; // not after a chord skipped, or a new start
    const near = follows ? closest(chord, state.keys) : null, last = near ? { moved: movement(state.keys, keys), ...near } : null;
    const on = follows && item.step > 0 && state.through && state.tonic === item.tonic;
    const through = item.step === 0 || on;
    const next = { keys, step: item.step, tonic: item.tonic, through, moved: on ? state.moved + last.moved : 0, least: on ? state.least + last.least : 0, clean: clean && (on ? state.clean : true), last, round: null };
    if (through && item.step === len - 1) next.round = { smooth: smoothness(next.moved, next.least), moved: next.moved, least: next.least, clean: next.clean, tonic: item.tonic };
    return next;
}

export const progressionRecordId = ({ progression, scaleId, size, tonic }) => `pg|${progression}|${scaleId}|${size}|${tonic}`;
/** A key's record after a round: rounds played through, the smoothest, and the last. */
export const addRound = (rec, round, now = Date.now()) => ({ tier: 0, seen: (rec?.seen ?? 0) + 1, clean: (rec?.clean ?? 0) + (round.clean ? 1 : 0), best: Math.max(rec?.best ?? 0, round.smooth), latest: round.smooth, last: now });

/** A chord's movement in words. */
export function describeMove({ moved, least, keys }, names) {
    if (moved <= least) return moved === 0 ? 'the hand stayed where it was' : `moved ${moved} half step${moved > 1 ? 's' : ''}, as little as this change allows`;
    return `moved ${moved} half steps; ${keys.map((k) => names[k % 12]).join(' ')} from the bottom takes ${least}`;
}

export const KEY_ORDERS = {
    fifths: { label: 'Up in fifths', text: 'C G D A …', step: 7 },
    fourths: { label: 'Up in fourths', text: 'C F B♭ E♭ …: the way most tunes move', step: 5 },
    half: { label: 'Half steps up', text: 'C D♭ D E♭ …', step: 1 },
};
/** The drill's keys in the order asked for: all twelve, or the one there is. */
export const keyRound = (tonics, order = 'fifths') => (tonics.length < 12 ? tonics : Array.from({ length: 12 }, (_, i) => (i * (KEY_ORDERS[order] ?? KEY_ORDERS.fifths).step) % 12));
