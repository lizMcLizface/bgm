import { describe, it, expect } from 'vitest';
import { NECKS, SCALES, scalePosition, chordGrip, upAndDown } from './positions';
import { startRun, judgeNote, judgeChord, currentTarget } from './exercise';

const frets = (notes) => notes.map((n) => `${n.string}:${n.fret}`).join(' ');

describe('scalePosition', () => {
    it('A minor pentatonic box 1 is the classic box at the 5th fret', () => {
        const box = scalePosition({ neck: NECKS.guitar, tonic: 9, steps: SCALES.minorPentatonic.steps });
        expect(frets(box)).toBe('0:5 0:8 1:5 1:7 2:5 2:7 3:5 3:7 4:5 4:8 5:5 5:8');
    });

    it('G major 3 notes per string from the tonic', () => {
        const pos = scalePosition({ neck: NECKS.guitar, tonic: 7, steps: SCALES.major.steps });
        expect(pos).toHaveLength(18);
        expect(frets(pos.slice(0, 6))).toBe('0:3 0:5 0:7 1:3 1:5 1:7');
        // ascending pitches, all in the scale
        pos.forEach((n, i) => { if (i) expect(n.midi).toBeGreaterThan(pos[i - 1].midi); expect(SCALES.major.steps).toContain(((n.midi - 7) % 12 + 12) % 12); });
    });

    it('every position of every scale fits on the neck, for guitar and bass', () => {
        for (const neck of [NECKS.guitar, NECKS.bass]) for (const scale of Object.values(SCALES)) for (let tonic = 0; tonic < 12; tonic++) {
            for (let position = 0; position < scale.steps.length; position++) {
                const notes = scalePosition({ neck, tonic, steps: scale.steps, position });
                notes.forEach((n) => { expect(n.fret).toBeGreaterThanOrEqual(0); expect(n.fret).toBeLessThanOrEqual(neck.frets); expect(n.midi).toBe(neck.strings[n.string] + n.fret); });
            }
        }
    });

    it('up and down repeats the top note once', () => {
        expect(upAndDown([1, 2, 3])).toEqual([1, 2, 3, 2, 1]);
    });
});

describe('chordGrip', () => {
    it('E-shape G major is the 3rd-fret barre', () => {
        expect(frets(chordGrip({ neck: NECKS.guitar, root: 7, quality: 'maj', shape: 'E' }))).toBe('0:3 1:5 2:5 3:4 4:3 5:3');
    });
    it('A-shape C minor at the 3rd fret', () => {
        expect(frets(chordGrip({ neck: NECKS.guitar, root: 0, quality: 'min', shape: 'A' }))).toBe('1:3 2:5 3:5 4:4 5:3');
    });
    it('open A-shape A major', () => {
        expect(frets(chordGrip({ neck: NECKS.guitar, root: 9, quality: 'maj', shape: 'A' }))).toBe('1:0 2:2 3:2 4:2 5:0');
    });
    it('bass G arpeggio from the low string', () => {
        const g = chordGrip({ neck: NECKS.bass, root: 7, quality: 'maj', shape: 'E' });
        expect(g.map((n) => n.interval)).toEqual([0, 4, 7, 0]);
        expect(frets(g)).toBe('0:3 1:2 1:5 2:5');
    });
});

describe('exercise run', () => {
    it('advances on the right note and counts misses', () => {
        let run = startRun([{ midi: 45 }, { midi: 48 }]);
        ({ run } = judgeNote(run, { midi: 47, t: 1 }));
        expect(run.misses).toBe(1);
        ({ run } = judgeNote(run, { midi: 45, t: 2 }));
        expect(currentTarget(run).midi).toBe(48);
        ({ run } = judgeNote(run, { midi: 48, t: 3 }));
        expect(run.index).toBe(0);
        expect(run.laps).toBe(1);
        expect(run.hits).toBe(2);
    });
    it('octave-free accepts the pitch class', () => {
        const { result } = judgeNote(startRun([{ midi: 45 }], { octaveFree: true }), { midi: 57, t: 0 });
        expect(result).toBe('hit');
    });
    it('chord passes only when every note is present', () => {
        const run = startRun([{ name: 'E', notes: [40, 47, 52] }]);
        expect(judgeChord(run, { presence: [0.9, 0.5, 0.4], match: 0.9, outside: 0.1 }, 0).result).toBe('hit');
        expect(judgeChord(run, { presence: [0.9, 0.02, 0.4], match: 0.9, outside: 0.1 }, 0).result).toBe('miss');
    });
});
