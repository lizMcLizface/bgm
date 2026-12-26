// Writing a standard MIDI file (.mid, format 1). Knows about ticks and bytes, not about the generator (pieceMidi.js).
// The practice page's reader (practice/songs/midiFile.js) reads what this writes.

export const PPQ = 480; // ticks per quarter note

const varLen = (value) => {
    const out = [value & 0x7f];
    for (let v = value >>> 7; v > 0; v >>>= 7) out.unshift((v & 0x7f) | 0x80);
    return out;
};
/** The file format has no say about encodings and programs disagree, so names are kept to plain letters. */
export const plain = (text) => String(text).replace(/𝄫/g, 'bb').replace(/𝄪/g, '##').replace(/♭/g, 'b').replace(/♯/g, '#').replace(/ø/g, 'm7b5').replace(/°/g, 'dim').replace(/[Δ△]/g, 'maj')
    .replace(/[–—]/g, '-').normalize('NFKD').replace(/[^\x20-\x7e]/g, '');
const meta = (type, bytes) => [0xff, type, ...varLen(bytes.length), ...bytes];
const metaText = (type, text) => meta(type, [...plain(text)].map((c) => c.charCodeAt(0)));

export const midiEvent = {
    name: (text) => metaText(0x03, text),
    marker: (text) => metaText(0x06, text),
    tempo: (quarterBpm) => { const us = Math.max(1, Math.min(0xffffff, Math.round(60e6 / quarterBpm))); return meta(0x51, [us >> 16, (us >> 8) & 0xff, us & 0xff]); },
    time: (beats, unit) => meta(0x58, [beats, Math.log2(unit), unit === 8 && beats % 3 === 0 ? 36 : 24, 8]),
    key: (fifths, minor) => meta(0x59, [fifths & 0xff, minor ? 1 : 0]),
    program: (channel, program) => [0xc0 | channel, program],
    control: (channel, number, value) => [0xb0 | channel, number, value],
    on: (channel, midi, velocity) => [0x90 | channel, midi, velocity],
    off: (channel, midi) => [0x80 | channel, midi, 0],
};

/**
 * @param {{ tick: number, bytes: number[] }[][]} tracks - events in any order; those at one tick keep theirs
 * @returns {Uint8Array}
 */
export function writeMidi(tracks) {
    const u32 = (n) => [n >>> 24, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff], tag = (s) => [...s].map((c) => c.charCodeAt(0));
    const parts = [[...tag('MThd'), ...u32(6), 0, 1, tracks.length >> 8, tracks.length & 0xff, PPQ >> 8, PPQ & 0xff]];
    for (const events of tracks) {
        const body = [];
        let at = 0;
        for (const { tick, bytes } of [...events].sort((a, b) => a.tick - b.tick)) {
            for (const b of varLen(tick - at)) body.push(b);
            for (const b of bytes) body.push(b);
            at = tick;
        }
        body.push(0, ...meta(0x2f, []));
        parts.push([...tag('MTrk'), ...u32(body.length)], body);
    }
    const file = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { file.set(p, at); at += p.length; }
    return file;
}
