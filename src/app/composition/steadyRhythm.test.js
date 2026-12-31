import { looseness, keepPulse } from './steadyRhythm';
import { developTheme } from './themeDevelopment';
import { grammarMotif } from './rhythmGrammar';
import { METERS } from '../meter';

const meter = METERS['4/4'], at = (...beats) => beats.map((beat, i) => ({ beat, length: (beats[i + 1] ?? 4) - beat, degree: i }));

describe('looseness', () => {
    it('lets a syncopation resolve on the beat, and counts what does not', () => {
        expect(looseness(at(0, 1.5, 3), meter)).toBe(0);
        expect(looseness(at(0, 1.5, 2.5, 3), meter)).toBe(1); // two off the beat in a row
        expect(looseness(at(.5, 1.5, 2.5, 3.5), meter)).toBe(4);
        expect(looseness([], meter)).toBe(0);
    });

    it('takes back a variation that costs the bar its pulse, and keeps one that does not', () => {
        const tune = at(0, 2, 3), pushed = at(0, 1.5, 3), adrift = at(.5, 2.5, 3.5);
        expect(keepPulse(tune, pushed, meter)).toBe(pushed);
        expect(keepPulse(tune, adrift, meter)).toBe(tune);
    });
});

describe('a written song varied', () => {
    const steady = true;
    it('comes in a beat late instead of falling between the beats', () => {
        expect(developTheme(at(0, 2, 3), { operation: 'displace', meter, steady }).map((n) => n.beat)).toEqual([1, 3]);
        for (const m of Object.values(METERS)) {
            const beats = developTheme([{ beat: 0, length: m.unitsPerBeat, degree: 0 }], { operation: 'displace', meter: m, steady });
            expect(beats.map((n) => n.beat)).toEqual([m.unitsPerBeat]);
        }
    });

    it('is not squeezed into half the bar, and only a note of a beat or more is divided', () => {
        const tune = at(0, .5, 1, 2);
        expect(developTheme(tune, { operation: 'diminish', meter, density: 1, steady })).toEqual(tune);
        expect(developTheme(tune, { operation: 'ornament', meter, density: 1, steady }).map((n) => n.beat)).toEqual([0, .5, 1, 1.5, 2]);
    });

    it('ends a phrase on a note of a beat at least', () => {
        const plan = { operations: ['short'] };
        expect(grammarMotif(at(0, 2), { plan, offset: 0, meter, steady }).at(-1).length).toBe(1);
        expect(grammarMotif(at(0, 2), { plan, offset: 0, meter }).at(-1).length).toBe(.4);
    });
});
