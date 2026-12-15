import { describe, it, expect } from 'vitest';
import { PitchTracker, INSTRUMENT_RANGES, yinEstimate, hzToMidi } from './pitch';
import { NoteTracker } from './notes';
import { Spectrum, checkChord } from './spectrum';
import { pluck, arrange, midiHz } from './testSignals';
import { CHORD_PASS } from './exercise';

const RATE = 48000;

function track(signal, instrument = 'guitar', block = 512) {
    const pitch = new PitchTracker(RATE, INSTRUMENT_RANGES[instrument]), notes = new NoteTracker(), events = [];
    for (let i = 0; i < signal.length; i += block) {
        for (const f of pitch.push(signal.subarray(i, i + block))) events.push(...notes.push({ ...f, t: f.index / RATE }));
    }
    return events;
}

describe('yinEstimate', () => {
    it('finds the period of a plain sawtooth-ish tone', () => {
        const rate = 24000, x = new Float32Array(900);
        for (let i = 0; i < x.length; i++) { const ph = (i * 110 / rate) % 1; x[i] = ph - 0.5; }
        const { hz, clarity } = yinEstimate(x, rate, INSTRUMENT_RANGES.guitar);
        expect(hz).toBeCloseTo(110, 0);
        expect(clarity).toBeGreaterThan(0.9);
    });
});

describe('PitchTracker on plucks', () => {
    // guitar: open low E, A on the 5th string's 12th fret, high E 12th fret; bass: E1, A1, G2
    for (const [instrument, midi] of [['guitar', 40], ['guitar', 57], ['guitar', 76], ['guitar', 88], ['bass', 28], ['bass', 33], ['bass', 43], ['bass', 55]]) {
        it(`${instrument} ${midi}`, () => {
            const signal = pluck(midiHz(midi), 1, RATE, { seed: midi, decay: 0.999 });
            const tracker = new PitchTracker(RATE, INSTRUMENT_RANGES[instrument]);
            const frames = tracker.push(signal).filter((f) => f.clarity > 0.8 && f.index > RATE * 0.1);
            expect(frames.length).toBeGreaterThan(50);
            const mids = frames.map((f) => hzToMidi(f.hz)).sort((a, b) => a - b);
            expect(mids[mids.length >> 1]).toBeCloseTo(midi, 1);
            const wrong = mids.filter((m) => Math.abs(m - midi) > 0.5).length;
            expect(wrong / mids.length).toBeLessThan(0.05);
        });
    }
});

describe('NoteTracker', () => {
    it('reports each pluck of a scale run once, dated near the pluck', () => {
        const run = [45, 47, 48, 50, 52, 53, 55, 57];
        const signal = arrange(run.length * 0.4 + 0.5, RATE, run.map((m, i) => ({ at: 0.2 + i * 0.4, signal: pluck(midiHz(m), 0.38, RATE, { seed: i + 3 }) })));
        const ons = track(signal).filter((e) => e.type === 'noteOn');
        expect(ons.map((e) => e.midi)).toEqual(run);
        ons.forEach((e, i) => {
            expect(Math.abs(e.t - (0.2 + i * 0.4))).toBeLessThan(0.025);
            expect(e.detectedAt - e.t).toBeLessThan(0.08);
        });
    });

    it('re-plucks of the same note are separate notes', () => {
        const signal = arrange(1.6, RATE, [0.1, 0.6, 1.1].map((at, i) => ({ at, signal: pluck(midiHz(43), 0.8, RATE, { seed: 9 + i, decay: 0.999 }) })));
        const ons = track(signal).filter((e) => e.type === 'noteOn');
        expect(ons.map((e) => e.midi)).toEqual([43, 43, 43]);
    });

    it('bass notes are found, low E included', () => {
        const run = [28, 31, 33, 35, 36];
        const signal = arrange(run.length * 0.5 + 0.5, RATE, run.map((m, i) => ({ at: 0.2 + i * 0.5, signal: pluck(midiHz(m), 0.48, RATE, { seed: i + 20, decay: 0.999 }) })));
        const ons = track(signal, 'bass').filter((e) => e.type === 'noteOn');
        expect(ons.map((e) => e.midi)).toEqual(run);
        ons.forEach((e) => expect(e.detectedAt - e.t).toBeLessThan(0.12));
    });

    it('silence and quiet noise give no notes', () => {
        const noise = new Float32Array(RATE);
        let s = 7;
        for (let i = 0; i < noise.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; noise[i] = (s / 2 ** 32 - 0.5) * 0.002; }
        expect(track(noise).filter((e) => e.type === 'noteOn')).toEqual([]);
    });
});

describe('checkChord', () => {
    const grip = [40, 47, 52, 56, 59, 64]; // open E major
    const strum = (notes) => arrange(0.6, RATE, notes.map((m, i) => ({ at: i * 0.015, signal: pluck(midiHz(m), 0.55, RATE, { seed: m, decay: 0.999, amp: 0.2 }) })));
    const analyse = (signal) => new Spectrum().analyse(signal.subarray(0, Math.round(0.42 * RATE)));
    const passes = (r) => r.match >= CHORD_PASS.match && r.outside <= CHORD_PASS.outside && Math.min(...r.presence) >= CHORD_PASS.presence;

    it('the strummed chord matches its grip', () => {
        const r = checkChord(analyse(strum(grip)), RATE, grip);
        expect(passes(r)).toBe(true);
    });

    it('a different chord does not', () => {
        const r = checkChord(analyse(strum([41, 48, 53, 57, 60, 65])), RATE, grip); // F major
        expect(passes(r)).toBe(false);
    });

    it('E minor is told from E major by the third', () => {
        const r = checkChord(analyse(strum([40, 47, 52, 55, 59, 64])), RATE, grip);
        expect(passes(r)).toBe(false);
    });
});
