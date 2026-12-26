// What /input can ask beyond one position or one grip: runs through a scale (in a position, or diagonally
// across positions), free navigation up and down a scale with a rule for where the next note may be played,
// which chords fit a key (for the chord grid), and chord progressions in a key, with their grips placed so
// each chord sits near the one before it.

import { CHORDS, NOTE_NAMES, chordGrip, chordName, scalePosition, notesPerString, upAndDown, shapesFor } from './positions';

const mod = (n, m) => ((n % m) + m) % m;

// ---------- scale runs ----------

export const SCALE_PATTERNS = [
    { id: 'up', label: 'Up', about: 'Up the position, lowest note to highest' },
    { id: 'down', label: 'Down', about: 'Down the position, highest note to lowest' },
    { id: 'updown', label: 'Up and down', about: 'Up the position and back down' },
    { id: 'downup', label: 'Down and up', about: 'Down the position and back up' },
    { id: 'thirds', label: 'In thirds', about: 'Each note and the one two above it, up the position and back down' },
    { id: 'threes', label: 'Groups of three', about: 'Three notes up from each note in turn, up the position and back down' },
    { id: 'diagUp', label: 'Diagonal up', about: 'One more note on every other string, so the hand climbs a position every two strings, from the low string up the neck' },
    { id: 'diagDown', label: 'Diagonal down', about: 'The diagonal from its top note back down the neck' },
];

/** Thirds (step 2) or groups (of 3) going up a list of notes, then coming back down. */
function sequenced(notes, kind) {
    const L = notes.length, up = [], down = [];
    if (kind === 'thirds') {
        for (let i = 0; i + 2 < L; i++) up.push(notes[i], notes[i + 2]);
        for (let i = L - 1; i - 2 >= 0; i--) down.push(notes[i], notes[i - 2]);
    } else {
        for (let i = 0; i + 2 < L; i++) up.push(notes[i], notes[i + 1], notes[i + 2]);
        for (let i = L - 1; i - 2 >= 0; i--) down.push(notes[i], notes[i - 1], notes[i - 2]);
    }
    return [...up, ...down];
}

/**
 * The diagonal: the scale climbed from the position's first note with one extra note on every other string
 * (nps+1, nps, nps+1, ...), so each pair of strings ends a position higher. Notes lowest first, each with
 * its string and fret, moved an octave up or down when that keeps it on the neck.
 */
export function diagonalRun({ neck, tonic, steps, position = 0, octave = 0 }) {
    const n = steps.length, nps = notesPerString(steps), startDegree = mod(position, n);
    const open = neck.strings[0], first = open + mod(tonic + steps[startDegree] - open, 12);
    const notes = [];
    let k = 0;
    neck.strings.forEach((_, string) => {
        const count = string % 2 === 0 ? nps + 1 : nps;
        for (let c = 0; c < count; c++, k++) {
            const j = startDegree + k, degree = j % n;
            notes.push({ string, midi: first + steps[degree] + 12 * Math.floor(j / n) - steps[startDegree], degree, interval: steps[degree] });
        }
    });
    const frets = (shift) => notes.map((p) => p.midi + shift - neck.strings[p.string]);
    let shift = 0;
    if (Math.min(...frets(0)) < 0) shift = 12;
    if (Math.max(...frets(shift)) > neck.frets && Math.min(...frets(shift - 12)) >= 0) shift -= 12;
    if (octave && Math.max(...frets(shift + 12)) <= neck.frets) shift += 12;
    return notes.map((p) => ({ ...p, midi: p.midi + shift, fret: p.midi + shift - neck.strings[p.string] }))
        .filter((p) => p.fret >= 0 && p.fret <= neck.frets);
}

/** A scale pattern: `{ marks, targets }`, the notes to show and the order they are asked in. */
export function scaleRun({ neck, tonic, steps, position = 0, octave = 0, pattern = 'updown' }) {
    if (pattern === 'diagUp' || pattern === 'diagDown') {
        const notes = diagonalRun({ neck, tonic, steps, position, octave });
        return { marks: notes, targets: pattern === 'diagUp' ? notes : [...notes].reverse() };
    }
    const notes = scalePosition({ neck, tonic, steps, position, octave }), rev = [...notes].reverse();
    const targets = pattern === 'up' ? notes : pattern === 'down' ? rev : pattern === 'downup' ? [...rev, ...notes.slice(1)]
        : pattern === 'thirds' || pattern === 'threes' ? sequenced(notes, pattern) : upAndDown(notes);
    return { marks: notes, targets };
}

// ---------- navigation ----------

export const NAV_RULES = [
    { id: 'same', label: 'Same string', about: 'The next note is on the string you are on: the scale along one string' },
    { id: 'next', label: 'Next string', about: 'The next note is on the next string over (higher going up, lower going down)' },
    { id: 'either', label: 'Either', about: 'The next note may be on the same string or the next one; the page follows wherever it could be' },
];

/** The next pitch of the scale above (`dir` 1) or below (-1) `midi`. */
export function scaleNeighbour(midi, pcs, dir) {
    for (let m = midi + dir; Math.abs(m - midi) <= 12; m += dir) if (pcs.includes(mod(m, 12))) return m;
    return null;
}

/** Starts on the tonic on the lowest string (its lowest fret from 1 up, open when that is the tonic). */
export function startNav({ neck, tonic, steps, rule = 'either' }) {
    const pcs = steps.map((s) => mod(tonic + s, 12)), open = neck.strings[0];
    const fret = mod(tonic - open, 12), midi = open + fret;
    return { pcs, tonic, rule, midi, places: [{ string: 0, fret }], moves: 0, misses: 0, trail: [] };
}

const uniquePlaces = (places) => places.filter((p, i) => places.findIndex((q) => q.string === p.string && q.fret === p.fret) === i);

/** Where the next note up and the next note down may be played, from every place the player might be. */
export function navOptions(nav, neck) {
    const option = (dir) => {
        const midi = scaleNeighbour(nav.midi, nav.pcs, dir);
        if (midi == null) return null;
        const placesOn = (strings) => uniquePlaces(nav.places.flatMap((q) => strings(q)
            .filter((s) => s >= 0 && s < neck.strings.length)
            .map((s) => ({ string: s, fret: midi - neck.strings[s] }))
            .filter((p) => p.fret >= 0 && p.fret <= neck.frets)));
        const same = (q) => [q.string], next = (q) => [q.string + dir];
        let places = nav.rule === 'same' ? placesOn(same) : nav.rule === 'next' ? placesOn(next) : placesOn((q) => [q.string, q.string + dir]);
        if (!places.length) places = placesOn(same); // off the last string, or the end of one: carry on where it still fits
        return places.length ? { midi, places } : null;
    };
    return { up: option(1), down: option(-1) };
}

/** A played note against the options: `{ nav, result: 'up' | 'down' | 'miss' }`. */
export function navStep(nav, midi, neck) {
    const { up, down } = navOptions(nav, neck);
    const went = up && midi === up.midi ? ['up', up] : down && midi === down.midi ? ['down', down] : null;
    if (!went) return { nav: { ...nav, misses: nav.misses + 1 }, result: 'miss' };
    const [result, to] = went;
    return { nav: { ...nav, midi: to.midi, places: to.places, moves: nav.moves + 1, trail: [...nav.trail.slice(-7), { midi: nav.midi, places: nav.places }] }, result };
}

// ---------- chords in a key ----------

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** Whether every tone of a chord is in the scale. */
export const chordInKey = (root, quality, tonic, steps) => {
    const pcs = steps.map((s) => mod(tonic + s, 12));
    return CHORDS[quality].tones.every((t) => pcs.includes(mod(root + t, 12)));
};

/** The chord's numeral in the key (from its root's degree; upper case for a major third), or null outside it. */
export function numeralIn(root, quality, tonic, steps) {
    if (!chordInKey(root, quality, tonic, steps) || steps.length !== 7) return null;
    const degree = steps.indexOf(mod(root - tonic, 12));
    if (degree < 0) return null;
    const base = CHORDS[quality].tones.includes(3) ? ROMAN[degree].toLowerCase() : ROMAN[degree]; // a minor third: lower case
    const suffix = { maj: '', min: '', dom7: '7', min7: '7', maj7: 'maj7', power: '5', sus2: 'sus2', sus4: 'sus4', dim: '°', m7b5: 'ø7', dim7: '°7' }[quality] ?? '';
    return base + suffix;
}

// ---------- progressions ----------

// Each chord: semitones above the key's tonic and the chord type. `key` says which kind of key it is written for.
export const PROGRESSIONS = [
    { id: 'one-four-five', name: 'I IV V I', key: 'major', chords: [[0, 'maj'], [5, 'maj'], [7, 'maj'], [0, 'maj']] },
    { id: 'pop', name: 'I V vi IV', key: 'major', chords: [[0, 'maj'], [7, 'maj'], [9, 'min'], [5, 'maj']] },
    { id: 'pop-minor', name: 'vi IV I V', key: 'major', chords: [[9, 'min'], [5, 'maj'], [0, 'maj'], [7, 'maj']] },
    { id: 'fifties', name: 'I vi IV V', key: 'major', chords: [[0, 'maj'], [9, 'min'], [5, 'maj'], [7, 'maj']] },
    { id: 'turnaround', name: 'I vi ii V', key: 'major', chords: [[0, 'maj'], [9, 'min'], [2, 'min'], [7, 'maj']] },
    { id: 'two-five-one', name: 'ii7 V7 Imaj7', key: 'major', chords: [[2, 'min7'], [7, 'dom7'], [0, 'maj7']] },
    { id: 'blues', name: 'Twelve-bar blues', key: 'major', chords: [[0, 'dom7'], [0, 'dom7'], [0, 'dom7'], [0, 'dom7'], [5, 'dom7'], [5, 'dom7'], [0, 'dom7'], [0, 'dom7'], [7, 'dom7'], [5, 'dom7'], [0, 'dom7'], [7, 'dom7']] },
    { id: 'minor-one-four-five', name: 'i iv V i', key: 'minor', chords: [[0, 'min'], [5, 'min'], [7, 'maj'], [0, 'min']] },
    { id: 'minor-rock', name: 'i VI III VII', key: 'minor', chords: [[0, 'min'], [8, 'maj'], [3, 'maj'], [10, 'maj']] },
    { id: 'aeolian', name: 'i VII VI VII', key: 'minor', chords: [[0, 'min'], [10, 'maj'], [8, 'maj'], [10, 'maj']] },
    { id: 'andalusian', name: 'Andalusian i VII VI V', key: 'minor', chords: [[0, 'min'], [10, 'maj'], [8, 'maj'], [7, 'maj']] },
    { id: 'minor-two-five-one', name: 'iiø7 V7 i', key: 'minor', chords: [[2, 'm7b5'], [7, 'dom7'], [0, 'min']] },
];

const KEY_STEPS = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };

export const PROGRESSION_PRACTICE = [
    { id: 'sequence', label: 'Whole sequence', about: 'Every chord in turn, round and round' },
    { id: 'change', label: 'One change', about: 'The picked chord and the one after it, back and forth' },
    { id: 'chord', label: 'One chord', about: 'The picked chord again and again' },
];

const meanFret = (grip) => grip.reduce((a, p) => a + p.fret, 0) / grip.length;

/** Every grip a chord could take: each shape that has it, at its own place and an octave up where that fits. */
export function gripChoices({ neck, root, quality, instrument }) {
    return shapesFor(quality, instrument).flatMap((shape) => [0, 1].map((octave) => ({ shape, grip: chordGrip({ neck, root, quality, shape, octave }) })))
        .filter((c) => c.grip.length)
        .filter((c, i, all) => all.findIndex((d) => d.shape === c.shape && meanFret(d.grip) === meanFret(c.grip)) === i);
}

/**
 * A progression's chords in a key, each with its grip: the first in the chosen shape (the nearest one that
 * has it), and with `follow: 'nearest'` each next chord in whichever shape sits closest on the neck to the
 * last (the hand moves least); with 'fixed', all in the chosen shape where it has a grip.
 * @returns {{ name, numeral, root, quality, shape, grip, notes }[]}
 */
export function progressionChords({ neck, tonic, progression, shape = 'E', follow = 'nearest', instrument = 'guitar', octave = 0 }) {
    const steps = KEY_STEPS[progression.key];
    let last = null;
    return progression.chords.map(([offset, quality]) => {
        const root = mod(tonic + offset, 12), choices = gripChoices({ neck, root, quality, instrument });
        const byShape = choices.filter((c) => c.shape === shape);
        const nearest = (pool, fret) => pool.reduce((best, c) => (best == null || Math.abs(meanFret(c.grip) - fret) < Math.abs(meanFret(best.grip) - fret) ? c : best), null);
        let pick;
        if (last == null) {
            // the first chord: the chosen shape where it has one, low on the neck (or 12 frets up)
            const pool = byShape.length ? byShape : choices, low = Math.min(...pool.map((c) => meanFret(c.grip)));
            pick = nearest(pool, low + (octave ? 12 : 0));
        } else pick = follow === 'fixed' && byShape.length ? nearest(byShape, meanFret(last)) : nearest(choices, meanFret(last));
        last = pick?.grip ?? last;
        const grip = pick?.grip ?? [];
        return { name: chordName(root, quality), numeral: numeralIn(root, quality, tonic, steps) ?? chordName(root, quality), root, quality, shape: pick?.shape ?? null, grip, notes: grip.map((g) => g.midi) };
    });
}

/** The chords a progression practice asks for, by index into the progression's chords. */
export function progressionOrder(count, practice, pick = 0) {
    const k = mod(pick, count);
    if (practice === 'chord') return [k];
    if (practice === 'change') return [k, mod(k + 1, count)];
    return Array.from({ length: count }, (_, i) => i);
}

export const keyName = (tonic, key) => `${NOTE_NAMES[mod(tonic, 12)]} ${key}`;
