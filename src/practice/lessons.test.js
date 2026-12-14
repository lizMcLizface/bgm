import { describe, it, expect } from 'vitest';
import { fingering, lessonVoicing, lessonPages, introduced, lessonQueue, describeScale, degreeName, intervalsOf, thirdsOf } from './lessons';
import { drillItems, describeChord, shapeId } from './chords';
import { compareChord } from '../app/session/judge';

const C = drillItems({ tonic: 0, scaleId: 'Major-1', size: 3 });

describe('lessons', () => {
    it('teaches the intervals, the ideas, then the chord, and skips what was taught', () => {
        const pages = lessonPages([C[0]]);
        expect(pages.map((p) => p.id)).toEqual([
            'interval|4', 'interval|4', 'interval|3', 'interval|3', 'interval|7', 'interval|7', 'concept|triad', 'concept|scale',
            shapeId(C[0]), shapeId(C[0]), C[0].id, C[0].id,
        ]);
        expect(pages.map((p) => p.kind)).toEqual(['interval', 'play', 'interval', 'play', 'interval', 'play', 'concept', 'concept', 'meet', 'fingers', 'key', 'play']);
        // Dm next: its intervals are known (the same two thirds, the other way up), so just the chord
        const taught = Object.fromEntries(pages.map((p) => [p.id, 1]));
        expect(lessonPages([C[1]], taught).map((p) => p.kind)).toEqual(['meet', 'fingers', 'key', 'play']);
        // the same shape in another key: where it sits, and playing it
        const G = drillItems({ tonic: 7, scaleId: 'Major-1', size: 3 });
        const F = { ...G.find((i) => i.degree === 7) }; // F♯° in G: a new shape
        expect(lessonPages([G[3]], { ...taught, [shapeId(C[0])]: 1 }).map((p) => p.kind)).toEqual(['key', 'play']); // C as IV in G
        expect(lessonPages([F], taught).some((p) => p.kind === 'meet')).toBe(true);
    });
    it('writes a chord as its thirds and plays intervals from the key', () => {
        expect(thirdsOf(describeChord(C[0]))).toBe('M3 + m3');
        expect(intervalsOf(describeChord(C[6]))).toEqual([3]); // B°: two minor thirds, no perfect fifth
        const [explain, play] = lessonPages([C[0]]);
        expect(explain.cue.exact).toEqual([60, 64]); // C to E
        expect(play.title).toBe('A major third up from F');
        expect(compareChord(play.target, [65, 69]).match).toBe(true);
    });
    it('fingers close position: triads 1 3 5, first inversion 1 2 5; the left hand 5', () => {
        expect(fingering(3, 0)).toEqual([1, 3, 5]);
        expect(fingering(3, 1)).toEqual([1, 2, 5]);
        expect(fingering(4, 2)).toEqual([1, 2, 4, 5]);
        const item = drillItems({ tonic: 0, scaleId: 'Major-1', size: 3, inversions: 'named', leftHand: 'root' }).find((i) => i.degree === 1 && i.inv === 1);
        const v = lessonVoicing(item);
        expect(v.keys).toEqual([48, 64, 67, 72]);
        expect(v.fingers).toEqual({ 48: '5', 64: '1', 67: '2', 72: '5' });
    });
    it('the play page accepts the chord in any octave', () => {
        const play = lessonPages([C[1]]).at(-1);
        expect(play.kind).toBe('play');
        expect(compareChord(play.target, [50, 53, 57]).match).toBe(true);
    });
    it('only introduced chords are drilled; old progress counts as introduced', () => {
        expect(lessonQueue(C, {}, {})).toHaveLength(7);
        expect(introduced(C[0], { [C[0].id]: 1 }, {})).toBe(true);
        expect(introduced(C[0], {}, { [shapeId(C[0])]: { seen: 3 } })).toBe(false);
        expect(introduced(C[0], { _legacy: 1 }, { [shapeId(C[0])]: { seen: 3 } })).toBe(true);
    });
});

describe('the scale explorer', () => {
    it('names degrees against major, the steps, and a mode\'s parent', () => {
        const d = describeScale(2, 'Major-2'); // D Dorian
        expect(d.names).toEqual(['D', 'E', 'F', 'G', 'A', 'B', 'C']);
        expect(d.stepNames).toEqual(['W', 'H', 'W', 'W', 'W', 'H', 'W']);
        expect(d.altered).toEqual(['♭3', '♭7']);
        expect(d.parent.key).toBe('C Ionian');
        expect(d.degrees.map((x) => x.triad.symbol)).toEqual(['Dm', 'Em', 'F', 'G', 'Am', 'B°', 'C']);
        expect(describeScale(0, 'Major-1').parent).toBe(null);
        expect(degreeName(3, 6)).toBe('♯4');
    });
});
