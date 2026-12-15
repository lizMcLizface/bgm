import { describe, it, expect } from 'vitest';
import { InputEngine } from './engine';
import { pluck, arrange, midiHz } from './testSignals';
import { readWav } from '../synths/wav';

const RATE = 48000;

function feed(engine, left, right = new Float32Array(left.length)) {
    for (let i = 0; i + 1024 <= left.length; i += 1024) engine.onBlock({ left: left.slice(i, i + 1024), right: right.slice(i, i + 1024), channels: 2 });
}

describe('InputEngine (blocks fed directly)', () => {
    it('finds a scale run on the chosen channel only', () => {
        const run = [45, 48, 50, 52, 55, 57];
        const signal = arrange(3, RATE, run.map((m, i) => ({ at: 0.2 + i * 0.4, signal: pluck(midiHz(m), 0.38, RATE, { seed: i + 1, decay: 0.998 }) })));
        const engine = new InputEngine();
        engine.prepare(RATE);
        engine.setChannel('right');
        feed(engine, new Float32Array(signal.length), signal);
        expect(engine.state.events.filter((e) => e.type === 'noteOn').map((e) => e.midi)).toEqual(run);
        expect(engine.state.meters.left.hold).toBe(0);

        const other = new InputEngine();
        other.prepare(RATE);
        other.setChannel('left');
        feed(other, new Float32Array(signal.length), signal);
        expect(other.state.events.filter((e) => e.type === 'noteOn')).toEqual([]);
    });

    it('checks a strum against the expected grip once per onset', () => {
        const grip = [43, 50, 55, 59, 62, 67]; // G major, E shape
        const strum = (notes, at) => notes.map((m, i) => ({ at: at + i * 0.012, signal: pluck(midiHz(m), 1.4, RATE, { seed: m, decay: 0.9995, amp: 0.12 }) }));
        const signal = arrange(4, RATE, [...strum(grip, 0.3), ...strum([41, 48, 53, 57, 60, 65], 2.2)]);
        const engine = new InputEngine();
        engine.prepare(RATE);
        engine.setExpectedChord(grip);
        feed(engine, signal);
        const checks = engine.state.events.filter((e) => e.type === 'chordCheck');
        expect(checks).toHaveLength(2);
        expect(checks[0].match).toBeGreaterThan(0.85);
        expect(checks[0].outside).toBeLessThan(0.15);
        expect(checks[1].match).toBeLessThan(0.85);
    });

    it('saves the last seconds as a WAV that reads back', () => {
        const signal = pluck(220, 1, RATE);
        const engine = new InputEngine();
        engine.prepare(RATE);
        feed(engine, signal);
        const wav = readWav(engine.takeWav(0.5));
        expect(wav.sampleRate).toBe(RATE);
        expect(wav.channels).toHaveLength(2);
        expect(wav.channels[0].length).toBe(RATE / 2);
        const fed = Math.floor(signal.length / 1024) * 1024;
        expect(wav.channels[0][wav.channels[0].length - 1]).toBeCloseTo(signal[fed - 1], 6);
    });
});
