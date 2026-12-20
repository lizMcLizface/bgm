import { describe, it, expect } from 'vitest';
import { PitchTracker, INSTRUMENT_RANGES, yinEstimate, hzToMidi } from './pitch';
import { NoteTracker } from './notes';
import { Spectrum, checkChord } from './spectrum';
import { pluck, arrange, midiHz } from './testSignals';
import { CHORD_PASS } from './exercise';

const RATE = 48000;

// as the engine does: the ringing note goes back to the pitch tracker after each frame
function track(signal, instrument = 'guitar', block = 512, frames = []) {
    const pitch = new PitchTracker(RATE, INSTRUMENT_RANGES[instrument]), notes = new NoteTracker(), events = [];
    for (let i = 0; i < signal.length; i += block) {
        for (const f of pitch.push(signal.subarray(i, i + block))) {
            const frame = { ...f, t: f.index / RATE };
            frames.push(frame);
            events.push(...notes.push(frame));
            pitch.setRinging(notes.ringingMidi() != null ? midiHz(notes.ringingMidi()) : 0);
        }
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

    // a held note at a steady level (a modeler's compressor or sustain): one pluck, not a pluck per cycle
    const held = (hz, seconds, amp) => {
        const x = new Float32Array(Math.round(seconds * RATE));
        for (let i = 0; i < x.length; i++) {
            const ph = 2 * Math.PI * hz * i / RATE, fade = Math.min(1, i / (0.005 * RATE));
            x[i] = fade * amp * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph));
        }
        return x;
    };
    // an idle input: mains hum with its harmonics and a little hiss
    const hum = (seconds, amp) => {
        const x = new Float32Array(Math.round(seconds * RATE));
        let s = 3;
        for (let i = 0; i < x.length; i++) {
            s = (s * 1664525 + 1013904223) >>> 0;
            const ph = 2 * Math.PI * 50 * i / RATE;
            x[i] = amp * (Math.sin(ph) + 0.6 * Math.sin(2 * ph) + 0.3 * Math.sin(3 * ph)) + (s / 2 ** 32 - 0.5) * amp * 0.3;
        }
        return x;
    };

    it('a held low E on bass is one note with one onset', () => {
        const signal = arrange(3.5, RATE, [{ at: 0.5, signal: held(midiHz(28), 3, 0.2) }]);
        const events = track(signal, 'bass');
        expect(events.filter((e) => e.type === 'onset').length).toBe(1);
        expect(events.filter((e) => e.type === 'noteOn').map((e) => e.midi)).toEqual([28]);
    });

    it('hum on an idle input gives no onsets and no notes, and a note over it is still found', () => {
        const idle = track(hum(4, 0.004), 'bass');
        expect(idle.filter((e) => e.type === 'onset' || e.type === 'noteOn')).toEqual([]);
        const played = arrange(4, RATE, [{ at: 0, signal: hum(4, 0.004) }, { at: 2, signal: pluck(midiHz(33), 1.5, RATE, { seed: 4, decay: 0.999, amp: 0.3 }) }]);
        expect(track(played, 'bass').filter((e) => e.type === 'noteOn').map((e) => e.midi)).toEqual([33]);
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

describe('a ringing low string', () => {
    // a bass E1 whose fundamental fades much faster than its second harmonic, at a steady overall level
    it('stays E1 as its fundamental fades, and a new pluck of E2 is E2', () => {
        const hz = midiHz(28), len = Math.round(3 * RATE), x = new Float32Array(Math.round(5 * RATE));
        for (let i = 0; i < len; i++) {
            const t = i / RATE, ph = 2 * Math.PI * hz * t, fund = Math.exp(-t * 2.5);
            x[i + Math.round(0.3 * RATE)] = 0.2 * Math.min(1, i / 240) * (fund * Math.sin(ph) + 0.7 * Math.sin(2 * ph) + 0.2 * Math.sin(3 * ph));
        }
        const e2 = pluck(midiHz(40), 1.2, RATE, { seed: 5, decay: 0.999, amp: 0.3 }), from = Math.round(3.5 * RATE);
        for (let i = 0; i < e2.length && from + i < x.length; i++) x[from + i] = e2[i];
        const frames = [], ons = track(x, 'bass', 512, frames).filter((e) => e.type === 'noteOn');
        expect(ons.map((e) => e.midi)).toEqual([28, 40]);
        // the pitch dots too: while E1 rings (0.5 s to 3 s) the estimate stays on E1
        const ring = frames.filter((f) => f.t > 0.5 && f.t < 3.2 && f.clarity > 0.8).map((f) => Math.round(hzToMidi(f.hz)));
        expect(ring.filter((m) => m === 40).length / ring.length).toBeLessThan(0.03);
    });
});

describe('muting and touches', () => {
    // a held A1 muted by hand: the level falls 25 dB in 80 ms while the pitch is pushed up 1.5 semitones
    it('a mute ends the note, without glide notes', () => {
        const x = new Float32Array(Math.round(3 * RATE)), hz = midiHz(33), start = Math.round(0.3 * RATE), mute = Math.round(2.0 * RATE);
        let ph = 0;
        for (let i = start; i < x.length; i++) {
            const into = Math.max(0, (i - mute) / (0.08 * RATE)), gain = 10 ** (-25 * Math.min(1, into) / 20) * (i > mute + 0.3 * RATE ? 0 : 1);
            ph += 2 * Math.PI * hz * 2 ** (1.5 * Math.min(1, into) / 12) / RATE;
            x[i] = 0.2 * Math.min(1, (i - start) / 240) * gain * (Math.sin(ph) + 0.5 * Math.sin(2 * ph));
        }
        const events = track(x, 'bass');
        expect(events.filter((e) => e.type === 'noteOn').map((e) => e.midi)).toEqual([33]);
        const off = events.find((e) => e.type === 'noteOff');
        expect(off.t).toBeGreaterThan(2.0);
        expect(off.t).toBeLessThan(2.12);
    });

    // a finger brushing the A string just before plucking D: the quiet A is withdrawn
    it('a quiet touch just before a loud pluck is withdrawn', () => {
        const signal = arrange(1.5, RATE, [
            { at: 0.2, signal: pluck(midiHz(33), 0.12, RATE, { seed: 2, decay: 0.999, amp: 0.02 }) },
            { at: 0.32, signal: pluck(midiHz(38), 1, RATE, { seed: 3, decay: 0.999, amp: 0.3 }) },
        ]);
        const events = track(signal, 'bass'), ons = events.filter((e) => e.type === 'noteOn');
        const withdrawn = events.filter((e) => e.type === 'noteOff' && (e.ghost || e.corrected));
        expect(events.some((e) => e.ghost && e.midi === 33)).toBe(true);
        expect(ons.filter((e) => !withdrawn.some((g) => g.t === e.t && g.midi === e.midi)).map((e) => e.midi)).toEqual([38]);
    });
});

describe('thumps and tuning', () => {
    // a hand landing on the strings: a pitched burst that falls 20 dB in 0.1 s
    const thump = (midi, seconds) => {
        const x = new Float32Array(Math.round(seconds * RATE)), hz = midiHz(midi);
        for (let i = 0; i < x.length; i++) x[i] = 0.15 * Math.min(1, i / 240) * 10 ** (-20 * Math.min(1, i / (0.1 * RATE)) / 20) * Math.sin(2 * Math.PI * hz * i / RATE);
        return x;
    };
    const kept = (events) => {
        const out = [];
        for (const e of events) {
            if (e.type === 'noteOn') out.push(e);
            else if (e.type === 'noteOff' && (e.ghost || e.corrected)) out.splice(out.findLastIndex((k) => k.t === e.t && k.midi === e.midi), 1);
        }
        return out.map((e) => e.midi);
    };

    it('a thump right before a pluck is withdrawn', () => {
        const signal = arrange(1.5, RATE, [{ at: 0.2, signal: thump(40, 0.2) }, { at: 0.42, signal: pluck(midiHz(28), 1, RATE, { seed: 6, decay: 0.999, amp: 0.15 }) }]);
        expect(kept(track(signal, 'bass'))).toEqual([28]);
    });

    it('a note muted that fast with nothing after it stays a note', () => {
        expect(kept(track(arrange(1, RATE, [{ at: 0.2, signal: thump(40, 0.3) }]), 'bass'))).toEqual([40]);
    });

    it('notes round around the instrument\'s own tuning', () => {
        // an instrument 20 cents sharp: A1 held long enough to learn it, then an A1 read 55 cents sharp is still A1
        const sharp = (midi, cents, seconds) => pluck(midiHz(midi + cents / 100), seconds, RATE, { seed: midi, decay: 0.999, amp: 0.3 });
        const signal = arrange(3.2, RATE, [0.1, 0.8, 1.5].map((at) => ({ at, signal: sharp(33, 20, 0.6) })).concat([{ at: 2.3, signal: sharp(33, 55, 0.6) }]));
        expect(kept(track(signal, 'bass'))).toEqual([33, 33, 33, 33]);
    });
});

describe('describeStrum', () => {
    const chord = { name: 'G', grip: [43, 50, 55, 59, 62, 67].map((midi, i) => ({ midi, string: i })), strings: 6 };
    it('names the chord when it passes, and the strings it missed when not', async () => {
        const { describeStrum } = await import('./exercise');
        expect(describeStrum({ presence: [1, 1, 1, 1, 1, 1], match: 0.98, outside: 0.03 }, chord)).toEqual({ ok: true, text: 'G: all 6 strings heard' });
        expect(describeStrum({ presence: [1, 1, 1, 0.02, 1, 0], match: 0.9, outside: 0.03 }, chord)).toEqual({ ok: false, text: 'G? not heard: string 3 (B3), string 1 (G4)' });
        expect(describeStrum({ presence: [1, 1, 1, 1, 1, 1], match: 0.9, outside: 0.3 }, chord).text).toBe('G? other notes ring too');
    });
});
