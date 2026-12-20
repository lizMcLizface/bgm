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
    sus2: { name: 'sus2', suffix: 'sus2', tones: [0, 2, 7] },
    sus4: { name: 'sus4', suffix: 'sus4', tones: [0, 5, 7] },
    dim: { name: 'diminished', suffix: '°', tones: [0, 3, 6] },
    m7b5: { name: 'half-diminished', suffix: 'm7♭5', tones: [0, 3, 6, 10] },
    dim7: { name: 'diminished 7', suffix: '°7', tones: [0, 3, 6, 9] },
};

// Movable grips for six strings, frets relative to the root's fret on the root string (null: not played;
// negative: below the root's fret). The five CAGED shapes, each named after the open chord it moves:
// C shape: root on the 5th string, the hand reaching back; A: root on the 5th; G: root on the 6th, reaching
// back; E: root on the 6th; D: root on the 4th. A shape without a grip for a chord type does not offer it.
const GUITAR_GRIPS = {
    C: { rootString: 1, maj: [null, 0, -1, -3, -2, -3], min: [null, 0, -2, -3, -2, null], dom7: [null, 0, -1, 0, -2, -3], min7: [null, 0, -2, 0, -2, null], maj7: [null, 0, -1, -3, -3, -3], sus2: [null, 0, -3, -3, -2, 0], sus4: [null, 0, 0, -3, -2, -2] },
    A: { rootString: 1, maj: [null, 0, 2, 2, 2, 0], min: [null, 0, 2, 2, 1, 0], dom7: [null, 0, 2, 0, 2, 0], min7: [null, 0, 2, 0, 1, 0], maj7: [null, 0, 2, 1, 2, 0], power: [null, 0, 2, 2, null, null], sus2: [null, 0, 2, 2, 0, 0], sus4: [null, 0, 2, 2, 3, 0], dim: [null, 0, 1, 2, 1, null], m7b5: [null, 0, 1, 0, 1, null], dim7: [null, 0, 1, -1, 1, null] },
    G: { rootString: 0, maj: [0, -1, -3, -3, -3, 0], min: [0, -2, -3, -3, 0, 0], dom7: [0, -1, -3, -3, -3, -2], min7: [0, -2, -3, -3, 0, -2], maj7: [0, -1, -3, -3, -3, -1] },
    E: { rootString: 0, maj: [0, 2, 2, 1, 0, 0], min: [0, 2, 2, 0, 0, 0], dom7: [0, 2, 0, 1, 0, 0], min7: [0, 2, 0, 0, 0, 0], maj7: [0, null, 1, 1, 0, null], power: [0, 2, 2, null, null, null], sus4: [0, 2, 2, 2, 0, 0], m7b5: [0, null, 0, 0, -1, null] },
    D: { rootString: 2, maj: [null, null, 0, 2, 3, 2], min: [null, null, 0, 2, 3, 1], dom7: [null, null, 0, 2, 1, 2], min7: [null, null, 0, 2, 1, 1], maj7: [null, null, 0, 2, 2, 2], power: [null, null, 0, 2, 3, null], sus2: [null, null, 0, 2, 3, 0], sus4: [null, null, 0, 2, 3, 3], dim: [null, null, 0, 1, 3, 1], m7b5: [null, null, 0, 1, 1, 1], dim7: [null, null, 0, 1, 0, 1] },
};
export const GRIP_SHAPES = Object.keys(GUITAR_GRIPS);

/** The shapes with a grip for a chord type (guitar), or the bass's two root strings. */
export const shapesFor = (quality, instrument = 'guitar') => (instrument === 'bass' ? ['E', 'A'] : GRIP_SHAPES.filter((s) => GUITAR_GRIPS[s][quality]));

/**
 * A chord grip: `{ string, fret, midi, interval }` per played string, lowest first.
 * Guitar: one of the movable shapes. Bass: root, fifth and octave (plus the third and seventh for those
 * chords) placed upward from the root on the chosen string within a fret below to three above, to play one by one.
 */
export function chordGrip({ neck, root, quality, shape = 'E', octave = 0 }) {
    const chord = CHORDS[quality];
    if (neck.strings.length === 6 && GUITAR_GRIPS[shape]) {
        const grip = GUITAR_GRIPS[shape], rel = grip[quality];
        if (!rel) return [];
        let base = ((root - neck.strings[grip.rootString]) % 12 + 12) % 12;
        const played = rel.filter((f) => f != null), span = Math.max(...played), reach = Math.min(...played);
        if (base + reach < 0) base += 12; // a shape reaching back from the root needs room below it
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
        // a fret below the root to three above; in open position (root open or on the 1st fret), frets 0 to 4
        while (string < neck.strings.length && !(midi - neck.strings[string] >= Math.max(0, base - 1) && midi - neck.strings[string] <= Math.max(base + 3, 4))) string++;
        if (string >= neck.strings.length) break;
        placed.push({ string, fret: midi - neck.strings[string], midi, interval: ((midi - root) % 12 + 12) % 12 });
    }
    return placed;
}

export const chordName = (root, quality) => `${NOTE_NAMES[((root % 12) + 12) % 12]}${CHORDS[quality].suffix}`;

/** Every place a pitch can be fretted. */
export const placesOf = (midi, neck) => neck.strings.flatMap((open, string) => (midi - open >= 0 && midi - open <= neck.frets ? [{ string, fret: midi - open }] : []));
