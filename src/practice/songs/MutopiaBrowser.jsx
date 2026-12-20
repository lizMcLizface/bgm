// Finding a piece in the Mutopia Project's library (mutopiaproject.org: free sheet music typeset with LilyPond,
// public domain or Creative Commons per piece). The catalogue (mutopia.json, tools/mutopiaCatalog.mjs) lists
// the solo keyboard pieces with an estimated level each (tools/mutopiaLevels.mjs); "Practise" fetches the
// piece's MIDI file from the dev server's /mutopia/ftp/: the local copy in practice/mutopia/ (tools/mutopiaMirror.mjs),
// or the site itself through the proxy for a file not copied yet. It adds the piece to your songs.

import React, { useEffect, useMemo, useState } from 'react';
import { songFromMidi } from './midiFile';
import { LEVEL_WORDS } from './difficulty';

const PAGE = 40;
// The public site has the MIDI files but not the PDFs: those link to mutopiaproject.org itself.
const PDF_HOME = import.meta.env.MODE === 'public' ? 'https://www.mutopiaproject.org/ftp/' : '/mutopia/ftp/';
/** Where to open a piece's PDF (a path from the catalogue, or a song's stored link). */
export const pdfHref = (p) => PDF_HOME + p.replace(/^(https:\/\/www\.mutopiaproject\.org)?\/(mutopia\/)?ftp\//, '');
const short = (license) => license.replace('Creative Commons Attribution-ShareAlike', 'CC BY-SA').replace('Creative Commons Attribution', 'CC BY');
const minutes = (s) => (s == null ? '' : s < 60 ? `${s} s` : `${Math.round(s / 60)} min`);

/** The song for a catalogue entry, from its MIDI file's bytes. */
export function songFromMutopia(piece, bytes) {
    const song = songFromMidi(bytes, piece.midi.split('/').pop());
    return {
        ...song, id: `mutopia:${piece.id}`, title: piece.title, composer: [piece.composer, piece.years && `(${piece.years})`].filter(Boolean).join(' '),
        source: 'Mutopia Project', license: `${piece.license}; from the Mutopia Project, piece ${piece.id} (mutopiaproject.org)`,
        note: [piece.opus, piece.arranger, piece.style].filter(Boolean).join(' · '), mutopia: piece.id, pdf: piece.pdf ? `/mutopia/ftp/${piece.pdf}` : null,
    };
}

/** Fetch a catalogue entry's MIDI file and make it a song. */
export async function fetchMutopia(piece) {
    const res = await fetch(`/mutopia/ftp/${piece.midi}`);
    if (!res.ok) throw new Error(`the download failed (${res.status})`);
    return songFromMutopia(piece, await res.arrayBuffer());
}

/** The catalogue, loaded once on first use. */
let catalogue = null;
export const loadCatalog = () => (catalogue ??= import('./mutopia.json').then((m) => m.default ?? m));

/**
 * @param {object} props
 * @param {(song: object) => void} props.onAdd
 * @param {Set<string>} props.have - ids of songs already added
 * @param {() => void} props.onClose
 */
export default function MutopiaBrowser({ onAdd, have, onClose }) {
    const [catalog, setCatalog] = useState(null);
    const [query, setQuery] = useState(() => { try { return JSON.parse(localStorage.getItem('mutopiaFilter')) ?? {}; } catch { return {}; } });
    const [shown, setShown] = useState(PAGE);
    const [busy, setBusy] = useState(null), [error, setError] = useState('');
    useEffect(() => { loadCatalog().then(setCatalog); }, []);
    const q = { text: '', min: 1, max: 4, style: '', license: '', sort: 'level', ...query };
    const set = (patch) => { const next = { ...q, ...patch }; setQuery(next); setShown(PAGE); try { localStorage.setItem('mutopiaFilter', JSON.stringify(next)); } catch { /* private mode */ } };
    const styles = useMemo(() => (catalog ? [...new Set(catalog.pieces.map((p) => p.style).filter(Boolean))].sort() : []), [catalog]);
    const list = useMemo(() => {
        if (!catalog) return [];
        const words = q.text.toLowerCase().split(/\s+/).filter(Boolean);
        const out = catalog.pieces.filter((p) => p.level != null && p.level >= q.min && p.level <= q.max
            && (!q.style || p.style === q.style) && (!q.license || (q.license === 'pd' ? p.license === 'Public Domain' : p.license !== 'Public Domain'))
            && words.every((w) => `${p.title} ${p.composer} ${p.opus} ${p.style}`.toLowerCase().includes(w)));
        const by = { level: (a, b) => a.score - b.score, short: (a, b) => a.seconds - b.seconds, composer: (a, b) => a.composer.localeCompare(b.composer) || a.title.localeCompare(b.title), new: (a, b) => b.added.localeCompare(a.added) }[q.sort];
        return out.sort(by);
    }, [catalog, q.text, q.min, q.max, q.style, q.license, q.sort]); // eslint-disable-line react-hooks/exhaustive-deps

    const practise = async (p) => {
        setBusy(p.id); setError('');
        try {
            onAdd(await fetchMutopia(p));
        } catch (e) { setError(`${p.title}: ${e.message}. The pieces come from the dev server (its local copy, or the site through it).`); }
        setBusy(null);
    };

    return (
        <div className="pr-mutopia">
            <div className="pr-mutopia-head">
                <h3>Find a piece in the Mutopia Project</h3>
                <button className="small" onClick={onClose}>Close</button>
            </div>
            <p className="pr-muted">Free sheet music for solo piano (and harpsichord) from <a href="https://www.mutopiaproject.org" target="_blank" rel="noreferrer">mutopiaproject.org</a>, public domain or Creative Commons. Levels are estimated from each piece's MIDI file on a 1-9 scale: a guide, not a verdict.{catalog && ` ${catalog.pieces.length} pieces, listed ${catalog.fetched}.`}</p>
            <div className="pr-song-controls">
                <label>Search<input type="search" value={q.text} placeholder="title, composer, opus" onChange={(e) => set({ text: e.target.value })} /></label>
                <label>Level
                    <span className="pr-bars">
                        <select value={q.min} onChange={(e) => set({ min: +e.target.value, max: Math.max(q.max, +e.target.value) })}>{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => <option key={l}>{l}</option>)}</select>–
                        <select value={q.max} onChange={(e) => set({ max: +e.target.value, min: Math.min(q.min, +e.target.value) })}>{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => <option key={l}>{l}</option>)}</select>
                    </span>
                </label>
                <label>Style<select value={q.style} onChange={(e) => set({ style: e.target.value })}><option value="">Any</option>{styles.map((s) => <option key={s}>{s}</option>)}</select></label>
                <label>Licence<select value={q.license} onChange={(e) => set({ license: e.target.value })}><option value="">Any</option><option value="pd">Public domain</option><option value="cc">Creative Commons</option></select></label>
                <label>Order<select value={q.sort} onChange={(e) => set({ sort: e.target.value })}><option value="level">Easiest first</option><option value="short">Shortest first</option><option value="composer">Composer</option><option value="new">Newest in the library</option></select></label>
            </div>
            {error && <p className="pr-delay-result bad">{error}</p>}
            {!catalog ? <p className="pr-muted">Loading the catalogue…</p> : <>
                <p className="pr-muted">{list.length} piece{list.length === 1 ? '' : 's'}</p>
                <ul className="pr-mutopia-list">
                    {list.slice(0, shown).map((p) => (
                        <li key={p.id}>
                            <span className="pr-level" title={`Estimated: ${LEVEL_WORDS[p.level]}; the right hand alone ${p.rightLevel}`}>{p.level}</span>
                            <span className="pr-mutopia-title"><strong>{p.title}</strong>{p.opus && <i> {p.opus}</i>}<br /><span className="pr-muted">{p.composer}{p.arranger ? ` · ${p.arranger}` : ''} · {p.style} · {p.bars} bars · {minutes(p.seconds)} · {short(p.license)}</span></span>
                            {p.pdf && <a className="small" href={pdfHref(p.pdf)} target="_blank" rel="noreferrer">PDF</a>}
                            <button className="small" disabled={busy != null || have.has(`mutopia:${p.id}`)} onClick={() => practise(p)}>{have.has(`mutopia:${p.id}`) ? 'Added' : busy === p.id ? 'Fetching…' : 'Practise'}</button>
                        </li>
                    ))}
                </ul>
                {list.length > shown && <button className="small" onClick={() => setShown((n) => n + PAGE)}>Show more ({list.length - shown} left)</button>}
            </>}
        </div>
    );
}
