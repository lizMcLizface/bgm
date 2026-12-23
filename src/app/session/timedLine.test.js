import { describe, it, expect } from 'vitest';
import { evenLine, tolerances, createLineJudge, summarizeLine } from './timedLine';
import { newTempo, climb } from './tempoLadder';
import { scaleSteps } from '../../practice/scales';
import { scaleRun, SCALE_PATTERNS } from '../../input/drills';
import { NECKS, SCALES } from '../../input/positions';

const C = [60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60];
/** A judge at `bpm`, `per` notes a beat, starting at 10 s. */
const setUp = (steps, { bpm = 60, per = 2, ...rest } = {}) => {
    const line = evenLine(steps, per), timeOf = (beat) => 10 + (beat * 60) / bpm;
    return { line, timeOf, judge: createLineJudge(line, { timeOf, spacing: 60 / bpm / per, ...rest }) };
};
/** Plays every note `off(i)` seconds from its time (null: left out). */
const play = ({ line, timeOf, judge }, off = () => 0, shift = 0) => {
    line.forEach((s, i) => { const o = off(i); if (o != null) for (const m of s.midis) judge.press(m + shift, timeOf(s.at) + o, 0.5); });
    judge.close(1e6);
    return summarizeLine(judge);
};

describe('a line against the metronome', () => {
    it('passes one played in time, with a little human spread', () => {
        const s = play(setUp(C.map((m) => [m])), (i) => (i % 2 ? 0.03 : -0.02));
        expect(s).toMatchObject({ notes: 15, hit: 15, inTime: 15, missed: 0, extra: 0, spot: null, outcome: 'clean' });
    });
    it('says which notes were missed, late or extra, and where the trouble sits', () => {
        const run = setUp(C.map((m) => [m]));
        run.judge.press(66, run.timeOf(2) + 0.01); // F♯ beside the G
        const s = play(run, (i) => (i === 5 ? null : i === 6 ? 0.2 : 0));
        expect(s.steps[5].status).toBe('missed');
        expect(s.steps[6]).toMatchObject({ status: 'off' });
        expect(s.extras).toEqual([4]);
        expect(s.spot).toEqual({ from: 4, to: 6 });
        expect(s.outcome).toBe('fair');
    });
    it('calls a pass nobody could follow rough, and one evenly late a lean, not a tempo too fast', () => {
        expect(play(setUp(C.map((m) => [m])), (i) => (i % 3 ? 0 : null)).outcome).toBe('rough');
        const late = play(setUp(C.map((m) => [m])), () => 0.16);
        expect(late).toMatchObject({ hit: 15, inTime: 0, lean: 'late', outcome: 'fair' });
        expect(play(setUp(C.map((m) => [m])), (i) => (i % 2 ? 0.2 : -0.2))).toMatchObject({ lean: null, outcome: 'rough' });
        expect(late.mean).toBeCloseTo(0.16);
    });
    it('takes the line in any octave, but one octave for the whole line', () => {
        const right = scaleSteps({ tonic: 0, scaleId: 'Major-1', pattern: 'scale', octaves: 1, hands: 'both' });
        expect(play(setUp(right, { anyOctave: true }), () => 0, -12).outcome).toBe('clean');
        expect(play(setUp(right), () => 0, -12).outcome).toBe('rough');
        const mixed = setUp(C.map((m) => [m]), { anyOctave: true });
        mixed.line.forEach((s, i) => mixed.judge.press(s.midis[0] + (i < 8 ? 0 : 12), mixed.timeOf(s.at)));
        mixed.judge.close(1e6);
        expect(summarizeLine(mixed.judge).outcome).toBe('rough');
    });
    it('keeps the window off the neighbours at speed', () => {
        for (const spacing of [1, 0.5, 0.25, 0.125]) expect(tolerances(spacing).window).toBeLessThan(spacing);
        // a trill: each press goes to its own note
        expect(play(setUp([[60], [62], [60], [62], [60]], { bpm: 120, per: 4 }), () => 0.03).outcome).toBe('clean');
    });
});

describe('a guitar run through the same judge', () => {
    it('judges every scale motion the input page knows, by pitch', () => {
        for (const { id } of SCALE_PATTERNS) {
            const { targets } = scaleRun({ neck: NECKS.guitar, tonic: 9, steps: SCALES.minorPentatonic.steps, pattern: id });
            const run = setUp(targets.map((t) => ({ midis: [t.midi], places: [{ string: t.string, fret: t.fret }] })), { bpm: 90 });
            expect(run.line[0].places[0]).toEqual({ string: targets[0].string, fret: targets[0].fret });
            expect([id, play(run, (i) => (i % 2 ? 0.05 : 0.02)).outcome]).toEqual([id, 'clean']);
        }
    });
    it('takes back a ghost touch and a misread attack', () => {
        const run = setUp([[45], [48], [50], [52]]), t = run.timeOf(0.5);
        run.judge.press(57, t); // the attack read an octave up, then corrected
        expect(run.judge.best.extras).toHaveLength(1);
        run.judge.withdraw(57, t);
        expect(run.judge.best.extras).toHaveLength(0);
        run.judge.press(48, t - 0.1); // a touch before the pluck
        run.judge.withdraw(48, t - 0.1);
        expect(play(run)).toMatchObject({ hit: 4, extra: 0, outcome: 'clean' });
    });
    it('counts a note taken back after its window as missed', () => {
        const run = setUp([[45], [48]]);
        run.judge.press(45, run.timeOf(0));
        run.judge.close(run.timeOf(0.5));
        run.judge.withdraw(45, run.timeOf(0));
        expect(summarizeLine(run.judge).steps[0].status).toBe('missed');
    });
});

describe('tempo ladder', () => {
    const target = 80;
    it('climbs a step per clean pass and stops at the target', () => {
        let t = newTempo(70);
        const seen = [];
        for (let i = 0; i < 3; i++) { const r = climb(t, 'clean', { target }); t = r.tempo; seen.push([r.change, t.bpm]); }
        expect(seen).toEqual([['up', 75], ['up', 80], ['target', 80]]);
        expect(t.best).toBe(80);
    });
    it('eases back only after two rough passes in a row', () => {
        const one = climb(newTempo(70), 'rough', { target });
        expect(one).toMatchObject({ change: null, tempo: { bpm: 70 } });
        expect(climb(climb(one.tempo, 'fair', { target }).tempo, 'rough', { target }).change).toBe(null);
        expect(climb(one.tempo, 'rough', { target })).toMatchObject({ change: 'down', tempo: { bpm: 65, rough: 0 } });
    });
    it('leaves the tempo alone when it is switched off, but remembers the best', () => {
        expect(climb(newTempo(70), 'clean', { target, auto: false })).toEqual({ change: null, tempo: { bpm: 70, best: 70, rough: 0 } });
    });
});
