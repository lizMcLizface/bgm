import { describe, it, expect } from 'vitest';
import { fretItems, makeFretPrompt, HOMES } from './frets';
import { NECKS } from '../input/positions';
import { voicings } from './changes';

const PROGS = ['I-V-vi-IV', 'canon', 'circle', 'blues'];
const SCALES = ['Major-1', 'Major-6', 'Harmonic Minor-1'];
const item = (instrument, { dir, ...fret }, tonic = 0, scaleId = 'Major-1', chord = 3) =>
    fretItems({ instrument, fret, dir, arp: { chord } }, { tonics: [tonic], scaleId, patterns: ['changes'] })[0];
/** Every voiced setting there is: instrument, string set, fret, chord size, key, scale. */
function* voiced(progs = PROGS) {
    for (const instrument of ['guitar', 'bass']) for (const chord of [3, 4]) for (let set = 0; set <= NECKS[instrument].strings.length - chord; set++)
        for (const [home] of HOMES) for (const progression of progs) for (const scaleId of SCALES) for (let tonic = 0; tonic < 12; tonic++)
            yield item(instrument, { chords: 'voiced', voiceStrings: set, home, progression }, tonic, scaleId, chord);
}

describe('chord changes, voice led', () => {
    it('holds every chord on the chosen strings, all its notes, in a shape a hand can reach', () => {
        for (const it of voiced()) {
            const p = makeFretPrompt(it, 0), size = it.strings.length, bad = [];
            p.groups.forEach((g) => {
                const at = p.places.slice(g.from, g.to + 1), held = at.map((x) => x.fret).filter(Boolean);
                if (at.map((x) => x.string).sort().join() !== it.strings.join()) bad.push('strings');
                if (new Set(p.steps.slice(g.from, g.to + 1).map(([m]) => m % 12)).size !== size) bad.push('notes');
                if (held.length && Math.max(...held) - Math.min(...held) > 5) bad.push('span');
                // only the index and ring fingers lie flat, the ring finger over three strings at most
                const over = (n) => at.filter((x) => x.finger === n).length;
                if (over(4) > 1 || over(2) > 1 || over(3) > 3) bad.push('fingers');
                if (at.some((x) => (x.fret === 0) !== (x.finger === 0))) bad.push('open');
                if (at.reduce((a, x) => a + x.fret, 0) / size - it.home > 6) bad.push('drifts');
            });
            p.steps.forEach(([m], i) => { if (i && m === p.steps[i - 1][0]) bad.push('twice'); });
            expect([it.id, bad]).toEqual([it.id, []]);
        }
    });
    it('moves the voices less than going from root position to root position', () => {
        let led = 0, blocks = 0;
        for (const it of voiced(['I-V-vi-IV'])) {
            if (it.strings.length !== 3) continue;
            const p = makeFretPrompt(it, 0), tones = p.groups.map((g) => p.steps.slice(g.from, g.to + 1).map(([m]) => m).sort((a, b) => a - b));
            for (let i = 1; i < tones.length; i++) { led += tones[i].reduce((a, m, k) => a + Math.abs(m - tones[i - 1][k]), 0) / 3; blocks++; }
        }
        expect(led / blocks).toBeLessThan(2.6);
    });
    it('is asked once, whatever positions the scale is set to', () => {
        expect(fretItems({ instrument: 'guitar', fret: { chords: 'voiced', position: 'all' } }, { tonics: [0], scaleId: 'Major-1', patterns: ['changes'] })).toHaveLength(1);
    });
    it('knows the three inversions of a triad on a string set', () => {
        const shapes = voicings({ root: 0, pcs: [0, 4, 7] }, [3, 4, 5], NECKS.guitar).map((s) => s.map((p) => p.fret).join(' '));
        expect(shapes).toEqual(expect.arrayContaining(['0 1 0', '5 5 3', '9 8 8']));
    });
});

describe('fingers for what is played', () => {
    const fingers = (it) => makeFretPrompt(it, 0).places.map((p) => p.finger);
    it('takes two notes at one fret with two fingers high up the diagonal, not the little finger twice', () => {
        expect(fingers(item('guitar', { path: 'diagonal', position: 6 })).slice(8, 10)).not.toEqual([4, 4]);
    });
});

describe('going round again', () => {
    it('carries on from the last chord, never on the note just played', () => {
        for (const chords of ['line', 'voiced']) for (const dir of ['updown', 'up', 'down']) for (let tonic = 0; tonic < 12; tonic++) {
            const it = item('guitar', { chords, dir, path: 'position' }, tonic);
            const a = makeFretPrompt(it, 0), b = makeFretPrompt(it, 0, { carry: a.end });
            const last = a.steps.at(-1)[0], next = b.steps[0][0];
            expect([it.id, next]).not.toEqual([it.id, last]);
            if (dir === 'updown') expect([it.id, Math.abs(next - last) <= 24]).toEqual([it.id, true]);
        }
    });
    it('plays the same as one run of two rounds', () => {
        for (const chords of ['line', 'voiced']) {
            const one = item('guitar', { chords }), two = item('guitar', { chords, rounds: 2 });
            const a = makeFretPrompt(one, 0), b = makeFretPrompt(one, 0, { carry: a.end });
            expect(makeFretPrompt(two, 0).steps).toEqual([...a.steps, ...b.steps]);
        }
    });
});

describe('a line that goes one way', () => {
    it('takes every chord up, or every chord down', () => {
        for (const dir of ['up', 'down']) for (let tonic = 0; tonic < 12; tonic++) {
            const p = makeFretPrompt(item('guitar', { dir }, tonic), 0), midis = p.steps.flat();
            p.groups.forEach((g) => { for (let i = g.from + 1; i <= g.to; i++) expect(Math.sign(midis[i] - midis[i - 1])).toBe(dir === 'up' ? 1 : -1); });
        }
    });
    it('starts every chord higher than the one before (lower, going down), through the whole progression (a bass position is too small for that)', () => {
        for (const instrument of ['guitar', 'bass']) for (const dir of ['up', 'down']) for (const path of ['position', 'diagonal']) for (let position = 0; position < 7; position++) for (let tonic = 0; tonic < 12; tonic++) {
            const p = makeFretPrompt(item(instrument, { dir, path, position }, tonic), 0), midis = p.steps.flat(), way = dir === 'up' ? 1 : -1;
            const starts = p.groups.map((g) => midis[g.from]), resets = starts.slice(1).filter((m, i) => (m - starts[i]) * way <= 0).length;
            expect([instrument, dir, path, position, tonic, resets <= (instrument === 'guitar' ? 0 : 2)]).toEqual([instrument, dir, path, position, tonic, true]);
            midis.forEach((m, i) => { if (i) expect(m).not.toBe(midis[i - 1]); });
        }
        const names = (dir) => makeFretPrompt(item('guitar', { dir, path: 'position', position: 6 }), 0).steps.map(([m]) => 'C.D.EF.G.A.B'[m % 12]).join('');
        expect(names('up')).toBe('CEGCDGBDEACEFACF');
    });
    it('begins, and begins again, on the root of the chord', () => {
        for (const dir of ['up', 'down', 'updown', 'downup']) for (const progression of ['I-V-vi-IV', 'vi-IV-I-V', 'ii-V-I']) for (let tonic = 0; tonic < 12; tonic++) for (let position = 0; position < 7; position++) {
            const p = makeFretPrompt(item('guitar', { dir, progression, path: 'position', position, rounds: 4 }, tonic), 0), midis = p.steps.flat();
            const root = (g) => p.names.indexOf(g.label.match(/^[A-G][♯♭]?/)[0]), at = [dir, progression, tonic, position];
            p.groups.forEach((g, i) => {
                const over = i === 0 || (dir === 'up' && midis[g.from] <= midis[p.groups[i - 1].from]) || (dir === 'down' && midis[g.from] >= midis[p.groups[i - 1].from]);
                if (over) expect([...at, g.label, midis[g.from] % 12]).toEqual([...at, g.label, root(g)]);
            });
        }
    });
    it('can be kept to the high strings', () => {
        const p = makeFretPrompt(item('guitar', { lineStrings: 0 }), 0);
        expect(Math.min(...p.places.map((x) => x.string))).toBeGreaterThanOrEqual(2);
    });
});
