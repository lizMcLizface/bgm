import { describe, it, expect } from 'vitest';
import { intervalItems, startNotes, runLength, makeIntervalPrompt, startIntervalAttempt, intervalStep, describeMiss, intervalMarks, pickStart, planStart, keyPcs, WALKS } from './intervals';
import { intervalPages } from './lessons';
import { keyboardNames } from './chords';

const names = keyboardNames(0, 'Major-1');
describe('on a string', () => {
    const [item] = intervalItems({ intervals: [3], dir: 'up', how: 'run', instrument: 'guitar' });
    const target = makeIntervalPrompt(item, 0, 9, ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'], { start: 45, count: 4 }).target;
    const go = (events) => events.reduce(intervalStep, startIntervalAttempt(target, { forgiving: true }));
    const on = (midi) => ({ type: 'on', midi });
    it('takes a misread note back and leaves the run clean', () => {
        const a = go([on(46), { type: 'cancel', midi: 46 }, on(45), { type: 'off', midi: 45 }, on(48), on(51), on(54)]);
        expect(a.result).toMatchObject({ ok: true, clean: true, played: [45, 48, 51, 54] });
    });
    it('waits at the same note after a wrong one, and ignores the last string sounding again', () => {
        const a = go([on(45), on(45), on(46)]);
        expect([a.pressed, a.slips.length, a.result]).toEqual([[45], 1, null]);
        expect(a.slips[0]).toMatchObject({ at: 1, want: 48 });
        expect([on(48), on(51), on(45)].reduce(intervalStep, a).pressed).toEqual([45]); // from the top
        expect([on(48), on(51), on(54)].reduce(intervalStep, a).result).toMatchObject({ ok: true, clean: false, slips: 1 });
    });
});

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
        expect(p.cue.title).toBe('C4 ↑ M3 run');
        expect(p.cue.text).toBe('major thirds up from C4, 4 notes: C4 → E4 → G♯4 → C5');
        const count = makeIntervalPrompt({ ...item, how: 'together' }, 1, 0, names);
        expect(count.cue.exact).toEqual([60]);
        expect(count.cue.counts).toEqual({ 61: '+1', 62: '+2', 63: '+3', 64: '+4' });
        expect(count.cue.fingers).toEqual({});
        const down = makeIntervalPrompt({ ...item, dir: 'down', how: 'together' }, 3, 4, names);
        // the same way of writing it at every level, the octave named, and any octave accepted from here on
        expect(down.cue.title).toBe('E5 ↓ M3');
        expect(down.cue.text).toBe('major third down from E5 · any E will do');
        expect(count.cue.title).toBe('C4 ↑ M3');
        expect(count.cue.text).toBe('major third up from C4: count 4 half steps up from the lit key');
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

describe('where intervals start (stay in the key, carry on)', () => {
    const C = keyPcs(0, 'Major-1'), all = [0, 2, 4, 5, 7, 9, 11];
    const notes = (item, p) => Array.from({ length: p.count }, (_, i) => p.start + (item.dir === 'up' ? 1 : -1) * item.n * i);
    it('keeps every note in the key', () => {
        const third = { n: 3, dir: 'up', how: 'together' };
        for (let k = 0; k < 40; k++) {
            const p = planStart(third, { allowed: all, key: C, random: () => k / 40 });
            expect(notes(third, p).every((m) => C.has(m % 12))).toBe(true);
        }
        // F up a minor third is G♯: never asked in C major
        expect(planStart(third, { allowed: [5], key: C }).start % 12).not.toBe(5);
    });
    it('a run of one fixed size stops before it leaves the key (all twelve notes allowed, no key signature)', () => {
        const run = { n: 4, dir: 'up', how: 'run' };
        const p = planStart(run, { allowed: [0], key: new Set([0, 4, 7, 11]), random: () => 0 });
        expect(notes(run, p).every((m) => [0, 4, 7, 11].includes(m % 12))).toBe(true);
        expect(p.count).toBe(2); // C E G♯ would leave
    });
    it('carries on from the last note, and turns round at the edge', () => {
        const fifth = { n: 7, dir: 'up', how: 'apart' };
        expect(planStart(fifth, { allowed: all, key: C, prevEnd: 62, random: () => 0 }).start).toBe(62);
        // B up a fifth is F♯: the nearest key note that works instead
        expect(Math.abs(planStart(fifth, { allowed: all, key: C, prevEnd: 71, random: () => 0 }).start - 71)).toBeLessThanOrEqual(2);
        // past the top of the walk: on from the same note, an octave down (F5 -> F4), not somewhere new
        expect(planStart(fifth, { allowed: all, key: C, prevEnd: 77, random: () => 0 }).start).toBe(65);
        // a chain of fifths up stays within G3..A5 and every start is where the last ended or that note an octave down
        let end = 60;
        for (let k = 0; k < 20; k++) {
            const p = planStart(fifth, { allowed: all, key: C, prevEnd: end, random: () => 0 });
            expect([0, 12, 24].some((o) => Math.abs(p.start - (end - o)) <= 2)).toBe(true);
            end = p.start + 7;
            expect(end).toBeLessThanOrEqual(81);
        }
    });
});

describe('runs in the key', () => {
    const C = keyPcs(0, 'Major-1'), all = [0, 2, 4, 5, 7, 9, 11];
    it('climb by the key\'s own thirds and are judged step by step', () => {
        const item = { n: 3, dir: 'up', how: 'run' };
        const place = planStart(item, { allowed: [2], key: C, random: () => 0 });
        expect(place.midis).toEqual([62, 65, 69, 72, 76]); // D F A C E
        const p = makeIntervalPrompt(item, 2, 2, names, place);
        expect(p.cue.title).toBe('D4 ↑ thirds in the key');
        let a = startIntervalAttempt(p.target);
        for (const m of [62, 65, 69, 72]) a = intervalStep(a, { type: 'on', midi: m });
        expect(a.result).toBe(null);
        a = intervalStep(a, { type: 'on', midi: 75 }); // E♭: a minor third, but not in the key
        expect(a.result.ok).toBe(false);
        expect(describeMiss(a.result, p.target, names)).toMatch(/next third in the key is E/);
        expect(all.length).toBe(7);
    });
});

describe('close to home', () => {
    it('a chain of thirds up stays between C4 and D5', () => {
        const C = keyPcs(0, 'Major-1'), all = [0, 2, 4, 5, 7, 9, 11], third = { n: 4, dir: 'up', how: 'together' };
        let end = null;
        for (let k = 0; k < 30; k++) {
            const p = planStart(third, { allowed: all, key: C, prevEnd: end, random: () => 0.5, range: WALKS.home.range });
            expect(p.start).toBeGreaterThanOrEqual(60);
            expect(p.start + 4).toBeLessThanOrEqual(74);
            end = p.start + 4;
        }
    });
});

describe('feeling for the second key', () => {
    it('one right key pressed and let go is not a miss; a wrong one is', () => {
        const t = makeIntervalPrompt({ n: 3, dir: 'up', how: 'together' }, 1, 11, names, { start: 71 }).target;
        let a = startIntervalAttempt(t);
        a = intervalStep(a, { type: 'on', midi: 71 });
        a = intervalStep(a, { type: 'off', midi: 71 });
        expect(a.result).toBe(null);
        a = intervalStep(a, { type: 'on', midi: 71 });
        a = intervalStep(a, { type: 'on', midi: 74 });
        expect(a.result.ok).toBe(true);
        expect(a.result.clean).toBe(true);
        let b = intervalStep(startIntervalAttempt(t), { type: 'on', midi: 72 });
        b = intervalStep(b, { type: 'off', midi: 72 });
        expect(b.result.ok).toBe(false);
    });
});
