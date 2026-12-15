// Keeps a local copy of the Mutopia Project files that /practice uses, so the song library works without the
// site: every piece's MIDI file and its printed (A4) PDF, under practice/mutopia/ftp/ in the same layout as
// https://www.mutopiaproject.org/ftp/. The dev and preview servers serve /mutopia/ftp/ from there and only ask
// the site for a file that is missing (vite.config.js); a local `vite build` copies the folder into dist/.
// Missing files are downloaded one a second; files already here are kept. MIDI files cached by
// tools/mutopiaLevels.mjs in .tmp/mutopia/ are copied instead of downloaded again.
// Run after tools/mutopiaCatalog.mjs: node tools/mutopiaMirror.mjs [--midi-only]
// Mutopia's pieces are public domain or Creative Commons (per piece, listed in src/practice/songs/mutopia.json).

import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const CATALOG = new URL('../src/practice/songs/mutopia.json', import.meta.url);
const MIRROR = fileURLToPath(new URL('../practice/mutopia/ftp/', import.meta.url));
const CACHE = fileURLToPath(new URL('../.tmp/mutopia/', import.meta.url));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const midiOnly = process.argv.includes('--midi-only');

const { pieces } = JSON.parse(readFileSync(CATALOG, 'utf8'));
const wanted = pieces.flatMap((p) => [p.midi, !midiOnly && p.pdf].filter(Boolean));
let downloaded = 0, copied = 0, failed = 0, bytes = 0;
for (const [i, rel] of wanted.entries()) {
    const local = MIRROR + rel;
    try {
        if (!existsSync(local)) {
            mkdirSync(dirname(local), { recursive: true });
            const cached = CACHE + rel.replace(/\//g, '__');
            if (existsSync(cached)) { copyFileSync(cached, local); copied++; } else {
                if (downloaded) await wait(1000);
                const res = await fetch(`https://www.mutopiaproject.org/ftp/${rel}`, { headers: { 'User-Agent': 'practice-catalog/1.0 (one file a second)' } });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const buf = Buffer.from(await res.arrayBuffer());
                writeFileSync(local, buf);
                downloaded++; bytes += buf.length;
            }
        }
    } catch (e) {
        failed++;
        console.log(`\n${rel}: ${e.message}`);
    }
    process.stdout.write(`\r${i + 1}/${wanted.length} (${copied} copied from the cache, ${downloaded} downloaded, ${(bytes / 1e6).toFixed(1)} MB, ${failed} failed)`);
}
console.log(failed ? '\nsome files are missing: run it again to retry them' : '\nthe mirror is complete');
