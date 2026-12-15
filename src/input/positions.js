// What the /input page asks for: scale positions and chord grips on a neck.
// A scale position is N notes per string (3 for seven-note scales, 2 for pentatonics) starting from one
// degree of the scale on the lowest string, so position 1 starts on the tonic. Walking the scale upward
// with a fixed count per string gives the usual 3-notes-per-string shapes and the five pentatonic boxes,
// the B-string shift included, for any tuning.

import { NECKS } from '../app/heroFingering';

export { NECKS };

export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const noteName = (midi) => `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;

export const SCALES = {
    major: { name: 'Major (Ionian)', steps: [0, 2, 4, 5, 7, 9, 11] },
    minor: { name: 'Natural minor (Aeolian)', steps: [0, 2, 3, 5, 7, 8, 10] },
    dorian: { name: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
    phrygian: { name: 'Phrygian', steps: [0, 1, 3, 5, 7, 8, 10] },
    lydian: { name: 'Lydian', steps: [0, 2, 4, 6, 7, 9, 11] },
    mixolydian: { name: 'Mixolydian', steps: [0, 2, 4, 5, 7, 9, 10] },
    locrian: { name: 'Locrian', steps: [0, 1, 3, 5, 6, 8, 10] },
    harmonicMinor: { name: 'Harmonic minor', steps: [0, 2, 3, 5, 7, 8, 11] },
    melodicMinor: { name: 'Melodic minor', steps: [0, 2, 3, 5, 7, 9, 11] },
    majorPentatonic: { name: 'Major pentatonic', steps: [0, 2, 4, 7, 9] },
    minorPentatonic: { name: 'Minor pentatonic', steps: [0, 3, 5, 7, 10] },
};

export const notesPerString = (steps) => (steps.length <= 5 ? 2 : 3);

/**
 * The notes of one position, lowest first: `{ string, fret, midi, degree, interval }`.
 * `position` is 0-based (0 starts on the tonic). `octave` moves the shape 12 frets up when it fits.
 */
export function scalePosition({ neck, tonic, steps, position = 0, nps = notesPerString(steps), octave = 0 }) {
    const n = steps.length, open = neck.strings[0];
    const startDegree = ((position % n) + n) % n;
    const first = open + ((tonic + steps[startDegree] - open) % 12 + 12) % 12; // lowest fret of the starting degree
    const notes = [];
    for (let i = 0; i < nps * neck.strings.length; i++) {
        const k = startDegree + i, degree = k % n;
        const midi = first + steps[degree] + 12 * Math.floor(k / n) - steps[startDegree];
        notes.push({ string: Math.floor(i / nps), midi, degree, interval: steps[degree] });
    }
    let shift = notes.some((p) => p.midi - neck.strings[p.string] < 0) ? 12 : 0;
    if (octave && Math.max(...notes.map((p) => p.midi - neck.strings[p.string])) + shift + 12 <= neck.frets) shift += 12;
    return notes.map((p) => ({ ...p, midi: p.midi + shift, fret: p.midi + shift - neck.strings[p.string] }));
}

/** Up the position and back down, the top note once. */
export const upAndDown = (notes) => [...notes, ...notes.slice(0, -1).reverse()];

export const CHORDS = {
    maj: { name: 'major', suffix: '', tones: [0, 4, 7] },
    min: { name: 'minor', suffix: 'm', tones: [0, 3, 7] },
    dom7: { name: 'dominant 7', suffix: '7', tones: [0, 4, 7, 10] },
    min7: { name: 'minor 7', suffix: 'm7', tones: [0, 3, 7, 10] },
    maj7: { name: 'major 7', suffix: 'maj7', tones: [0, 4, 7, 11] },
    power: { name: 'power (5)', suffix: '5', tones: [0, 7] },
};

// Movable grips for six strings, frets relative to the root's fret on the root string (null: not played).
// E shape: root on the 6th string; A shape: on the 5th; D shape: on the 4th.
const GUITAR_GRIPS = {
    E: { rootString: 0, maj: [0, 2, 2, 1, 0, 0], min: [0, 2, 2, 0, 0, 0], dom7: [0, 2, 0, 1, 0, 0], min7: [0, 2, 0, 0, 0, 0], maj7: [0, null, 1, 1, 0, null], power: [0, 2, 2, null, null, null] },
    A: { rootString: 1, maj: [null, 0, 2, 2, 2, 0], min: [null, 0, 2, 2, 1, 0], dom7: [null, 0, 2, 0, 2, 0], min7: [null, 0, 2, 0, 1, 0], maj7: [null, 0, 2, 1, 2, 0], power: [null, 0, 2, 2, null, null] },
    D: { rootString: 2, maj: [null, null, 0, 2, 3, 2], min: [null, null, 0, 2, 3, 1], dom7: [null, null, 0, 2, 1, 2], min7: [null, null, 0, 2, 1, 1], maj7: [null, null, 0, 2, 2, 2], power: [null, null, 0, 2, 3, null] },
};
export const GRIP_SHAPES = Object.keys(GUITAR_GRIPS);

/**
 * A chord grip: `{ string, fret, midi, interval }` per played string, lowest first.
 * Guitar: one of the movable shapes. Bass: root, fifth and octave (plus the third and seventh for those
 * chords) placed upward from the root on the chosen string within a fret below to three above, to play one by one.
 */
export function chordGrip({ neck, root, quality, shape = 'E', octave = 0 }) {
    const chord = CHORDS[quality];
    if (neck.strings.length === 6 && GUITAR_GRIPS[shape]) {
        const grip = GUITAR_GRIPS[shape], rel = grip[quality] ?? grip.maj;
        let base = ((root - neck.strings[grip.rootString]) % 12 + 12) % 12;
        const span = Math.max(...rel.filter((f) => f != null));
        if (octave && base + 12 + span <= neck.frets) base += 12;
        return rel.flatMap((f, string) => (f == null ? [] : [{ string, fret: base + f, midi: neck.strings[string] + base + f }]))
            .map((p) => ({ ...p, interval: ((p.midi - root) % 12 + 12) % 12 }));
    }
    const rootString = shape === 'A' ? 1 : 0;
    let base = ((root - neck.strings[rootString]) % 12 + 12) % 12;
    if (octave && base + 12 + 4 <= neck.frets) base += 12;
    const rootMidi = neck.strings[rootString] + base;
    const tones = [...chord.tones.filter((t) => t < 12), 12].map((t) => rootMidi + t);
    const placed = [];
    let string = rootString;
    for (const midi of tones) {
        while (string < neck.strings.length && !(midi - neck.strings[string] >= Math.max(0, base - 1) && midi - neck.strings[string] <= base + 3)) string++;
        if (string >= neck.strings.length) break;
        placed.push({ string, fret: midi - neck.strings[string], midi, interval: ((midi - root) % 12 + 12) % 12 });
    }
    return placed;
}

export const chordName = (root, quality) => `${NOTE_NAMES[((root % 12) + 12) % 12]}${CHORDS[quality].suffix}`;

/** Every place a pitch can be fretted. */
export const placesOf = (midi, neck) => neck.strings.flatMap((open, string) => (midi - open >= 0 && midi - open <= neck.frets ? [{ string, fret: midi - open }] : []));
