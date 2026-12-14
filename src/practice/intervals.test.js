import { describe, it, expect } from 'vitest';
import { intervalItems, startNotes, runLength, makeIntervalPrompt, startIntervalAttempt, intervalStep, describeMiss, intervalMarks, pickStart } from './intervals';
import { intervalPages } from './lessons';
import { keyboardNames } from './chords';

const names = keyboardNames(0, 'Major-1');
const run = (target, events) => events.reduce(intervalStep, startIntervalAttempt(target));
const on = (midi) => ({ type: 'on', midi }), off = (midi) => ({ type: 'off', midi });
const press = (...ms) => [...ms.map(on), ...ms.map(off)];

describe('interval items and prompts', () => {
    it('one skill per interval and direction', () => {
        expect(intervalItems({ intervals: [7, 4], dir: 'both', how: 'apart' }).map((i) => i.id)).toEqual(['iv|apart|up|4', 'iv|apart|up|7', 'iv|apart|down|4', 'iv|apart|down|7']);
        expect(startNotes(2, 'Major-1', 'key')).toEqual([2, 4, 6, 7, 9, 11, 1]);
        expect(startNotes(2, 'Major-1', 'all')).toHaveLength(12);
    });
    it('climbs a run, and counts the half steps on the keys', () => {
        const item = intervalItems({ intervals: [4], dir: 'up', how: 'run' })[0];
        expect(runLength(4)).toBe(4);
        const p = makeIntervalPrompt(item, 0, 0, names);
        expect(p.midis).toEqual([60, 64, 68, 72]);
        expect(p.cue.text).toBe('C → E → G♯ → C');
        const count = makeIntervalPrompt({ ...item, how: 'together' }, 1, 0, names);
        expect(count.cue.exact).toEqual([60]);
        expect(count.cue.fingers).toEqual({ 61: '1', 62: '2', 63: '3', 64: '4' });
        const down = makeIntervalPrompt({ ...item, dir: 'down', how: 'together' }, 3, 4, names);
        expect(down.cue.title).toBe('E ↓ M3');
        expect(down.midis).toEqual([76, 72]);
    });
});

describe('the interval judge', () => {
    const together = (dir, tier = 3, from = 4) => makeIntervalPrompt({ n: 4, dir, how: 'together' }, tier, from, names).target;
    it('together: the start note at the right end, any octave above the lit-keys tier', () => {
        expect(run(together('up'), [on(52), on(56)]).result).toMatchObject({ ok: true, clean: true });
        expect(run(together('down'), [on(64), on(60)]).result).toMatchObject({ ok: true });
        expect(run(together('up'), press(64, 67)).result).toMatchObject({ ok: false, size: 3 });
        expect(run(together('up'), press(60, 64)).result).toMatchObject({ ok: false, wrongStart: 0 });
        expect(run(together('up', 0), [on(52), on(56)]).result).toBeNull(); // lit keys: those keys only
        expect(run(together('up', 0), [on(64), on(68)]).result).toMatchObject({ ok: true });
    });
    it('one after the other and runs: each note from the last', () => {
        const t = makeIntervalPrompt({ n: 3, dir: 'up', how: 'run' }, 3, 0, names).target;
        expect(t.count).toBe(5);
        expect(run(t, press(48, 51, 54, 57, 60)).result).toMatchObject({ ok: true });
        const miss = run(t, press(48, 51, 55)).result;
        expect(miss).toMatchObject({ ok: false, at: 2, want: 54, size: 4 });
        expect(describeMiss(miss, t, names)).toMatch(/major third.*minor third is 3, counted from the note before/);
        const wrongWay = run(makeIntervalPrompt({ n: 7, dir: 'down', how: 'apart' }, 3, 7, names).target, press(67, 74)).result;
        expect(describeMiss(wrongWay, { n: 7, dir: 'down', how: 'apart' }, names)).toBe('that went up: this one goes down');
    });
    it('marks where the right note was', () => {
        const p = makeIntervalPrompt({ n: 4, dir: 'up', how: 'together' }, 3, 0, names);
        expect(intervalMarks(p, run(p.target, press(60, 63)).result)).toEqual({ 60: 'right', 63: 'wrong', 64: 'missing' });
    });
    it('picks a different start note when it can', () => {
        expect(pickStart([0, 2], 0, () => 0)).toBe(2);
        expect(pickStart([5], 5)).toBe(5);
    });
    it('every interval has a lesson; the octave needs the lit keys', () => {
        for (let n = 1; n <= 12; n++) expect(intervalPages(n, { tonic: 0, scaleId: 'Major-1' })).toHaveLength(2);
        expect(intervalPages(12, { tonic: 0, scaleId: 'Major-1' })[1].target.mode).toBe('exact');
        expect(intervalPages(6, { tonic: 0, scaleId: 'Major-1' })[0].lines.join(' ')).toMatch(/F–B/);
    });
});

describe('interval spelling', () => {
    it('spells by letter: a minor third up from G is B♭', () => {
        const p = makeIntervalPrompt({ n: 3, dir: 'up', how: 'together' }, 0, 7, names);
        expect(p.notes).toEqual(['G', 'B♭']);
        expect(makeIntervalPrompt({ n: 3, dir: 'up', how: 'run' }, 0, 4, names).notes).toEqual(['E', 'G', 'B♭', 'D♭', 'E']);
        expect(makeIntervalPrompt({ n: 4, dir: 'down', how: 'together' }, 0, 0, names).notes).toEqual(['C', 'A♭']);
    });
});
