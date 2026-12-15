// Songs in the card area (docs/PIANO_PRACTICE_PLAN.md section 5b, phase a): pick a song (the built-in set or a
// MIDI file of your own), see its level and why, and play it in wait mode: one step at a time, the right hand,
// the left or both, over the bars chosen, with the other hand sounding along. The score shows a cursor; the
// falling notes over the keyboard come from the page (onRoll). A run ends with the clean bars and the trouble
// spots, and a button that loops the worst one.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LIBRARY } from './library';
import { songSteps, barStarts, handNotes, secondsPerQuarter } from './model';
import { songFromMidi } from './midiFile';
import { songFromFile } from './musicXml';
import MutopiaBrowser from './MutopiaBrowser.jsx';
import WhatNext from './WhatNext.jsx';
import { estimateDifficulty, LEVEL_WORDS } from './difficulty';
import { startRun, runStep, summarizeRun, accompaniment } from './songPlay';
import Score from './Score.jsx';
import TimedSong from './TimedSong.jsx';
import { SPEEDS } from './timedSong';
import { fingerSong, fingersAt } from './songFingering';

const IMPORTED = 'practiceSongs', PROGRESS = 'songProgress', SETTINGS = 'songSettings';
const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full or private */ } };
const DEFAULTS = { songId: 'au-clair', hands: 'right', view: 'both', light: true, along: true, speed: 1, from: 1, to: 0, play: 'wait', click: true, repeat: true, speedUp: true, fingers: true };
const KEY_TONIC = (fifths) => (((7 * fifths) % 12) + 12) % 12;

/**
 * @param {object} props
 * @param {object} props.stream - noteStream
 * @param {(cue: object) => void} props.onCue - the keyboard's cue (lit keys, left-hand keys, marks)
 * @param {(roll: object|null) => void} props.onRoll - what the falling-notes view shows: { song, hands, at } or null
 * @param {(midi: number, ms: number, velocity: number) => void} props.playNote - sound a note (the other hand)
 * @param {() => Promise<AudioContext|null>} props.ensureAudio - for playing in time
 * @param {Record<string, number>} props.delays - measured key delay per source (ms)
 */
export default function SongView({ stream, onCue, onRoll, playNote, ensureAudio, delays }) {
    const [imported, setImported] = useState(() => load(IMPORTED, []));
    const [settings, setSettings] = useState(() => ({ ...DEFAULTS, ...load(SETTINGS, {}) }));
    const [progress, setProgress] = useState(() => load(PROGRESS, {}));
    const [error, setError] = useState('');
    const set = (patch) => setSettings((s) => { const next = { ...s, ...patch }; save(SETTINGS, next); return next; });
    const songs = useMemo(() => [...LIBRARY, ...imported].map((song) => ({ song, diff: estimateDifficulty(song) })).sort((a, b) => a.diff.score - b.diff.score), [imported]);
    const entry = songs.find((s) => s.song.id === settings.songId) ?? songs[0];
    const song = entry.song;
    const starts = useMemo(() => barStarts(song), [song]);
    const bars = starts.length;
    const from = Math.min(bars, Math.max(1, settings.from)), to = settings.to ? Math.min(bars, Math.max(from, settings.to)) : bars;
    const range = useMemo(() => ({ from: starts[from - 1], to: to < bars ? starts[to] : Infinity }), [starts, from, to, bars]);
    const hasLeft = song.notes.some((n) => n.hand === 'left'), hands = hasLeft ? settings.hands : 'right';
    const steps = useMemo(() => songSteps(song, hands, range), [song, hands, range]);
    const handDiff = useMemo(() => estimateDifficulty(song, hands), [song, hands]);
    const others = useMemo(() => (hands === 'both' ? [] : handNotes(song, hands === 'right' ? 'left' : 'right')), [song, hands]);
    const fingers = useMemo(() => (settings.fingers ? fingerSong(song) : null), [song, settings.fingers]);
    const played = hands === 'both' ? ['right', 'left'] : [hands];

    const [run, setRun] = useState(() => startRun(steps));
    const [summary, setSummary] = useState(null);
    const [flash, setFlash] = useState(null); // the last wrong key
    const live = useRef({});
    live.current = { run, steps, others, settings, song, hands, fingers, played, handDiff };
    const restart = useCallback(() => { setRun(startRun(live.current.steps)); setSummary(null); setFlash(null); }, []);
    useEffect(() => { restart(); }, [steps, restart]);

    const sounding = useRef([]);
    useEffect(() => () => sounding.current.forEach(clearTimeout), []);
    const along = (i) => {
        const { steps: st, others: o, settings: s, song: sg } = live.current;
        if (!s.along || !o.length) return;
        const spq = secondsPerQuarter(sg, s.speed) * 1000;
        for (const n of accompaniment(st, i, o)) {
            sounding.current.push(setTimeout(() => playNote(n.midi, n.dur * spq, 0.45), (n.start - st[i].start) * spq));
        }
    };

    useEffect(() => stream.subscribe((e) => {
        const { run: r, steps: st, song: sg, hands: h, handDiff: hd } = live.current;
        if (live.current.settings.play === 'time') return;
        if (r.done) { if (e.type === 'on') restart(); return; }
        const { run: next, what } = runStep(r, e);
        if (next === r) return;
        live.current.run = next;
        setRun(next);
        if (what === 'wrong') setFlash(e.midi);
        if (what === 'step') {
            setFlash(null);
            along(next.index - 1);
            if (next.done) {
                const sum = summarizeRun(next);
                setSummary(sum);
                const id = `${sg.id}|${h}|${st[0]?.bar ?? 0}-${st[st.length - 1]?.bar ?? 0}`;
                setProgress((p) => {
                    const old = p[id] ?? { runs: 0, best: 0 };
                    const pct = sum.bars ? sum.clean / sum.bars : 0;
                    const out = { ...p, [id]: { runs: old.runs + 1, best: Math.max(old.best, pct), last: Date.now(), trouble: sum.trouble.map((t) => t.bar), level: hd.level } };
                    save(PROGRESS, out);
                    return out;
                });
            }
        }
    }), [stream, restart]); // eslint-disable-line react-hooks/exhaustive-deps

    const timed = settings.play === 'time';
    const [timedAt, setTimedAt] = useState(null), [timedMissed, setTimedMissed] = useState(new Set()), [clock, setClock] = useState(null);
    const step = run.done ? null : steps[run.index];
    const waitMissed = useMemo(() => new Set(run.wrong.map((w) => steps[w.at]?.start)), [run.wrong, steps]);
    const at = timed ? timedAt ?? steps[0]?.start ?? null : step?.start ?? null;
    const missed = timed ? timedMissed : waitMissed;
    const tonic = KEY_TONIC(song.keyFifths ?? 0);
    useEffect(() => {
        if (timed) { setTimedAt(null); setTimedMissed(new Set()); onCue({ tonic, chordRoot: tonic, marks: {} }); return; }
        const marks = flash != null ? { [flash]: 'wrong' } : {};
        if (!step || !settings.light) { onCue({ tonic, chordRoot: tonic, marks }); return; }
        const left = step.notes.filter((n) => n.hand === 'left').map((n) => n.midi);
        onCue({ exact: step.midis, left, tonic, chordRoot: tonic, marks, fingers: fingersAt(fingers, step.start, played) });
    }, [step, settings.light, flash, song, timed, fingers]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        onRoll(settings.view !== 'score' ? { song, hands, at: at ?? (steps[steps.length - 1]?.start ?? 0) + 1, clock: timed ? clock : null } : null);
    }, [song, hands, at, settings.view, timed, clock]); // eslint-disable-line react-hooks/exhaustive-deps
    const timedCue = useCallback((cue) => {
        const { settings: s, fingers: f, played: p } = live.current;
        onCue(s.light ? { ...cue, fingers: fingersAt(f, cue.start, p) } : { ...cue, exact: undefined, left: undefined });
    }, [onCue]);
    const onPass = useCallback((sum) => {
        const id = `${song.id}|${hands}|${steps[0]?.bar ?? 0}-${steps[steps.length - 1]?.bar ?? 0}|time`;
        setProgress((p) => {
            const old = p[id] ?? { runs: 0, best: 0, fastestClean: 0 };
            const pct = sum.bars ? sum.clean / sum.bars : 0, clean = sum.clean === sum.bars && !sum.missed;
            const out = { ...p, [id]: { runs: old.runs + 1, best: Math.max(old.best, pct), fastestClean: clean ? Math.max(old.fastestClean, sum.speed) : old.fastestClean, last: Date.now(), level: handDiff.level } };
            save(PROGRESS, out);
            return out;
        });
    }, [song, hands, steps, handDiff]);
    useEffect(() => () => { onRoll(null); onCue({}); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const [panel, setPanel] = useState(null); // 'find' (the Mutopia browser) or 'next' (what next?)
    const allSongs = useMemo(() => songs.map((x) => x.song), [songs]);
    const openStep = (patch) => { set({ from: 1, to: 0, ...patch }); setPanel(null); };
    const addSong = (s) => {
        const next = [...imported.filter((x) => x.id !== s.id), s];
        setImported(next);
        try { localStorage.setItem(IMPORTED, JSON.stringify(next)); } catch { setError(`${s.title} is added for now, but the browser's storage is full: remove a song or two to keep it.`); }
        set({ songId: s.id, from: 1, to: Math.min(8, barStarts(s).length), hands: 'right', play: 'wait' });
        setPanel(null);
    };
    const importFile = async (file) => {
        if (!file) return;
        setError('');
        try { addSong(await songFromFile(file, { fromMidi: songFromMidi })); } catch (e) { setError(`Could not read ${file.name}: ${e.message}`); }
    };
    const forget = () => {
        const next = imported.filter((x) => x.id !== song.id);
        setImported(next); save(IMPORTED, next); set({ songId: LIBRARY[0].id });
    };
    const loopBar = (bar) => set({ from: Math.max(1, bar - 1), to: Math.min(bars, bar + 1) });
    const best = progress[`${song.id}|${hands}|${steps[0]?.bar ?? 0}-${steps[steps.length - 1]?.bar ?? 0}${timed ? '|time' : ''}`];
    const barNow = step ? step.bar + 1 : null;

    return (
        <div className="pr-card pr-songs">
            <div className="pr-song-head">
                <label>Song
                    <select value={song.id} onChange={(e) => set({ songId: e.target.value, from: 1, to: 0 })}>
                        {songs.map(({ song: s, diff }) => <option key={s.id} value={s.id}>Level {diff.level} · {s.title}{s.source.startsWith('imported') ? ' (yours)' : s.mutopia ? ' (Mutopia)' : ''}</option>)}
                    </select>
                </label>
                <button className={panel === 'next' ? 'small now' : 'small'} onClick={() => setPanel((x) => (x === 'next' ? null : 'next'))} title="Suggestions from what you have played: the next step on pieces you have started, and new pieces at your level">What next?</button>
                <button className={panel === 'find' ? 'small now' : 'small'} onClick={() => setPanel((x) => (x === 'find' ? null : 'find'))}>Find a piece…</button>
                <label className="pr-file">Or open a file (MIDI, MusicXML)
                    <input type="file" accept=".mid,.midi,.musicxml,.mxl,.xml,audio/midi,application/vnd.recordare.musicxml+xml,application/vnd.recordare.musicxml" onChange={(e) => { importFile(e.target.files[0]); e.target.value = ''; }} />
                </label>
                {song.pdf && <a className="small" href={song.pdf.replace('https://www.mutopiaproject.org/ftp/', '/mutopia/ftp/')} target="_blank" rel="noreferrer">Printed score (PDF)</a>}
                {imported.some((x) => x.id === song.id) && <button className="small" onClick={forget}>Remove this one</button>}
            </div>
            {panel === 'find' && <MutopiaBrowser onAdd={addSong} have={new Set(imported.map((x) => x.id))} onClose={() => setPanel(null)} />}
            {panel === 'next' && <WhatNext progress={progress} songs={allSongs} onOpen={openStep} onAdd={addSong} onClose={() => setPanel(null)} />}
            {error && <p className="pr-delay-result bad">{error}</p>}
            <div className="pr-song-title">
                <h2>{song.title}</h2>
                <span className="pr-level" title="Estimated on a 1-9 scale like the Henle levels: a guide, not a verdict">Level {handDiff.level}{hands !== 'both' ? ` ${hands} hand` : ''} · {LEVEL_WORDS[handDiff.level]}</span>
            </div>
            <p className="pr-muted">{[[song.composer, song.note].filter(Boolean).join(' · '), `Level from: ${handDiff.reasons.join(', ')}`].filter(Boolean).join(' — ')}. <i>{song.license[0].toUpperCase() + song.license.slice(1)}.</i></p>
            <div className="pr-song-controls">
                <label>Hands
                    <select value={hands} disabled={!hasLeft} onChange={(e) => set({ hands: e.target.value })}>
                        <option value="right">Right hand</option><option value="left">Left hand</option><option value="both">Both hands</option>
                    </select>
                </label>
                <label>Bars
                    <span className="pr-bars">
                        <input type="number" min={1} max={bars} value={from} onChange={(e) => set({ from: +e.target.value || 1 })} />–
                        <input type="number" min={from} max={bars} value={to} onChange={(e) => set({ to: +e.target.value || 0 })} /> of {bars}
                    </span>
                </label>
                <label title="Wait: each note waits for you. In time: the notes fall at the tempo against the metronome and are judged on timing">Play
                    <select value={settings.play} onChange={(e) => set({ play: e.target.value })}>
                        <option value="wait">Wait for me</option><option value="time">In time</option>
                    </select>
                </label>
                <label>Show
                    <select value={settings.view} onChange={(e) => set({ view: e.target.value })}>
                        <option value="both">Score and falling notes</option><option value="roll">Falling notes</option><option value="score">Score only (reading)</option>
                    </select>
                </label>
                <label title="The other hand's part, and in time the whole song, at this speed">Tempo
                    <select value={settings.speed} onChange={(e) => set({ speed: +e.target.value })}>
                        {SPEEDS.map((v) => <option key={v} value={v}>{Math.round(v * 100)}% ({Math.round(song.bpm * v)} bpm)</option>)}
                    </select>
                </label>
                <label className="pr-check"><input type="checkbox" checked={settings.light} onChange={(e) => set({ light: e.target.checked })} />Light the keys</label>
                <label className="pr-check" title="Suggested fingering, worked out for this piece: on the score and on the lit keys. Printed editions may differ"><input type="checkbox" checked={settings.fingers} onChange={(e) => set({ fingers: e.target.checked })} />Fingering</label>
                {timed && <>
                    <label className="pr-check"><input type="checkbox" checked={settings.click} onChange={(e) => set({ click: e.target.checked })} />Click</label>
                    <label className="pr-check" title="Go round again after each pass"><input type="checkbox" checked={settings.repeat} onChange={(e) => set({ repeat: e.target.checked })} />Repeat</label>
                    <label className="pr-check" title="After a clean pass, the next one is a notch faster, up to the full tempo"><input type="checkbox" checked={settings.speedUp} disabled={!settings.repeat} onChange={(e) => set({ speedUp: e.target.checked })} />Speed up when clean</label>
                </>}
                <label className="pr-check" title="When you practise one hand, the other hand's notes sound as you go"><input type="checkbox" checked={settings.along} disabled={hands === 'both'} onChange={(e) => set({ along: e.target.checked })} />Other hand plays along</label>
            </div>
            {timed ? <TimedSong song={song} steps={steps} others={others} settings={settings} onSettings={set} ensureAudio={ensureAudio} stream={stream} delays={delays}
                playNote={playNote} onCue={timedCue} onClock={(c) => setClock(() => c)} onAt={setTimedAt} onMissed={setTimedMissed} onPass={onPass} onLoopBar={loopBar} tonic={tonic} />
            : <div className="pr-song-status">
                {summary ? <>
                    <strong>{summary.clean === summary.bars ? 'Clean run' : `${summary.clean} of ${summary.bars} bars clean`}</strong>
                    {summary.trouble.length > 0 && <span>Trouble: {summary.trouble.map((t) => <button key={t.bar} className="small" onClick={() => loopBar(t.bar)} title={`Loop bars ${Math.max(1, t.bar - 1)}-${Math.min(bars, t.bar + 1)}`}>bar {t.bar} ({t.wrong} wrong)</button>)}</span>}
                    <span className="pr-muted">Play any key to go again.</span>
                    <button className="small" onClick={() => setPanel('next')}>What next?</button>
                </> : <>
                    <span>Bar {barNow ?? '–'} of {bars} · step {Math.min(run.index + 1, steps.length)} of {steps.length}{run.wrong.length ? ` · ${run.wrong.length} wrong` : ''}</span>
                    <button className="small" onClick={restart} disabled={run.index === 0 && !run.wrong.length}>Restart</button>
                    {(from > 1 || to < bars) && <button className="small" onClick={() => set({ from: 1, to: 0 })}>Whole piece</button>}
                </>}
            </div>}
            {best && <p className="pr-muted pr-best">Best here{timed ? ' in time' : ''}: {Math.round(best.best * 100)}% clean bars over {best.runs} run{best.runs > 1 ? 's' : ''}{best.fastestClean ? `, clean at ${Math.round(best.fastestClean * 100)}% tempo` : ''}</p>}
            {settings.view !== 'roll' && <>
                {fingers && <p className="pr-muted pr-best">The small numbers over the treble notes and under the bass notes are fingers: 1 thumb, 2 index, 3 middle, 4 ring, 5 little finger, on either hand. Worked out for this piece, so a printed edition may differ.</p>}
                <Score song={song} at={at} missed={missed} hands={hands} fingers={fingers} />
            </>}
        </div>
    );
}
