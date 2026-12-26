// The scale drill on guitar and bass (docs/PIANO_PRACTICE_PLAN.md, "Merging the input in"): the same items, help
// levels, judges and tempo ladder as the piano's (scales.js), over notes that have a place on the neck. Only the
// pitch and the time are judged; the place is what the fretboard and the tab show, and the player may fret a note
// elsewhere.
//
// An ITEM is one pattern on one path in one key (`fr|guitar|Major-1|9|full|scale|position:0|low|updown`): each
// position is its own shape to learn, so it has its own record. Its PROMPT has the shape of a scale prompt, plus
// `places` (string and fret per step), `neck`, `shape` (every note of the path) and `window` (the frets it spans).

import { scaleById, scaleSemitones } from '../app/theory';
import { NECKS, scalePosition } from '../input/positions';
import { diagonalRun } from '../input/drills';
import { keyName, keyboardNames, describeChord } from './chords';
import { DIRECTIONS, rise, fall, inDirection, joinParts } from './motions';

export const INSTRUMENTS = { piano: 'Piano', guitar: 'Guitar', bass: 'Bass' };
/** Seconds a detected note may still be on its way, or be corrected: nothing is called missed sooner. */
export const INPUT_LAG = { guitar: 0.15, bass: 0.25 };

export const PATHS = {
    position: { label: 'Position', text: 'One hand position, across all the strings' },
    diagonal: { label: 'Diagonal', text: 'Across the strings and up the neck: the hand climbs a position every two strings' },
    string: { label: 'One string', text: 'An octave along a single string, from the key note' },
    shift: { label: 'Shift', text: 'Up one position, over to the next at the top, and down that one' },
};
export const DEFAULT_FRET = { notes: 'full', path: 'position', position: 0, string: 0, octave: 0, notation: 'both' };

export const FRET_TIERS = [
    { id: 'keys', label: 'Exact frets', help: 'The next note is ringed on the neck, the rest of the run is shown.' },
    { id: 'octave', label: 'The shape', help: 'The shape is on the neck, without the next note. Play the run in it, or anywhere else it sounds the same.' },
    { id: 'names', label: 'Note names', help: 'The notes by name, and the stretch of neck they are on.' },
    { id: 'name', label: 'Name only', help: 'Only the scale, the pattern and the position: the notes come from memory.' },
];

const PENTATONIC = [[0, 2, 4, 7, 9], [0, 3, 5, 7, 10]];
/** The pentatonic inside a scale (major or minor by its third), or null where the scale lacks one of its notes. */
export function pentatonicOf(scaleId) {
    const semis = scaleSemitones(scaleById(scaleId).intervals);
    return PENTATONIC.find((p) => p.every((s) => semis.includes(s))) ?? null;
}

const stepsOf = (item) => (item.notes === 'penta' && pentatonicOf(item.scaleId)) || scaleSemitones(scaleById(item.scaleId).intervals);
/** How many positions a scale has: one from each of its notes. */
export const positionCount = (scaleId, notes) => (notes === 'penta' && pentatonicOf(scaleId) ? 5 : scaleSemitones(scaleById(scaleId).intervals).length);

const STRING_NAMES = { guitar: ['low E', 'A', 'D', 'G', 'B', 'high E'], bass: ['E', 'A', 'D', 'G'] };
export const stringName = (instrument, string) => `${STRING_NAMES[instrument][string]} string`;

/** The next position up the neck from one already placed; null when there is no room above it. */
function positionAbove(args, from) {
    const next = [0, 1].map((octave) => scalePosition({ ...args, position: args.position + 1, octave }))
        .filter((p) => p[0].midi > from[0].midi && Math.max(...p.map((x) => x.fret)) <= args.neck.frets);
    return next.length ? next.reduce((a, b) => (b[0].midi < a[0].midi ? b : a)) : null;
}

/** The notes of an item's path, lowest first; for a shift, the two positions. */
export function pathNotes(item) {
    const neck = NECKS[item.instrument], steps = stepsOf(item);
    const args = { neck, tonic: item.tonic, steps, position: item.position ?? 0, octave: item.octave ?? 0 };
    if (item.path === 'diagonal') return [diagonalRun(args)];
    if (item.path === 'string') {
        const string = Math.min(item.string ?? 0, neck.strings.length - 1), open = neck.strings[string];
        const from = (((item.tonic - open) % 12) + 12) % 12, notes = [];
        for (let fret = from; fret <= Math.min(from + 12, neck.frets); fret++) {
            const interval = (fret - from) % 12;
            if (steps.includes(interval)) notes.push({ string, fret, midi: open + fret, interval });
        }
        return [notes];
    }
    const here = scalePosition(args);
    if (item.path !== 'shift') return [here];
    // near the top of the neck the pair moves down an octave together
    const above = positionAbove(args, here);
    if (above) return [here, above];
    const low = scalePosition({ ...args, octave: 0 });
    return [low, positionAbove(args, low) ?? low];
}

/** The run: the notes in playing order, each with its place. */
export function fretRun(item) {
    const chord = item.pattern === 'arpeggio' ? describeChord({ tonic: item.tonic, scaleId: item.scaleId, degree: (item.degree ?? 0) + 1, size: item.size ?? 3 }) : null;
    const parts = pathNotes(item).map((p) => (chord ? p.filter((n) => chord.pcs.includes(((n.midi % 12) + 12) % 12)) : p));
    const sequence = ['thirds', 'groups3', 'groups4'].includes(item.pattern) ? item.pattern : 'straight';
    if (parts.length === 2) return joinParts(rise(parts[0], sequence), fall(parts[1], sequence));
    return inDirection(rise(parts[0], sequence), fall(parts[0], sequence), item.dir);
}

export const fretItemId = (i) => ['fr', i.instrument, i.scaleId, i.tonic, i.notes, `${i.pattern}${i.pattern === 'arpeggio' ? `@${i.degree + 1}${i.size === 4 ? '7' : ''}` : ''}`,
    `${i.path}:${i.path === 'string' ? i.string : i.position}`, i.octave ? 'high' : 'low', i.dir].join('|');

/** The items a setting asks for: each picked pattern on each picked position (or string), in each key. */
export function fretItems(settings, { tonics, scaleId, patterns, degrees = [0] }) {
    const f = { ...DEFAULT_FRET, ...settings.fret }, instrument = settings.instrument;
    const notes = f.notes === 'penta' && pentatonicOf(scaleId) ? 'penta' : 'full';
    const count = positionCount(scaleId, notes), strings = NECKS[instrument].strings.length;
    const spots = f.path === 'string' ? (f.string === 'all' ? [...Array(strings).keys()] : [Math.min(f.string, strings - 1)])
        : f.position === 'all' ? [...Array(count).keys()] : [Math.min(f.position, count - 1)];
    return tonics.flatMap((tonic) => spots.flatMap((spot) => patterns.flatMap((pattern) => (pattern === 'arpeggio' ? degrees : [null]).map((degree) => {
        const item = { kind: 'scale', instrument, tonic, scaleId, notes, pattern, path: f.path, position: f.path === 'string' ? 0 : spot, string: f.path === 'string' ? spot : 0,
            octave: f.path === 'string' ? 0 : f.octave, dir: f.path === 'shift' ? 'updown' : settings.dir ?? 'updown', ...(degree == null ? {} : { degree, size: settings.arp?.chord ?? 3 }) };
        return { ...item, id: fretItemId(item) };
    }))));
}

/** "position 2", "from position 2 up the neck", "the A string" */
export function pathText(item) {
    if (item.path === 'string') return `along the ${stringName(item.instrument, item.string)}`;
    const p = item.position + 1, n = positionCount(item.scaleId, item.notes);
    if (item.path === 'diagonal') return `diagonal from position ${p}`;
    return item.path === 'shift' ? `shift, position ${p} to ${(p % n) + 1}` : `position ${p}`;
}

/** One item at one help level: a scale prompt (scales.js makeScalePrompt) with places. */
export function makeFretPrompt(item, tier, { label, how }) {
    const t = FRET_TIERS[Math.max(0, Math.min(FRET_TIERS.length - 1, tier))], neck = NECKS[item.instrument];
    const run = fretRun(item), names = keyboardNames(item.tonic, item.scaleId);
    const scaleNotes = stepsOf(item).map((s) => names[(item.tonic + s) % 12]);
    const shape = [...new Map(run.map((n) => [`${n.string}:${n.fret}`, n])).values()], frets = shape.map((n) => n.fret);
    const key = keyName(item.tonic, item.scaleId);
    const title = `${item.notes === 'penta' ? `${key.split(' ')[0]} ${stepsOf(item).includes(4) ? 'major' : 'minor'} pentatonic` : key}${item.pattern === 'scale' ? '' : `, ${label}`}`;
    const motion = item.path === 'shift' ? 'up, across and down' : DIRECTIONS[item.dir].text;
    const text = `${pathText(item)} · ${motion} · ${run.length} notes`;
    return { item, tier: FRET_TIERS.indexOf(t), steps: run.map((n) => [n.midi]), places: run.map(({ string, fret }) => ({ string, fret })), neck, shape,
        window: [Math.min(...frets), Math.max(...frets)], names, scaleNotes, fingering: {}, showFingers: false,
        cue: { exact: [], outline: [], dim: [], root: [], fingers: {}, chordRoot: item.tonic, tonic: item.tonic, title, text: t.id === 'names' ? `${scaleNotes.join(' ')} · ${text}` : text, help: t.help, how },
        target: { steps: run.map((n) => [n.midi]), anyOctave: t.id !== 'keys' } };
}

/** What the neck shows with the run at step `at`: Fretboard props. */
export function fretCue(prompt, at) {
    const { tier, neck, places, steps, item } = prompt;
    const now = tier === 0 && places[at] ? { ...places[at], midi: steps[at][0] } : null;
    const left = new Set(places.slice(at).map((p) => `${p.string}:${p.fret}`));
    const marks = tier > 1 ? [] : prompt.shape.map((n) => ({ string: n.string, fret: n.fret, midi: n.midi, label: prompt.names[((n.midi % 12) + 12) % 12], done: tier === 0 && !left.has(`${n.string}:${n.fret}`) }));
    return { neck, marks, target: now, root: item.tonic, window: tier <= 2 ? prompt.window : null };
}

/** ", where you cross to the D string" / ", where the hand shifts up": what is hard about reaching step i. */
export function fretMove(prompt, i) {
    const a = prompt.places[i - 1], b = prompt.places[i];
    if (!a || !b) return '';
    if (Math.abs(b.fret - a.fret) > 4 || (a.string === b.string && prompt.item.path !== 'position' && Math.abs(b.fret - a.fret) >= 3)) return `, where the hand shifts ${b.fret > a.fret ? 'up' : 'down'} the neck`;
    if (a.string !== b.string) return `, where you cross to the ${stringName(prompt.item.instrument, b.string)}`;
    return '';
}
