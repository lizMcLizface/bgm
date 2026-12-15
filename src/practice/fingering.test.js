import { describe, it, expect } from 'vitest';
import { fingerRun, fingerTurn, fingerSteps, crossings } from './fingering';

const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];
const up = (tonic, octaves = 1) => { const out = []; for (let o = 0; o < octaves; o++) out.push(...MAJOR.slice(0, 7).map((s) => 60 + tonic + 12 * o + s)); out.push(60 + tonic + 12 * octaves); return out; };
const upDown = (tonic, octaves = 1) => { const u = up(tonic, octaves); return [...u, ...u.slice(0, -1).reverse()]; };

// the standard one-octave major-scale fingerings, going up (ABRSM and most method books)
export const STANDARD = {
    right: { C: '12312345', G: '12312345', D: '12312345', A: '12312345', E: '12312345', B: '12312345', F: '12341234',
        'B♭': '41231234', 'E♭': '31234123', 'A♭': '34123123', 'D♭': '23123412', 'G♭': '23412312' },
    left: { C: '54321321', G: '54321321', D: '54321321', A: '54321321', E: '54321321', B: '43214321', F: '54321321',
        'B♭': '32143213', 'E♭': '32143213', 'A♭': '32143213', 'D♭': '32143213', 'G♭': '43213214' },
};
const TONIC = { C: 0, 'D♭': 1, D: 2, 'E♭': 3, E: 4, F: 5, 'G♭': 6, G: 7, 'A♭': 8, A: 9, 'B♭': 10, B: 11 };

describe('worked-out fingering', () => {
    for (const hand of ['right', 'left']) {
        it(`matches the standard major scales, ${hand} hand, up and down`, () => {
            const got = {}, want = {};
            for (const [key, f] of Object.entries(STANDARD[hand])) {
                const fingers = fingerTurn(upDown(TONIC[key]), 1, hand).join('');
                got[key] = fingers.slice(0, 8);
                want[key] = f;
                // coming down uses the same fingers on the same keys
                expect(fingers.slice(7)).toBe([...fingers.slice(0, 8)].reverse().join(''));
            }
            expect(got).toEqual(want);
        });
    }
    it('repeats the octave pattern over two octaves, with 5 only at the top', () => {
        expect(fingerTurn(upDown(0, 2), 2, 'right').join('').slice(0, 15)).toBe('123123412312345');
        expect(fingerTurn(upDown(0, 2), 2, 'left').join('').slice(0, 15)).toBe('543213214321321');
        // F major: the thumb on F in the middle, 4 on the top F
        expect(fingerTurn(upDown(5, 2), 2, 'right').join('').slice(0, 15)).toBe('123412312341234');
    });
    it('fingers an arpeggio and a pattern that is not a plain scale', () => {
        const arp = [60, 64, 67, 72, 76, 79, 84], run = [...arp, ...arp.slice(0, -1).reverse()];
        expect(fingerTurn(run, 2, 'right').join('').slice(0, 7)).toBe('1231235');
        // C major in thirds: worked out note by note, no finger twice in a row on different keys
        const thirds = [60, 64, 62, 65, 64, 67, 65, 69, 67, 71, 69, 72];
        const f = fingerRun(thirds, 'right');
        f.forEach((g, i) => { if (i) expect(g === f[i - 1] && thirds[i] !== thirds[i - 1]).toBe(false); });
        // contrary motion: each hand its own run
        const steps = [[60, 60 + 12], [59, 74], [57, 76]];
        expect(Object.keys(fingerSteps(steps, 'contrary'))).toEqual(['left', 'right']);
    });
    it('finds where the thumb passes under', () => {
        const m = up(0), f = fingerTurn([...m, ...m.slice(0, -1).reverse()], 1, 'right').slice(0, 8);
        expect(crossings(f, m, 'right')).toEqual([3]);
    });
});
