// Builds src/practice/songs/mutopia.json: the Mutopia Project's solo piano pieces (title, composer, style,
// licence, and where the MIDI file, PDF and preview are), from its paged search table, one page a second.
// The practice page lists them and fetches a piece's MIDI on demand through the dev server's /mutopia proxy
// (vite.config.js), since mutopiaproject.org sends no CORS headers. Run: node tools/mutopiaCatalog.mjs
// Mutopia's pieces are public domain or Creative Commons (per piece); the catalogue is facts about them.

import { writeFileSync } from 'node:fs';

const BASE = 'https://www.mutopiaproject.org/cgibin/make-table.cgi?Instrument=Piano&solo=1';
const FTP = 'https://www.mutopiaproject.org/ftp/';
const OUT = new URL('../src/practice/songs/mutopia.json', import.meta.url);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
const text = (cell) => decode(cell.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

export function parsePage(html) {
    const pieces = [];
    for (const block of html.split('<table class="table-bordered result-table">').slice(1)) {
        const rows = block.split('</table>')[0].split(/<tr>/).slice(1).map((r) => [...r.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((m) => m[1]));
        if (rows.length < 4) continue;
        const [r1, r2, r3, r4] = rows;
        const by = text(r1[1] ?? '').replace(/^by\s+/, '');
        const years = by.match(/\(([^)]*)\)\s*$/)?.[1] ?? '';
        const href = (cells, re) => cells.map((c) => c.match(/href="([^"]+)"/)?.[1]).find((h) => h && re.test(h)) ?? null;
        const midi = href(r4, /\.mid$/) ?? href(r4, /\.zip$/);
        const id = Number(r3[2]?.match(/id=(\d+)/)?.[1]);
        if (!midi || !id) continue;
        const rel = (h) => (h && h.startsWith(FTP) ? h.slice(FTP.length) : null);
        pieces.push({
            id, title: text(r1[0]), composer: by.replace(/\s*\([^)]*\)\s*$/, ''), years, opus: text(r1[2] ?? ''),
            instrument: text(r2[0] ?? '').replace(/^for\s+/, ''), date: text(r2[1] ?? ''), style: text(r2[2] ?? ''), arranger: text(r2[3] ?? ''),
            source: text(r3[0] ?? ''), license: text(r3[1] ?? ''), added: text(r3[3] ?? ''),
            midi: rel(midi), midiZip: /\.zip$/.test(midi), preview: rel(href(r4, /preview\.(svg|png)$/)),
            pdf: rel(href(rows[4] ?? [], /-a4\.pdf$/) ?? href(rows[4] ?? [], /\.pdf$/)),
        });
    }
    const next = html.match(/href="(make-table\.cgi\?startat=\d+[^"]*)"[^>]*>\s*Next/);
    return { pieces, next: next ? decode(next[1]) : null };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
    const all = [];
    let url = BASE;
    for (let page = 0; url && page < 300; page++) {
        const res = await fetch(url, { headers: { 'User-Agent': 'practice-catalog/1.0 (one page a second)' } });
        if (!res.ok) throw new Error(`${res.status} on ${url}`);
        const { pieces, next } = parsePage(await res.text());
        all.push(...pieces);
        process.stdout.write(`\rpage ${page + 1}: ${all.length} pieces`);
        url = next ? new URL(next, 'https://www.mutopiaproject.org/cgibin/').href : null;
        if (url) await wait(1000);
    }
    const seen = new Set();
    // keyboard alone: piano, or harpsichord / clavichord music, which plays on the piano
    const solo = (p) => p.instrument.split(/,|\band\b/i).map((x) => x.trim().toLowerCase()).filter(Boolean).every((x) => /^(piano|harpsichord|clavichord|fortepiano|keyboard)( solo)?$/.test(x));
    const pieces = all.filter((p) => solo(p) && !seen.has(p.id) && seen.add(p.id)).sort((a, b) => a.composer.localeCompare(b.composer) || a.title.localeCompare(b.title));
    writeFileSync(OUT, `${JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), source: 'https://www.mutopiaproject.org', pieces }, null, 0).replace(/\},\{/g, '},\n{')}\n`);
    console.log(`\nwrote ${pieces.length} pieces`);
}
