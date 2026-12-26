// The practice session box in the sidebar (start a session, or follow one), the close card, and the progress
// kept in this browser: a short log, totals, and a backup file to carry it to another browser. No account, no
// streaks or reminders: a session happens whenever there is time for one. See sessionPlan.js.

import React, { useRef, useState } from 'react';
import { SESSION_LENGTHS, SESSION_ITEM, BLOCKS, overallProgress, ago, makeBackup, parseBackup } from './sessionPlan';

const clock = (sec) => { const s = Math.max(0, Math.ceil(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/**
 * @param {object} props
 * @param {object|null} props.session - the running session (PracticePage), null when none
 * @param {object} props.log - { totals, sessions }
 * @param {object} props.records
 * @param {((minutes: number) => void)|null} props.onStart - null: sessions are not offered for this drill
 * @param {() => void} props.onNext - on to the next part
 * @param {() => void} props.onEnd
 * @param {object} props.state - what a backup holds: { drill, records, log }
 * @param {(data: object) => void} props.onRestore
 */
export function SessionPanel({ session, log, records, onStart, onNext, onEnd, state, onRestore }) {
    if (session) return <SessionProgress session={session} onNext={onNext} onEnd={onEnd} />;
    const last = log.sessions?.[0];
    const p = overallProgress(records);
    return (
        <div className="pr-sessbox">
            <h2>Practice session</h2>
            <div className="pr-lengths">
                {SESSION_LENGTHS.map((m) => <button key={m} disabled={!onStart} onClick={() => onStart(m)}>{m} min</button>)}
            </div>
            <p className="pr-small">{onStart ? 'Recall, learn, tempo, then a short close, on the drill set above. The clock runs only while you play.' : 'Songs have their own next steps: switch Practise to Chords, Intervals or Scales for a session.'}</p>
            {last && <p className="pr-last">Last time, {ago(last.at)}: {last.drill}, {last.clean} of {last.asked} clean{last.fresh ? `, ${last.fresh} new` : ''}.
                {last.note && <span className="pr-note">Your note: “{last.note}”</span>}</p>}
            <Progress log={log} progress={p} state={state} onRestore={onRestore} />
        </div>
    );
}

/** On a drill's card: which part of the session this is, in place of the drill's settings. */
export const SessionBlock = ({ session }) => <div className="pr-block"><b>{BLOCKS[session.block].label}</b> {session.text}</div>;

function SessionProgress({ session: s, onNext, onEnd }) {
    const timed = s.blocks.filter((b) => b.sec > 0), total = timed.reduce((a, b) => a + b.sec, 0);
    const block = s.blocks[s.index];
    const left = block.sec - s.used;
    return (
        <div className="pr-sessbox running">
            <h2>{s.minutes} minute session</h2>
            <div className="pr-blocks">
                {timed.map((b) => {
                    const at = s.blocks.indexOf(b), fill = at < s.index ? 1 : at === s.index ? Math.min(1, s.used / b.sec) : 0;
                    return (
                        <div key={b.id} className={`pr-seg${at === s.index ? ' now' : ''}`} style={{ flexGrow: b.sec / total }}>
                            <i style={{ width: `${fill * 100}%` }} />
                            <span>{BLOCKS[b.id].label}</span>
                        </div>
                    );
                })}
            </div>
            {block.id !== 'close' && <p className="pr-clock">
                {s.paused ? <em>paused: play to go on</em> : left > 0 ? <><b>{clock(left)}</b> left in {BLOCKS[block.id].label.toLowerCase()}</> : <>time's up: {block.id === 'tempo' ? 'finishing this run' : 'after this ' + SESSION_ITEM[s.kind]}</>}
            </p>}
            {block.id !== 'close' && <div className="pr-actions">
                <button className="small" onClick={onNext}>{s.index + 1 < s.blocks.length - 1 ? `On to ${BLOCKS[s.blocks[s.index + 1].id].label.toLowerCase()}` : 'On to the close'}</button>
                <button className="small" onClick={onEnd}>End session</button>
            </div>}
        </div>
    );
}

function Progress({ log, progress: p, state, onRestore }) {
    const [open, setOpen] = useState(false);
    const t = log.totals;
    if (!t && !p.shapes) return <Backup state={state} onRestore={onRestore} />;
    return (
        <div className="pr-progress">
            <h3>Progress <span>kept in this browser only</span></h3>
            <p>{t ? `${t.sessions} session${t.sessions > 1 ? 's' : ''}, ${t.minutes} min. ` : ''}Chord shapes met {p.shapes}, learned {p.learned} · chords at the top in a key {p.top}</p>
            <button className="link" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'} history and backup</button>
            {open && <>
                {log.sessions?.length > 0 && <ol className="pr-log">
                    {log.sessions.slice(0, 12).map((e) => (
                        <li key={e.at}>
                            <span>{ago(e.at)}</span> {e.minutes} min · {e.drill} · {e.clean}/{e.asked} clean{e.fresh ? ` · ${e.fresh} new` : ''}{e.ups ? ` · ${e.ups} up` : ''}
                            {e.tempo && ` · tempo ${e.tempo.clean}/${e.tempo.count} at ${e.tempo.bpm}`}
                            {e.note && <em> “{e.note}”</em>}
                        </li>
                    ))}
                </ol>}
                <Backup state={state} onRestore={onRestore} />
            </>}
        </div>
    );
}

function Backup({ state, onRestore }) {
    const file = useRef(null);
    const [msg, setMsg] = useState('');
    const save = () => {
        const url = URL.createObjectURL(new Blob([makeBackup(state)], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url; a.download = `piano-practice-${new Date().toISOString().slice(0, 10)}.json`; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setMsg('Saved. Load it here or in another browser to carry your progress over.');
    };
    const load = async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        try {
            const data = parseBackup(await f.text());
            if (!window.confirm('Replace the progress in this browser with the backup?')) return;
            onRestore(data); setMsg('Backup loaded.');
        } catch (err) { setMsg(err.message); }
    };
    return (
        <div className="pr-backup">
            <button className="small" onClick={save}>Save a backup</button>
            <button className="small" onClick={() => file.current.click()}>Load a backup</button>
            <input ref={file} type="file" accept="application/json,.json" hidden onChange={load} />
            {msg && <p className="pr-small">{msg}</p>}
        </div>
    );
}

/** The close: what this session did, against the last one, and an optional note for next time. */
export function SessionClose({ session: s, stats, last, onDone }) {
    const [note, setNote] = useState('');
    const best = s.tempo.length ? s.tempo.reduce((a, b) => (b.clean / b.count > a.clean / a.count ? b : a)) : null;
    const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
    return (
        <div className="pr-card close">
            <div className="pr-tier"><span>Close · {s.minutes} minute session · {s.drill}</span></div>
            <div className="pr-prompt long">{stats.asked ? `${stats.clean} of ${stats.asked} clean` : 'Nothing played this time'}</div>
            <dl className="pr-summary-dl">
                <div><dt>{SESSION_ITEM[s.kind]}s played</dt><dd>{stats.asked}</dd></div>
                <div><dt>new {SESSION_ITEM[s.kind]}s</dt><dd>{s.introduced.size}</dd></div>
                <div><dt>help levels changed</dt><dd>{stats.ups} to less help · {stats.downs} to more</dd></div>
                <div><dt>tempo</dt><dd>{best ? `${best.clean} of ${best.count} ${s.kind === 'scales' ? 'notes in time' : 'clean'} at ${best.bpm} bpm` : '–'}</dd></div>
                <div><dt>time playing</dt><dd>{clock(s.active)}</dd></div>
            </dl>
            {last && stats.asked > 0 && <p className="pr-help">Last time ({ago(last.at)}) {pct(last.clean, last.asked)}% clean, this time {pct(stats.clean, stats.asked)}%.</p>}
            <label className="pr-notefield">A note for next time (optional)
                <input value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} placeholder="e.g. vii° in D keeps tripping me" onKeyDown={(e) => e.stopPropagation()} onKeyUp={(e) => e.stopPropagation()} />
            </label>
            <div className="pr-actions"><button className="primary" onClick={() => onDone(note)}>Done</button></div>
        </div>
    );
}
