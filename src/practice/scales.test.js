import { describe, it, expect } from 'vitest';
import { patternDegrees, scaleSteps, scaleItems, makeScalePrompt, fingeringLine, stepFingers, startScaleAttempt, scaleStep, describeScaleMiss, describeSlips, scaleMarks, evenness, describeEvenness, liveCue, cueAt, describePass, octavesFor, arpeggioDegrees, keyFifthsFor, DEFAULT_SC } from './scales';

const names = (midis) => midis.map((m) => ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][m % 12]).join(' ');
const C = { tonic: 0, scaleId: 'Major-1', octaves: 1, hands: 'right' };
const play = (prompt, keys, gap = 250, opts = { strict: true }) => {
    let a = startScaleAttempt(prompt.target, opts), t = 0;
    for (const k of keys) { for (const m of [].concat(k)) a = scaleStep(a, { type: 'on', midi: m, time: t }); for (const m of [].concat(k)) a = scaleStep(a, { type: 'off', midi: m, time: t + 100 }); t += gap; }
    return a;
};

describe('scale patterns', () => {
    it('runs up and down, in thirds, in groups and as an arpeggio', () => {
        expect(names(scaleSteps({ ...C, pattern: 'scale' }).flat())).toBe('C D E F G A B C B A G F E D C');
        expect(names(scaleSteps({ ...C, pattern: 'thirds' }).flat())).toBe('C E D F E G F A G B A C A B G A F G E F D E C');
        expect(names(scaleSteps({ ...C, pattern: 'groups3' }).flat())).toBe('C D E D E F E F G F G A G A B A B C B A B A G A G F G F E F E D E D C');
        expect(names(scaleSteps({ ...C, pattern: 'arpeggio', octaves: 2 }).flat())).toBe('C E G C E G C G E C G E C');
        expect(patternDegrees('scale', 2)).toHaveLength(29);
    });
    it('puts the hands an octave apart, or mirrors them in contrary motion', () => {
        const both = scaleSteps({ ...C, pattern: 'scale', hands: 'both' });
        expect(both[1]).toEqual([50, 62]);
        const contrary = scaleSteps({ ...C, pattern: 'scale', hands: 'contrary', octaves: 2 });
        expect(contrary).toHaveLength(15); // one octave
        expect(contrary[1]).toEqual([47, 62]); // B below the left C, D above the right C
        expect(contrary[7]).toEqual([36, 72]);
        expect(octavesFor({ hands: 'contrary', octaves: 2 })).toBe(1);
    });
    it('spells a flat key and makes one item per pattern and key', () => {
        const p = makeScalePrompt({ ...C, tonic: 5, pattern: 'scale' }, 2);
        expect(p.scaleNotes.join(' ')).toBe('F G A B♭ C D E');
        const items = scaleItems({ patterns: ['scale', 'thirds'], octaves: 2, hands: 'right' }, { tonics: [0, 7], scaleId: 'Major-1' });
        expect(items.map((i) => i.id)).toEqual(['sc|Major-1|0|scale|2|right', 'sc|Major-1|0|thirds|2|right', 'sc|Major-1|7|scale|2|right', 'sc|Major-1|7|thirds|2|right']);
    });
});

describe('scale judge', () => {
    const item = { ...C, pattern: 'scale' };
    it('passes the run as written at the lit-keys tier, and lights the next key', () => {
        const p = makeScalePrompt(item, 0);
        const a = play(p, p.steps);
        expect(a.result).toMatchObject({ ok: true, shift: 0 });
        expect(a.result.onsets).toHaveLength(15);
        const half = play(p, p.steps.slice(0, 3));
        expect(liveCue(p, half).exact).toEqual([65]);
        // an octave up is wrong when the keys are lit
        expect(play(p, p.steps.map((s) => s.map((m) => m + 12))).result.ok).toBe(false);
    });
    it('takes any octave past the lit keys, and names the first wrong note', () => {
        const p = makeScalePrompt(item, 3);
        expect(play(p, p.steps.map((s) => s.map((m) => m - 12))).result).toMatchObject({ ok: true, shift: -12 });
        const keys = p.steps.map((s) => s[0]);
        keys[4] = 66; // F♯ instead of G
        const miss = play(p, keys).result;
        expect(miss).toMatchObject({ ok: false, at: 4, want: [67], wrong: 66 });
        expect(describeScaleMiss(miss, p)).toBe('5th note of 15 should be G, not F♯');
    });
    it('takes the two hands of a step in either order, and fails a key from the wrong step', () => {
        const p = makeScalePrompt({ ...item, hands: 'both' }, 1);
        const swapped = p.steps.map((s) => [...s].reverse());
        expect(play(p, swapped).result.ok).toBe(true);
        expect(play(p, swapped).result.onsets).toHaveLength(15);
        const early = [p.steps[0], [p.steps[1][0], p.steps[2][1]]];
        expect(play(p, early).result).toMatchObject({ ok: false, at: 1 });
    });
    it('plays on through a slip: marked, counted, and the run waits for the right key', () => {
        const p = makeScalePrompt(item, 3), keys = p.steps.map((s) => s[0]);
        const loose = { strict: false };
        // F♯ slips in before the G, then the run carries on
        const slipped = [...keys.slice(0, 4), 66, ...keys.slice(4)];
        const half = play(p, slipped.slice(0, 5), 250, loose);
        expect(half.result).toBe(null);
        expect(half.slips).toEqual([{ at: 4, want: [67], wrong: 66 }]);
        const r = play(p, slipped, 250, loose).result;
        expect(r).toMatchObject({ ok: true, clean: false });
        expect(describeSlips(r.slips, p)).toBe('1 slip: the 5th note (G, not F♯)');
        expect(scaleMarks(r)[66]).toBe('wrong');
        expect(scaleMarks(r)[67]).toBe('right');
        expect(play(p, keys, 250, loose).result).toMatchObject({ ok: true, clean: true });
        // more than 15% of the steps slipped (and at least three): played, but counted as missed
        const rough = keys.flatMap((k, i) => (i % 4 === 1 ? [k + 1, k] : [k]));
        expect(play(p, rough, 250, loose).result).toMatchObject({ ok: false, clean: false });
    });
});

describe('evenness', () => {
    it('measures the spread of the gaps and finds the hiccup', () => {
        const p = makeScalePrompt({ ...C, pattern: 'scale' }, 0);
        const onsets = Array.from({ length: 15 }, (_, i) => i * 250 + (i >= 3 ? 120 : 0)); // a late F (the thumb under)
        const e = evenness(onsets);
        expect(e).toMatchObject({ perMinute: 240, typical: 0, worst: 3 });
        expect(e.devs[2]).toBeCloseTo(0.48);
        expect(describeEvenness(e, p)).toBe('Very steady at about 240 notes a minute: most notes came within a twentieth of a beat of a steady pulse. One stumble: a pause before the 4th note (F), where the right-hand thumb passes under finger 3.');
        const wobbly = Array.from({ length: 15 }, (_, i) => i * 250 + (i % 2 ? 60 : 0));
        expect(describeEvenness(evenness(wobbly), p)).toMatch(/^A little uneven at about \d+ notes a minute: most notes came within (a fifth|a quarter|half) of a beat/);
        expect(evenness([0, 100])).toBe(null);
    });
});

describe('scale fingering', () => {
    it('writes the fingering out, marks the crossings, and lights the next finger', () => {
        const p = makeScalePrompt({ ...C, pattern: 'scale' }, 0);
        const [line] = fingeringLine(p);
        expect(line).toMatchObject({ hand: 'right', mirrored: true });
        expect(line.fingers.map((x) => `${x.cross ? '^' : ''}${x.f}`).join(' ')).toBe('1 2 3 ^1 2 3 4 5');
        expect(stepFingers(p, 3)).toEqual({ 65: '1' });
        const both = makeScalePrompt({ ...C, pattern: 'scale', hands: 'both' }, 0);
        expect(stepFingers(both, 0)).toEqual({ 48: '5', 60: '1' });
        // the scale in one octave shows each key's finger
        expect(makeScalePrompt({ ...C, pattern: 'scale' }, 1).cue.fingers).toMatchObject({ 60: '1', 64: '3', 65: '1', 71: '4' });
        expect(makeScalePrompt({ ...C, pattern: 'scale' }, 1, { fingers: false }).cue.fingers).toEqual({});
    });
});

describe('arpeggios with more to them', () => {
    it('shapes', () => {
        expect(arpeggioDegrees({ degree: 0, chord: 3, inv: 0, shape: 'straight' }, 1)).toEqual([0, 2, 4, 7, 4, 2, 0]);
        const alberti = arpeggioDegrees({ degree: 0, chord: 3, inv: 0, shape: 'alberti' }, 1);
        expect(alberti.slice(0, 4)).toEqual([0, 4, 2, 4]);
    });
    it('the plain arpeggio keeps its old id, others get their own', () => {
        const at = { tonics: [0], scaleId: 'Major-1' };
        const [plain] = scaleItems({ ...DEFAULT_SC, patterns: ['arpeggio'] }, at);
        expect(plain.id).toBe(scaleItems({ ...DEFAULT_SC, patterns: ['arpeggio'], arp: undefined }, at)[0].id);
        expect(plain.id).not.toMatch(/alberti|broken/);
        const many = scaleItems({ ...DEFAULT_SC, patterns: ['arpeggio'], arp: { ...DEFAULT_SC.arp, degrees: 'all', chord: 4 } }, at);
        expect(many).toHaveLength(7);
        expect(new Set(many.map((i) => i.id)).size).toBe(7);
    });
    it('key signatures', () => {
        expect(keyFifthsFor(7, 'Major-1')).toBe(1);
        expect(keyFifthsFor(9, 'Major-6')).toBe(0);
    });
});

describe('a pass against the metronome', () => {
    it('is told in words, with the thumb crossing where the trouble was', () => {
        const p = makeScalePrompt({ ...C, pattern: 'scale' }, 0);
        const on = (i) => ({ offset: 0, status: i === 3 ? 'missed' : 'on' });
        const base = { notes: 15, hit: 14, inTime: 13, missed: 1, extra: 1, mean: 0.04, steps: p.steps.map((_, i) => on(i)), extras: [3] };
        expect(describePass({ ...base, spot: { from: 3, to: 4 } }, p)).toBe('13 of 15 in time, 1 missed, 1 extra, 40 ms late on average. Trouble around the 4th to 5th notes (F G), where the right-hand thumb passes under finger 3.');
        expect(describePass({ ...base, hit: 0, extra: 0 }, p)).toBe('Nothing played.');
        expect(describePass({ ...base, hit: 0, extra: 9 }, p)).toMatch(/^None of the notes/);
        expect(describePass({ ...base, hit: 15, inTime: 4, missed: 0, extra: 0, mean: 0.15, lean: 'late', spot: null }, p)).toMatch(/Even, but late all the way/);
    });
    it('lights the step the clock has reached', () => {
        const p = makeScalePrompt({ ...C, pattern: 'scale' }, 0);
        expect(cueAt(p, 2).exact).toEqual([64]);
        expect(cueAt(p, 15).exact).toEqual([]);
    });
});
