import { describe, it, expect } from 'vitest';
import { slotBeats, createEventLog, describeTiming, summarize } from './runTiming';
import { heardContextTime, createMetronome, beatSeconds } from '../app/session/metronome';

describe('slots', () => {
    it('chords fall after the count-in, each slot opening half a beat early', () => {
        expect(slotBeats(0, { countIn: 4, beatsPerChord: 4 })).toEqual({ due: 4, start: 3.5, end: 7.5 });
        expect(slotBeats(2, { countIn: 4, beatsPerChord: 2 })).toEqual({ due: 8, start: 7.5, end: 9.5 });
    });
});

describe('event log', () => {
    it('knows what was held when a slot began, and what happened in it', () => {
        const log = createEventLog();
        [['on', 60, 1], ['on', 64, 1.1], ['off', 60, 2], ['on', 67, 2.5]].forEach(([type, midi, time]) => log.push({ type, midi, time }));
        expect(log.heldAt(1.5).sort()).toEqual([60, 64]);
        expect(log.heldAt(2.2)).toEqual([64]);
        expect(log.between(2, 3).map((e) => e.midi)).toEqual([60, 67]);
    });
    it('trimming keeps what was held', () => {
        const log = createEventLog();
        [['on', 60, 1], ['on', 64, 1.1], ['off', 60, 2]].forEach(([type, midi, time]) => log.push({ type, midi, time }));
        log.trim(3);
        expect(log.heldAt(3.5)).toEqual([64]);
        expect(log.size).toBe(1);
    });
});

describe('reporting', () => {
    const beatSec = 0.5;
    it('says how a chord landed', () => {
        expect(describeTiming({ ok: true, timing: 'on', offset: 0.02, together: 'struck', spread: 0.02 }, beatSec)).toBe('on the beat');
        expect(describeTiming({ ok: true, timing: 'late', offset: 0.12, together: 'rolled', spread: 0.2 }, beatSec)).toBe('late 60 ms, rolled (100 ms)');
        expect(describeTiming({ ok: false, timing: 'early', offset: -0.2, together: null, spread: null }, beatSec)).toBe('wrong notes, early 100 ms');
        expect(describeTiming({ ok: false, timing: 'missed', offset: null }, beatSec)).toBe('missed');
    });
    it('sums a run up, with a tendency', () => {
        const s = summarize([
            { ok: true, clean: true, timing: 'on', offset: -0.08, spread: 0.02 },
            { ok: true, clean: false, timing: 'early', offset: -0.2, spread: 0.1 },
            { ok: false, clean: false, timing: 'missed', offset: null, spread: null },
        ], beatSec);
        expect(s).toMatchObject({ count: 3, right: 2, clean: 1, onBeat: 1, missed: 1, meanOffsetMs: -70, meanSpreadMs: 30, tendency: 'rushing' });
    });
});

describe('metronome clock', () => {
    it('maps a press to the context time that was sounding then', () => {
        const ctx = { currentTime: 5, getOutputTimestamp: () => ({ contextTime: 4.95, performanceTime: 1000 }) };
        expect(heardContextTime(ctx, 1100)).toBeCloseTo(5.05);
    });
    it('falls back to subtracting the output latency', () => {
        const now = performance.now();
        const ctx = { currentTime: 5, outputLatency: 0.04 };
        expect(heardContextTime(ctx, now)).toBeCloseTo(4.96, 2);
    });
    it('places beats on the context clock', () => {
        const ctx = { currentTime: 0 };
        const m = createMetronome(ctx, { bpm: 120, audible: () => false });
        m.start(1);
        expect(m.timeOfBeat(4)).toBe(3);
        expect(m.beatAt(2.25)).toBe(2.5);
        expect(beatSeconds(120)).toBe(0.5);
        m.stop();
    });
});

describe('key delay', () => {
    it('is the median gap from tap to click, strays left out', async () => {
        const { calibrate } = await import('./runTiming');
        const beats = Array.from({ length: 16 }, (_, i) => i * 0.75);
        const taps = beats.map((b, i) => b + 0.04 + (i % 2 ? 0.01 : -0.01));
        taps.push(3.37); // a stray, half way between clicks
        expect(calibrate(taps, beats, 0.75)).toEqual({ ms: 40, spreadMs: 10, count: 16 });
        expect(calibrate(taps.slice(0, 4), beats, 0.75)).toBe(null);
    });
});
