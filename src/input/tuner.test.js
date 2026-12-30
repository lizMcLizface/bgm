import { describe, it, expect } from 'vitest';
import { readTuning, tuningWords } from './tuner';

const STRINGS = [40, 45, 50, 55, 59, 64];
const trace = (midi, { from = 0, seconds = 0.5, db = -20, clarity = 0.95 } = {}) => Array.from({ length: Math.round(seconds * 90) }, (_, i) => ({ t: from + i / 90, midi, clarity, db, gate: -54 }));

describe('the tuner', () => {
    it('reads the nearest note, or the nearest open string however far off', () => {
        expect(readTuning(trace(46.9), { clarity: 0.8 })).toMatchObject({ midi: 47, string: null, stale: false });
        const r = readTuning(trace(43.6), { clarity: 0.8, strings: STRINGS });
        expect([r.midi, r.string, Math.round(r.cents)]).toEqual([45, 1, -140]);
        expect(tuningWords(r)).toBe('1.4 semitones low: tighten');
        expect(tuningWords({ cents: 12 })).toBe('12 cents high: loosen');
        expect(tuningWords({ cents: -4 })).toBe('In tune');
    });
    it('is not moved by a stray frame, nor by anything unclear or under the gate', () => {
        const t = trace(45.02); t[t.length - 3].midi = 57;
        expect(Math.round(readTuning(t, { clarity: 0.8 }).cents)).toBe(2);
        expect(readTuning(trace(45, { clarity: 0.4 }), { clarity: 0.8 })).toBeNull();
        expect(readTuning(trace(45, { db: -70 }), { clarity: 0.8 })).toBeNull();
        expect(readTuning([], { clarity: 0.8 })).toBeNull();
    });
    it('keeps the last reading a moment after the string goes quiet', () => {
        const quiet = (s) => [...trace(45.1), ...trace(null, { from: 0.5, seconds: s, db: -80 })];
        expect(readTuning(quiet(1), { clarity: 0.8 })).toMatchObject({ midi: 45, stale: true });
        expect(readTuning(quiet(3), { clarity: 0.8 })).toBeNull();
    });
});
