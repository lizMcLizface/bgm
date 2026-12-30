// The chord drill on a guitar (docs/PIANO_PRACTICE_PLAN.md, "Merging the input in"): the same diatonic chords and
// progressions, each as a grip to strum. /input's chord check (input/spectrum.js checkChord) compares the sound
// with the grip asked for; it checks, it does not recognise.
//
// An ITEM is one chord of the key under one way of placing it (`gt|Major-1|0|2|3|low`). Its PROMPT has the grip.

import { describeChord, FIFTHS, PROGRESSIONS } from './chords';
import { holdGrip } from './neckFingers';
import { nearestVoicing, stringSets } from './changes';
import { stringLetters } from './frets';
import { gripChoices } from '../input/drills';
import { describeStrum } from '../input/exercise';
import { NECKS, CHORDS } from '../input/positions';
import { TIMING } from '../app/session/judge';

export const NECK = NECKS.guitar;

export const STRUM_TIERS = [
    { id: 'grip', label: 'Exact frets', help: 'Every note of the grip is on the neck. Strum it and let it ring.' },
    { id: 'root', label: 'The root', help: 'Only the grip\'s lowest root is on the neck: build the shape from it.' },
    { id: 'symbol', label: 'Chord symbol', help: 'The chord by name, and which shape. Nothing on the neck.' },
    { id: 'numeral', label: 'Numeral in the key', help: 'Only its place in the key: work out the chord, then the grip.' },
];
export const STRUM_MAX = STRUM_TIERS.length - 1;

/** Which shapes a chord may take. `near` picks the one easiest to reach from the chord before; a letter moves one shape about. */
export const SHAPES = {
    near: { label: 'Easiest change', text: 'Each chord in the shape easiest to reach from the one before' },
    ...Object.fromEntries(['E', 'A', 'D', 'G', 'C'].map((s) => [s, { label: s, text: `Always the open ${s} chord's shape, moved along the neck: the hand has to travel. A chord without a grip in it takes the nearest one` }])),
};
export const GRIPS = {
    full: { label: 'Full chords', text: 'Open chords and barres on four to six strings' },
    small: { label: 'Small chords', text: 'Only three strings next to each other (four for a seventh), in the inversion nearest the chord before' },
};
export const DEFAULT_GT = { on: false, grip: 'full', shape: 'near', home: 1, set: 0, play: 'wait', startTier: 0 };
export const gripSets = (size) => stringSets(NECK, size === 4 ? 4 : 3);
export const setText = (set) => set.map((s) => stringLetters('guitar')[s]).join(' ');

/** Where an item's chords are held, as its id has it: 'low' (open chords), 'f5' (around fret 5), 'C' or 'C5' (one shape), 's0@5' (small, on a string set). */
export const placeOf = ({ grip = 'full', shape = 'near', home = 1, set = 0 }) => (grip === 'small' ? `s${set}@${home}` : shape !== 'near' ? `${shape}${home > 1 ? home : ''}` : home > 1 ? `f${home}` : 'low');
function readPlace(place) {
    const small = place.match(/^s(\d)@(\d+)$/), one = place.match(/^([EADGC])(\d*)$/), at = place.match(/^f(\d+)$/);
    return small ? { set: +small[1], home: +small[2] } : one ? { shape: one[1], home: +one[2] || 1 } : { home: at ? +at[1] : 1 };
}

/** What a strum has to pass. `match` is lower than /input's own 0.85, which turned away one correct grip in six (strums.test.js). */
export const STRUM_PASS = { presence: 0.08, match: 0.7, outside: 0.15 };
/** Seconds after a strum its check may still be on its way (input/engine.js CHORD_WINDOW). */
export const STRUM_LAG = 0.8;

const QUALITIES = Object.fromEntries(['maj', 'min', 'dim', 'dom7', 'min7', 'maj7', 'm7b5', 'dim7'].map((q) => [CHORDS[q].tones.join(), q]));
/** The grips' name for a chord's kind, or null where no grip is known (augmented and the rarer sevenths). */
export const qualityOf = (chord) => QUALITIES[chord.offsets.map((o) => o - chord.offsets[0]).join()] ?? null;

/** What it takes to get from one grip to the next: the way the hand moves along the neck, fingers that must leave their string. */
function changeCost(hold, last) {
    if (!last?.length) return 0;
    const from = holdGrip(last), stays = hold.notes.filter((n) => n.fret && from?.notes.some((o) => o.string === n.string && o.fret === n.fret && o.finger === n.finger)).length;
    return (from?.hand != null && hold.hand != null ? 1.2 * Math.abs(hold.hand - from.hand) : 0) - 0.4 * stays;
}

/** How hard a shape is once no open string helps: the G shape closed is a stretch few use, the C shape a reach. */
const CLOSED = { E: 1, A: 1, D: 1.5, C: 2.2, G: 9 };

/** The grip an item is asked in: { shape, grip }, each note with its finger. `last` is the grip before it: the next is the easiest to reach from there. */
export function gripOf(item, last = null) {
    const chord = describeChord(item), quality = qualityOf(chord), { set, shape, home } = readPlace(item.place);
    if (set != null) {
        const strings = gripSets(item.size), on = strings[Math.min(set, strings.length - 1)], same = last?.map((g) => g.string).join() === on.join();
        const notes = nearestVoicing(chord, { neck: NECK, strings: on, home, before: same ? last.map((g) => g.midi) : null }), hold = notes && holdGrip(notes);
        return hold && { shape: null, strings: on, grip: hold.notes.map((n) => ({ ...n, interval: (((n.midi - chord.root) % 12) + 12) % 12 })) };
    }
    if (!quality) return null;
    const holds = gripChoices({ neck: NECK, root: chord.root, quality, instrument: 'guitar' }).flatMap((c) => { const hold = holdGrip(c.grip); return hold ? [{ shape: c.shape, hold }] : []; });
    const own = holds.filter((c) => c.shape === shape), cost = ({ shape: s, hold }) => 0.6 * hold.cost + (hold.notes.some((n) => !n.fret) ? 0 : CLOSED[s]) + 0.35 * ((hold.hand ?? 1) - home) ** 2 + changeCost(hold, last);
    const best = (own.length ? own : holds).reduce((a, c) => { const v = cost(c); return !a || v < a.v ? { c, v } : a; }, null)?.c;
    return best ? { shape: best.shape, grip: best.hold.notes } : null;
}

/** The key's chords that have a grip, in each key asked for. */
export const strumItems = ({ tonic, scaleId, size, place = 'low' }) => (tonic === 'all' ? FIFTHS : [tonic]).flatMap((t) => [1, 2, 3, 4, 5, 6, 7].map((degree) => (
    { kind: 'strum', tonic: t, scaleId, degree, size, place, id: `gt|${scaleId}|${t}|${degree}|${size}|${place}` }))).filter((i) => gripOf(i));

/** A grip as it is written, low string first: "x 3 2 0 1 0". */
export const gripText = (grip) => NECK.strings.map((_, s) => grip.find((g) => g.string === s)?.fret ?? 'x').join(' ');

/** The chords in the order they are played, in one key: [{ item, step }]. `progression` null: up the scale. */
export function chordRow(items, tonic, progression = null) {
    const own = items.filter((i) => i.tonic === tonic);
    if (!progression) return own.map((item) => ({ item, step: null }));
    return (PROGRESSIONS[progression] ?? PROGRESSIONS['I-IV-V-I']).degrees.flatMap((d, step) => { const item = own.find((i) => i.degree === d); return item ? [{ item, step }] : []; });
}

/**
 * One grip for each chord, kept for the whole drill, so that what the sheet shows is what is asked: each in the shape
 * easiest to reach from the chord that comes before it in the row, the key's other chords after them.
 * @returns {Map<string, object>} item id -> gripOf
 */
export function gripBook(items, progression = null) {
    const book = new Map();
    for (const tonic of new Set(items.map((i) => i.tonic))) {
        let last = null;
        for (const { item } of [...chordRow(items, tonic, progression), ...chordRow(items, tonic)]) {
            if (!book.has(item.id)) book.set(item.id, gripOf(item, last));
            last = book.get(item.id).grip;
        }
    }
    return book;
}

/** @param {object} [held] - the item's grip from the drill's gripBook */
export function makeStrumPrompt(item, tier, held = gripOf(item)) {
    const t = STRUM_TIERS[Math.max(0, Math.min(STRUM_MAX, tier))], chord = describeChord(item), { shape, grip, strings } = held, kind = shape ? `${shape} shape` : `${setText(strings)} strings`;
    const at = Math.min(...grip.map((g) => g.fret)), where = `${kind}${at ? `, from fret ${at}` : ', open'}`;
    const cue = { title: t.id === 'numeral' ? chord.numeral : chord.symbol, text: t.id === 'numeral' ? `in ${chord.key}, ${kind}` : t.id === 'symbol' ? kind : where, help: t.help };
    if (t.id === 'grip') cue.frets = gripText(grip);
    return { item, tier: STRUM_TIERS.indexOf(t), chord, shape, grip, notes: grip.map((g) => g.midi), cue };
}

/** What the neck shows: Fretboard props. `show` puts the whole grip up whatever the level, `heard` what each string sounds like. */
export function strumNeck(prompt, { heard = null, next = null, show = false, fingers = true } = {}) {
    const { grip, chord, tier } = prompt, whole = show || tier === 0, root = grip.find((g) => g.midi % 12 === chord.root), frets = grip.map((g) => g.fret).filter(Boolean);
    return { neck: NECK, root: chord.root, marks: whole ? grip.map((g) => ({ ...g, finger: fingers ? g.finger : null })) : tier === 1 ? [root] : [], heard: whole ? heard : null,
        window: whole && frets.length ? [Math.min(...frets), Math.max(...frets)] : null, upcoming: next?.tier === 0 ? next.grip.map((g) => ({ ...g, root: next.chord.root, finger: fingers ? g.finger : null })) : [] };
}

/** Decibels: a check that leaves the strings this much quieter than before was a hand muting them; one this far under the last right strum was a brush. */
const QUIETER = 3, FAINT = 15;
/** Whether a check that did not pass was a strum at all. `loud`: the level of the last right one. */
export const isStrum = ({ before = null, after = null }, loud = null) => after == null || ((before == null || after > before - QUIETER) && (loud == null || after > loud - FAINT));

/** A strum's check against the grip: { ok, text, strings: heard or not, per string of the grip }. */
export const judgeStrum = (check, prompt, pass = STRUM_PASS) => ({ ...describeStrum(check, { name: prompt.chord.symbol, grip: prompt.grip, strings: NECK.strings.length }, pass), strings: prompt.grip.map((_, i) => (check.presence[i] ?? 0) >= pass.presence) });

/**
 * One chord of a run on the beat: the first strum that was right, else the first at all.
 * @param {{ time: number, ok: boolean }[]} strums - those that fell in its slot
 * @returns {object} as judge.js judgeChordSlot's, for runTiming.js: offset in beats, no spread
 */
export function judgeStrumSlot(strums, { due, beatSec }) {
    const s = strums.find((x) => x.ok) ?? strums[0];
    if (!s) return { ok: false, clean: false, offset: null, spread: null, timing: 'missed', together: null };
    const offset = (s.time - due) / beatSec, far = Math.abs(offset), side = offset < 0 ? 'early' : 'late';
    return { ok: s.ok, clean: s.ok && far <= TIMING.close, offset, spread: null, together: null, timing: far <= TIMING.onBeat ? 'on' : far <= TIMING.close ? side : `way ${side}` };
}
