import { describe, it, expect } from 'vitest';
import { compareChord, startChordAttempt, chordAttemptStep, judgeChordSlot } from './judge';
import { createNoteStream } from './noteStream';

const on = (midi) => ({ type: 'on', midi });
const off = (midi) => ({ type: 'off', midi });
const run = (target, events) => events.reduce(chordAttemptStep, startChordAttempt(target));

const D_MAJ7 = { mode: 'pcs', pcs: [2, 6, 9, 1] };
const D_MAJ7_KEYS = { mode: 'exact', midis: [62, 66, 69, 73] };

describe('compareChord', () => {
    it('matches pitch classes in any octave, inversion or doubling', () => {
        expect(compareChord(D_MAJ7, [62, 66, 69, 73]).match).toBe(true);
        expect(compareChord(D_MAJ7, [49, 54, 57, 62]).match).toBe(true); // third inversion, lower
        expect(compareChord(D_MAJ7, [50, 62, 66, 69, 73]).match).toBe(true); // doubled root
    });
    it('reports missing and extra pitch classes', () => {
        expect(compareChord(D_MAJ7, [62, 65, 69])).toEqual({ match: false, missing: [1, 6], extra: [5] });
    });
    it('exact mode wants exactly the keys', () => {
        expect(compareChord(D_MAJ7_KEYS, [62, 66, 69, 73]).match).toBe(true);
        expect(compareChord(D_MAJ7_KEYS, [50, 66, 69, 73])).toEqual({ match: false, missing: [62], extra: [50] });
    });
    it('an empty target never matches', () => {
        expect(compareChord({ mode: 'pcs', pcs: [] }, []).match).toBe(false);
    });
});

describe('chord attempts (wait mode)', () => {
    it('passes cleanly the moment the held keys match, even rolled', () => {
        const a = run(D_MAJ7, [on(62), on(66), on(69), on(73)]);
        expect(a.result).toMatchObject({ ok: true, clean: true });
    });
    it('a wrong key lifted while the rest stay down passes, but not cleanly', () => {
        const a = run(D_MAJ7, [on(62), on(65), on(69), on(73), on(66), off(65)]);
        expect(a.result).toMatchObject({ ok: true, clean: false, extra: [5] });
    });
    it('fails when all keys are up without a match, saying what was missing and extra', () => {
        const a = run(D_MAJ7, [on(62), on(65), on(69), off(62), off(65), off(69)]);
        expect(a.result).toMatchObject({ ok: false, missing: [1, 6], extra: [5] });
    });
    it('the right notes one at a time, never held together, do not pass', () => {
        const a = run(D_MAJ7, [on(62), off(62), on(66), off(66), on(69), off(69), on(73), off(73)]);
        expect(a.result.ok).toBe(false);
    });
    it('is over once judged', () => {
        const a = run(D_MAJ7, [on(62), on(66), on(69), on(73), on(40)]);
        expect(a.result.clean).toBe(true);
    });
    it('exact mode rejects another voicing', () => {
        const a = run(D_MAJ7_KEYS, [on(50), on(54), on(57), on(61), off(50), off(54), off(57), off(61)]);
        expect(a.result).toMatchObject({ ok: false, missing: [62, 66, 69, 73] });
    });
});

describe('timed chord slots', () => {
    const beatSec = 0.5, due = 10; // 120 bpm, the chord due at 10 s
    const at = (type, midi, time) => ({ type, midi, time });
    const C = { mode: 'pcs', pcs: [0, 4, 7] };
    it('a chord struck on the beat', () => {
        const r = judgeChordSlot(C, [at('on', 60, 10.01), at('on', 64, 10.02), at('on', 67, 10.03)], { due, beatSec });
        expect(r).toMatchObject({ ok: true, clean: true, timing: 'on', together: 'struck' });
        expect(r.offset).toBeCloseTo(0.02);
        expect(r.spread).toBeCloseTo(0.04);
    });
    it('early, late and way off, in beats', () => {
        expect(judgeChordSlot(C, [at('on', 60, 9.9), at('on', 64, 9.9), at('on', 67, 9.9)], { due, beatSec })).toMatchObject({ timing: 'early', clean: true });
        expect(judgeChordSlot(C, [at('on', 60, 10.2), at('on', 64, 10.2), at('on', 67, 10.2)], { due, beatSec })).toMatchObject({ timing: 'way late', ok: true, clean: false });
    });
    it('a rolled or groped chord is judged by its spread', () => {
        const rolled = judgeChordSlot(C, [at('on', 60, 10), at('on', 64, 10.04), at('on', 67, 10.09)], { due, beatSec });
        expect(rolled).toMatchObject({ together: 'rolled', clean: true });
        const groped = judgeChordSlot(C, [at('on', 60, 10), at('on', 64, 10.1), at('on', 67, 10.3)], { due, beatSec });
        expect(groped).toMatchObject({ together: 'loose', ok: true, clean: false });
    });
    it('a common tone held over from the last chord counts', () => {
        const r = judgeChordSlot({ mode: 'pcs', pcs: [9, 0, 4] }, [at('off', 67, 9.98), at('on', 69, 10)], { due, beatSec, carried: [60, 64, 67] });
        expect(r).toMatchObject({ ok: true, clean: true, timing: 'on' });
    });
    it('only held-over keys, nothing pressed: missed', () => {
        expect(judgeChordSlot(C, [], { due, beatSec, carried: [60, 64, 67] })).toMatchObject({ ok: false, timing: 'missed' });
    });
    it('wrong notes: not ok, with missing and extra', () => {
        const r = judgeChordSlot(C, [at('on', 60, 10), at('on', 63, 10), at('on', 67, 10)], { due, beatSec });
        expect(r).toMatchObject({ ok: false, missing: [4], extra: [3], timing: 'on' });
    });
});

describe('note stream', () => {
    it('emits on and off once per key across sources', () => {
        let t = 0;
        const s = createNoteStream({ now: () => ++t }), seen = [];
        s.subscribe((e) => seen.push(`${e.type}${e.midi}`));
        s.press(60, 0.5, 'midi'); s.press(60, 0.5, 'screen'); s.release(60, 'midi');
        expect(s.held()).toEqual([60]);
        s.release(60, 'screen'); s.release(60, 'screen');
        expect(seen).toEqual(['on60', 'off60']);
    });
    it('releaseAll lets go of everything', () => {
        const s = createNoteStream(), seen = [];
        s.subscribe((e) => seen.push(e.type));
        s.press(60); s.press(64); s.press(64);
        s.releaseAll();
        expect(s.held()).toEqual([]);
        expect(seen).toEqual(['on', 'on', 'off', 'off']);
    });
});

describe('inversions', () => {
    const first = { mode: 'inversion', pcs: [0, 4, 7], bass: 4 }; // C/E
    it('passes close position with the named note lowest, in any octave', () => {
        expect(compareChord(first, [64, 67, 72]).match).toBe(true);
        expect(compareChord(first, [52, 55, 60]).match).toBe(true);
    });
    it('names the wrong lowest note, a spread voicing, and doubling', () => {
        expect(compareChord(first, [60, 64, 67])).toMatchObject({ match: false, bass: 0, wide: false });
        expect(compareChord(first, [64, 72, 79])).toMatchObject({ match: false, bass: null, wide: true });
        expect(compareChord(first, [64, 67, 72, 76]).match).toBe(false); // doubled E: an octave wide
    });
    it('a failed attempt reports the lowest note of the fullest chord held', () => {
        let a = startChordAttempt(first);
        for (const m of [60, 64, 67]) a = chordAttemptStep(a, { type: 'on', midi: m });
        for (const m of [60, 64, 67]) a = chordAttemptStep(a, { type: 'off', midi: m });
        expect(a.result).toMatchObject({ ok: false, bass: 0, wide: false, missing: [], extra: [] });
    });
});

describe('two hands', () => {
    const overRoot = { mode: 'hands', left: 0, right: { mode: 'pcs', pcs: [0, 4, 7] } }; // left C, right any C major
    const slashOverRoot = { mode: 'hands', left: 0, right: { mode: 'inversion', pcs: [0, 4, 7], bass: 4 } }; // left C, right C/E
    it('takes the lowest key as the left hand and judges the rest as the right hand', () => {
        expect(compareChord(overRoot, [48, 60, 64, 67]).match).toBe(true);
        expect(compareChord(overRoot, [36, 64, 67, 72]).match).toBe(true);
        expect(compareChord(slashOverRoot, [48, 64, 67, 72]).match).toBe(true);
        expect(compareChord(slashOverRoot, [48, 60, 64, 67])).toMatchObject({ match: false, bass: 0 });
    });
    it('lets the left hand play its note in octaves', () => {
        expect(compareChord(slashOverRoot, [36, 48, 64, 67, 72]).match).toBe(true);
        expect(compareChord(overRoot, [36, 48, 64, 67, 72]).match).toBe(true);
    });
    it('names a wrong left-hand note, and a right hand played alone', () => {
        expect(compareChord(overRoot, [43, 60, 64, 67])).toMatchObject({ match: false, lowHand: 7 });
        expect(compareChord(overRoot, [60, 64, 67])).toMatchObject({ match: false, noLeft: true, lowHand: null, missing: [], extra: [] });
        expect(compareChord(overRoot, [64, 67, 72])).toMatchObject({ match: false, noLeft: true, lowHand: null });
        expect(compareChord(overRoot, [52, 64, 67, 71])).toMatchObject({ match: false, lowHand: 4, missing: [0], extra: [11] });
    });
    it('a failed attempt carries the left-hand findings', () => {
        const a = run(overRoot, [on(43), on(60), on(64), on(67), off(43), off(60), off(64), off(67)]);
        expect(a.result).toMatchObject({ ok: false, lowHand: 7 });
    });
});

describe('note stream sources', () => {
    it('a repeated press from one source needs one release; two sources need both', () => {
        const s = createNoteStream({ now: () => 0 }), seen = [];
        s.subscribe((e) => seen.push(`${e.type}@${e.time}`));
        s.press(60, 0.7, 'midi', 5); s.press(60, 0.7, 'midi', 6);
        s.release(60, 'midi', 9);
        expect(s.held()).toEqual([]);
        s.press(62, 0.7, 'midi'); s.press(62, 0.7, 'screen'); s.release(62, 'midi');
        expect(s.held()).toEqual([62]);
        s.release(62, 'screen');
        expect(seen).toEqual(['on@5', 'off@9', 'on@0', 'off@0']);
    });
});
