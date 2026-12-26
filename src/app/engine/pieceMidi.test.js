// The MIDI export, read back with the practice page's own reader (audio stubbed as in generator.test.js).
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../audio/context', () => {
    const param = () => ({ value: 1, setTargetAtTime() {}, setValueAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime() {} });
    const node = () => new Proxy({}, { get: (t, k) => (k === 'connect' || k === 'disconnect' || k === 'start' || k === 'stop' || k === 'setPeriodicWave' ? () => {} : k === 'then' ? undefined : (t[k] ??= param())), set: () => true });
    return { audioContext: new Proxy({ currentTime: 0, state: 'running', sampleRate: 48000, resume: () => Promise.resolve() }, { get: (t, k) => (k in t ? t[k] : String(k).startsWith('create') ? node : undefined) }) };
});
vi.mock('../../audio/bus', () => ({ masterBus: {} }));
const fake = vi.hoisted(() => class {
    constructor() { this.preset = {}; this.ready = Promise.resolve(); this.bus = { gain: { setTargetAtTime() {} } }; }
    connect() {} applyPreset(p) { this.preset = p; } setKit() {} setVoicePreset() {} scheduleNote() {} silence() {} flushTails() {} dispose() {} futureBookings() { return []; }
});
vi.mock('./Instrument', () => ({ default: fake }));
vi.mock('./drumKit', () => ({ default: fake }));
vi.mock('./wasmDrumKit', () => ({ default: fake }));
import Generator from '../Generator';
import { defaultSettings } from '../settings';
import { METERS } from '../meter';
import { readMidi, songFromMidi } from '../../practice/songs/midiFile';
import { pieceMidi, signatureFor } from './pieceMidi';
import { planNotes } from './render';
import { plain } from './midiFileWriter';

const make = (extra = {}) => new Generator({ ...structuredClone(defaultSettings()), seed: 5, ...extra });
const drums = { ...defaultSettings().drums, style: 'lofi' };
const ALL = { lead: true, counter: true, pad: true, rhythm: true, bass: true, perc: true };
const CHANNEL = { lead: 0, counter: 1, pad: 2, rhythm: 3, bass: 4, perc: 9 };

/** Every note of the file, in seconds by its own tempo map. */
function played(bytes) {
    const { events, division } = readMidi(bytes);
    const tempos = events.filter((e) => e.type === 'tempo').sort((a, b) => a.tick - b.tick);
    const seconds = (tick) => { let s = 0; tempos.forEach((t, i) => { const end = Math.min(tick, tempos[i + 1]?.tick ?? Infinity); if (end > t.tick) s += ((end - t.tick) / division) * (t.usPerQuarter / 1e6); }); return s; };
    const open = new Map(), notes = [];
    for (const e of events.filter((x) => x.type === 'on' || x.type === 'off')) {
        const id = `${e.channel}:${e.midi}`;
        if (e.type === 'on') { expect(open.has(id), `${id} struck while down`).toBe(false); open.set(id, e); }
        else { const on = open.get(id); expect(on, `${id} released while up`).toBeTruthy(); open.delete(id); notes.push({ channel: e.channel, midi: e.midi, time: seconds(on.tick), tick: on.tick }); }
    }
    expect(open.size).toBe(0);
    return { notes: notes.sort((a, b) => a.time - b.time), events, division };
}

describe('the piece as MIDI', () => {
    it.each(Object.keys(METERS))('in %s, holds the notes of the audio render at the times it plays them', (meter) => {
        const gen = make({ meter, rubato: 1, drums });
        const { notes } = played(pieceMidi(gen, 60, { ending: true }).bytes);
        const audio = planNotes(gen, ALL, 60, true).notes;
        expect(notes.length).toBeGreaterThan(30);
        expect(notes.some((n) => n.channel === 9)).toBe(true);
        const missing = audio.flatMap((n) => n.heldMembers ?? [n]).filter((n) => gen.roles[n.role].volume > 0)
            .filter((n) => !notes.some((m) => m.channel === CHANNEL[n.role] && (n.role === 'perc' || m.midi === Math.round(n.midi)) && Math.abs(m.time - Math.max(0, n.time)) < 0.012));
        expect(missing.map((n) => `${n.role} ${n.midi} @${n.time.toFixed(3)}`)).toEqual([]);
    });
    it('exactly on the beat puts every melodic note on the grid', () => {
        const gen = make({ rubato: 1, swing: 0, drums });
        const off = (bytes) => played(bytes).notes.filter((n) => n.tick % 40 !== 0).length;
        expect(off(pieceMidi(gen, 60, { exact: true }).bytes)).toBe(0);
        expect(off(pieceMidi(gen, 60).bytes)).toBeGreaterThan(0);
    });
    it('leaves out muted voices, and keeps to the soloed one', () => {
        const gen = make();
        const channels = () => new Set(played(pieceMidi(gen, 60).bytes).notes.map((n) => n.channel));
        gen.setRoleMix('bass', { mute: true });
        expect(channels().has(4)).toBe(false);
        gen.setRoleMix('pad', { solo: true });
        expect([...channels()]).toEqual([2]);
    });
    it('names its key, time and tracks, and opens as a song in the practice page', () => {
        const gen = make({ tonic: 7, mode: 'Major-6', meter: '3/4' });
        const { bytes } = pieceMidi(gen, 60);
        const song = songFromMidi(bytes.buffer, 'x.mid');
        expect([song.keyFifths, song.beats, song.unit]).toEqual([-2, 3, 4]);
        expect(readMidi(bytes).events.find((e) => e.type === 'key').minor).toBe(true);
        expect(readMidi(bytes).events.filter((e) => e.type === 'name').map((e) => e.name)).toContain('Bass');
    });
    it('finds key signatures', () => {
        expect(signatureFor([2, 4, 5, 7, 9, 11, 0])).toEqual({ fifths: 0, minor: true }); // D dorian
        expect(signatureFor([3, 5, 7, 8, 10, 0, 2])).toEqual({ fifths: -3, minor: false }); // E flat
    });
    it('writes names in plain letters', () => { expect(plain('B♭maj7 / F♯ø')).toBe('Bbmaj7 / F#m7b5'); });
});
