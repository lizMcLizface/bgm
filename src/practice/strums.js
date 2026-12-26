// The chord drill on a guitar (docs/PIANO_PRACTICE_PLAN.md, "Merging the input in"): the same diatonic chords and
// progressions, each as a grip to strum. /input's chord check (input/spectrum.js checkChord) compares the sound
// with the grip asked for; it checks, it does not recognise.
//
// An ITEM is one chord of the key under one way of placing it (`gt|Major-1|0|2|3|low`). Its PROMPT has the grip.

import { describeChord, FIFTHS } from './chords';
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

/** Where the grips are: `low` and `near` choose a shape for each chord, the rest move one shape about. */
export const PLACES = {
    low: { label: 'Low on the neck', text: 'Open chords where there are any, else the lowest barre' },
    near: { label: 'Nearest', text: 'Each chord in whichever shape is closest to the last one: the hand moves least' },
    ...Object.fromEntries(['E', 'A', 'D', 'G', 'C'].map((s) => [s, { label: `${s} shape`, text: `The open ${s} chord's shape, moved up the neck. A chord without a grip in it takes its lowest one` }])),
};
export const DEFAULT_GT = { on: false, place: 'low', play: 'wait', startTier: 0 };

/** What a strum has to pass. `match` is lower than /input's own 0.85, which turned away one correct grip in six (strums.test.js). */
export const STRUM_PASS = { presence: 0.08, match: 0.7, outside: 0.15 };
/** Seconds after a strum its check may still be on its way (input/engine.js CHORD_WINDOW). */
export const STRUM_LAG = 0.8;

const QUALITIES = Object.fromEntries(['maj', 'min', 'dim', 'dom7', 'min7', 'maj7', 'm7b5', 'dim7'].map((q) => [CHORDS[q].tones.join(), q]));
/** The grips' name for a chord's kind, or null where no grip is known (augmented and the rarer sevenths). */
export const qualityOf = (chord) => QUALITIES[chord.offsets.map((o) => o - chord.offsets[0]).join()] ?? null;

const meanFret = (grip) => grip.reduce((a, p) => a + p.fret, 0) / grip.length;
const lowest = (list) => list.reduce((best, c) => (!best || meanFret(c.grip) < meanFret(best.grip) ? c : best), null);

/** The grip an item is asked in: { shape, grip }. `last` is the grip before it, for `near`. */
export function gripOf(item, last = null) {
    const chord = describeChord(item), quality = qualityOf(chord);
    if (!quality) return null;
    const choices = gripChoices({ neck: NECK, root: chord.root, quality, instrument: 'guitar' });
    if (item.place === 'near' && last?.length) return choices.reduce((best, c) => (!best || Math.abs(meanFret(c.grip) - meanFret(last)) < Math.abs(meanFret(best.grip) - meanFret(last)) ? c : best), null);
    return lowest(choices.filter((c) => c.shape === item.place)) ?? lowest(choices);
}

/** The key's chords that have a grip, in each key asked for. */
export const strumItems = ({ tonic, scaleId, size, place = 'low' }) => (tonic === 'all' ? FIFTHS : [tonic]).flatMap((t) => [1, 2, 3, 4, 5, 6, 7].map((degree) => (
    { kind: 'strum', tonic: t, scaleId, degree, size, place, id: `gt|${scaleId}|${t}|${degree}|${size}|${place}` }))).filter((i) => qualityOf(describeChord(i)));

/** A grip as it is written, low string first: "x 3 2 0 1 0". */
export const gripText = (grip) => NECK.strings.map((_, s) => grip.find((g) => g.string === s)?.fret ?? 'x').join(' ');

export function makeStrumPrompt(item, tier, last = null) {
    const t = STRUM_TIERS[Math.max(0, Math.min(STRUM_MAX, tier))], chord = describeChord(item), { shape, grip } = gripOf(item, last);
    const at = Math.min(...grip.map((g) => g.fret)), where = `${shape} shape${at ? `, from fret ${at}` : ', open'}`;
    const cue = { title: t.id === 'numeral' ? chord.numeral : chord.symbol, text: t.id === 'numeral' ? `in ${chord.key}, ${shape} shape` : t.id === 'symbol' ? `${shape} shape` : where, help: t.help };
    if (t.id === 'grip') cue.frets = gripText(grip);
    return { item, tier: STRUM_TIERS.indexOf(t), chord, shape, grip, notes: grip.map((g) => g.midi), cue };
}

/** What the neck shows: Fretboard props. `show` puts the whole grip up whatever the level, `heard` what each string sounds like. */
export function strumNeck(prompt, { heard = null, next = null, show = false } = {}) {
    const { grip, chord, tier } = prompt, whole = show || tier === 0, root = grip.find((g) => g.midi % 12 === chord.root), frets = grip.map((g) => g.fret).filter(Boolean);
    return { neck: NECK, root: chord.root, marks: whole ? grip : tier === 1 ? [root] : [], heard: whole ? heard : null,
        window: whole && frets.length ? [Math.min(...frets), Math.max(...frets)] : null, upcoming: next?.tier === 0 ? next.grip.map((g) => ({ ...g, root: next.chord.root })) : [] };
}

/** A strum's check against the grip: { ok, text, strings: heard or not, per string of the grip }. */
export const judgeStrum = (check, prompt) => ({ ...describeStrum(check, { name: prompt.chord.symbol, grip: prompt.grip, strings: NECK.strings.length }, STRUM_PASS), strings: prompt.grip.map((_, i) => (check.presence[i] ?? 0) >= STRUM_PASS.presence) });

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
