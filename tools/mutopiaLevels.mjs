// Adds an estimated level (difficulty.js), length and bar count to every piece in src/practice/songs/mutopia.json,
// from its MIDI file: downloaded once, one a second, into .tmp/mutopia/ (git-ignored), and read from there after.
// Run after tools/mutopiaCatalog.mjs: npx vite-node tools/mutopiaLevels.mjs (the src modules import without extensions)

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { songFromMidi } from '../src/practice/songs/midiFile.js';
import { estimateDifficulty } from '../src/practice/songs/difficulty.js';
import { barStarts, secondsPerQuarter } from '../src/practice/songs/model.js';

const FILE = new URL('../src/practice/songs/mutopia.json', import.meta.url), CACHE = new URL('../.tmp/mutopia/', import.meta.url);
mkdirSync(CACHE, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const data = JSON.parse(readFileSync(FILE, 'utf8'));
let fetched = 0, failed = 0;
for (const [i, p] of data.pieces.entries()) {
    const local = new URL(p.midi.replace(/\//g, '__'), CACHE);
    try {
        if (!existsSync(local)) {
            if (fetched++) await wait(1000);
            const res = await fetch(`https://www.mutopiaproject.org/ftp/${p.midi}`, { headers: { 'User-Agent': 'practice-catalog/1.0 (one file a second)' } });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            writeFileSync(local, Buffer.from(await res.arrayBuffer()));
        }
        const buf = readFileSync(local);
        const song = songFromMidi(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), p.midi);
        const both = estimateDifficulty(song, 'both'), right = estimateDifficulty(song, 'right');
        const end = Math.max(...song.notes.map((n) => n.start + n.dur));
        Object.assign(p, { level: both.level, score: Math.round(both.score * 100) / 100, rightLevel: right.level, bars: barStarts(song).length,
            seconds: Math.round(end * secondsPerQuarter(song)), notes: song.notes.length, error: undefined });
    } catch (e) {
        failed++;
        p.error = String(e.message).slice(0, 80);
    }
    process.stdout.write(`\r${i + 1}/${data.pieces.length} (${fetched} downloaded, ${failed} failed)`);
}
writeFileSync(FILE, `${JSON.stringify(data, null, 0).replace(/\},\{/g, '},\n{')}\n`);
console.log('\ndone');
