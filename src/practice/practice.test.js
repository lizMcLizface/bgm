import { describe, it, expect } from 'vitest';
import { modalNumeral, DRILL_FAMILIES, modeLabel, splitScaleId, describeChord, homeVoicing, makePrompt, drillItems, keyName, itemId, parseItemId, keyboardNames, spelledOctave, TIERS, MAX_TIER, shapeId, inversionVoicing, figuredNumeral } from './chords';
import { setTier, dismissOffer, pickItemTier, newRecord, recordAnswer, nextItem, shownTier, readyForTempo, STEP_UP, SHAPE_TOP, itemView, applyAnswer, migrateRecords } from './mastery';
import { compareChord } from '../app/session/judge';

const D = 2;

describe('chord spelling', () => {
    it('spells diatonic sevenths in D major from the scale', () => {
        const rows = [1, 2, 3, 4, 5, 6, 7].map((degree) => describeChord({ tonic: D, scaleId: 'Major-1', degree, size: 4 }));
        expect(rows.map((c) => c.symbol)).toEqual(['Dmaj7', 'Em7', 'F♯m7', 'Gmaj7', 'A7', 'Bm7', 'C♯ø7']);
        expect(rows.map((c) => c.numeral)).toEqual(['Imaj7', 'ii7', 'iii7', 'IVmaj7', 'V7', 'vi7', 'viiø7']);
        expect(rows[0].names).toEqual(['D', 'F♯', 'A', 'C♯']);
    });
    it('uses flats where the key has them', () => {
        expect(keyName(1, 'Major-1')).toBe('D♭ Ionian');
        expect(describeChord({ tonic: 0, scaleId: 'Major-6', degree: 3, size: 3 }).symbol).toBe('E♭');
        // six sharps or six flats: spellScale keeps the first it finds, the same as F♯ major (its relative)
        expect(keyName(3, 'Major-6')).toBe('D♯ Aeolian');
        expect(describeChord({ tonic: 5, scaleId: 'Major-1', degree: 4, size: 3 }).names).toEqual(['B♭', 'D', 'F']);
    });
    it('harmonic minor gives a major V and a diminished vii', () => {
        expect(describeChord({ tonic: 9, scaleId: 'Harmonic Minor-1', degree: 5, size: 3 }).symbol).toBe('E');
        expect(describeChord({ tonic: 9, scaleId: 'Harmonic Minor-1', degree: 7, size: 4 }).symbol).toBe('G♯°7');
    });
    it('numbers chords in modes against the major scale', () => {
        const numerals = (tonic, scaleId, size = 3) => [1, 2, 3, 4, 5, 6, 7].map((degree) => describeChord({ tonic, scaleId, degree, size }).numeral);
        expect(numerals(9, 'Major-6')).toEqual(['i', 'ii°', '♭III', 'iv', 'v', '♭VI', '♭VII']);
        expect(numerals(2, 'Major-2')).toEqual(['i', 'ii', '♭III', 'IV', 'v', 'vi°', '♭VII']);
        expect(numerals(5, 'Major-4')).toEqual(['I', 'II', 'iii', '♯iv°', 'V', 'vi', 'vii']);
        expect(numerals(4, 'Harmonic Minor-5', 4)[0]).toBe('I7'); // Phrygian Dominant
        expect(describeChord({ tonic: 2, scaleId: 'Major-2', degree: 4, size: 3 }).key).toBe('D Dorian');
        expect(modalNumeral(1, [0, 4, 7])).toBe('I');
    });
    it('offers the seven-note families with all their modes', () => {
        expect(DRILL_FAMILIES.map((f) => f.family)).toContain('Melodic Minor');
        expect(DRILL_FAMILIES.map((f) => f.family)).not.toContain('Pentatonic');
        expect(DRILL_FAMILIES.every((f) => f.modes.length === 7)).toBe(true);
        expect(modeLabel('Major-1')).toBe('Ionian (major)');
        expect(splitScaleId('Harmonic Minor-5')).toEqual({ family: 'Harmonic Minor', mode: 5 });
    });
    it('names every key for the key and scale', () => {
        expect(keyboardNames(11, 'Major-1')[3]).toBe('D♯'); // B major
        expect(keyboardNames(10, 'Major-1')[3]).toBe('E♭'); // B♭ major
        expect(keyboardNames(8, 'Harmonic Minor-1')[7]).toBe('F𝄪'); // G♯ harmonic minor
        expect(keyboardNames(5, 'Major-1')[1]).toBe('D♭'); // a chromatic note in a flat key
        expect(keyboardNames(7, 'Major-1')[1]).toBe('C♯'); // and in a sharp key
        expect(keyboardNames(6, 'Major-1')[5]).toBe('E♯'); // F♯ major
    });
    it('keeps the octave number with the letter', () => {
        expect(spelledOctave(60, 'B♯')).toBe(3);
        expect(spelledOctave(71, 'C♭')).toBe(5);
        expect(spelledOctave(62, 'C𝄪')).toBe(4);
        expect(spelledOctave(60, 'C')).toBe(4);
    });
    it('voices every chord around middle C, root position', () => {
        for (const tonic of [0, 5, 11]) for (const degree of [1, 4, 7]) {
            const v = homeVoicing(describeChord({ tonic, scaleId: 'Major-1', degree, size: 4 }));
            expect(v[0]).toBeGreaterThanOrEqual(57); expect(v[0]).toBeLessThanOrEqual(68);
            expect(v).toEqual([...v].sort((a, b) => a - b));
        }
    });
});

describe('prompts on the ladder', () => {
    const item = { tonic: D, scaleId: 'Major-1', degree: 1, size: 4 };
    it('tier 1 lights the exact keys and wants them exactly', () => {
        const p = makePrompt(item, 0);
        expect(p.cue.exact).toEqual([62, 66, 69, 73]);
        expect(p.target).toEqual({ mode: 'exact', midis: [62, 66, 69, 73] });
    });
    it('the octave tier outlines the pitch classes and accepts any voicing', () => {
        const p = makePrompt(item, 1);
        expect(p.cue.outline).toEqual([62, 66, 69, 61]);
        expect(compareChord(p.target, [49, 54, 57, 62]).match).toBe(true);
    });
    it('the scale tier dims the scale and marks the root', () => {
        const p = makePrompt(item, 2);
        expect(p.cue.dim).toHaveLength(7);
        expect(p.cue.root).toEqual([62]);
        expect(p.cue.exact).toEqual([]);
    });
    it('the written tiers show names, symbol, numeral and light nothing', () => {
        expect(makePrompt(item, 3).cue.title).toBe('D  F♯  A  C♯');
        expect(makePrompt(item, 4).cue.title).toBe('Dmaj7');
        expect(makePrompt(item, 5).cue).toMatchObject({ title: 'Imaj7', text: 'in D Ionian', exact: [], outline: [], dim: [] });
    });
    it('clamps the tier', () => {
        expect(makePrompt(item, 99).tierId).toBe(TIERS[MAX_TIER].id);
        expect(makePrompt(item, -1).tierId).toBe('keys');
    });
});

describe('drill items', () => {
    it('one key gives seven chords; all keys go round the circle of fifths', () => {
        expect(drillItems({ tonic: D, scaleId: 'Major-1', size: 3 })).toHaveLength(7);
        const all = drillItems({ tonic: 'all', scaleId: 'Major-1', size: 3 });
        expect(all).toHaveLength(84);
        expect(all[7].tonic).toBe(7);
    });
    it('ids round-trip', () => {
        const item = { tonic: 10, scaleId: 'Harmonic Minor-1', degree: 5, size: 4 };
        expect(parseItemId(itemId(item))).toEqual(item);
    });
});

describe('mastery, the old automatic steps (auto)', () => {
    const opts = { maxTier: MAX_TIER, now: 1, auto: true };
    const answer = (r, a) => recordAnswer(r, a, opts);
    it(`steps up after ${STEP_UP} clean answers in a row`, () => {
        let r = newRecord(), change;
        for (let i = 0; i < STEP_UP; i++) ({ record: r, change } = answer(r, { ok: true, clean: true }));
        expect(change).toBe('up');
        expect(r).toMatchObject({ tier: 1, streak: 0 });
    });
    it('a corrected answer breaks the streak', () => {
        let r = newRecord();
        r = answer(r, { ok: true, clean: true }).record;
        r = answer(r, { ok: true, clean: false }).record;
        r = answer(r, { ok: true, clean: true }).record;
        expect(r).toMatchObject({ tier: 0, streak: 1 });
    });
    it('steps down after two misses in the last four', () => {
        let r = newRecord(3);
        r = answer(r, { ok: false, clean: false }).record;
        r = answer(r, { ok: true, clean: true }).record;
        const out = answer(r, { ok: false, clean: false });
        expect(out.change).toBe('down');
        expect(out.record.tier).toBe(2);
    });
    it('never leaves the ladder', () => {
        expect(answer(newRecord(0), { ok: false, clean: false }).record.tier).toBe(0);
        let r = newRecord(MAX_TIER);
        for (let i = 0; i < 5; i++) r = answer(r, { ok: true, clean: true }).record;
        expect(r.tier).toBe(MAX_TIER);
    });
    it('a hinted answer neither builds the streak nor counts as a miss', () => {
        let r = newRecord(2);
        r = answer(r, { ok: true, clean: true }).record;
        r = answer(r, { ok: false, clean: false, hinted: true }).record;
        r = answer(r, { ok: false, clean: false, hinted: true }).record;
        expect(r).toMatchObject({ tier: 2, streak: 0, recent: [true] });
        expect(shownTier(r, 1)).toBe(1);
        expect(shownTier(undefined, 3)).toBe(0);
    });
});

describe('shape and context layers', () => {
    const cInC = drillItems({ tonic: 0, scaleId: 'Major-1', size: 3 })[0]; // C as I
    const cInG = drillItems({ tonic: 7, scaleId: 'Major-1', size: 3 })[3]; // C as IV
    const cInDDorian = drillItems({ tonic: 2, scaleId: 'Major-2', size: 3 })[6]; // C as ♭VII
    const clean = { ok: true, clean: true };
    const answerN = (records, item, n, a = clean) => { for (let i = 0; i < n; i++) records = applyAnswer(records, item, a, { auto: true }).records; return records; };
    it('the same chord in any key or mode is one shape', () => {
        expect(shapeId(cInC)).toBe('shape|0.4.7');
        expect(shapeId(cInG)).toBe(shapeId(cInC));
        expect(shapeId(cInDDorian)).toBe(shapeId(cInC));
        expect(shapeId(drillItems({ tonic: 0, scaleId: 'Major-1', size: 3 })[1])).not.toBe(shapeId(cInC));
    });
    it('the lower tiers are learned once, for every key the shape is met in', () => {
        let records = answerN({}, cInC, STEP_UP * SHAPE_TOP);
        expect(itemView(records, cInC).tier).toBe(SHAPE_TOP);
        expect(records[cInC.id]).toBeUndefined();
        const inG = itemView(records, cInG);
        expect(inG).toMatchObject({ tier: SHAPE_TOP, layer: 'context', seen: 0 });
        records = answerN(records, cInG, STEP_UP);
        expect(itemView(records, cInG).tier).toBe(SHAPE_TOP + 1);
        expect(itemView(records, cInDDorian).tier).toBe(SHAPE_TOP); // the role in D Dorian is still new
    });
    it('misses in a key never push the shape back down', () => {
        let records = answerN({}, cInC, STEP_UP * SHAPE_TOP);
        records = answerN(records, cInG, 4, { ok: false, clean: false });
        expect(itemView(records, cInG).tier).toBe(SHAPE_TOP);
        expect(records[shapeId(cInC)].tier).toBe(SHAPE_TOP);
    });
    it('old per-chord records move to their shapes', () => {
        const old = { [cInC.id]: { ...newRecord(1), seen: 5, clean: 4, last: 10 }, [cInG.id]: { ...newRecord(4), seen: 9, clean: 8, last: 20 } };
        const m = migrateRecords(old);
        expect(m[cInC.id]).toBeUndefined();
        expect(m[cInG.id].tier).toBe(4);
        expect(m[shapeId(cInC)].tier).toBe(SHAPE_TOP);
        expect(migrateRecords(m)).toEqual(m);
    });
});

describe('metronome readiness', () => {
    it('a chord joins the metronome once past lit keys, or when new chords start higher', () => {
        expect(readyForTempo(undefined)).toBe(false);
        expect(readyForTempo(newRecord(0))).toBe(false);
        expect(readyForTempo(newRecord(1))).toBe(true);
        expect(readyForTempo(undefined, 3)).toBe(true);
        expect(readyForTempo(newRecord(0), 3)).toBe(false); // dropped back: learn it untimed again
    });
});

describe('next item', () => {
    const items = drillItems({ tonic: D, scaleId: 'Major-1', size: 3 });
    it('in order goes round', () => {
        expect(nextItem(items, {}, null, 'order').degree).toBe(1);
        expect(nextItem(items, {}, items[6].id, 'order').degree).toBe(1);
        expect(nextItem(items, {}, items[2].id, 'order').degree).toBe(4);
    });
    it('mixed never repeats and favours missed items', () => {
        const records = Object.fromEntries(items.map((i) => [i.id, { ...newRecord(), seen: 6, streak: 5 }]));
        records[items[3].id] = { ...newRecord(), seen: 2, recent: [false, false] };
        let hits = 0, seq = 0;
        const random = () => ((seq = (seq * 9301 + 49297) % 233280) / 233280);
        for (let n = 0; n < 400; n++) {
            const pick = nextItem(items, records, items[0].id, 'mixed', random);
            expect(pick.id).not.toBe(items[0].id);
            if (pick.id === items[3].id) hits++;
        }
        expect(hits).toBeGreaterThan(200);
    });
});

describe('named inversions', () => {
    const items = drillItems({ tonic: 0, scaleId: 'Major-1', size: 3, inversions: 'named' });
    const sevenths = drillItems({ tonic: 0, scaleId: 'Major-1', size: 4, inversions: 'named' });
    const find = (list, degree, inv) => list.find((i) => i.degree === degree && i.inv === inv);
    it('asks every chord in each inversion, a row of seven per inversion', () => {
        expect(items).toHaveLength(21);
        expect(sevenths).toHaveLength(28);
        expect(items[7]).toMatchObject({ degree: 1, inv: 1 });
        expect(parseItemId(items[7].id)).toMatchObject({ degree: 1, inv: 1 });
        expect(drillItems({ tonic: 0, scaleId: 'Major-1', size: 3 })[0].inv).toBeUndefined();
    });
    it('each inversion is its own hand shape', () => {
        expect(shapeId(find(items, 1, 1))).toBe('shape|0.4.7|1');
        expect(shapeId(find(items, 1, 1))).not.toBe(shapeId(find(items, 1, 0)));
    });
    it('voices close, the named tone lowest', () => {
        const c = describeChord(find(items, 1, 0));
        expect(inversionVoicing(c, 0)).toEqual([60, 64, 67]);
        expect(inversionVoicing(c, 1)).toEqual([64, 67, 72]);
        expect(inversionVoicing(c, 2)).toEqual([67, 72, 76]);
        expect(inversionVoicing(describeChord(find(sevenths, 5, 3)), 3)).toEqual([65, 67, 71, 74]); // G7/F
    });
    it('cues the inversion in every tier', () => {
        expect(makePrompt(find(items, 1, 1), 4).cue.title).toBe('C/E');
        expect(makePrompt(find(items, 1, 2), 3).cue.title).toBe('G  C  E');
        expect(makePrompt(find(items, 5, 1), 5).cue.title).toBe('V⁶');
        expect(makePrompt(find(items, 5, 2), 5).cue.title).toBe('V⁶₄');
        expect(makePrompt(find(sevenths, 5, 1), 5).cue.title).toBe('V⁶₅');
        expect(makePrompt(find(sevenths, 2, 3), 5).cue.title).toBe('ii⁴₂');
        expect(makePrompt(find(items, 1, 1), 2).target).toEqual({ mode: 'inversion', pcs: [0, 4, 7], bass: 4 });
        expect(figuredNumeral('Imaj7', 4, 2)).toBe('Imaj⁴₃');
    });
});

describe('left hand', () => {
    const items = drillItems({ tonic: 0, scaleId: 'Major-1', size: 3, inversions: 'named', leftHand: 'root' });
    const cOver = items.find((i) => i.degree === 1 && i.inv === 1); // right hand C/E, left hand C
    it('gives items and shapes of their own, and reads their ids back', () => {
        expect(items).toHaveLength(21);
        expect(cOver.id).toBe('chord|Major-1|0|3|1|1|root');
        expect(parseItemId(cOver.id)).toEqual({ tonic: 0, scaleId: 'Major-1', size: 3, degree: 1, inv: 1, lh: 'root' });
        expect(shapeId(cOver)).not.toBe(shapeId({ tonic: 0, scaleId: 'Major-1', size: 3, degree: 1, inv: 1 }));
        const any = drillItems({ tonic: 0, scaleId: 'Major-1', size: 3, leftHand: 'bass' })[0]; // slash bass without inversions is the root
        expect(any.id).toBe('chord|Major-1|0|3|1||root');
        expect(parseItemId(any.id)).toEqual({ tonic: 0, scaleId: 'Major-1', size: 3, degree: 1, lh: 'root' });
    });
    it('lights the left hand an octave or more below the right', () => {
        const p = makePrompt(cOver, 0);
        expect(p.cue.exact).toEqual([48, 64, 67, 72]);
        expect(p.cue.left).toEqual([48]);
        expect(compareChord(p.target, [48, 64, 67, 72]).match).toBe(true);
    });
    it('judges the hands apart above the lit-keys tier', () => {
        const p = makePrompt(cOver, 4);
        expect(p.cue.title).toBe('C'); // the left hand's root makes it plain C, no slash
        expect(p.cue.hands).toMatch(/root.*1st inversion/);
        expect(compareChord(p.target, [36, 52, 55, 60]).match).toBe(true);
        expect(compareChord(p.target, [52, 55, 60]).match).toBe(false);
        const slash = drillItems({ tonic: 0, scaleId: 'Major-1', size: 3, inversions: 'named', leftHand: 'bass' }).find((i) => i.degree === 1 && i.inv === 1);
        const q = makePrompt(slash, 4);
        expect(q.cue.title).toBe('C/E');
        expect(compareChord(q.target, [40, 64, 67, 72]).match).toBe(true);
        expect(compareChord(q.target, [36, 64, 67, 72])).toMatchObject({ match: false, lowHand: 0 });
    });
});

describe('the level is the player\'s: offers, never silent changes', () => {
    const opts = { maxTier: MAX_TIER, now: 1 };
    const answer = (r, a) => recordAnswer(r, a, opts);
    it('a streak offers less help and keeps the level', () => {
        let r = newRecord(), change;
        for (let i = 0; i < STEP_UP; i++) ({ record: r, change } = answer(r, { ok: true, clean: true }));
        expect(change).toBe('offer-up');
        expect(r).toMatchObject({ tier: 0, offer: 'up' });
        // offered once, not again on every clean answer after
        expect(answer(r, { ok: true, clean: true }).change).toBe(null);
        // a miss lets the offer lapse
        expect(answer(r, { ok: false, clean: false }).record.offer).toBe(null);
    });
    it('misses offer more help', () => {
        let r = newRecord(3);
        r = answer(r, { ok: false, clean: false }).record;
        const out = answer(r, { ok: false, clean: false });
        expect(out.change).toBe('offer-down');
        expect(out.record).toMatchObject({ tier: 3, offer: 'down' });
    });
    it('the player picks any level, or waves the offer away', () => {
        const r = { ...newRecord(1), offer: 'up', streak: 3 };
        expect(setTier(r, 3)).toMatchObject({ tier: 3, offer: null, streak: 0 });
        expect(setTier(r, 0)).toMatchObject({ tier: 0, offer: null });
        expect(dismissOffer(r)).toMatchObject({ tier: 1, offer: null, streak: 0 });
    });
    it('a chord\'s level goes to the layer it belongs to', () => {
        const item = { tonic: 0, scaleId: 'Major-1', degree: 1, size: 3, id: 'chord|Major-1|0|3|1' };
        let recs = pickItemTier({}, item, 4);
        expect(itemView(recs, item).tier).toBe(4);
        recs = pickItemTier(recs, item, 1);
        expect(itemView(recs, item).tier).toBe(1);
    });
});
