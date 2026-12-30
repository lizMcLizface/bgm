// "Chord changes" on guitar and bass (user, 2026-12-30): the chords of a progression one note at a time, inside a
// stretch of the neck. Either a LINE, four notes a chord, each chord carrying on from where the last stopped, or VOICED:
// each chord a small shape on the same few strings, in the inversion nearest the one before (voice leading), kept
// around a fret. Both can start from where an earlier round ended (`carry`), so a progression goes round without a seam.

import { lineFingers, gripFingers } from './neckFingers';

const pcOf = (n) => ((n.midi % 12) + 12) % 12;

/** Directions, as motions.js names them: whether the first chord goes up, and whether every chord goes the same way. */
const wayOf = (dir) => ({ up: dir !== 'down' && dir !== 'downup', fixed: dir === 'up' || dir === 'down' });

/**
 * Four notes of each chord as one line through `notes` (a shape, lowest first).
 * Both ways: each chord goes on past where the last one stopped, turning at the top and bottom. One way only (`up`,
 * `down`): each chord starts just above (below) where the last one STARTED, so C E G C, D G B D, E A C E, F A C F
 * rises all the way (user, 2026-12-30); when the neck runs out, from the other end again. The first chord, and one that
 * starts over, begin on their own root. Never the same note twice running; four
 * different notes a chord unless the shape has only three of it (along one string).
 * @returns {{ run: object[], end: { midi: number, first: number, up: boolean } }}
 */
export function changesLine(notes, chords, { dir = 'updown', carry = null }) {
    const way = wayOf(dir);
    let up = way.fixed ? way.up : carry?.up ?? way.up, last = carry?.midi ?? null, first = carry?.first ?? null;
    const order = (list, rising) => (rising ? list : [...list].reverse());
    const run = chords.flatMap((chord) => {
        const own = notes.filter((n) => chord.pcs.includes(pcOf(n)));
        let line;
        // the chord's root nearest the end it starts from, with room for the chord after it
        const fresh = () => { const all = order(own, up), i = all.findIndex((n, k) => k + 4 <= all.length && pcOf(n) === chord.root && n.midi !== last); return all.slice(Math.max(0, i)); };
        if (own.length < 4) {
            line = order(own, up);
            if (line[0]?.midi === last && line.length > 1) line = [...line].reverse();
            const [a, b, c] = line;
            line = [a, b ?? a, c ?? a, b ?? a];
        } else if (way.fixed) {
            const all = order(own, up), beyond = (n) => first != null && (up ? n.midi > first : n.midi < first);
            const from = all.findIndex((n, i) => i + 4 <= all.length && beyond(n) && n.midi !== last);
            line = (from < 0 ? fresh() : all.slice(from)).slice(0, 4);
        } else {
            line = last == null ? fresh() : order(own, up).filter((n) => (up ? n.midi > last : n.midi < last));
            if (line.length < 4) {
                // round the other way, not on the note just played; with none to spare, from the other end instead
                const back = order(own, !up), spare = back.filter((n) => n.midi !== last);
                if (spare.length >= 4) { up = !up; line = spare; } else if (back[0].midi !== last) { up = !up; line = back; } else line = order(own, up);
            }
            line = line.slice(0, 4);
        }
        first = line[0].midi; last = line[3].midi;
        return line;
    });
    return { run: lineFingers(run), end: { midi: last, first, up } };
}

// ---- voiced --------------------------------------------------------------------------------------------------

/** How far a voicing's chord tones step from its lowest: a triad in close position, a seventh with its second voice from the top dropped an octave (the shapes that fit a hand). */
const SPREAD = { 3: [0, 1, 2], 4: [0, 2, 3, 5] };
/** Widest a shape may be, in frets. */
const SPAN = { 3: 4, 4: 5 };

/** Every way to hold a chord on `strings` (adjacent, lowest first), one note a string. */
export function voicings(chord, strings, neck) {
    const n = chord.pcs.length, tones = [...chord.pcs].map((p) => (((p - chord.root) % 12) + 12) % 12).sort((a, b) => a - b), out = [];
    for (let fret = 0; fret <= neck.frets; fret++) {
        const low = neck.strings[strings[0]] + fret, inv = tones.indexOf((((low - chord.root) % 12) + 12) % 12);
        if (inv < 0) continue;
        const shape = SPREAD[n].map((k, i) => {
            const tone = inv + k, midi = low + tones[tone % n] + 12 * Math.floor(tone / n) - tones[inv];
            return { string: strings[i], fret: midi - neck.strings[strings[i]], midi };
        });
        const held = shape.map((p) => p.fret).filter(Boolean);
        if (shape.some((p) => p.fret < 0 || p.fret > neck.frets) || (held.length && Math.max(...held) - Math.min(...held) > SPAN[n])) continue;
        out.push(shape);
    }
    return out;
}
const middle = (shape) => shape.reduce((a, p) => a + p.fret, 0) / shape.length;

/** The voicing whose notes move least from `before` (midi, lowest string first), pulled to the `home` fret; null where the strings have none. */
export function nearestVoicing(chord, { neck, strings, home, before = null }) {
    const cost = (s) => 0.25 * (middle(s) - home) ** 2 + (before ? s.reduce((a, p, i) => a + Math.abs(p.midi - before[i]), 0) : 0);
    return voicings(chord, strings, neck).reduce((a, s) => { const c = cost(s); return !a || c < a.c ? { s, c } : a; }, null)?.s ?? null;
}

/**
 * The chords as shapes on the same strings, each the one whose notes move least from the last, with a pull back to
 * the `home` fret so that a progression stays there. Played low to high, high to low, or by turns (keeping the way
 * where turning would play the note just heard again).
 * @returns {{ run: object[], end: { shape: number[], last: number, up: boolean }, size: number }}
 */
export function changesVoiced(chords, { neck, strings, home, dir = 'updown', carry = null }) {
    const way = wayOf(dir);
    let up = way.fixed ? way.up : carry?.up ?? way.up, before = carry?.shape ?? null, last = carry?.last ?? null;
    const ways = [], shapes = chords.map((chord) => {
        const best = nearestVoicing(chord, { neck, strings, home, before });
        before = best.map((p) => p.midi);
        if (!way.fixed && (up ? before[0] : before.at(-1)) === last) up = !up;
        ways.push(up);
        last = up ? before.at(-1) : before[0];
        if (!way.fixed) up = !up;
        return best;
    });
    return { run: gripFingers(shapes).flatMap((s, i) => (ways[i] ? s : [...s].reverse())), end: { shape: before, last, up }, size: strings.length };
}

/** The sets of `size` strings next to each other, highest first. */
export const stringSets = (neck, size) => Array.from({ length: Math.max(1, neck.strings.length - size + 1) }, (_, k) => Array.from({ length: size }, (__, i) => neck.strings.length - size - k + i));
