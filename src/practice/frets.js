// The scale drill on guitar and bass (docs/PIANO_PRACTICE_PLAN.md, "Merging the input in"): the same items, help
// levels, judges and tempo ladder as the piano's (scales.js), over notes that have a place on the neck. Only the
// pitch and the time are judged; the place is what the fretboard and the tab show, and the player may fret a note
// elsewhere.
//
// An ITEM is one pattern on one path in one key (`fr|guitar|Major-1|9|full|scale|position:0|low|updown`): each
// position is its own shape to learn, so it has its own record. Its PROMPT has the shape of a scale prompt, plus
// `places` (string and fret per step), `neck`, `shape` (every note of the path) and `window` (the frets it spans).

import { scaleById, scaleSemitones } from '../app/theory';
import { NECKS, scalePosition, placesOf } from '../input/positions';
import { diagonalRun } from '../input/drills';
import { keyName, keyboardNames, describeChord, PROGRESSIONS, progressionShort } from './chords';
import { withFingers, lineFingers } from './neckFingers';
import { changesLine, changesVoiced, stringSets } from './changes';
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
/** patterns: which NECK_PATTERNS; dots: what the marks on the neck say; tab / staff: what is written on the card. */
export const DEFAULT_FRET = { notes: 'full', path: 'position', position: 0, string: 0, octave: 0, progression: 'I-V-vi-IV', chords: 'line', lineStrings: 'all', voiceStrings: 0, home: 5, rounds: 1, dots: 'names', fingers: true, tab: true, staff: false };

// What to play in a shape (user, 2026-12-30: "the pairs of 3 arent that easy to understand or visualize"): first the
// ones with a musical point, the finger exercises (`steps`) after them, with the group being played picked out.
export const NECK_PATTERNS = {
    scale: { label: 'Whole shape', text: 'Every note of the scale in the shape' },
    roots: { label: 'Root to root', text: 'From the lowest key note in the shape to the highest: it starts and ends at home' },
    arpeggio: { label: 'One chord', text: 'Only the notes of a chord of the key, wherever they fall in the shape' },
    changes: { label: 'Chord changes', text: 'The chords of a progression one note at a time, in a line or voice led' },
    thirds: { label: 'Skip a note', text: 'Play a note, skip one, play the next, then the same one note further on', steps: 2 },
    groups3: { label: 'In threes', text: 'Three notes in a row, then three starting one note further on', steps: 3 },
    groups4: { label: 'In fours', text: 'Four notes in a row, then four starting one note further on', steps: 4 },
};
/** The patterns picked for the neck (settings from before they had their own list used the piano's). */
export function neckPatterns(settings) {
    const picked = settings.fret?.patterns ?? settings.patterns ?? [], list = Object.keys(NECK_PATTERNS).filter((p) => picked.includes(p));
    return list.length ? list : ['scale'];
}

const STRING_LETTERS = { guitar: ['E', 'A', 'D', 'G', 'B', 'e'], bass: ['E', 'A', 'D', 'G'] };
export const stringLetters = (instrument) => STRING_LETTERS[instrument];
/** Chord changes: how the chords are laid out, and the frets a voiced one can be kept around. */
export const CHANGES = {
    line: { label: 'In a line', text: 'Four notes of each chord, carrying on from where the last one stopped' },
    voiced: { label: 'Voice led', text: 'Each chord a small shape on the same strings, in the inversion nearest the one before: the hand hardly moves' },
};
export const HOMES = [[1, 'Open'], [3, '3'], [5, '5'], [7, '7'], [9, '9'], [12, '12'], [15, '15']];
/** The string sets to choose from, highest first: three or four strings for a voiced chord, four or all for a line. */
export const changeSets = (instrument, chords, size) => stringSets(NECKS[instrument], chords === 'voiced' ? size : 4);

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

const pcOf = (n) => ((n.midi % 12) + 12) % 12;
const chordOn = (item, degree) => describeChord({ tonic: item.tonic, scaleId: item.scaleId, degree, size: item.size ?? 3 });
/** The chords a run through a progression visits. */
export const changesOf = (item) => PROGRESSIONS[item.progression].degrees.map((degree) => chordOn(item, degree));

/** From the lowest key note to the highest; the whole of it where the shape has only one. */
function rootToRoot(notes, tonic) {
    const at = notes.flatMap((n, i) => (pcOf(n) === tonic ? [i] : []));
    return at.length > 1 ? notes.slice(at[0], at[at.length - 1] + 1) : notes;
}

/** An octave from the lowest key note that has one above it: enough for a step pattern, which plays each note several times. */
function octaveFrom(notes, tonic) {
    const at = notes.findIndex((n) => pcOf(n) === tonic && notes.some((m) => m.midi === n.midi + 12));
    if (at < 0) return notes.slice(0, 8);
    return notes.slice(at, notes.findIndex((m) => m.midi === notes[at].midi + 12) + 1);
}

/** A run through a progression: the notes, a group per chord, and where it ended, for the next round to carry on from. */
function layOutChanges(item, carry) {
    const once = changesOf(item), chords = Array.from({ length: item.rounds ?? 1 }, () => once).flat(), neck = NECKS[item.instrument], opts = { dir: item.dir, carry };
    let made, size = 4;
    if (item.chords === 'voiced') { size = item.strings.length; made = changesVoiced(chords, { ...opts, neck, strings: item.strings, home: item.home }); }
    else {
        const shape = pathNotes(item)[0];
        made = changesLine(item.strings ? shape.filter((n) => item.strings.includes(n.string)) : shape, chords, opts);
    }
    return { run: made.run, end: made.end, groups: chords.map((c, i) => ({ from: i * size, to: (i + 1) * size - 1, label: c.symbol })) };
}

/** The run (the notes in playing order, each with its place and finger) and its groups { from, to, label }. */
function layOut(item, carry = null) {
    if (item.pattern === 'changes') return layOutChanges(item, carry);
    const parts = pathNotes(item).map(withFingers);
    const chord = item.pattern === 'arpeggio' ? chordOn(item, (item.degree ?? 0) + 1) : null;
    const notes = parts.map((p) => (chord ? lineFingers(p.filter((n) => chord.pcs.includes(pcOf(n)))) : item.pattern === 'roots' ? rootToRoot(p, item.tonic) : NECK_PATTERNS[item.pattern].steps ? octaveFrom(p, item.tonic) : p));
    const size = NECK_PATTERNS[item.pattern].steps ?? 0, sequence = size ? item.pattern : 'straight';
    const up = rise(notes[0], sequence), down = fall(notes[notes.length - 1], sequence), dir = notes.length === 2 ? 'updown' : item.dir;
    const run = notes.length === 2 ? joinParts(up, down) : inDirection(up, down, dir);
    const first = dir === 'down' || dir === 'downup' ? down.length : up.length, both = dir === 'updown' || dir === 'downup';
    const turn = both ? first - 1 : null, groups = [];
    if (size) {
        for (let i = 0; i < first; i += size) groups.push({ from: i, to: i + size - 1 });
        // the note the run turns on may belong to a group either side
        if (both) for (let i = run.length - (first === up.length ? down : up).length; i < run.length; i += size) groups.push({ from: i, to: i + size - 1 });
    }
    return { run, groups, turn };
}
export const fretRun = (item) => layOut(item).run;

const changesCode = (i) => (i.pattern !== 'changes' ? '' : `${i.chords === 'voiced' ? '~v' : ''}${i.strings ? `~${i.strings.join('')}` : ''}${i.rounds > 1 ? `~x${i.rounds}` : ''}`);
export const fretItemId = (i) => ['fr', i.instrument, i.scaleId, i.tonic, i.notes, `${i.pattern}${i.pattern === 'arpeggio' ? `@${i.degree + 1}` : i.pattern === 'changes' ? `@${i.progression}` : ''}${i.size === 4 ? '7' : ''}${changesCode(i)}`,
    i.chords === 'voiced' ? `fret:${i.home}` : `${i.path}:${i.path === 'string' ? i.string : i.position}`, i.octave ? 'high' : 'low', i.dir].join('|');

/** What a chord-changes item carries besides the pattern's own settings. */
function changesOptions(f, instrument, size) {
    const voiced = f.chords === 'voiced', sets = changeSets(instrument, f.chords, size), pick = voiced ? f.voiceStrings : f.lineStrings;
    const strings = voiced ? sets[Math.min(pick, sets.length - 1)] : pick === 'all' || f.path === 'string' || sets.length < 2 ? null : sets[Math.min(pick, sets.length - 1)];
    return { progression: PROGRESSIONS[f.progression] ? f.progression : DEFAULT_FRET.progression, chords: voiced ? 'voiced' : 'line', rounds: f.rounds, ...(strings ? { strings } : {}), ...(voiced ? { home: f.home } : {}) };
}

/** The items a setting asks for: each picked pattern on each picked position (or string), in each key. */
export function fretItems(settings, { tonics, scaleId, patterns, degrees = [0] }) {
    const f = { ...DEFAULT_FRET, ...settings.fret }, instrument = settings.instrument;
    const strings = NECKS[instrument].strings.length, count = positionCount(scaleId, f.notes);
    const spots = f.path === 'string' ? (f.string === 'all' ? [...Array(strings).keys()] : [Math.min(f.string, strings - 1)])
        : f.position === 'all' ? [...Array(count).keys()] : [Math.min(f.position, count - 1)];
    return tonics.flatMap((tonic) => spots.flatMap((spot) => patterns.flatMap((pattern) => (pattern === 'arpeggio' ? degrees : [null]).map((degree) => {
        const chords = pattern === 'arpeggio' || pattern === 'changes'; // a chord needs the whole scale
        const item = { kind: 'scale', instrument, tonic, scaleId, notes: !chords && f.notes === 'penta' && pentatonicOf(scaleId) ? 'penta' : 'full', pattern,
            path: f.path, position: f.path === 'string' ? 0 : spot, string: f.path === 'string' ? spot : 0,
            octave: f.path === 'string' ? 0 : f.octave, dir: f.path === 'shift' && pattern !== 'changes' ? 'updown' : settings.dir ?? 'updown',
            ...(degree == null ? {} : { degree }), ...(pattern === 'changes' ? changesOptions(f, instrument, settings.arp?.chord ?? 3) : {}), ...(chords ? { size: settings.arp?.chord ?? 3 } : {}) };
        return { ...item, id: fretItemId(item) };
    })))).filter((item, i, all) => all.findIndex((x) => x.id === item.id) === i); // voiced chords are the same in every position
}

/** "position 2", "from position 2 up the neck", "the A string" */
export function pathText(item) {
    const on = item.strings ? `${item.strings.map((s) => STRING_LETTERS[item.instrument][s]).join(' ')} strings` : '';
    if (item.chords === 'voiced') return `${on}, around ${item.home > 1 ? `fret ${item.home}` : 'the open strings'}`;
    if (on) return `${pathText({ ...item, strings: null })}, ${on}`;
    if (item.path === 'string') return `along the ${stringName(item.instrument, item.string)}`;
    const p = item.position + 1, n = positionCount(item.scaleId, item.notes);
    if (item.path === 'diagonal') return `diagonal from position ${p}`;
    return item.path === 'shift' ? `shift, position ${p} to ${(p % n) + 1}` : `position ${p}`;
}

/** The pattern's short name for this item: "Whole shape", "V arpeggio", "I V vi IV" */
export function neckPatternLabel(item) {
    if (item.pattern === 'arpeggio') return `${chordOn(item, item.degree + 1).numeral} arpeggio`;
    if (item.pattern !== 'changes') return NECK_PATTERNS[item.pattern].label;
    const chords = changesOf(item); // the chords as they are in this key, unless there are too many to name
    return chords.length <= 4 ? chords.map((c) => c.symbol).join(' ') : progressionShort(PROGRESSIONS[item.progression]);
}

/** What to play, in words, with this run's own notes as the example. */
function howText(item, run, groups, name) {
    const label = NECK_PATTERNS[item.pattern].label, said = (g) => run.slice(g.from, g.to + 1).map(name).join(' ');
    if (item.pattern === 'arpeggio') { const c = chordOn(item, item.degree + 1); return { label: `${c.numeral} chord`, text: `${c.symbol} is ${c.names.join(' ')}: only those notes, wherever they fall in the shape.` }; }
    if (item.pattern === 'changes') return { label, text: `${item.chords === 'voiced' ? 'Each chord in the shape nearest the one before' : item.dir === 'up' || item.dir === 'down' ? `Four notes of each chord ${item.dir}, each chord starting ${item.dir === 'up' ? 'higher' : 'lower'} than the one before` : 'Four notes of each chord, each carrying on from the one before'}: ${groups.slice(0, 2).map((g) => `${g.label} (${said(g)})`).join(', then ')}…` };
    if (item.pattern === 'roots') return { label, text: run.filter((n) => pcOf(n) === item.tonic).length > 1 ? `Between the lowest and the highest ${name({ midi: item.tonic })} in the shape.` : `This shape has a single ${name({ midi: item.tonic })}, so all of it.` };
    if (groups.length > 1) return { label, text: `${item.pattern === 'thirds' ? 'Play a note, skip one, play the next' : `${item.pattern === 'groups3' ? 'Three' : 'Four'} notes in a row`}, then the same from the next note: ${groups.slice(0, 3).map(said).join(', ')}…` };
    return { label, text: 'Every note of the scale in the shape.' };
}

/** One item at one help level: a scale prompt (scales.js makeScalePrompt) with places. */
export function makeFretPrompt(item, tier, { fingers = true, dots = 'names', carry = null } = {}) {
    const t = FRET_TIERS[Math.max(0, Math.min(FRET_TIERS.length - 1, tier))], neck = NECKS[item.instrument];
    const { run, groups, turn, end } = layOut(item, carry), names = keyboardNames(item.tonic, item.scaleId), name = (n) => names[pcOf(n)];
    const scaleNotes = stepsOf(item).map((s) => names[(item.tonic + s) % 12]);
    const shape = [...new Map(run.map((n) => [`${n.string}:${n.fret}`, n])).values()], frets = shape.map((n) => n.fret);
    const key = keyName(item.tonic, item.scaleId);
    const title = `${item.notes === 'penta' ? `${key.split(' ')[0]} ${stepsOf(item).includes(4) ? 'major' : 'minor'} pentatonic` : key}${item.pattern === 'scale' ? '' : item.pattern === 'arpeggio' ? `, ${chordOn(item, item.degree + 1).symbol} arpeggio` : item.pattern === 'changes' ? `, ${neckPatternLabel(item)}` : `, ${neckPatternLabel(item).toLowerCase()}`}`;
    const how = howText(item, run, groups, name), lo = Math.min(...frets), hi = Math.max(...frets);
    const motion = item.path === 'shift' ? 'up, across and down' : DIRECTIONS[item.dir].text;
    const text = [pathText(item), lo === hi ? `fret ${lo}` : `frets ${lo} to ${hi}`, item.pattern === 'changes' ? (item.rounds > 1 ? `${item.rounds} rounds` : null) : motion, `${run.length} notes`].filter(Boolean).join(' · ');
    return { item, tier: FRET_TIERS.indexOf(t), steps: run.map((n) => [n.midi]), places: run.map(({ string, fret, finger }) => ({ string, fret, finger })), neck, shape, groups, turn, end, dots,
        window: [lo, hi], names, scaleNotes, fingering: {}, showFingers: fingers,
        cue: { exact: [], outline: [], dim: [], root: [], fingers: {}, chordRoot: item.tonic, tonic: item.tonic, title, text: t.id === 'names' ? `${scaleNotes.join(' ')} · ${text}` : text, help: t.help, how },
        target: { steps: run.map((n) => [n.midi]), anyOctave: t.id !== 'keys' } };
}

/** What the neck shows with the run at step `at`: Fretboard props. */
export function fretCue(prompt, at) {
    const { tier, neck, places, steps, item, groups } = prompt;
    const now = tier === 0 && places[at] ? { ...places[at], midi: steps[at][0] } : null;
    const left = new Set(places.slice(at).map((p) => `${p.string}:${p.fret}`));
    // the group being played (a chord, a step pattern's few notes) in full and the rest of the shape faint, with a line
    // through the notes still to come in it; without groups the line runs on to the next few notes
    const group = tier === 0 ? groups.find((g) => at >= g.from && at <= g.to) : null, inGroup = group && new Set(places.slice(group.from, group.to + 1).map((p) => `${p.string}:${p.fret}`));
    const finger = new Map(); // a place the run comes back to with another finger: the one due next, else the last one
    places.forEach((p, i) => { if (i < at) finger.set(`${p.string}:${p.fret}`, p.finger); });
    for (let i = places.length - 1; i >= at; i--) finger.set(`${places[i].string}:${places[i].fret}`, places[i].finger);
    const marks = tier > 1 ? [] : prompt.shape.map((n) => {
        const k = `${n.string}:${n.fret}`;
        return { string: n.string, fret: n.fret, midi: n.midi, ...(prompt.dots === 'intervals' ? {} : { label: prompt.names[pcOf(n)] }), ...(prompt.showFingers ? { finger: finger.get(k) } : {}),
            done: tier === 0 && !(inGroup ? inGroup.has(k) : left.has(k)) };
    });
    const trail = now ? places.slice(at, group ? group.to + 1 : at + 4) : [];
    return { neck, marks, target: now, trail, root: item.tonic, window: tier <= 2 ? prompt.window : null };
}

/** ", where you cross to the D string" / ", where the hand shifts up": what is hard about reaching step i. */
export function fretMove(prompt, i) {
    const a = prompt.places[i - 1], b = prompt.places[i];
    if (!a || !b) return '';
    if (Math.abs(b.fret - a.fret) > 4 || (a.string === b.string && prompt.item.path !== 'position' && Math.abs(b.fret - a.fret) >= 3)) return `, where the hand shifts ${b.fret > a.fret ? 'up' : 'down'} the neck`;
    if (a.string !== b.string) return `, where you cross to the ${stringName(prompt.item.instrument, b.string)}`;
    return '';
}

// ---- intervals (intervals.js) on the neck ------------------------------------------------------------------

/** Where to play a few notes in a row: the places closest together, low on the neck; `along` keeps them on one string. */
export function placeNotes(midis, neck, { along = false } = {}) {
    let best = placesOf(midis[0], neck).map((p) => ({ cost: 0.15 * p.fret, path: [p] }));
    for (const m of midis.slice(1)) {
        best = placesOf(m, neck).flatMap((p) => {
            const from = best.filter((b) => !along || b.path[0].string === p.string).map((b) => {
                const a = b.path[b.path.length - 1];
                return { cost: b.cost + (a.fret && p.fret ? Math.abs(p.fret - a.fret) : 1) + 0.5 * Math.abs(p.string - a.string) + 0.15 * p.fret, path: [...b.path, p] };
            });
            return from.length ? [from.reduce((a, b) => (b.cost < a.cost ? b : a))] : [];
        });
    }
    if (!best.length) return along ? placeNotes(midis, neck) : [];
    return best.reduce((a, b) => (b.cost < a.cost ? b : a)).path.map((p, i) => ({ ...p, midi: midis[i] }));
}

/** What the neck shows for an interval prompt: both notes, the start and the frets counted from it, the start, nothing.
 * `at`: how many of its notes have been played; those fade and the ring moves on (only where the next one is shown). */
export function intervalNeck(prompt, instrument, names, { show = false, at = 0 } = {}) {
    const neck = NECKS[instrument], count = prompt.tierId === 'count' && !show, all = placeNotes(prompt.midis, neck, { along: count });
    const label = (n) => names[pcOf(n)];
    const whole = show || prompt.tierId === 'keys', marks = whole ? all.map((n, i) => ({ ...n, label: label(n), done: !show && i < at })) : prompt.tierId === 'names' ? [] : [{ ...all[0], label: label(all[0]), done: at > 0 }];
    if (count && all[1]?.string === all[0].string) {
        const sign = Math.sign(all[1].fret - all[0].fret);
        for (let k = 1; k <= Math.abs(all[1].fret - all[0].fret); k++) marks.push({ string: all[0].string, fret: all[0].fret + sign * k, midi: all[0].midi + sign * k, label: String(k), kind: 'count' });
    }
    return { neck, marks, target: show || !marks.length ? null : whole ? all[at] ?? null : at ? null : all[0], trail: show ? all : whole ? all.slice(Math.max(0, at)) : [], root: prompt.from };
}
