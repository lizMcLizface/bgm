import { describe, it, expect } from 'vitest';
import { NECKS, CHORDS, GRIP_SHAPES, chordGrip, shapesFor, SCALES } from './positions';
import { scaleRun, diagonalRun, startNav, navOptions, navStep, chordInKey, numeralIn, PROGRESSIONS, progressionChords, progressionOrder } from './drills';

const guitar = NECKS.guitar, bass = NECKS.bass;
const pc = (m) => ((m % 12) + 12) % 12;

describe('chord grips', () => {
    it('every shape that offers a chord plays its tones, the root included, on the neck, for every root', () => {
        for (const quality of Object.keys(CHORDS)) for (const shape of shapesFor(quality)) for (let root = 0; root < 12; root++) for (const octave of [0, 1]) {
            const grip = chordGrip({ neck: guitar, root, quality, shape, octave }), tones = CHORDS[quality].tones.map((t) => pc(root + t));
            expect(grip.length, `${quality} ${shape} ${root}`).toBeGreaterThanOrEqual(3);
            expect(grip.every((g) => tones.includes(pc(g.midi)) && g.fret >= 0 && g.fret <= guitar.frets)).toBe(true);
            expect(grip.some((g) => pc(g.midi) === root)).toBe(true);
            const frets = grip.map((g) => g.fret).filter((f) => f > 0);
            expect(Math.max(...frets) - Math.min(...frets), `${quality} ${shape} ${root} reach`).toBeLessThanOrEqual(4);
        }
    });

    it('the five CAGED shapes of C major, and no silent fallback for a chord a shape lacks', () => {
        expect(GRIP_SHAPES).toEqual(['C', 'A', 'G', 'E', 'D']);
        expect(chordGrip({ neck: guitar, root: 0, quality: 'maj', shape: 'C' }).map((g) => g.fret)).toEqual([3, 2, 0, 1, 0]); // open C
        expect(chordGrip({ neck: guitar, root: 7, quality: 'maj', shape: 'G' }).map((g) => g.fret)).toEqual([3, 2, 0, 0, 0, 3]); // open G
        expect(chordGrip({ neck: guitar, root: 0, quality: 'dim7', shape: 'G' })).toEqual([]);
        expect(shapesFor('dim7')).toEqual(['A', 'D']);
    });
});

describe('scale runs', () => {
    const A = 9, pent = SCALES.minorPentatonic.steps, major = SCALES.major.steps;
    it('box patterns go through the position in the asked order', () => {
        const up = scaleRun({ neck: guitar, tonic: A, steps: pent, pattern: 'up' }).targets.map((t) => t.midi);
        expect(up[0]).toBe(45);
        expect(scaleRun({ neck: guitar, tonic: A, steps: pent, pattern: 'down' }).targets.map((t) => t.midi)).toEqual([...up].reverse());
        expect(scaleRun({ neck: guitar, tonic: A, steps: pent, pattern: 'downup' }).targets.map((t) => t.midi)).toEqual([...[...up].reverse(), ...up.slice(1)]);
        const thirds = scaleRun({ neck: guitar, tonic: A, steps: pent, pattern: 'thirds' }).targets.map((t) => t.midi);
        expect(thirds.slice(0, 4)).toEqual([up[0], up[2], up[1], up[3]]);
        const threes = scaleRun({ neck: guitar, tonic: A, steps: pent, pattern: 'threes' }).targets.map((t) => t.midi);
        expect(threes.slice(0, 6)).toEqual([up[0], up[1], up[2], up[1], up[2], up[3]]);
    });

    it('the diagonal climbs the scale and the neck, one position every two strings', () => {
        const run = diagonalRun({ neck: guitar, tonic: A, steps: pent });
        expect(run.map((p) => p.fret)).toEqual([5, 8, 10, 7, 10, 7, 10, 12, 9, 12, 10, 13, 15, 12, 15]);
        for (let i = 1; i < run.length; i++) expect(run[i].midi).toBeGreaterThan(run[i - 1].midi);
        expect(run.every((p) => pent.map((s) => pc(A + s)).includes(pc(p.midi)))).toBe(true);
        const seven = diagonalRun({ neck: guitar, tonic: 0, steps: major, position: 0 });
        expect(seven.length).toBe(21);
        expect(Math.max(...seven.map((p) => p.fret))).toBeLessThanOrEqual(guitar.frets);
        expect(scaleRun({ neck: guitar, tonic: A, steps: pent, pattern: 'diagDown' }).targets.map((t) => t.midi)).toEqual(run.map((p) => p.midi).reverse());
    });
});

describe('navigation', () => {
    const C = 0, major = SCALES.major.steps;
    it('offers the next scale note up and down on the same string, the next string, or either', () => {
        const nav = startNav({ neck: guitar, tonic: C, steps: major, rule: 'either' });
        expect(nav.midi).toBe(48); // C3, 8th fret of the low E
        const { up, down } = navOptions(nav, guitar);
        expect(up.midi).toBe(50);
        expect(up.places).toEqual([{ string: 0, fret: 10 }, { string: 1, fret: 5 }]);
        expect(down.midi).toBe(47);
        expect(down.places).toEqual([{ string: 0, fret: 7 }]); // no lower string: the same one
        expect(navOptions({ ...nav, rule: 'same' }, guitar).up.places).toEqual([{ string: 0, fret: 10 }]);
        expect(navOptions({ ...nav, rule: 'next' }, guitar).up.places).toEqual([{ string: 1, fret: 5 }]);
    });

    it('follows every place the player could be, and counts a wrong note as a miss', () => {
        let nav = startNav({ neck: guitar, tonic: C, steps: major, rule: 'either' }), r;
        ({ nav, result: r } = navStep(nav, 50, guitar));
        expect(r).toBe('up');
        expect(nav.places).toHaveLength(2);
        expect(navOptions(nav, guitar).up.places).toEqual([{ string: 0, fret: 12 }, { string: 1, fret: 7 }, { string: 2, fret: 2 }]);
        ({ nav, result: r } = navStep(nav, 49, guitar));
        expect(r).toBe('miss');
        expect(nav.misses).toBe(1);
        ({ nav, result: r } = navStep(nav, 48, guitar));
        expect(r).toBe('down');
    });
});

describe('chords in a key', () => {
    const major = SCALES.major.steps;
    it('marks diatonic chords with their numerals', () => {
        expect(chordInKey(7, 'dom7', 0, major)).toBe(true);
        expect(chordInKey(7, 'maj7', 0, major)).toBe(false);
        expect(numeralIn(9, 'min', 0, major)).toBe('vi');
        expect(numeralIn(7, 'dom7', 0, major)).toBe('V7');
        expect(numeralIn(11, 'm7b5', 0, major)).toBe('viiø7');
        expect(numeralIn(10, 'maj', 0, major)).toBe(null);
    });
});

describe('progressions', () => {
    const pop = PROGRESSIONS.find((p) => p.id === 'pop');
    it('places each chord near the last, and names it in the key', () => {
        const chords = progressionChords({ neck: guitar, tonic: 0, progression: pop, shape: 'C' });
        expect(chords.map((c) => c.name)).toEqual(['C', 'G', 'Am', 'F']);
        expect(chords.map((c) => c.numeral)).toEqual(['I', 'V', 'vi', 'IV']);
        const mean = (c) => c.grip.reduce((a, g) => a + g.fret, 0) / c.grip.length;
        for (let i = 1; i < chords.length; i++) expect(Math.abs(mean(chords[i]) - mean(chords[i - 1]))).toBeLessThanOrEqual(5);
        chords.forEach((c) => expect(c.notes.map(pc).every((m) => CHORDS[c.quality].tones.map((t) => pc(c.root + t)).includes(m))).toBe(true));
    });

    it('fixed shape keeps one shape, and every progression has a grip for every chord in every key', () => {
        expect(new Set(progressionChords({ neck: guitar, tonic: 0, progression: pop, shape: 'E', follow: 'fixed' }).map((c) => c.shape))).toEqual(new Set(['E']));
        for (const p of PROGRESSIONS) for (let t = 0; t < 12; t++) {
            expect(progressionChords({ neck: guitar, tonic: t, progression: p }).every((c) => c.grip.length >= 3)).toBe(true);
            expect(progressionChords({ neck: bass, tonic: t, progression: p, instrument: 'bass' }).every((c) => c.grip.length >= 2)).toBe(true);
        }
    });

    it('practice orders: the whole sequence, one change, one chord', () => {
        expect(progressionOrder(4, 'sequence')).toEqual([0, 1, 2, 3]);
        expect(progressionOrder(4, 'change', 3)).toEqual([3, 0]);
        expect(progressionOrder(4, 'chord', 2)).toEqual([2]);
    });
});
