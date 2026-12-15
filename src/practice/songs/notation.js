// From a song to what a staff shows (pure: Score.jsx draws it with VexFlow). Per bar and staff (the right hand
// on the treble staff, the left on the bass): the chords and rests in order, each with a written length; a note
// that runs past the bar line, or whose length is no single written value, is split into tied pieces.
// One voice per staff: notes that start together form a chord, as long as its shortest note (or until the next
// chord starts). Pitches are spelled from the key signature.

import { barStarts, barLength } from './model';
import { keyboardNames, spelledOctave } from '../chords';

// written lengths in quarter notes, longest first: VexFlow's duration code and the number of dots
const VALUES = [
    [4, 'w', 0], [3, 'h', 1], [2, 'h', 0], [1.5, 'q', 1], [1, 'q', 0], [0.75, '8', 1], [0.5, '8', 0], [0.375, '16', 1], [0.25, '16', 0], [0.125, '32', 0],
];
const TRIPLET = [[2 / 3, 'q'], [1 / 3, '8']]; // inside a triplet: written as quarters or eighths, three in the time of two

/** Split a length into written values (with dots), longest first, so each piece is one notehead. */
export function splitLength(len) {
    const out = [];
    let left = Math.round(len * 1e6) / 1e6;
    // a length that is a whole number of triplet eighths and not of 16ths is written as triplets
    const triplet = Math.abs(left * 3 - Math.round(left * 3)) < 1e-4 && Math.abs(left * 8 - Math.round(left * 8)) > 1e-4;
    if (triplet) {
        for (const [v, code] of TRIPLET) while (left >= v - 1e-4) { out.push({ len: v, code, dots: 0, triplet: true }); left = Math.round((left - v) * 1e6) / 1e6; }
        if (left > 1e-4) for (const p of splitLength(left)) out.push(p);
        return out;
    }
    for (const [v, code, dots] of VALUES) while (left >= v - 1e-6) { out.push({ len: v, code, dots }); left = Math.round((left - v) * 1e6) / 1e6; }
    return out;
}

const KEY_TONIC = (fifths) => (((7 * fifths) % 12) + 12) % 12;
/** VexFlow's name for a major key signature by its fifths. */
export const keySpec = (fifths) => ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'][Math.max(-7, Math.min(7, fifths)) + 7];

/** "f#/4" for VexFlow, spelled in the key. */
export function vexKey(midi, names) {
    const name = names[((midi % 12) + 12) % 12];
    const oct = spelledOctave(midi, name);
    return `${name[0].toLowerCase()}${name.slice(1).replace(/♯/g, '#').replace(/♭/g, 'b').replace(/𝄪/g, '##').replace(/𝄫/g, 'bb')}/${oct}`;
}

/**
 * The bars of a song, each with a staff per hand.
 * @returns {{ start: number, len: number, staves: { right: Item[], left: Item[] } }[]}
 *   Item: { start, len, code, dots, triplet?, rest, keys: string[], midis: number[], tieIn, tieOut }
 */
export function layoutSong(song) {
    const starts = barStarts(song), full = barLength(song);
    const names = keyboardNames(KEY_TONIC(song.keyFifths ?? 0), 'Major-1');
    const bars = starts.map((s, i) => ({ start: s, len: i === 0 && song.pickup ? song.pickup : full, staves: { right: [], left: [] } }));
    for (const hand of ['right', 'left']) {
        // chords: what starts together, as long as its shortest note or until the next chord
        const groups = [];
        for (const n of song.notes.filter((x) => x.hand === hand).sort((a, b) => a.start - b.start || a.midi - b.midi)) {
            const g = groups[groups.length - 1];
            if (g && Math.abs(g.start - n.start) < 1e-6) { g.midis.push(n.midi); g.len = Math.min(g.len, n.dur); }
            else groups.push({ start: n.start, len: n.dur, midis: [n.midi] });
        }
        groups.forEach((g, i) => { if (groups[i + 1]) g.len = Math.min(g.len, groups[i + 1].start - g.start); });
        bars.forEach((bar) => {
            const end = bar.start + bar.len, items = bar.staves[hand];
            let t = bar.start;
            const push = (start, len, chord, tieIn, tieOut) => {
                const pieces = splitLength(len);
                let at = start;
                pieces.forEach((p, k) => {
                    items.push({ start: at, ...p, rest: !chord, midis: chord?.midis ?? [], keys: chord ? chord.midis.map((m) => vexKey(m, names)) : [hand === 'right' ? 'b/4' : 'd/3'],
                        tieIn: !!chord && (k > 0 || tieIn), tieOut: !!chord && (k < pieces.length - 1 || tieOut), source: chord?.start });
                    at += p.len;
                });
            };
            for (const g of groups) {
                const gEnd = g.start + g.len;
                if (gEnd <= bar.start + 1e-6 || g.start >= end - 1e-6) continue;
                const from = Math.max(g.start, bar.start), to = Math.min(gEnd, end);
                if (from > t + 1e-6) push(t, from - t, null);
                push(from, to - from, g, g.start < bar.start - 1e-6, gEnd > end + 1e-6);
                t = to;
            }
            if (end > t + 1e-6) push(t, end - t, null); // rest to the end of the bar
        });
    }
    return bars;
}
