// "What next?": the recommendations (recommend.js) as a panel over the song: the next step on the pieces you
// have started, and new pieces around your level from the built-in set and the Mutopia catalogue.

import React, { useEffect, useMemo, useState } from 'react';
import { recommend } from './recommend';
import { loadCatalog, fetchMutopia } from './MutopiaBrowser.jsx';
import { LEVEL_WORDS } from './difficulty';

/**
 * @param {object} props
 * @param {object} props.progress - SongView's progress
 * @param {object[]} props.songs - every song you have
 * @param {(patch: object) => void} props.onOpen - SongView settings to open a song at a step
 * @param {(song: object) => void} props.onAdd - add a fetched Mutopia piece
 * @param {() => void} props.onClose
 */
export default function WhatNext({ progress, songs, onOpen, onAdd, onClose }) {
    const [catalog, setCatalog] = useState(null);
    const [busy, setBusy] = useState(null), [error, setError] = useState('');
    useEffect(() => { loadCatalog().then(setCatalog).catch(() => setCatalog({ pieces: [] })); }, []);
    const rec = useMemo(() => (catalog ? recommend({ progress, songs, catalog: catalog.pieces }) : null), [progress, songs, catalog]);
    const add = async (piece) => {
        setBusy(piece.id); setError('');
        try { onAdd(await fetchMutopia(piece)); } catch (e) { setError(`${piece.title}: ${e.message}`); }
        setBusy(null);
    };
    if (!rec) return <div className="pr-mutopia"><p className="pr-muted">Looking at what you have played…</p></div>;
    const { level, going, fresh } = rec;
    return (
        <div className="pr-mutopia pr-next">
            <div className="pr-mutopia-head">
                <h3>What next?</h3>
                <button className="small" onClick={onClose}>Close</button>
            </div>
            <p className="pr-muted">{level.any
                ? `You play level ${level.mostlyRight ? level.right : level.level} pieces cleanly${level.mostlyRight ? ' with the right hand' : ''} (${LEVEL_WORDS[level.mostlyRight ? level.right : level.level]}). The suggestions aim there or half a level above.`
                : 'Nothing played clean all the way through yet, so these start at the easiest levels. A piece counts once 90% of its bars have gone without a wrong note.'}</p>
            {error && <p className="pr-delay-result bad">{error}</p>}
            {going.length > 0 && <>
                <h4>Keep going</h4>
                <ul className="pr-mutopia-list">
                    {going.map((g) => (
                        <li key={`${g.song.id}|${g.hands}`}>
                            <span className="pr-level">{g.level}</span>
                            <span className="pr-mutopia-title"><strong>{g.song.title}</strong>: {g.step.text}<br /><span className="pr-muted">{g.step.why}</span></span>
                            <button className="small" onClick={() => onOpen(g.step.open)}>Open</button>
                        </li>
                    ))}
                </ul>
            </>}
            <h4>New pieces</h4>
            {!fresh.length ? <p className="pr-muted">Nothing new found at this level.</p> : (
                <ul className="pr-mutopia-list">
                    {fresh.map((f) => (
                        <li key={f.song?.id ?? `m${f.piece.id}`}>
                            <span className="pr-level">{f.level}</span>
                            <span className="pr-mutopia-title"><strong>{f.song?.title ?? f.piece.title}</strong>{f.piece?.opus && <i> {f.piece.opus}</i>}<br /><span className="pr-muted">{f.composer || 'traditional'} · {f.why}{f.piece ? ' · Mutopia' : ' · built in'}</span></span>
                            {f.song
                                ? <button className="small" onClick={() => onOpen({ songId: f.song.id, hands: level.mostlyRight ? 'right' : 'both', from: 1, to: 8, play: 'wait' })}>Open</button>
                                : <button className="small" disabled={busy != null} onClick={() => add(f.piece)}>{busy === f.piece.id ? 'Fetching…' : 'Practise'}</button>}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
