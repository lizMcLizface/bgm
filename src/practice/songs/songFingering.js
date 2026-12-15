// Fingering for a whole song, per hand: the same dynamic programme as the scale drill's (../fingering.js), over
// a song's steps (what one hand plays together), so it copes with chords and leaps as well as runs.
//
// - a single note after a single note within an octave: the scale model's move cost (spans, the thumb passing
//   under, crossings), and a small charge for moving the hand out of its five-finger position;
// - a chord: its fingers go in order across the hand, each neighbouring pair costed by how far it is outside the
//   span that pair covers relaxed (a third on 1-3 is easy, a sixth on 2-3 is not);
// - any move may also shift the whole hand instead, costed by how far it goes (less where the music lets go
//   between the two), and whether a finger has to leave one key for another within the hand's reach;
// - 5 is kept for notes at the outer end of what is near them (the top for the right hand, the bottom for the
//   left), the thumb is kept off black keys, as in scales;
// - after a rest of a beat or more the hand may move freely, so the move costs less.
// A step with more than five keys in one hand gets no fingering, and the hand starts over after it.

import { moveCost, placeCost, shiftCost, isBlack, RELAXED } from '../fingering';
import { songSteps } from './model';

const REST = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7 };
const NEAR = 4; // steps on each side that decide whether a note is at the hand's outer end

// the ways to put k fingers in order across the hand
const COMBOS = [[]];
for (let k = 1; k <= 5; k++) {
    COMBOS[k] = [];
    const pick = (from, acc) => { if (acc.length === k) { COMBOS[k].push(acc); return; } for (let f = from; f <= 5; f++) pick(f + 1, [...acc, f]); };
    pick(1, []);
}

/** Cost of holding keys (in the hand's direction, thumb side first) with fingers in order. */
function chordCost(keys, fingers) {
    let cost = 0;
    for (let i = 1; i < keys.length; i++) {
        const span = keys[i] - keys[i - 1], [lo, hi] = RELAXED[`${fingers[i - 1]}-${fingers[i]}`];
        cost += span > hi ? (span - hi) * 1.2 + (span > hi + 2 ? (span - hi - 2) * 2 : 0) : span < lo ? (lo - span) * 0.4 : 0;
    }
    const whole = keys[keys.length - 1] - keys[0];
    if (whole > 12) cost += (whole - 12) * 3; // past an octave few hands reach
    return cost;
}

/** Where the thumb would sit for these keys and fingers, in half steps (the hand's position). */
const position = (keys, fingers) => keys.reduce((sum, k, i) => sum + k - REST[fingers[i]], 0) / keys.length;

/**
 * Fingers for one hand's steps.
 * @param {{ start: number, midis: number[], notes: object[] }[]} steps - songSteps for one hand
 * @param {'right'|'left'} hand
 * @returns {(number[]|null)[]} per step, a finger for each of step.midis (low to high), or null
 */
export function fingerHandSteps(steps, hand) {
    const s = hand === 'left' ? -1 : 1;
    // keys in the hand's direction, thumb side first; and which index in midis each one is
    const shaped = steps.map((st) => {
        const order = st.midis.map((m, i) => i).sort((a, b) => s * (st.midis[a] - st.midis[b]));
        return { keys: order.map((i) => s * st.midis[i]), order, end: Math.max(...st.notes.map((n) => n.start + n.dur)) };
    });
    const outer = shaped.map((_, i) => {
        let top = -Infinity;
        for (let j = Math.max(0, i - NEAR); j <= Math.min(shaped.length - 1, i + NEAR); j++) top = Math.max(top, ...shaped[j].keys);
        return top;
    });
    const out = new Array(steps.length).fill(null);
    let segment = [];
    const solve = () => {
        if (!segment.length) return;
        const states = [], best = [], back = [];
        segment.forEach((i, n) => {
            const { keys } = shaped[i];
            const list = COMBOS[keys.length].map((fingers) => {
                let place = chordCost(keys, fingers);
                fingers.forEach((g, q) => {
                    // 5 inside the phrase costs less than in a scale: a song's top note is often only the top for a moment
                    const at = keys[q] >= outer[i], c = placeCost(g, isBlack(s * keys[q]), at) - (g === 5 && !at ? 1.3 : 0);
                    place += c * (keys.length > 1 ? 0.6 : 1);
                });
                return { fingers, place, pos: position(keys, fingers) };
            });
            states.push(list);
            if (!n) { best.push(list.map((x) => x.place)); back.push(list.map(() => -1)); return; }
            const p = segment[n - 1], prev = states[n - 1], a = shaped[p], b = shaped[i];
            const gap = steps[i].start - a.end, free = gap >= 1 - 1e-6 ? 0.4 : 1;
            const d = b.keys[0] - a.keys[0];
            const single = a.keys.length === 1 && b.keys.length === 1 && Math.abs(d) <= 12;
            // just after a leap the hand lands where it needs to be: crossing straight away means it landed wrong;
            // and a crossing over a fourth or more is for arpeggios, kept for where nothing else fits
            const landed = n > 1 && Math.abs(a.keys[0] - shaped[segment[n - 2]].keys[0]) > 7;
            const row = [], from = [];
            list.forEach((st) => {
                let min = Infinity, arg = 0;
                prev.forEach((ps, k) => {
                    // moving the whole hand: by how far, and the same finger on a different key means lifting it
                    // (cheaper where the music lets go between the two anyway)
                    const shift = Math.abs(st.pos - ps.pos);
                    let move = shift * 0.25 + (shift > 0.5 ? (gap > 1e-6 ? 0.5 : 2.5) : 0);
                    st.fingers.forEach((g, q) => { const at = ps.fingers.indexOf(g), by = at >= 0 ? Math.abs(a.keys[at] - b.keys[q]) : 0; if (by && by <= 7) move += gap > 1e-6 ? 0.6 : 1.5; });
                    if (single) {
                        // or a legato move within reach, as in a scale
                        const f = ps.fingers[0], g = st.fingers[0];
                        const crossing = (g === 1 && f > 1 && d > 0) || (f === 1 && g > 1 && d < 0);
                        move = Math.min(move, moveCost(f, g, d, isBlack(s * a.keys[0]), isBlack(s * b.keys[0])) + shiftCost(f, g, d) + (crossing ? (landed ? 1.5 : 0) + (Math.abs(d) >= 5 ? 1 : 0) : 0));
                    }
                    const c = best[n - 1][k] + move * free;
                    if (c < min) { min = c; arg = k; }
                });
                row.push(min + st.place); from.push(arg);
            });
            best.push(row); back.push(from);
        });
        const last = best[best.length - 1];
        let k = last.indexOf(Math.min(...last));
        for (let n = segment.length - 1; n >= 0; n--) {
            const i = segment[n], { order } = shaped[i], fingers = states[n][k].fingers, aligned = new Array(order.length);
            order.forEach((midiIndex, q) => { aligned[midiIndex] = fingers[q]; });
            out[i] = aligned;
            k = back[n][k];
        }
        segment = [];
    };
    shaped.forEach((x, i) => { if (x.keys.length > 5) solve(); else segment.push(i); });
    solve();
    return out;
}

/**
 * The fingering of a whole song.
 * @returns {Map<string, Record<number, number>>} keyed `${hand}:${start}`: the finger for each key of that hand's step
 */
export function fingerSong(song) {
    const map = new Map();
    for (const hand of ['right', 'left']) {
        const steps = songSteps(song, hand);
        fingerHandSteps(steps, hand).forEach((f, i) => { if (f) map.set(fingerKey(hand, steps[i].start), Object.fromEntries(steps[i].midis.map((m, q) => [m, f[q]]))); });
    }
    return map;
}

export const fingerKey = (hand, start) => `${hand}:${Math.round(start * 1e4) / 1e4}`;

/** The fingers for what the keyboard lights at a time: { midi: finger } over the hands playing then. */
export function fingersAt(fingers, start, hands = ['right', 'left']) {
    const out = {};
    if (!fingers || start == null) return out;
    for (const hand of hands) Object.assign(out, fingers.get(fingerKey(hand, start)) ?? {});
    return out;
}
