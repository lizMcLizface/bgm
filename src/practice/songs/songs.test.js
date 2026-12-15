import { describe, it, expect } from 'vitest';
import { parsePitch, parseHand, barLength, barStarts, songSteps, buildSong } from './model';
import { LIBRARY } from './library';
import { readMidi, songFromMidi, snap, splitHands } from './midiFile';
import { estimateDifficulty } from './difficulty';

describe('song text', () => {
    it('reads pitches, lengths, chords, rests and ties', () => {
        expect([parsePitch('C4'), parsePitch('F#4'), parsePitch('Bb3'), parsePitch('A0')]).toEqual([60, 66, 58, 21]);
        const { notes, bars } = parseHand('C4+E4/q. D4/e | G4/h~ G4/q r/q', 'right');
        expect(notes).toEqual([
            { midi: 60, start: 0, dur: 1.5, hand: 'right' }, { midi: 64, start: 0, dur: 1.5, hand: 'right' },
            { midi: 62, start: 1.5, dur: 0.5, hand: 'right' }, { midi: 67, start: 2, dur: 3, hand: 'right' },
        ]);
        expect(bars).toEqual([2, 4]);
    });
    it('has every built-in bar the length of its time signature (the upbeat and the last bar may be short)', () => {
        for (const song of LIBRARY) {
            const len = barLength(song);
            for (const [hand, bars] of Object.entries(song.written)) {
                bars.forEach((b, i) => {
                    const want = i === 0 && song.pickup ? song.pickup : len;
                    expect(i === bars.length - 1 ? b <= want + 1e-6 : Math.abs(b - want) < 1e-6, `${song.id} ${hand} bar ${i + 1}: ${b}`).toBe(true);
                });
            }
        }
    });
    it('groups what starts together into steps, and finds the bars', () => {
        const song = LIBRARY.find((s) => s.id === 'minuet-g');
        const steps = songSteps(song, 'both');
        expect(steps[0]).toMatchObject({ start: 0, midis: [55, 59, 62, 74], bar: 0 });
        expect(songSteps(song, 'right')[1]).toMatchObject({ start: 1, midis: [67] });
        expect(barStarts(song)).toHaveLength(16);
        const elise = LIBRARY.find((s) => s.id === 'fur-elise');
        expect(barStarts(elise).slice(0, 3)).toEqual([0, 0.5, 2]);
    });
});

// a two-track MIDI file: tempo 100, 3/4, G major; right hand D5 then G4; left hand G3 under the first
function smf() {
    const vlq = (n) => { const out = [n & 0x7f]; while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80); return out; };
    const track = (events) => { const body = events.flat(); return [0x4d, 0x54, 0x72, 0x6b, 0, 0, (body.length >> 8) & 0xff, body.length & 0xff, ...body]; };
    const us = Math.round(60e6 / 100);
    const t0 = track([[0, 0xff, 0x03, 4, ...[...'Test'].map((c) => c.charCodeAt(0))], [0, 0xff, 0x51, 3, us >> 16, (us >> 8) & 0xff, us & 0xff], [0, 0xff, 0x58, 4, 3, 2, 24, 8], [0, 0xff, 0x59, 2, 1, 0],
        [0, 0x90, 74, 80], [...vlq(480), 0x80, 74, 0], [0, 0x90, 67, 80], [...vlq(470), 67, 0], [0, 0xff, 0x2f, 0]]); // running status, velocity 0 as off, slightly early
    const t1 = track([[0, 0x91, 55, 70], [...vlq(960), 0x81, 55, 0], [0, 0xff, 0x2f, 0]]);
    return new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2, 0x01, 0xe0, ...t0, ...t1]).buffer;
}

describe('MIDI files', () => {
    it('reads tracks, tempo, time and key, with running status', () => {
        const { division, events } = readMidi(smf());
        expect(division).toBe(480);
        expect(events.filter((e) => e.type === 'on')).toHaveLength(3);
        const song = songFromMidi(smf(), 'test.mid');
        expect(song).toMatchObject({ title: 'Test', bpm: 100, beats: 3, unit: 4, keyFifths: 1 });
        expect(song.notes).toEqual([
            { midi: 55, start: 0, dur: 2, vel: 70 / 127, hand: 'left' }, { midi: 74, start: 0, dur: 1, vel: 80 / 127, hand: 'right' },
            { midi: 67, start: 1, dur: 1, vel: 80 / 127, hand: 'right' },
        ]);
    });
    it('snaps to 16ths and triplets, and splits one stream between the hands', () => {
        expect([snap(0.26), snap(0.34), snap(0.98)]).toEqual([0.25, 0.333333, 1]);
        const notes = [[0, 72], [0, 48], [0, 52], [1, 74], [1, 50], [2, 76], [2, 47]].map(([start, midi]) => ({ start, midi, dur: 1 }));
        const split = splitHands(notes);
        expect(split.filter((n) => n.hand === 'right').map((n) => n.midi).sort()).toEqual([72, 74, 76]);
    });
});

describe('difficulty', () => {
    it('puts the starter set in a sensible order and says why', () => {
        const levels = Object.fromEntries(LIBRARY.map((s) => [s.id, estimateDifficulty(s).level]));
        expect(levels).toEqual({ 'au-clair': 1, twinkle: 1, 'ode-to-joy': 2, 'minuet-g': 2, 'fur-elise': 4 });
        const elise = estimateDifficulty(LIBRARY.find((s) => s.id === 'fur-elise'));
        expect(elise.reasons.join(' ')).toMatch(/quick notes|notes a second/);
    });
    it('rates one hand on its own lower than both', () => {
        const song = LIBRARY.find((s) => s.id === 'minuet-g');
        expect(estimateDifficulty(song, 'right').score).toBeLessThan(estimateDifficulty(song, 'both').score);
    });
});

import { splitLength, layoutSong, vexKey, keySpec } from './notation';
import { keyboardNames } from '../chords';

describe('notation layout', () => {
    it('writes lengths as notes, dots and triplets', () => {
        const codes = (len) => splitLength(len).map((p) => `${p.code}${'.'.repeat(p.dots)}${p.triplet ? 't' : ''}`).join(' ');
        expect(codes(3)).toBe('h.');
        expect(codes(2.5)).toBe('h 8');
        expect(codes(1 / 3)).toBe('8t');
        expect(codes(0.75)).toBe('8.');
    });
    it('spells in the key and names the key signature', () => {
        expect(vexKey(66, keyboardNames(7, 'Major-1'))).toBe('f#/4');
        expect(vexKey(70, keyboardNames(5, 'Major-1'))).toBe('bb/4');
        expect([keySpec(1), keySpec(-3), keySpec(0)]).toEqual(['G', 'Eb', 'C']);
    });
    it('fills bars with chords and rests, and ties a note over the bar line', () => {
        const minuet = layoutSong(LIBRARY.find((s) => s.id === 'minuet-g'));
        expect(minuet).toHaveLength(16);
        expect(minuet[0].staves.left.map((i) => `${i.keys.join('+')}/${i.code}`)).toEqual(['g/3+b/3+d/4/h', 'a/3/q']);
        expect(minuet[2].staves.right.map((i) => i.keys[0])).toEqual(['e/5', 'c/5', 'd/5', 'e/5', 'f#/5']);
        const elise = layoutSong(LIBRARY.find((s) => s.id === 'fur-elise'));
        expect(elise[0].len).toBe(0.5);
        expect(elise[0].staves.left.map((i) => `${i.rest ? 'r' : i.keys}/${i.code}`)).toEqual(['r/8']);
        expect(elise[2].staves.right.map((i) => (i.rest ? 'r' : i.keys[0]))).toEqual(['a/4', 'r', 'c/4', 'e/4', 'a/4']);
        const tied = layoutSong(buildSong({ id: 't', title: 't', beats: 4, unit: 4, right: 'C4/h. C5/h~ C5/h' }));
        expect(tied[0].staves.right.map((i) => [i.code, i.dots, i.tieOut])).toEqual([['h', 1, false], ['q', 0, true]]);
        expect(tied[1].staves.right.map((i) => [i.code, i.tieIn])).toEqual([['h', true], ['q', false]]);
    });
});

import { startRun, runStep, summarizeRun, accompaniment } from './songPlay';

describe('wait mode', () => {
    const song = LIBRARY.find((s) => s.id === 'minuet-g');
    it('waits for every key of a step, counts wrong notes per bar, and does not block on them', () => {
        const steps = songSteps(song, 'both', { to: 3 });
        let run = startRun(steps), what;
        const on = (midi) => ({ run, what } = runStep(run, { type: 'on', midi }));
        on(74); on(55); on(59);
        expect(run.index).toBe(0);
        on(61); // wrong: not in the chord
        expect(what).toBe('wrong');
        on(62);
        expect(what).toBe('step');
        expect(run.index).toBe(1);
        for (const s of steps.slice(1)) for (const m of s.midis) on(m);
        expect(run.done).toBe(true);
        expect(summarizeRun(run)).toEqual({ bars: 1, clean: 0, wrong: 1, trouble: [{ bar: 1, wrong: 1 }] });
    });
    it('sounds the other hand from this step to the next', () => {
        const steps = songSteps(song, 'right'), left = song.notes.filter((n) => n.hand === 'left');
        expect(accompaniment(steps, 0, left).map((n) => n.midi)).toEqual([55, 59, 62]);
        expect(accompaniment(steps, 1, left).map((n) => n.midi)).toEqual([]); // G4 on beat 2: the left hand holds
        expect(accompaniment(steps, 3, left).map((n) => n.midi)).toEqual([57]); // B4 on beat 3: the left hand's A
        expect(accompaniment(steps, 5, left).map((n) => n.midi)).toEqual([59]); // bar 2: B3
    });
});

import { leadIn, metronomeFor, createTimedJudge, summarizeTimed, describeOffset, speedUp } from './timedSong';

describe('playing in time', () => {
    const minuet = LIBRARY.find((s) => s.id === 'minuet-g'), elise = LIBRARY.find((s) => s.id === 'fur-elise');
    it('counts in a bar, and puts an upbeat at the end of the bar before', () => {
        expect(leadIn(minuet, songSteps(minuet, 'right'))).toBe(3);
        expect(leadIn(elise, songSteps(elise, 'right'))).toBe(2.5); // a 3/8 bar, then two 16ths before the downbeat
        expect(leadIn(minuet, songSteps(minuet, 'right', { from: 3, to: 6 }))).toBe(3);
        expect(metronomeFor(elise, 1)).toEqual({ bpm: 132, beatsPerBar: 3 });
    });
    it('matches presses to the nearest note of that pitch, and counts missed, extra and off-time notes per bar', () => {
        const steps = songSteps(minuet, 'right', { to: 6 }); // D5/q G4/8 A4/8 B4/8 C5/8 | D5/q G4/q G4/q
        const judge = createTimedJudge(steps, (q) => q * 0.5); // 120 bpm, from 0
        expect(judge.press(74, 0.03)).toMatchObject({ offset: expect.closeTo(0.03) });
        expect(judge.press(67, 0.5 + 0.2)).toMatchObject({ offset: expect.closeTo(0.2) }); // late
        expect(judge.press(61, 0.9)).toMatchObject({ extra: true, bar: 0 });
        judge.press(71, 1.0); // A4 skipped, B4 on time
        expect(judge.close(1.3).map((n) => n.midi)).toEqual([69]);
        for (const [m, q] of [[72, 2.5], [74, 3], [67, 4], [67, 5]]) judge.press(m, q * 0.5);
        judge.close(10);
        expect(judge.done).toBe(true);
        const sum = summarizeTimed(judge);
        expect(sum).toMatchObject({ notes: 8, hit: 7, missed: 1, extra: 1, bars: 2, clean: 1, trouble: [{ bar: 1, missed: 1, extra: 1, off: 1 }] });
        expect(describeOffset(0.03)).toBe('on time');
        expect(describeOffset(-0.15)).toBe('early 150 ms');
    });
    it('gives two quick presses of the same key to two notes', () => {
        const steps = songSteps(minuet, 'right', { from: 3, to: 6 }); // bar 2: D5 G4 G4
        const judge = createTimedJudge(steps, (q) => q * 0.25); // 240 bpm: the Gs 0.25 s apart
        expect(judge.press(67, 1.0 + 0.1).note.start).toBe(4);
        expect(judge.press(67, 1.25 - 0.05).note.start).toBe(5);
    });
    it('speeds up a notch after a clean pass', () => {
        expect([speedUp(0.5), speedUp(0.75), speedUp(1)]).toEqual([0.6, 0.8, 1]);
    });
});

import { songFromMusicXml, unzipMxl, songFromFile } from './musicXml';
import { zipSync, strToU8 } from 'fflate';

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Little Piece</work-title></work>
  <identification><creator type="composer">Anon.</creator></identification>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="0" implicit="yes">
      <attributes><divisions>2</divisions><key><fifths>-1</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
      <direction><sound tempo="90"/></direction>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff></note>
      <backup><duration>2</duration></backup>
      <note><rest/><duration>2</duration><voice>5</voice><staff>2</staff></note>
    </measure>
    <measure number="1">
      <note><grace/><pitch><step>E</step><octave>5</octave></pitch><voice>1</voice><staff>1</staff></note>
      <note><pitch><step>F</step><octave>5</octave></pitch><duration>4</duration><tie type="start"/><voice>1</voice><staff>1</staff></note>
      <note><pitch><step>F</step><octave>5</octave></pitch><duration>2</duration><tie type="stop"/><voice>1</voice><staff>1</staff></note>
      <backup><duration>6</duration></backup>
      <note><pitch><step>F</step><octave>3</octave></pitch><duration>6</duration><voice>5</voice><staff>2</staff></note>
      <note><chord/><pitch><step>A</step><octave>3</octave></pitch><duration>6</duration><voice>5</voice><staff>2</staff></note>
      <note><chord/><pitch><step>B</step><alter>-1</alter><octave>3</octave></pitch><duration>6</duration><voice>5</voice><staff>2</staff></note>
    </measure>
    <measure number="2">
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><staff>1</staff></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><staff>1</staff></note>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><staff>1</staff></note>
      <backup><duration>6</duration></backup>
      <forward><duration>2</duration></forward>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><voice>5</voice><staff>2</staff></note>
    </measure>
  </part>
</score-partwise>`;

describe('MusicXML', () => {
    it('reads a two-staff piano part: upbeat, ties, chords, grace notes, backup and forward', () => {
        const song = songFromMusicXml(XML, 'little.musicxml');
        expect(song).toMatchObject({ title: 'Little Piece', composer: 'Anon.', bpm: 90, beats: 3, unit: 4, keyFifths: -1, pickup: 1 });
        expect(song.notes.map((n) => [n.midi, n.start, n.dur, n.hand[0]])).toEqual([
            [72, 0, 1, 'r'], [53, 1, 3, 'l'], [57, 1, 3, 'l'], [58, 1, 3, 'l'], [77, 1, 3, 'r'],
            [76, 4, 0.5, 'r'], [74, 4.5, 0.5, 'r'], [48, 5, 2, 'l'], [72, 5, 2, 'r'],
        ]);
        expect(barStarts(song)).toEqual([0, 1, 4]);
    });
    it('opens compressed .mxl files and tells file kinds apart', async () => {
        const zip = zipSync({ 'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="score/little.xml"/></rootfiles></container>'), 'score/little.xml': strToU8(XML) });
        expect(unzipMxl(zip)).toBe(XML);
        const file = (bytes, name) => ({ name, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
        expect((await songFromFile(file(zip, 'little.mxl'), { fromMidi: songFromMidi })).title).toBe('Little Piece');
        expect((await songFromFile(file(strToU8(XML), 'little.xml'), { fromMidi: songFromMidi })).notes).toHaveLength(9);
        expect((await songFromFile(file(new Uint8Array(smf()), 't.mid'), { fromMidi: songFromMidi })).bpm).toBe(100);
        expect(() => songFromMusicXml('<score-timewise/>')).toThrow(/Timewise/);
    });
});

import { songFromMutopia } from './MutopiaBrowser.jsx';
import catalog from './mutopia.json';
import { existsSync } from 'node:fs';

describe('Mutopia', () => {
    it('lists solo keyboard pieces with where to fetch them', () => {
        expect(catalog.pieces.length).toBeGreaterThan(400);
        for (const p of catalog.pieces) {
            expect(p.midi).toMatch(/^[\w.-]+\/[\w./-]+\.mid$/);
            expect(p.instrument).toMatch(/piano/i);
            expect(p.license).toMatch(/Public Domain|Creative Commons/);
        }
    });
    it('has a local copy of every MIDI file (tools/mutopiaMirror.mjs)', () => {
        const missing = catalog.pieces.filter((p) => !existsSync(`practice/mutopia/ftp/${p.midi}`)).map((p) => p.midi);
        expect(missing).toEqual([]);
    });
    it('makes a song carrying the piece, its licence and the printed score', () => {
        const piece = { id: 897, title: 'Giselle', composer: 'A. Adam', years: '1803–1856', opus: '', arranger: 'arr. L. S.', style: 'Classical', license: 'Public Domain', midi: 'AdamA/giselle/giselle.mid', pdf: 'AdamA/giselle/giselle-a4.pdf' };
        const song = songFromMutopia(piece, smf());
        expect(song).toMatchObject({ id: 'mutopia:897', title: 'Giselle', composer: 'A. Adam (1803–1856)', mutopia: 897, pdf: '/mutopia/ftp/AdamA/giselle/giselle-a4.pdf' });
        expect(song.license).toMatch(/Public Domain; from the Mutopia Project, piece 897/);
        expect(song.notes).toHaveLength(3);
    });
});

import { fingerHandSteps, fingerSong, fingersAt } from './songFingering';
import { fingerRun } from '../fingering';

describe('fingering a song', () => {
    const fingers = (id, hand, n) => { const song = LIBRARY.find((s) => s.id === id), steps = songSteps(song, hand); return fingerHandSteps(steps, hand).slice(0, n).map((f) => f.join('')); };
    it('fingers the Minuet in G as printed editions do', () => {
        // D5 G4 A4 B4 C5 D5 G4 G4 | E5 C5 D5 E5 F#5 G5 G4 G4
        expect(fingers('minuet-g', 'right', 16).join(' ')).toBe('5 1 2 3 4 5 1 1 4 1 2 3 4 5 1 1');
        expect(fingers('minuet-g', 'left', 7).join(' ')).toBe('531 4 3 2 3 4 5'); // the opening chord, then down to G
    });
    it('fingers the opening of Für Elise as printed editions do', () => {
        expect(fingers('fur-elise', 'right', 8).join(' ')).toBe('5 4 5 4 5 2 4 3');
        expect(fingers('fur-elise', 'left', 3).join(' ')).toBe('5 2 1');
    });
    it('agrees with the scale fingering on a plain scale', () => {
        const up = [60, 62, 64, 65, 67, 69, 71, 72];
        const song = { notes: up.map((midi, i) => ({ midi, start: i, dur: 1, hand: 'right' })), beats: 4, unit: 4, pickup: 0, bpm: 90 };
        expect(fingerHandSteps(songSteps(song, 'right'), 'right')).toEqual(fingerRun(up, 'right').map((f) => [f]));
    });
    it('puts chord fingers in order across the hand and skips more than five keys', () => {
        const song = { notes: [[48, 0], [52, 0], [55, 0], [60, 0], [64, 0], [67, 0], [55, 1], [60, 1], [64, 1]].map(([midi, start]) => ({ midi, start, dur: 1, hand: 'right' })), beats: 4, unit: 4, pickup: 0, bpm: 90 };
        const f = fingerHandSteps(songSteps(song, 'right'), 'right');
        expect(f[0]).toBeNull();
        expect(f[1][0]).toBeLessThan(f[1][1]);
        expect(f[1][1]).toBeLessThan(f[1][2]);
        expect(fingersAt(fingerSong(song), 1)).toEqual({ 55: f[1][0], 60: f[1][1], 64: f[1][2] });
    });
    it('fingers every built-in song in both hands', () => {
        for (const song of LIBRARY) {
            const map = fingerSong(song);
            for (const hand of ['right', 'left']) for (const st of songSteps(song, hand)) expect(Object.keys(fingersAt(map, st.start, [hand])).map(Number).sort((a, b) => a - b)).toEqual(st.midis);
        }
    });
});

import { parseProgress, standings, yourLevel, nextStep, recommend } from './recommend';

describe('what to play next', () => {
    const songs = LIBRARY;
    const entry = (best, extra = {}) => ({ runs: 2, best, last: 1000, ...extra });
    const bars = (id) => barStarts(LIBRARY.find((s) => s.id === id)).length;
    it('reads the progress keys', () => {
        expect(parseProgress({ 'twinkle|right|0-7': entry(1), 'mutopia:12|both|2-5|time': entry(0.5), junk: {} })).toEqual([
            { id: 'twinkle', hands: 'right', from: 0, to: 7, timed: false, runs: 2, best: 1, last: 1000 },
            { id: 'mutopia:12', hands: 'both', from: 2, to: 5, timed: true, runs: 2, best: 0.5, last: 1000 },
        ]);
    });
    it('counts a piece as solid when most of its bars have gone clean', () => {
        const n = bars('twinkle');
        const half = standings(parseProgress({ 'twinkle|right|0-3': entry(1) }), new Map(songs.map((s) => [s.id, s])))[0];
        expect(half.solid).toBe(false);
        const whole = standings(parseProgress({ 'twinkle|right|0-3': entry(1), [`twinkle|right|4-${n - 1}`]: entry(0.9) }), new Map(songs.map((s) => [s.id, s])))[0];
        expect(whole).toMatchObject({ solid: true, coverage: 1 });
    });
    it('suggests the next step on a started piece', () => {
        const map = new Map(songs.map((s) => [s.id, s])), n = bars('minuet-g');
        const st = (p) => nextStep(standings(parseProgress(p), map)[0]);
        expect(st({ 'minuet-g|right|2-5': entry(0.5) }).open).toMatchObject({ from: 3, to: 6, play: 'wait' });
        expect(st({ 'minuet-g|right|0-7': entry(1) }).open).toMatchObject({ from: 9, to: Math.min(n, 16) });
        expect(st({ [`minuet-g|right|0-${n - 1}`]: entry(1) }).open).toMatchObject({ hands: 'both' });
        expect(st({ [`minuet-g|both|0-${n - 1}`]: entry(1) }).open).toMatchObject({ play: 'time', speed: 0.7 });
        expect(st({ [`minuet-g|both|0-${n - 1}`]: entry(1), [`minuet-g|both|0-${n - 1}|time`]: entry(1, { fastestClean: 0.8 }) }).open).toMatchObject({ play: 'time', speed: 0.9 });
        expect(st({ [`minuet-g|both|0-${n - 1}`]: entry(1), [`minuet-g|both|0-${n - 1}|time`]: entry(1, { fastestClean: 1 }) })).toBeNull();
    });
    it('aims new pieces at your level or a little above', () => {
        const start = recommend({ progress: {}, songs, catalog: catalog.pieces });
        expect(start.level).toMatchObject({ level: 1, any: false });
        expect(start.fresh.length).toBe(4);
        for (const f of start.fresh) expect(f.level).toBeLessThanOrEqual(2);
        const n = bars('minuet-g');
        const later = recommend({ progress: { [`minuet-g|both|0-${n - 1}`]: entry(1, { level: 3 }) }, songs, catalog: catalog.pieces });
        expect(later.level).toMatchObject({ level: 3, any: true, mostlyRight: false });
        expect(later.fresh.map((f) => f.level).every((l) => l >= 3 && l <= 4)).toBe(true);
        expect(new Set(later.fresh.map((f) => f.composer)).size).toBe(later.fresh.length);
        expect(later.going[0].song.id).toBe('minuet-g');
    });
});
