import { describe, it, expect } from 'vitest';
import { STRUM_PASS, STRUM_TIERS, gripOf, gripText, judgeStrum, judgeStrumSlot, makeStrumPrompt, qualityOf, strumItems, strumNeck, NECK } from './strums';
import { describeChord } from './chords';
import { gripChoices } from '../input/drills';
import { Spectrum, checkChord } from '../input/spectrum';
import { arrange, midiHz } from '../input/testSignals';
import { renderString } from '../app/engine/pluckedString';

const inC = (size = 3, place = 'low') => strumItems({ tonic: 0, scaleId: 'Major-1', size, place });

describe('the grips', () => {
    it('are the open chords everyone starts with, low on the neck', () => {
        const text = Object.fromEntries(inC().map((i) => [describeChord(i).symbol, gripText(gripOf(i).grip)]));
        expect(text).toMatchObject({ C: 'x 3 2 0 1 0', Dm: 'x x 0 2 3 1', Em: '0 2 2 0 0 0', F: '1 3 3 2 1 1', G: '3 2 0 0 0 3', Am: 'x 0 2 2 1 0' });
    });
    it('sound exactly the chord asked for, in every key, scale kind and place', () => {
        for (const place of ['low', 'near', 'E', 'A', 'D', 'G', 'C']) for (const size of [3, 4]) for (const scaleId of ['Major-1', 'Major-6', 'Harmonic Minor-1']) {
            let last = null;
            for (const item of strumItems({ tonic: 'all', scaleId, size, place })) {
                const chord = describeChord(item), { grip } = gripOf(item, last);
                expect([...new Set(grip.map((g) => g.midi % 12))].filter((p) => !chord.pcs.includes(p))).toEqual([]);
                expect(grip.every((g) => g.fret >= 0 && g.fret <= NECK.frets && g.midi === NECK.strings[g.string] + g.fret)).toBe(true);
                last = grip;
            }
        }
    });
    it('leave out chords the shapes do not cover', () => {
        const items = strumItems({ tonic: 0, scaleId: 'Harmonic Minor-1', size: 3 });
        expect(items.every((i) => qualityOf(describeChord(i)))).toBe(true);
        expect(items.map((i) => i.degree)).not.toContain(3); // the augmented third degree
    });
    it('the neck shows less at each level, and the whole grip once it was missed', () => {
        const at = (tier) => strumNeck(makeStrumPrompt(inC()[0], tier));
        expect(STRUM_TIERS.map((_, t) => at(t).marks.length)).toEqual([5, 1, 0, 0]);
        expect(strumNeck(makeStrumPrompt(inC()[0], 3), { show: true }).marks).toHaveLength(5);
    });
});

describe('a strum on the beat', () => {
    const slot = { due: 10, beatSec: 0.5 };
    it('takes the first right strum of the slot, else the first', () => {
        expect(judgeStrumSlot([{ time: 9.9, ok: false }, { time: 10.02, ok: true }], slot)).toMatchObject({ ok: true, clean: true, timing: 'on' });
        expect(judgeStrumSlot([{ time: 10.1, ok: false }], slot)).toMatchObject({ ok: false, clean: false, timing: 'late' });
        expect(judgeStrumSlot([{ time: 9.7, ok: true }], slot)).toMatchObject({ ok: true, clean: false, timing: 'way early' });
        expect(judgeStrumSlot([], slot)).toMatchObject({ ok: false, timing: 'missed', offset: null });
    });
});

// Strums made with the app's own string model: a pick shape and place, a guitar body, strings of uneven loudness.
describe('the chord check', () => {
    const RATE = 48000, spectrum = new Spectrum();
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const string = (m) => { const loud = 0.25 * (0.5 + random()); return renderString(RATE, midiHz(m), { decay: 3, damping: 0.25, position: 0.08 + random() / 4, body: 0.4, resonance: 0.4, seed: 1 + Math.floor(random() * 99) }).subarray(0, RATE * 0.6).map((v) => v * loud); };
    // the best of three looks, as the engine takes its best one
    const strum = (played, prompt) => {
        const x = arrange(0.7, RATE, played.map((m, i) => ({ at: i * 0.012, signal: string(m) })));
        const looks = [0.36, 0.48, 0.6].map((t) => checkChord(spectrum.analyse(x.subarray(0, Math.round(t * RATE))), RATE, prompt.notes, { lo: 38, hi: 88 }));
        return judgeStrum(looks.reduce((a, b) => (b.match - b.outside > a.match - a.outside ? b : a)), prompt).ok;
    };
    it('passes the grip asked for, and rarely another chord in the same shape', () => {
        let right = 0, asked = 0, wrong = 0, others = 0;
        for (const size of [3, 4]) for (const tonic of [0, 4, 9]) for (const item of strumItems({ tonic, scaleId: 'Major-1', size })) {
            const prompt = makeStrumPrompt(item, 0), { root } = prompt.chord, quality = qualityOf(prompt.chord);
            asked++; right += strum(prompt.notes, prompt);
            for (const q of ['maj', 'min', 'dom7', 'maj7', 'power'].filter((x) => x !== quality)) {
                const o = gripChoices({ neck: NECK, root, quality: q, instrument: 'guitar' }).find((c) => c.shape === prompt.shape);
                if (o) { others++; wrong += strum(o.grip.map((g) => g.midi), prompt); }
            }
            others++; wrong += strum(prompt.notes.map((m) => m + 1), prompt); // a fret too high
        }
        expect(right / asked).toBeGreaterThan(0.95);
        expect(wrong / others).toBeLessThan(0.08);
        expect(STRUM_PASS.match).toBeLessThan(0.85);
    }, 60000);
});
