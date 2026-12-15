// Songs for practice (docs/PIANO_PRACTICE_PLAN.md section 5b). One model whatever the source: a built-in piece
// written in the text format below, an imported MIDI file (midiFile.js), later MusicXML.
//
// song: { id, title, composer, source, license, note?, bpm, beats, unit, keyFifths, pickup, notes }
//   beats / unit: the time signature (3 / 4); pickup: quarter notes before the first full bar (an upbeat)
//   notes: [{ midi, start, dur, hand: 'right'|'left', vel? }], start and dur in quarter notes from the start
//
// Text format, one string per hand: tokens separated by spaces, `|` between bars (checked, not needed).
//   C4/q  a note and its length: w h q e s (whole ... sixteenth), t = eighth triplet, a dot adds half: q.
//   C4+E4+G4/h  a chord;  r/q  a rest;  F#4 Bb3  sharps and flats;  C4/q~ tie into the next note of the same pitch

const LEN = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, t: 1 / 3 };
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "F#4" -> 66 (middle C is C4 = 60) */
export function parsePitch(name) {
    const m = /^([A-G])(#{1,2}|b{1,2})?(-?\d)$/.exec(name);
    if (!m) throw new Error(`Not a note: ${name}`);
    const acc = !m[2] ? 0 : m[2][0] === '#' ? m[2].length : -m[2].length;
    return 12 * (Number(m[3]) + 1) + STEP[m[1]] + acc;
}

/**
 * One hand's text to notes.
 * @returns {{ notes: object[], bars: number[] }} bars: the length of each bar as written, in quarter notes
 */
export function parseHand(text, hand) {
    const notes = [], bars = [];
    let t = 0, barStart = 0;
    const open = new Map(); // midi -> a note whose tie continues
    for (const token of text.trim().split(/\s+/)) {
        if (token === '|') { bars.push(round(t - barStart)); barStart = t; continue; }
        const m = /^([^/]+)\/([whqest])(\.?)(~?)$/.exec(token);
        if (!m) throw new Error(`Bad token "${token}" (${hand} hand)`);
        const dur = LEN[m[2]] * (m[3] ? 1.5 : 1);
        if (m[1] !== 'r') {
            for (const name of m[1].split('+')) {
                const midi = parsePitch(name);
                let note = open.get(midi);
                // a tie from the note before lengthens it; otherwise a new note
                if (note && Math.abs(note.start + note.dur - t) < 1e-6) note.dur = round(note.dur + dur);
                else { note = { midi, start: round(t), dur: round(dur), hand }; notes.push(note); }
                if (m[4]) open.set(midi, note); else open.delete(midi);
            }
        }
        t += dur;
    }
    if (round(t - barStart) > 0) bars.push(round(t - barStart));
    return { notes, bars };
}
const round = (x) => Math.round(x * 1e6) / 1e6;

/** A song from its two hands' text. */
export function buildSong({ right = '', left = '', ...meta }) {
    const r = right ? parseHand(right, 'right') : { notes: [], bars: [] }, l = left ? parseHand(left, 'left') : { notes: [], bars: [] };
    const notes = [...r.notes, ...l.notes].sort((a, b) => a.start - b.start || a.midi - b.midi);
    return { pickup: 0, keyFifths: 0, beats: 4, unit: 4, bpm: 90, ...meta, notes, written: { right: r.bars, left: l.bars } };
}

/** Quarter notes in one bar. */
export const barLength = (song) => (song.beats * 4) / song.unit;

/** Where each bar starts, in quarter notes, to the end of the last note. */
export function barStarts(song) {
    const len = barLength(song), end = Math.max(0, ...song.notes.map((n) => n.start + n.dur));
    const out = [0];
    let t = song.pickup > 0 ? song.pickup : len;
    while (t < end - 1e-6) { out.push(t); t += len; }
    return out;
}

/** The bar a time falls in (0-based). */
export function barAt(song, t, starts = barStarts(song)) {
    let i = 0;
    while (i + 1 < starts.length && starts[i + 1] <= t + 1e-6) i++;
    return i;
}

/** The notes of the hands asked for: 'right', 'left' or 'both'. */
export const handNotes = (song, hands) => song.notes.filter((n) => hands === 'both' || n.hand === hands);

/**
 * The song as steps: what starts together in the hands asked for, in order. Wait mode asks for one step at a time.
 * @returns {{ start: number, midis: number[], notes: object[], bar: number }[]}
 */
export function songSteps(song, hands, { from = 0, to = Infinity } = {}) {
    const starts = barStarts(song), steps = [];
    for (const n of handNotes(song, hands)) {
        if (n.start < from - 1e-6 || n.start >= to - 1e-6) continue;
        const last = steps[steps.length - 1];
        if (last && Math.abs(last.start - n.start) < 1e-6) { if (!last.midis.includes(n.midi)) last.midis.push(n.midi); last.notes.push(n); }
        else steps.push({ start: n.start, midis: [n.midi], notes: [n], bar: barAt(song, n.start, starts) });
    }
    for (const s of steps) s.midis.sort((a, b) => a - b);
    return steps;
}

/** Seconds per quarter note at the song's tempo (bpm counts quarter notes) times a factor (0.5: half speed). */
export const secondsPerQuarter = (song, speed = 1) => 60 / (song.bpm * speed);
