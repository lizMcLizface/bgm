// Recorded takes from /input ("Save last 30 s"), replayed through the detectors. The recordings are the
// player's own and stay on this machine in .tmp/input-takes/ (git-ignored): each test skips when its file
// is missing.

import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { PitchTracker, INSTRUMENT_RANGES, midiToHz } from './pitch';
import { NoteTracker } from './notes';
import { noteName } from './positions';
import { readWav } from '../synths/wav';

const DIR = '.tmp/input-takes/';

/** The notes a take leaves once withdrawn ones are dropped, run as the engine runs it. */
function notesOf(file, instrument) {
    const { channels, sampleRate: rate } = readWav(fs.readFileSync(DIR + file));
    const x = channels[0], pitch = new PitchTracker(rate, INSTRUMENT_RANGES[instrument]), notes = new NoteTracker(), events = [];
    for (let i = 0; i < x.length; i += 128) {
        for (const f of pitch.push(x.subarray(i, i + 128))) {
            events.push(...notes.push({ ...f, t: f.index / rate }));
            pitch.setRinging(notes.ringingMidi() != null ? midiToHz(notes.ringingMidi()) : 0);
        }
    }
    // a withdrawing noteOff takes back the latest note with its start and pitch
    const kept = [];
    for (const e of events) {
        if (e.type === 'noteOn') kept.push(e);
        else if (e.type === 'noteOff' && (e.ghost || e.corrected)) kept.splice(kept.findLastIndex((k) => k.t === e.t && k.midi === e.midi), 1);
    }
    return { names: kept.map((e) => noteName(e.midi)), legato: events.filter((e) => e.legato).length };
}

describe('recorded takes', () => {
    // 2026-12-20: open strings E A D G D A E A D G D A E, each muted by hand after ringing
    it.skipIf(!fs.existsSync(DIR + 'bass-open-strings-muted.wav'))('bass: open strings, muted — each string once, no glide notes from the mute', () => {
        const { names, legato } = notesOf('bass-open-strings-muted.wav', 'bass');
        expect(names).toEqual(['E1', 'A1', 'D2', 'G2', 'D2', 'A1', 'E1', 'A1', 'D2', 'G2', 'D2', 'A1', 'E1']);
        expect(legato).toBe(0);
    });

    // 2026-12-20, 09:16: open strings up and down, then E A D G round and round faster, the strings partly left
    // ringing into the next. Hand thumps before plucks (25.3 s, 27.1 s) and a sharp A over a ringing E (21.7 s).
    it.skipIf(!fs.existsSync(DIR + 'bass-open-strings-2.wav'))('bass: open strings, faster and ringing on — no thumps, no stray notes', () => {
        const { names, legato } = notesOf('bass-open-strings-2.wav', 'bass');
        const round = ['E1', 'A1', 'D2', 'G2'];
        expect(names).toEqual(['E1', 'A1', 'D2', 'G2', 'D2', 'A1', 'E1', 'A1', 'D2', 'G2', 'D2', 'A1', 'E1', 'A1', 'D2', 'G2', ...round, ...round, ...round, 'E1']);
        expect(legato).toBe(0);
    });
});

describe('recorded chord takes', () => {
    // 2026-12-20, 09:46: a G major E-shape grip (3rd fret) strummed four times at the end of the take
    it.skipIf(!fs.existsSync(DIR + 'guitar-g-e-shape.wav'))('guitar: each G strum passes, every string heard', async () => {
        const { InputEngine } = await import('./engine');
        const { CHORD_PASS, describeStrum } = await import('./exercise');
        const { channels, sampleRate } = readWav(fs.readFileSync(DIR + 'guitar-g-e-shape.wav'));
        const grip = [43, 50, 55, 59, 62, 67], engine = new InputEngine(), checks = [];
        engine.prepare(sampleRate);
        engine.setExpectedChord(grip);
        engine.on((e) => { if (e.type === 'chordCheck') checks.push(e); });
        const left = channels[0], right = channels[1] ?? new Float32Array(left.length);
        for (let i = 0; i + 1024 <= left.length; i += 1024) engine.onBlock({ left: left.slice(i, i + 1024), right: right.slice(i, i + 1024), channels: 2 });
        expect(checks.length).toBe(4);
        const words = checks.map((c) => describeStrum(c, { name: 'G', grip: grip.map((midi, i) => ({ midi, string: i })), strings: 6 }, CHORD_PASS));
        expect(words.every((w) => w.ok)).toBe(true);
        expect(words[0].text).toBe('G: all 6 strings heard');
    });
});
