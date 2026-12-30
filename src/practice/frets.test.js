import { describe, it, expect } from 'vitest';
import { scaleItems, makeScalePrompt, scaleSteps, startScaleAttempt, scaleStep, scaleSong, cueAt, describePass, fingeringLine, DEFAULT_SC, PATTERNS, tiersFor } from './scales';
import { DEFAULT_FRET, NECK_PATTERNS, PATHS, pentatonicOf, positionCount, pathNotes, fretRun, placeNotes, intervalNeck } from './frets';
import { withFingers } from './neckFingers';
import { runLines } from './NeckRun.jsx';
import { intervalItems, makeIntervalPrompt, planStart, keyPcs, NECK_WALKS, DEFAULT_IV } from './intervals';
import { INTERVALS } from './lessons';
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
            for (const item of items({ instrument, patterns: Object.keys(NECK_PATTERNS) }, { path, notes, octave, position: 'all', string: 'all' }, { tonics, scaleId: 'Major-1' })) {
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
        expect(tab.places.get(0.5)).toMatchObject({ string: 0, fret: 8 });
        expect(tiersFor(p.item)[0].label).toBe('Exact frets');
    });
    it('suggests a finger per fret, a reach where a string has three notes, and none for an open string', () => {
        const fingers = (fret) => { const [p] = pathNotes(items({}, fret)[0]); return withFingers(p).map((n) => `${n.fret}:${n.finger}`).join(' '); };
        expect(fingers({ notes: 'penta' })).toBe('5:1 8:4 5:1 7:3 5:1 7:3 5:1 7:3 5:1 8:4 5:1 8:4');
        expect(fingers({}).startsWith('5:1 7:2 8:4') || fingers({}).startsWith('5:1 7:3 8:4')).toBe(true);
        const one = { neck: NECKS.guitar }, at = (string, frets) => frets.map((fret) => ({ string, fret, midi: one.neck.strings[string] + fret }));
        expect(withFingers(at(0, [5, 7, 9])).map((n) => n.finger)).toEqual([1, 2, 4]);
        expect(withFingers(at(0, [0, 2, 3])).map((n) => n.finger)).toEqual([0, 2, 3]);
        for (const path of Object.keys(PATHS)) for (const item of items({}, { path, position: 'all' }, { tonics: [...Array(12).keys()], scaleId: 'Major-1' })) {
            for (const n of fretRun(item)) expect(n.fret === 0 ? n.finger === 0 : n.finger >= 1 && n.finger <= 4).toBe(true);
        }
    });
    it('goes from root to root, and through a progression four notes a chord', () => {
        const pcs = (item) => fretRun(item).map((n) => n.midi % 12);
        const roots = pcs(items({ dir: 'up' }, { patterns: ['roots'], position: 3 })[0]);
        expect([roots[0], roots.at(-1)]).toEqual([9, 9]);
        const [item] = items({}, { patterns: ['changes'], progression: 'I-IV-V-I' }), p = makeScalePrompt(item, 0);
        expect(p.groups.map((g) => g.label)).toEqual(['Am', 'Dm', 'Em', 'Am']);
        expect(pcs(item).slice(0, 8)).toEqual([9, 0, 4, 9, 2, 5, 9, 2]);
        expect(cueAt(p, 5).fret.marks.filter((m) => !m.done).map((m) => m.midi % 12).sort((a, b) => a - b)).toEqual([2, 2, 5, 9]);
        expect(cueAt(p, 5).fret.trail).toHaveLength(3);
    });
    it('takes the chord changes across every string, four different notes a chord', () => {
        for (const instrument of ['guitar', 'bass']) for (const path of ['position', 'diagonal']) for (const progression of ['I-V-vi-IV', 'canon', 'circle', 'blues']) for (const chord of [3, 4])
            for (const item of items({ instrument, arp: { ...DEFAULT_SC.arp, chord } }, { patterns: ['changes'], path, progression, position: 'all' }, { tonics: [...Array(12).keys()], scaleId: 'Major-1' })) {
                const p = makeScalePrompt(item, 0), midis = p.steps.flat();
                for (const g of p.groups) expect([item.id, new Set(midis.slice(g.from, g.to + 1)).size]).toEqual([item.id, 4]);
                midis.forEach((m, i) => { if (i) expect(m).not.toBe(midis[i - 1]); });
                const strings = new Set(p.places.map((x) => x.string));
                expect([item.id, strings.size >= p.neck.strings.length - 1]).toEqual([item.id, true]);
            }
    });
    it('keeps a step pattern to an octave, in whole groups both ways', () => {
        const p = makeScalePrompt(items({}, { patterns: ['groups3'] })[0], 0);
        expect(p.steps).toHaveLength(35);
        for (const g of p.groups) expect(Math.abs(p.steps[g.to][0] - p.steps[g.from][0])).toBeLessThanOrEqual(4);
        expect(p.groups.at(-1).to).toBe(34);
        const lines = runLines(p, 10);
        expect([lines[0].from, lines.at(-1).to]).toEqual([0, 34]);
        lines.forEach((l, i) => { expect(l.to - l.from).toBeLessThan(10); if (i) expect(l.from).toBe(lines[i - 1].to + 1); });
        const scale = makeScalePrompt(items({})[0], 0);
        expect(runLines(scale, 20)).toEqual([{ from: 0, to: 17 }, { from: 18, to: 34 }]);
    });
    it('keeps intervals on the neck and in reach', () => {
        const names = Array(12).fill('C'), key = keyPcs(9, 'Major-6');
        for (const instrument of ['guitar', 'bass']) for (const how of ['together', 'apart', 'run']) for (const range of ['home', 'wide']) for (const item of intervalItems({ ...DEFAULT_IV, instrument, how, dir: 'both', intervals: Object.keys(INTERVALS).map(Number) })) {
            expect(item.how).not.toBe('together');
            const place = planStart(item, { allowed: [...key], key, range: NECK_WALKS[instrument][range].range });
            for (const tier of [0, 1, 2, 3]) {
                const p = makeIntervalPrompt(item, tier, place.start % 12, names, place), neck = NECKS[instrument], notes = placeNotes(p.midis, neck);
                expect([item.id, notes.map((n) => neck.strings[n.string] + n.fret)]).toEqual([item.id, p.midis]);
                const cue = intervalNeck(p, instrument, names);
                expect(cue.marks.length > 0).toBe(tier < 3);
            }
        }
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
