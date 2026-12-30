import { describe, it, expect } from 'vitest';
import { STRUM_PASS, STRUM_TIERS, gripOf, gripBook, gripText, judgeStrum, judgeStrumSlot, makeStrumPrompt, qualityOf, strumItems, strumNeck, isStrum, placeOf, NECK } from './strums';
import { holdGrip } from './neckFingers';
import { InputEngine } from '../input/engine';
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
        for (const place of ['low', 'f5', 'f12', 's0@5', 's2@9', 'E', 'A', 'D', 'G', 'C5']) for (const size of [3, 4]) for (const scaleId of ['Major-1', 'Major-6', 'Harmonic Minor-1']) {
            let last = null;
            for (const item of strumItems({ tonic: 'all', scaleId, size, place })) {
                const chord = describeChord(item), { grip } = gripOf(item, last);
                expect([...new Set(grip.map((g) => g.midi % 12))].filter((p) => !chord.pcs.includes(p))).toEqual([]);
                expect(grip.every((g) => g.fret >= 0 && g.fret <= NECK.frets && g.midi === NECK.strings[g.string] + g.fret)).toBe(true);
                last = grip;
            }
        }
    });
    it('are easy to reach from the chord before: the hand stays within a few frets, a fret or so on average', () => {
        for (const place of ['low', 'f5', 'f9', 'f15', 's0@5', 's2@5']) {
            let moved = 0, count = 0;
            for (const scaleId of ['Major-1', 'Major-6']) for (let tonic = 0; tonic < 12; tonic++) {
                const items = strumItems({ tonic, scaleId, size: 3, place });
                for (const a of items) for (const b of items) if (a !== b) {
                    const from = gripOf(a).grip, move = Math.abs((holdGrip(from).hand ?? 1) - (holdGrip(gripOf(b, from).grip).hand ?? 1));
                    expect([a.id, b.id, move < 5.5]).toEqual([a.id, b.id, true]);
                    moved += move; count++;
                }
            }
            expect(moved / count).toBeLessThan(1.5);
        }
    });
    it('go from C to F without leaving the open position (user, 2026-12-30: it jumped to fret 5)', () => {
        const [c, , , f] = inC();
        expect(gripText(gripOf(f, gripOf(c).grip).grip)).toBe('1 3 3 2 1 1');
    });
    it('stay the same for a whole progression, and take each chord from the one before', () => {
        const items = inC(3, 'f5'), book = gripBook(items, 'I-V-vi-IV'), [c, , , , g, am] = items;
        expect(book.size).toBe(items.length);
        expect(book.get(g.id)).toEqual(gripOf(g, book.get(c.id).grip));
        expect(book.get(am.id)).toEqual(gripOf(am, book.get(g.id).grip));
    });
    it('have the usual fingers', () => {
        const fingers = Object.fromEntries(inC().map((i) => [describeChord(i).symbol, gripOf(i).grip.map((g) => g.finger).join('')]));
        expect(fingers).toMatchObject({ C: '32010', G: '210003', Am: '02310', F: '133211', Dm: '0231' });
    });
    it('keep a place name per setting', () => {
        expect([{}, { home: 5 }, { shape: 'C' }, { shape: 'C', home: 5 }, { grip: 'small', set: 1, home: 7 }].map(placeOf)).toEqual(['low', 'f5', 'C', 'C5', 's1@7']);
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

describe('a hand muting the strings', () => {
    const RATE = 48000;
    /** What the engine says of a C chord, then of `then` while F is asked for. */
    const said = (then) => {
        const [c, , , f] = inC(), C = makeStrumPrompt(c, 0), F = makeStrumPrompt(f, 0, gripOf(f, C.grip)), x = new Float32Array(RATE * 3.4), out = [];
        let seed = 5, prompt = C, loud = null;
        const noise = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
        const strum = (at, midis, end, amp = 0.2) => midis.forEach((m, i) => renderString(RATE, midiHz(m), { decay: 3, damping: 0.25, position: 0.15, body: 0.4, resonance: 0.4, seed: 3 + i }).forEach((v, k) => {
            const t = Math.round((at + i * 0.012) * RATE) + k;
            if (t < x.length) x[t] += v * amp * (t < end * RATE ? 1 : Math.exp(-(t - end * RATE) / (0.03 * RATE)));
        }));
        const thump = (at, amp) => { for (let k = 0; k < 0.03 * RATE; k++) x[Math.round(at * RATE) + k] += noise() * amp * Math.exp(-k / (0.0075 * RATE)); };
        x.forEach((_, k) => { x[k] = noise() * 2e-4; });
        then({ strum, thump, C: C.notes, F: F.notes });
        const engine = new InputEngine();
        engine.prepare(RATE);
        engine.setExpectedChord(C.notes);
        engine.on((e) => {
            if (e.type !== 'chordCheck') return;
            const { ok } = judgeStrum(e, prompt);
            out.push(ok ? 'right' : isStrum(e, loud) ? 'wrong' : 'ignored');
            if (ok) loud = e.after;
        });
        for (let i = 0; i + 1024 <= x.length; i += 1024) {
            if (prompt === C && i > 1.6 * RATE) { prompt = F; engine.setExpectedChord(F.notes); }
            const block = x.slice(i, i + 1024);
            engine.onBlock({ left: block, right: block, channels: 2 });
        }
        return out;
    };
    it('is not a wrong chord, even with strings left ringing', () => {
        expect(said(({ strum, thump, C }) => { strum(0.5, C, 2); thump(2, 0.12); })).toEqual(['right', 'ignored']);
        expect(said(({ strum, thump, C }) => { strum(0.5, C.slice(2), 2); strum(0.5, C.slice(0, 2), 4); thump(2, 0.12); })).toEqual(['right', 'ignored']);
        expect(said(({ strum, thump, C }) => { strum(0.5, C, 2); thump(2, 0.05); strum(2.01, [55, 64], 4, 0.04); })).toEqual(['right', 'ignored']);
    });
    it('does not get in the way of the next strum, right or wrong', () => {
        expect(said(({ strum, thump, C, F }) => { strum(0.5, C, 1.9); thump(1.9, 0.12); strum(2.5, F, 4); }).at(-1)).toBe('right');
        expect(said(({ strum, C }) => { strum(0.5, C, 2); strum(2, C, 4); })).toEqual(['right', 'wrong']);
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
