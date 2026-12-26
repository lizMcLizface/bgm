import { describe, it, expect } from 'vitest';
import { scaleItems, makeScalePrompt, scaleSteps, startScaleAttempt, scaleStep, scaleSong, cueAt, describePass, fingeringLine, DEFAULT_SC, PATTERNS, tiersFor } from './scales';
import { DEFAULT_FRET, PATHS, pentatonicOf, positionCount, pathNotes, fretRun } from './frets';
import { rise, fall, inDirection, DIRECTIONS } from './motions';
import { NECKS } from '../input/positions';
import { createNoteStream } from '../app/session/noteStream';
import { feedStream } from './useInstrumentInput';
import { createInputClock } from '../input/clock';
import { quietBeat } from './useTimedLine';

const items = (patch = {}, fret = {}, at = { tonics: [9], scaleId: 'Major-6' }) => scaleItems({ ...DEFAULT_SC, instrument: 'guitar', ...patch, fret: { ...DEFAULT_FRET, ...fret } }, at);
const C = { tonic: 0, scaleId: 'Major-1', octaves: 1, hands: 'right' };

describe('motions', () => {
    it('goes each way through a sequence, the turning note once', () => {
        const n = [1, 2, 3, 4];
        expect(inDirection(rise(n), fall(n), 'updown')).toEqual([1, 2, 3, 4, 3, 2, 1]);
        expect(inDirection(rise(n), fall(n), 'downup')).toEqual([4, 3, 2, 1, 2, 3, 4]);
        expect(inDirection(rise(n), fall(n), 'down')).toEqual([4, 3, 2, 1]);
        expect(rise(n, 'thirds')).toEqual([1, 3, 2, 4]);
        expect(fall(n, 'groups3')).toEqual([4, 3, 2, 3, 2, 1]);
    });
    it('gives the piano its directions, with fingers for every note, and leaves the old ids alone', () => {
        expect(scaleSteps({ ...C, pattern: 'scale', dir: 'down' }).flat()).toEqual([72, 71, 69, 67, 65, 64, 62, 60]);
        const at = { tonics: [0], scaleId: 'Major-1' };
        expect(scaleItems({ ...DEFAULT_SC }, at)[0].id).toBe('sc|Major-1|0|scale|1|right');
        for (const dir of Object.keys(DIRECTIONS)) for (const hands of ['right', 'left', 'both', 'contrary']) for (const pattern of Object.keys(PATTERNS)) {
            const [item] = scaleItems({ ...DEFAULT_SC, dir, hands, patterns: [pattern] }, at), p = makeScalePrompt(item, 0);
            for (const f of Object.values(p.fingering)) expect([f.length, f.every((x) => x >= 1 && x <= 5)]).toEqual([p.steps.length, true]);
        }
        // the plain scale's fingers, read from the top
        const down = makeScalePrompt(scaleItems({ ...DEFAULT_SC, dir: 'down' }, at)[0], 0);
        expect(fingeringLine(down)[0].fingers.map((x) => x.f).join(' ')).toBe('5 4 3 2 1 3 2 1');
    });
});

describe('guitar and bass runs', () => {
    it('makes one item per position, with its own id', () => {
        const list = items({}, { position: 'all', notes: 'penta' });
        expect(list).toHaveLength(5);
        expect(new Set(list.map((i) => i.id)).size).toBe(5);
        expect(positionCount('Major-6', 'full')).toBe(7);
        expect(pentatonicOf('Major-1')).toEqual([0, 2, 4, 7, 9]);
        expect(pentatonicOf('Major-7')).toBe(null); // no fifth
    });
    it('plays the A minor pentatonic box at the fifth fret', () => {
        const run = fretRun(items({ dir: 'up' }, { notes: 'penta' })[0]);
        expect(run.map((n) => `${n.string}:${n.fret}`).join(' ')).toBe('0:5 0:8 1:5 1:7 2:5 2:7 3:5 3:7 4:5 4:8 5:5 5:8');
    });
    it('keeps every run on the neck, on both instruments, in every key', () => {
        const tonics = [...Array(12).keys()];
        for (const instrument of ['guitar', 'bass']) for (const path of Object.keys(PATHS)) for (const notes of ['full', 'penta']) for (const octave of [0, 1]) {
            const neck = NECKS[instrument];
            for (const item of items({ instrument, patterns: Object.keys(PATTERNS) }, { path, notes, octave, position: 'all', string: 'all' }, { tonics, scaleId: 'Major-1' })) {
                const run = fretRun(item);
                const ok = run.length >= 3 && run.every((n, i) => n.fret >= 0 && n.fret <= neck.frets && neck.strings[n.string] + n.fret === n.midi && (!i || n !== run[i - 1]));
                expect([item.id, ok]).toEqual([item.id, true]);
            }
        }
    });
    it('shifts up into the next position', () => {
        for (const item of items({}, { path: 'shift', position: 'all' }, { tonics: [...Array(12).keys()], scaleId: 'Major-1' })) {
            const [a, b] = pathNotes(item);
            expect([item.id, b[0].midi > a[0].midi && b[0].midi - a[0].midi <= 3]).toEqual([item.id, true]);
        }
    });
    it('is judged by pitch, shown by place, and written an octave up with a tab', () => {
        const p = makeScalePrompt(items({}, { notes: 'penta' })[0], 0);
        let a = startScaleAttempt(p.target);
        for (const [m] of p.steps) a = scaleStep(a, { type: 'on', midi: m, time: 0 });
        expect(a.result).toMatchObject({ ok: true, clean: true });
        const cue = cueAt(p, 1).fret;
        expect(cue.target).toMatchObject({ string: 0, fret: 8 });
        expect(cue.window).toEqual([5, 8]);
        expect(cueAt(makeScalePrompt(p.item, 1), 1).fret).toMatchObject({ target: null });
        expect(cueAt(makeScalePrompt(p.item, 3), 1).fret).toMatchObject({ marks: [], window: null });
        const { song, tab } = scaleSong(p);
        expect(song.notes[0]).toMatchObject({ midi: 57, hand: 'right' });
        expect(tab).toMatchObject({ strings: 6 });
        expect(tab.places.get(0.5)).toEqual({ string: 0, fret: 8 });
        expect(tiersFor(p.item)[0].label).toBe('Exact frets');
    });
    it('names what is hard about a trouble spot', () => {
        const p = makeScalePrompt(items({}, { notes: 'penta' })[0], 0);
        const s = { notes: 23, hit: 22, inTime: 22, missed: 1, extra: 0, mean: 0, spot: { from: 2, to: 2 } };
        expect(describePass(s, p)).toBe('22 of 23 in time, 1 missed. Trouble at the 3rd note (D), where you cross to the A string.');
    });
});

describe('notes from the detector', () => {
    const setUp = () => {
        const listeners = new Set(), seen = [], stream = createNoteStream({ now: () => 0 });
        const engine = { on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, clock: { toPerf: (t) => 5000 + t * 1000 } };
        stream.subscribe((e) => seen.push(e));
        return { seen, stream, stop: feedStream(engine, stream, 'guitar'), say: (e) => listeners.forEach((fn) => fn(e)) };
    };
    it('dates them on the page clock and takes a misread attack back', () => {
        const { seen, stream, say, stop } = setUp();
        say({ type: 'noteOn', midi: 57, t: 1 });
        say({ type: 'noteOff', midi: 57, t: 1, corrected: true });
        say({ type: 'noteOn', midi: 45, t: 1, corrected: true });
        expect(seen).toMatchObject([{ type: 'on', midi: 57, time: 6000, source: 'guitar' }, { type: 'cancel', midi: 57, time: 6000 }, { type: 'on', midi: 45, time: 6000 }]);
        stop();
        expect(stream.held()).toEqual([]);
    });
    it('undoes a slip that never was one', () => {
        const p = makeScalePrompt({ ...C, pattern: 'scale' }, 0);
        let a = scaleStep(startScaleAttempt(p.target), { type: 'on', midi: 60, time: 0 });
        a = scaleStep(a, { type: 'on', midi: 74, time: 1 });
        expect(a.slips).toHaveLength(1);
        a = scaleStep(a, { type: 'cancel', midi: 74 });
        expect(a.slips).toHaveLength(0);
        expect(scaleStep(a, { type: 'on', midi: 62, time: 2 }).cands[0].step).toBe(2);
    });
    it('takes the quickest block as the true gap between the clocks, and forgets old ones', () => {
        const clock = createInputClock();
        expect(clock.toPerf(1)).toBe(null);
        [[1, 1130], [1.1, 1220], [1.2, 1390]].forEach(([t, perf]) => clock.observe(t, perf));
        expect(clock.toPerf(1.15)).toBeCloseTo(1270);
        // half a second of sound lost: right again a moment later
        for (let i = 0; i < 70; i++) clock.observe(1.2 + i * 0.02, 1820 + i * 20 + (i % 5) * 4);
        expect(clock.toPerf(2.5)).toBeCloseTo(3120);
    });
});

it('keeps the count-in and the first bar audible with quiet bars on', () => {
    expect([0, 3, 4, 7, 8, 11, 12, 16].map(quietBeat)).toEqual([false, false, false, false, true, true, false, true]);
});
