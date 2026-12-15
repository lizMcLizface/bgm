// Fingering, worked out for any run of single notes in one hand (user, 2026-12-15: "dynamic" fingerings, not a
// table): every key, mode and pattern gets one, the same way a teacher reasons about it. A dynamic programme
// (Viterbi) chooses a finger per note to minimise the total cost of moving from each note to the next, with
// rules after Parncutt et al. (1997, "An ergonomic model of keyboard fingering") and the usual scale teaching:
//
// - each pair of fingers has a span it covers relaxed (thumb to index 1-5 half steps, 3 to 4 one or two ...);
//   the cost grows with the distance outside it;
// - the thumb passes under 3 or 4 (or under 2, dearer), and 3 or 4 cross over the thumb; no other crossings;
// - the thumb avoids black keys, and so, less strongly, does 5;
// - 5 is kept for the outer end of the run (the top for the right hand, the bottom for the left).
//
// The left hand is the mirror image: pitches are negated, so "towards 5" is downwards for both.

const BLACK = new Set([1, 3, 6, 8, 10]);
export const isBlack = (m) => BLACK.has(((m % 12) + 12) % 12);

// relaxed span [min, max] in half steps, from the lower-numbered finger to the higher, played outwards
export const RELAXED = {
    '1-2': [1, 5], '1-3': [3, 7], '1-4': [5, 9], '1-5': [7, 10],
    '2-3': [1, 3], '2-4': [3, 4], '2-5': [5, 6],
    '3-4': [1, 3], '3-5': [3, 4],
    '4-5': [1, 2],
};
const CROSS = { 2: 2.2, 3: 1, 4: 1.25 }; // thumb under this finger (or this finger over the thumb)

/** Cost of going from note a with finger f to note b with finger g, in the hand's own direction (d > 0: towards 5). */
export function moveCost(f, g, d, aBlack, bBlack) {
    if (d === 0) return f === g ? 0 : 0.5;
    if (f === g) return 9;
    let cost = 0;
    if ((g > f && d > 0) || (g < f && d < 0)) {
        const [lo, hi] = RELAXED[`${Math.min(f, g)}-${Math.max(f, g)}`];
        const span = Math.abs(d);
        cost += span < lo ? (lo - span) * 0.8 : span > hi ? (span - hi) * 1.2 + (span > hi + 3 ? (span - hi - 3) * 2 : 0) : 0;
    } else if (g === 1 && d > 0 && CROSS[f]) {
        cost += CROSS[f] + (d - 1) * 0.2 + (d > 5 ? (d - 5) * 1.2 : 0); // the thumb passes under (easiest over a half step)
        if (bBlack) cost += 2.5; // a thumb landing on a black key after a crossing is awkward
        else if (aBlack) cost -= 0.3; // from a black key the thumb tucks under easily
    } else if (f === 1 && d < 0 && CROSS[g]) {
        cost += CROSS[g] + (-d - 1) * 0.2 + (-d > 5 ? (-d - 5) * 1.2 : 0); // a finger crosses over the thumb
        if (aBlack) cost += 1;
    } else return 30; // any other crossing
    return cost;
}

/** Cost of placing finger g on a key. */
export function placeCost(g, black, outerEnd) {
    let cost = 0;
    if (g === 1 && black) cost += 3;
    if (g === 5 && black) cost += 1;
    if (g === 5 && !outerEnd) cost += 2.5;
    return cost;
}

/**
 * Fingers for a run of notes in one hand.
 * @param {number[]} midis
 * @param {'right'|'left'} hand
 * @returns {number[]} a finger 1-5 per note
 */
// Where each finger rests over a five-finger position (C D E F G). In a pattern that is not a plain scale, a move
// that does not fit the hand's position moves the whole hand (walking up on two fingers); that costs a little.
const REST = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7 };
export function shiftCost(f, g, d) {
    if ((g > f) !== (d > 0) || d === 0) return 0; // crossings are costed already
    const off = Math.abs(d - (REST[g] - REST[f]));
    return off > 1 ? (off - 1) * 0.4 : 0;
}

/**
 * @param {object} [options]
 * @param {boolean} [options.open] - the run is a piece of a longer one: no note is the outer end where 5 belongs
 * @param {Map<number, number>} [options.prefer] - a finger per key to keep where possible
 * @param {boolean} [options.shift] - charge for moving the hand to a new position
 */
export function fingerRun(midis, hand = 'right', { open = false, prefer = null, shift = false } = {}) {
    if (!midis.length) return [];
    const s = hand === 'left' ? -1 : 1;
    // open: the run is a piece of a longer one, so no note is the outer end where 5 belongs
    const outer = open ? Infinity : Math.max(...midis.map((m) => s * m));
    // prefer: a finger per key (the scale's own fingering); leaving it costs, so a pattern keeps to it where it can
    const place = (i, g) => placeCost(g, isBlack(midis[i]), s * midis[i] === outer) + (prefer && prefer.has(midis[i]) && prefer.get(midis[i]) !== g ? 1.5 : 0);
    // best[i][g]: the cheapest way to reach note i with finger g; from[i][g]: the finger on note i - 1
    const best = [[0, 1, 2, 3, 4, 5].map((g) => (g ? place(0, g) : Infinity))];
    const from = [[]];
    for (let i = 1; i < midis.length; i++) {
        const d = s * (midis[i] - midis[i - 1]), row = [Infinity], back = [0];
        for (let g = 1; g <= 5; g++) {
            let min = Infinity, arg = 1;
            for (let f = 1; f <= 5; f++) {
                const c = best[i - 1][f] + moveCost(f, g, d, isBlack(midis[i - 1]), isBlack(midis[i])) + (shift ? shiftCost(f, g, d) : 0);
                if (c < min) { min = c; arg = f; }
            }
            row.push(min + place(i, g)); back.push(arg);
        }
        best.push(row); from.push(back);
    }
    const last = best[best.length - 1];
    let g = 1;
    for (let k = 2; k <= 5; k++) if (last[k] < last[g]) g = k;
    const out = [g];
    for (let i = midis.length - 1; i > 0; i--) { g = from[i][g]; out.unshift(g); }
    return out;
}

/**
 * The fingering of one octave of a repeating run (a scale, an arpeggio), as a cycle: the same finger on the same
 * key in every octave, the way scales are taught. Every assignment of fingers 1-4 is tried (5 is kept for the
 * end); the cost counts the move from the octave's last note into the next octave. Ties go to the thumb on the
 * key note.
 * @param {number[]} octave - one octave of the run going up, k notes, without the octave note
 * @returns {number[]} k fingers
 */
export function fingerCycle(octave, hand) {
    const k = octave.length, s = hand === 'left' ? -1 : 1;
    const pitch = (i) => octave[i % k] + 12 * Math.floor(i / k);
    const black = octave.map(isBlack);
    const moves = octave.map((_, i) => s * (pitch(i + 1) - pitch(i)));
    let best = null, bestCost = Infinity;
    const f = new Array(k).fill(1);
    const total = 4 ** k;
    for (let n = 0; n < total; n++) {
        let x = n;
        for (let i = 0; i < k; i++) { f[i] = (x % 4) + 1; x = Math.floor(x / 4); }
        let cost = f[0] === 1 ? -0.8 : 0; // the thumb on the key note, where the hand starts over
        for (let i = 0; i < k && cost < bestCost; i++) {
            cost += placeCost(f[i], black[i], true);
            // the left hand plays the cycle downwards in its own direction
            const a = s > 0 ? i : (i + 1) % k, b = s > 0 ? (i + 1) % k : i;
            cost += moveCost(f[a], f[b], Math.abs(moves[i]), black[a], black[b]);
        }
        if (cost < bestCost) { bestCost = cost; best = [...f]; }
    }
    return best;
}

/**
 * Fingers for a run that goes up and comes back down the same way over whole octaves (a scale or an arpeggio):
 * the octave's cycle (fingerCycle) repeated, and the same fingers coming down. At the outer end (the top for
 * the right hand, the bottom for the left) the hand turns rather than crossing: if the cycle puts the thumb
 * there, the cheapest finger beyond its neighbour takes it (the 5 at the top of C major, the 4 of F major).
 * @param {number[]} midis - the whole run, there and back (a palindrome), starting at either end
 * @param {number} octaves
 * @param {'right'|'left'} hand
 */
export function fingerTurn(midis, octaves, hand) {
    const half = midis.slice(0, (midis.length + 1) / 2);
    const rising = half[half.length - 1] > half[0];
    const up = rising ? half : [...half].reverse();
    const k = (up.length - 1) / octaves;
    if (!Number.isInteger(k) || k < 2 || k > 8 || up[up.length - 1] - up[0] !== 12 * octaves) return fingerRun(midis, hand);
    const cycle = fingerCycle(up.slice(0, k), hand);
    const f = up.map((_, i) => cycle[i % k]);
    const s = hand === 'left' ? -1 : 1;
    const end = hand === 'left' ? 0 : f.length - 1, inner = hand === 'left' ? 1 : f.length - 2;
    if (f[end] === 1) {
        let best = f[end], cost = Infinity;
        for (let g = f[inner] + 1; g <= 5; g++) {
            const c = moveCost(f[inner], g, s * (up[end] - up[inner]), isBlack(up[inner]), isBlack(up[end])) + placeCost(g, isBlack(up[end]), true);
            if (c < cost) { cost = c; best = g; }
        }
        f[end] = best;
    }
    const there = rising ? f : [...f].reverse();
    return [...there, ...there.slice(0, -1).reverse()];
}

/** True when a run goes one way only, then comes back the same way (a scale or an arpeggio, not thirds or groups). */
function turns(m) {
    if (m.length < 3 || !m.every((x, i) => x === m[m.length - 1 - i])) return false;
    const half = m.slice(0, (m.length + 1) / 2), dir = Math.sign(half[1] - half[0]);
    return dir !== 0 && half.every((x, i) => !i || Math.sign(x - half[i - 1]) === dir);
}

/**
 * Fingers for a scale prompt's steps (scales.js): one run per hand. A run that turns (a scale, an arpeggio) is
 * fingered as an octave cycle (fingerTurn); any other pattern (thirds, groups) note by note, keeping each key's
 * finger from the plain scale where it can ("use your scale fingering").
 * @param {number[][]} steps - each step's keys, the left hand first when both play
 * @param {'right'|'left'|'both'|'contrary'} hands
 * @param {number} octaves
 * @param {number[][]} [scale] - the plain scale's steps over the same range, for patterns
 * @returns {{ right?: number[], left?: number[] }} a finger per step for each hand that plays
 */
export function fingerSteps(steps, hands, octaves = 1, scale = null) {
    const run = (k, hand) => {
        const midis = steps.map((st) => st[k]);
        if (turns(midis)) return fingerTurn(midis, octaves, hand);
        const prefer = new Map();
        if (scale) {
            const plain = scale.map((st) => st[k]), f = fingerTurn(plain, octaves, hand);
            plain.forEach((m, i) => { if (!prefer.has(m)) prefer.set(m, f[i]); });
        }
        return fingerRun(midis, hand, { prefer, shift: true });
    };
    if (hands === 'right') return { right: run(0, 'right') };
    if (hands === 'left') return { left: run(0, 'left') };
    return { left: run(0, 'left'), right: run(1, 'right') };
}

/** Indexes of steps where a hand crosses (the thumb under, or a finger over the thumb), per hand. */
export function crossings(fingers, midis, hand) {
    const s = hand === 'left' ? -1 : 1, out = [];
    for (let i = 1; i < fingers.length; i++) {
        const d = s * (midis[i] - midis[i - 1]), f = fingers[i - 1], g = fingers[i];
        if ((g === 1 && f > 1 && d > 0) || (f === 1 && g > 1 && d < 0)) out.push(i);
    }
    return out;
}
