import { describe, it, expect } from 'vitest';
import { closest, describeMove, handKeys, keyRound, playedChord, addRound, smoothness, SMOOTH } from './voiceLeading';
import { FIFTHS, PROGRESSIONS, describeChord, drillItems, homeVoicing, itemKeys, movement, progressionItem } from './chords';

const chord = (degree, size = 3, tonic = 0) => describeChord({ tonic, scaleId: 'Major-1', degree, size });
/** Plays a progression through, choosing each voicing with `voice(item, last keys)`. */
const play = (id, size, voice, { tonic = 0, rounds = 1, edit = (r) => r } = {}) => {
    const items = drillItems({ tonic, scaleId: 'Major-1', size }), out = [];
    let state = null, prev = null;
    for (let pos = 0; pos < rounds * PROGRESSIONS[id].degrees.length; pos++) {
        const item = progressionItem(items, id, pos, prev);
        prev = itemKeys(item).right;
        state = playedChord(state, { item, id, ...edit({ ok: true, clean: true, keys: voice(item, state?.keys) }, pos) });
        out.push(state);
    }
    return out;
};

describe('voice leading', () => {
    it('counts the half steps each note moves', () => {
        expect(movement([60, 64, 67], [60, 65, 69])).toBe(3); // C to F/C
        expect(movement([60, 64, 67], [65, 69, 72])).toBe(15);
        expect(movement([60, 64, 67], [60, 64, 67])).toBe(0);
        expect(movement([60, 64, 67], [59, 62, 65, 67])).toBe(1 + 2 + 1 + 0);
    });
    it('knows the closest voicing of the next chord', () => {
        expect(closest(chord(4), [60, 64, 67])).toEqual({ keys: [60, 65, 69], least: 3 });
        expect(closest(chord(5, 4), [62, 65, 69, 72]).least).toBe(3); // Dm7 to G7: two notes stay, two move
    });
    it('following the lit keys is never called rough, in any progression, key or size', () => {
        for (const id of Object.keys(PROGRESSIONS)) for (const size of [3, 4]) for (const tonic of FIFTHS) {
            const round = play(id, size, (item) => itemKeys(item).right, { tonic }).at(-1).round;
            expect(round.smooth).toBeGreaterThanOrEqual(SMOOTH);
        }
    });
    it('root position all the way is rough', () => {
        const { round } = play('ii-V-I', 4, (item) => homeVoicing(describeChord(item))).at(-1);
        expect(round.smooth).toBeLessThan(0.5);
        expect(round.moved).toBeGreaterThan(round.least);
    });
    it('a round counts only when played through; a wrong chord or a skip breaks it', () => {
        const lit = (item) => itemKeys(item).right;
        expect(play('ii-V-I', 3, lit, { rounds: 2 }).map((s) => !!s.round)).toEqual([false, false, true, false, false, true]);
        expect(play('ii-V-I', 3, lit, { rounds: 2, edit: (r, pos) => ({ ...r, ok: pos !== 1 }) }).map((s) => !!s?.round)).toEqual([false, false, false, false, false, true]);
        const items = drillItems({ tonic: 0, scaleId: 'Major-1', size: 3 }), at = (pos) => ({ item: progressionItem(items, 'ii-V-I', pos), id: 'ii-V-I', ok: true, clean: true, keys: [60, 64, 67] });
        expect(playedChord(playedChord(null, at(0)), at(2))).toMatchObject({ last: null, round: null });
    });
    it('is clean only when every chord was', () => {
        const lit = (item) => itemKeys(item).right;
        expect(play('ii-V-I', 3, lit).at(-1).round.clean).toBe(true);
        expect(play('ii-V-I', 3, lit, { edit: (r, pos) => ({ ...r, clean: pos !== 1 }) }).at(-1).round.clean).toBe(false);
    });
    it('keeps the best and the last round of a key', () => {
        const a = addRound(undefined, { smooth: 0.9, clean: true }, 1), b = addRound(a, { smooth: 0.5, clean: false }, 2);
        expect(b).toMatchObject({ seen: 2, clean: 1, best: 0.9, latest: 0.5, last: 2 });
        expect(smoothness(0, 0)).toBe(1);
    });
    it('leaves the left hand\'s key out', () => {
        expect(handKeys([67, 48, 60, 64], 0)).toEqual([60, 64, 67]);
        expect(handKeys([67, 60, 64], null)).toEqual([60, 64, 67]);
    });
    it('goes round all twelve keys in each order, and says a move in words', () => {
        for (const o of ['fifths', 'fourths', 'half']) expect(new Set(keyRound(FIFTHS, o)).size).toBe(12);
        expect(keyRound(FIFTHS, 'fifths')).toEqual(FIFTHS);
        expect(keyRound([5], 'half')).toEqual([5]);
        const names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
        expect(describeMove({ moved: 15, least: 3, keys: [60, 65, 69] }, names)).toBe('moved 15 half steps; C F A from the bottom takes 3');
    });
});
