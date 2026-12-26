import { describe, it, expect } from 'vitest';
import { BANDS, DEFAULT_BAND, bandBeat, bassBeat, bassKey, chordsAlong, drumsBar } from './backing';
import { jamChords, jamNeck } from './JamView.jsx';
import { createMetronome } from '../app/session/metronome';

const C = { pcs: [0, 4, 7] }, F = { pcs: [5, 9, 0] }, G = { pcs: [7, 11, 2] };
const styles = Object.keys(BANDS).filter((s) => s !== 'off');
const band = (style, more) => ({ ...DEFAULT_BAND, style, ...more });

describe('the backing band', () => {
    it('waits for the count-in, and plays nothing when off', () => {
        const chordAt = chordsAlong([C, F], 4);
        for (let n = 0; n < 4; n++) expect(bandBeat(n, { band: band('drive'), chordAt })).toEqual({ drums: [], bass: [] });
        expect(bandBeat(4, { band: band('drive'), chordAt }).drums.length).toBeGreaterThan(0);
        expect(bandBeat(4, { band: band('off'), chordAt })).toEqual({ drums: [], bass: [] });
    });
    it.each(styles)('%s: every drum hit of a bar is played once, on its own beat', (style) => {
        for (let bar = 0; bar < 8; bar++) {
            const beats = [0, 1, 2, 3].flatMap((k) => bandBeat(4 + bar * 4 + k, { band: band(style) }).drums.map((e) => { expect(e.at).toBeGreaterThanOrEqual(0); expect(e.at).toBeLessThan(1); return k + e.at; }));
            expect(beats.sort((a, b) => a - b)).toEqual(drumsBar(style, bar).map((e) => e.beat).sort((a, b) => a - b));
        }
    });
    it.each(styles)('%s: the bass starts every chord on its root and never sounds past it', (style) => {
        for (const beats of [1, 2, 4, 8]) {
            const chordAt = chordsAlong([C, F, G], beats);
            for (let n = 4; n < 4 + 6 * beats; n++) {
                const chord = chordAt(n), { bass } = bandBeat(n, { band: band(style), chordAt });
                if (n === chord.start) { expect(bass[0].at).toBe(0); expect(bass[0].midi % 12).toBe(chord.pcs[0]); }
                for (const e of bass) { expect(n + e.at + e.beats).toBeLessThanOrEqual(chord.start + beats + 1e-9); expect(e.beats).toBeGreaterThan(0); expect(e.midi).toBeGreaterThanOrEqual(28); }
            }
        }
    });
    it('a walking bass steps into the next root from a half step away', () => {
        const chord = { ...C, start: 4, length: 4 };
        expect(Math.abs(bassBeat('walk', 7, chord, F)[0].midi - bassKey(5))).toBe(1);
        expect(bassBeat('walk', 7, chord, C)[0].midi % 12).toBe(4); // the same chord again: no approach
    });
    it('the bass can be left out', () => expect(bandBeat(4, { band: band('soft', { bass: false }), chordAt: chordsAlong([C], 4) }).bass).toEqual([]));
});

describe('play along', () => {
    it('goes round the progression in each key in turn', () => {
        expect(jamChords('ii-V-I', [0, 7], 'Major-1', 4).map((c) => c.symbol)).toEqual(['Dm7', 'G7', 'Cmaj7', 'Am7', 'D7', 'Gmaj7']);
    });
    it('marks the root and the other chord notes on the neck', () => {
        const [chord] = jamChords('I-IV-V-I', [0], 'Major-1', 3), { marks, upcoming } = jamNeck('guitar', chord);
        expect(marks.every((m) => m.midi % 12 === 0)).toBe(true);
        expect(new Set(upcoming.map((m) => m.midi % 12))).toEqual(new Set([4, 7]));
    });
});

describe('the metronome', () => {
    it('tells whoever plays along each beat once, with its time, also when the click is off', () => {
        const ctx = { currentTime: 0 }, beats = [], m = createMetronome(ctx, { bpm: 60, audible: () => false, onBeat: (n, at) => beats.push([n, at]) });
        m.start(0.1); m.stop();
        expect(beats).toEqual([[0, 0.1]]);
    });
});
