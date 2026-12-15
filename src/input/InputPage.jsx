// /input: checks what the detectors make of a guitar or bass, with no backing. Pick the interface and the
// channel the instrument is on, then play freely, or follow a scale position or a chord grip the page asks
// for. Everything the detectors see is on screen (pitch trace, level, onsets, chroma, per-string presence)
// with their settings beside it, and the last 30 s can be saved as a WAV and played back through the same path.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { InputEngine, listInputs, NECK_RANGE } from './engine';
import { DEFAULT_NOTE_OPTIONS } from './notes';
import { NECKS, SCALES, NOTE_NAMES, CHORDS, GRIP_SHAPES, noteName, scalePosition, upAndDown, chordGrip, chordName } from './positions';
import { startRun, currentTarget, judgeNote, judgeChord, CHORD_PASS } from './exercise';
import Fretboard from './Fretboard';
import Trace from './Trace';
import './input.css';

const PREFS_KEY = 'calmbgm.input';
const DEFAULTS = {
    deviceId: '', channel: 'left', instrument: 'guitar', mode: 'scale',
    tonic: 9, scale: 'minorPentatonic', position: 0, octave: 0, octaveFree: false,
    chordRoot: 7, quality: 'maj', shape: 'E', chordMode: 'strum', chordNext: 'same',
    notes: { gateDb: DEFAULT_NOTE_OPTIONS.gateDb, clarity: DEFAULT_NOTE_OPTIONS.clarity, onsetRiseDb: DEFAULT_NOTE_OPTIONS.onsetRiseDb, releaseDb: DEFAULT_NOTE_OPTIONS.releaseDb },
    pass: { ...CHORD_PASS },
};
const readPrefs = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; } catch { return DEFAULTS; } };
const writePrefs = (p) => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* private window */ } };

const useTick = (fps = 30) => {
    const [, set] = useState(0);
    useEffect(() => { let raf = 0, last = 0; const loop = (t) => { raf = requestAnimationFrame(loop); if (t - last > 1000 / fps) { last = t; set((n) => n + 1); } }; raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf); }, [fps]);
};

const db = (v) => (v > 0 ? 20 * Math.log10(v) : -Infinity);
const fmtDb = (v) => (Number.isFinite(v) ? `${v.toFixed(0)} dB` : '−∞');
const download = (bytes, name, type) => { const url = URL.createObjectURL(new Blob([bytes], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); };
const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

function Meter({ name, meter, active, onPick, present }) {
    const width = (v) => `${Math.max(0, Math.min(100, (db(v) + 72) / 72 * 100))}%`;
    return (
        <button className={`meter${active ? ' active' : ''}`} onClick={onPick} disabled={!present} title={`Analyse the ${name} channel`}>
            <span className="meter-name">{name}</span>
            <span className="meter-bar"><i style={{ width: width(meter.rms) }} /><b style={{ left: width(meter.hold) }} /></span>
            <span className="meter-db">{present ? fmtDb(db(meter.hold)) : 'none'}</span>
        </button>
    );
}

function Slider({ label, value, min, max, step, unit = '', onChange }) {
    return (
        <label className="slider">
            <span>{label}</span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
            <output>{value}{unit}</output>
        </label>
    );
}

export default function InputPage() {
    const engine = useMemo(() => new InputEngine(), []);
    const [prefs, setPrefs] = useState(readPrefs);
    const [devices, setDevices] = useState([]);
    const [error, setError] = useState('');
    const [run, setRun] = useState(null);
    const [flash, setFlash] = useState(null);
    const [monitor, setMonitor] = useState(false);
    const runRef = useRef(null);
    const fileInput = useRef(null);
    useTick(30);

    const update = (patch) => setPrefs((p) => { const next = { ...p, ...patch }; writePrefs(next); return next; });
    const neck = NECKS[prefs.instrument];
    const s = engine.state;

    // what is asked for
    const prompt = useMemo(() => {
        if (prefs.mode === 'scale') {
            const steps = SCALES[prefs.scale].steps, notes = scalePosition({ neck, tonic: prefs.tonic, steps, position: prefs.position, octave: prefs.octave });
            return { kind: 'notes', root: prefs.tonic, marks: notes, targets: upAndDown(notes), title: `${NOTE_NAMES[prefs.tonic]} ${SCALES[prefs.scale].name}, position ${prefs.position + 1}` };
        }
        if (prefs.mode === 'chord') {
            const grip = chordGrip({ neck, root: prefs.chordRoot, quality: prefs.quality, shape: prefs.shape, octave: prefs.octave });
            const name = chordName(prefs.chordRoot, prefs.quality), arpeggio = prefs.chordMode === 'arpeggio' || prefs.instrument === 'bass';
            return { kind: arpeggio ? 'notes' : 'chord', root: prefs.chordRoot, marks: grip, grip, title: `${name} · ${prefs.instrument === 'bass' ? 'arpeggio' : `${prefs.shape} shape${arpeggio ? ', arpeggio' : ''}`}`,
                targets: arpeggio ? upAndDown(grip) : [{ name, notes: grip.map((g) => g.midi) }] };
        }
        return { kind: 'free', root: prefs.tonic, marks: [], targets: [], title: 'Free play' };
    }, [prefs.mode, prefs.instrument, prefs.tonic, prefs.scale, prefs.position, prefs.octave, prefs.chordRoot, prefs.quality, prefs.shape, prefs.chordMode, neck]);

    // engine settings follow the prefs
    useEffect(() => { engine.setInstrument(prefs.instrument); }, [engine, prefs.instrument]);
    useEffect(() => { engine.setChannel(prefs.channel); }, [engine, prefs.channel]);
    useEffect(() => { engine.setNoteOptions(prefs.notes); }, [engine, prefs.notes]);
    useEffect(() => { engine.setExpectedChord(prompt.kind === 'chord' ? prompt.targets[0].notes : null); }, [engine, prompt]);
    useEffect(() => { const r = prompt.targets.length ? startRun(prompt.targets, { octaveFree: prefs.octaveFree }) : null; runRef.current = r; setRun(r); }, [prompt, prefs.octaveFree]);

    // judging
    const prefsRef = useRef(prefs);
    prefsRef.current = prefs;
    useEffect(() => engine.on((e) => {
        const r = runRef.current;
        if (!r) return;
        let judged = null;
        if (e.type === 'noteOn' && prompt.kind === 'notes') judged = judgeNote(r, e);
        if (e.type === 'chordCheck' && prompt.kind === 'chord') judged = judgeChord(r, e, e.t, prefsRef.current.pass);
        if (!judged || judged.result === 'ignored') return;
        runRef.current = judged.run;
        setRun(judged.run);
        setFlash({ result: judged.result, at: performance.now() });
        if (judged.result === 'hit' && prompt.kind === 'chord' && prefsRef.current.chordNext !== 'same') {
            const root = Math.floor(Math.random() * 12), shape = prefsRef.current.chordNext === 'shape' ? GRIP_SHAPES[Math.floor(Math.random() * GRIP_SHAPES.length)] : prefsRef.current.shape;
            setTimeout(() => update({ chordRoot: root, shape }), 350);
        }
    }), [engine, prompt]);

    useEffect(() => { listInputs().then(setDevices).catch(() => {}); return () => { engine.stop(); }; }, [engine]);
    useEffect(() => { const wake = () => engine.resume(); window.addEventListener('pointerdown', wake); window.addEventListener('keydown', wake); return () => { window.removeEventListener('pointerdown', wake); window.removeEventListener('keydown', wake); }; }, [engine]);

    const start = async () => {
        setError('');
        try {
            await engine.start(prefs.deviceId);
            const list = await listInputs();
            setDevices(list);
            const settings = engine.state.settings;
            if (settings?.deviceId && settings.deviceId !== prefs.deviceId && list.some((d) => d.id === settings.deviceId)) update({ deviceId: settings.deviceId });
        } catch (e) { setError(e?.name === 'NotAllowedError' ? 'The browser did not allow the input. Allow it from the address bar and try again.' : String(e?.message ?? e)); }
    };
    const playFile = async (file) => {
        setError('');
        try { await engine.startFile(file, { monitor }); } catch (e) { setError(`Could not play ${file.name}: ${e?.message ?? e}`); }
    };

    const target = run ? currentTarget(run) : null;
    const noteTarget = target && target.midi != null ? target : null;
    const recent = flash && performance.now() - flash.at < 450 ? flash.result : null;
    const marks = prompt.marks;
    const fretWindow = prompt.marks.length ? [Math.min(...prompt.marks.map((m) => m.fret)), Math.max(...prompt.marks.map((m) => m.fret))] : null;
    const range = NECK_RANGE[prefs.instrument];
    const note = s.note, settings = s.settings;
    const latencies = s.events.filter((e) => e.type === 'noteOn' && e.detectedAt != null).slice(-12).map((e) => (e.detectedAt - e.t) * 1000);
    const meanLatency = latencies.length ? latencies.reduce((a, v) => a + v, 0) / latencies.length : null;

    return (
        <div className="input-page">
            <header className="ip-head">
                <div className="ip-title"><h1>Input check</h1><span>Guitar and bass detection, no backing</span></div>
                <div className="ip-source">
                    <select value={prefs.deviceId} onChange={(e) => update({ deviceId: e.target.value })} aria-label="Input device">
                        <option value="">Default input</option>
                        {devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                    </select>
                    {s.running ? <button className="primary" onClick={() => engine.stop()}>Stop</button> : <button className="primary" onClick={start}>Start listening</button>}
                    <button onClick={() => fileInput.current?.click()} title="Play a recorded take through the detectors">Load take…</button>
                    <input ref={fileInput} type="file" accept="audio/*,.wav" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) playFile(f); e.target.value = ''; }} />
                    <label className="check"><input type="checkbox" checked={monitor} onChange={(e) => setMonitor(e.target.checked)} />Hear takes</label>
                    <button disabled={!s.running} onClick={() => { const wav = engine.takeWav(); if (wav) download(wav, `input-take-${stamp()}.wav`, 'audio/wav'); }}>Save last 30 s</button>
                </div>
                <div className="ip-meters">
                    <Meter name="Left" meter={s.meters.left} active={prefs.channel === 'left'} present={s.channels >= 1} onPick={() => update({ channel: 'left' })} />
                    <Meter name="Right" meter={s.meters.right} active={prefs.channel === 'right'} present={s.channels >= 2} onPick={() => update({ channel: 'right' })} />
                    <button className={`chip${prefs.channel === 'sum' ? ' on' : ''}`} onClick={() => update({ channel: 'sum' })}>L+R</button>
                </div>
            </header>
            {error && <p className="ip-error" role="alert">{error}</p>}
            {s.running && settings && (
                <p className="ip-status">
                    {settings.file ? `Playing ${settings.file}` : `${settings.channelCount ?? '?'} ch`} · {s.rate} Hz
                    {settings.echoCancellation === true || settings.noiseSuppression === true || settings.autoGainControl === true ? <b className="warn"> · voice processing is ON, results will be off</b> : null}
                    {engine.context?.state === 'suspended' ? <b className="warn"> · audio is paused by the browser: click anywhere to start it</b> : null}
                    {s.channels === 1 ? ' · mono input: only Left carries signal' : ''} · detection load {(s.cpu * 100).toFixed(1)}%
                </p>
            )}

            <main className="ip-main">
                <section className="ip-left">
                    <div className="ip-controls">
                        <div className="seg" role="group" aria-label="Instrument">
                            {['guitar', 'bass'].map((i) => <button key={i} className={prefs.instrument === i ? 'on' : ''} onClick={() => update({ instrument: i })}>{i === 'guitar' ? 'Guitar' : 'Bass'}</button>)}
                        </div>
                        <div className="seg" role="group" aria-label="Prompt">
                            {[['free', 'Free'], ['scale', 'Scale'], ['chord', 'Chord']].map(([m, l]) => <button key={m} className={prefs.mode === m ? 'on' : ''} onClick={() => update({ mode: m })}>{l}</button>)}
                        </div>
                        {prefs.mode === 'scale' && <>
                            <select value={prefs.tonic} onChange={(e) => update({ tonic: +e.target.value })} aria-label="Key">{NOTE_NAMES.map((n, i) => <option key={n} value={i}>{n}</option>)}</select>
                            <select value={prefs.scale} onChange={(e) => update({ scale: e.target.value, position: 0 })} aria-label="Scale">{Object.entries(SCALES).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select>
                            <div className="seg" role="group" aria-label="Position">
                                {SCALES[prefs.scale].steps.map((_, p) => <button key={p} className={prefs.position === p ? 'on' : ''} onClick={() => update({ position: p })}>{p + 1}</button>)}
                            </div>
                        </>}
                        {prefs.mode === 'chord' && <>
                            <select value={prefs.chordRoot} onChange={(e) => update({ chordRoot: +e.target.value })} aria-label="Root">{NOTE_NAMES.map((n, i) => <option key={n} value={i}>{n}</option>)}</select>
                            <select value={prefs.quality} onChange={(e) => update({ quality: e.target.value })} aria-label="Chord">{Object.entries(CHORDS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select>
                            <div className="seg" role="group" aria-label="Shape">
                                {(prefs.instrument === 'bass' ? ['E', 'A'] : GRIP_SHAPES).map((g) => <button key={g} className={prefs.shape === g ? 'on' : ''} onClick={() => update({ shape: g })}>{prefs.instrument === 'bass' ? `from ${g}` : `${g} shape`}</button>)}
                            </div>
                            {prefs.instrument === 'guitar' && <div className="seg" role="group" aria-label="Chord mode">
                                {[['strum', 'Strum'], ['arpeggio', 'Arpeggio']].map(([m, l]) => <button key={m} className={prefs.chordMode === m ? 'on' : ''} onClick={() => update({ chordMode: m })}>{l}</button>)}
                            </div>}
                            <select value={prefs.chordNext} onChange={(e) => update({ chordNext: e.target.value })} aria-label="After a hit">
                                <option value="same">Same chord again</option><option value="root">Then a random root</option><option value="shape">Then a random root and shape</option>
                            </select>
                        </>}
                        {prefs.mode !== 'free' && <label className="check"><input type="checkbox" checked={!!prefs.octave} onChange={(e) => update({ octave: e.target.checked ? 1 : 0 })} />12 frets up</label>}
                        {prompt.kind === 'notes' && <label className="check"><input type="checkbox" checked={prefs.octaveFree} onChange={(e) => update({ octaveFree: e.target.checked })} />Any octave</label>}
                    </div>

                    <div className={`ip-prompt${recent ? ` ${recent}` : ''}`}>
                        <div>
                            <h2>{prompt.title}</h2>
                            {run && <p>{prompt.kind === 'chord' ? 'Strum the grip and let it ring.' : 'Play the ringed note; it moves on when it hears it.'} {run.hits} hit · {run.misses} other{run.misses === 1 ? '' : 's'} · lap {run.laps + 1}</p>}
                            {!run && <p>Play anything: the detected note shows on the neck, at every place it can be fretted.</p>}
                        </div>
                        {noteTarget && <div className="ip-next"><small>Next</small><b>{noteName(noteTarget.midi)}</b><small>string {neck.strings.length - noteTarget.string}, fret {noteTarget.fret}</small></div>}
                        {run && <button onClick={() => { const r = startRun(prompt.targets, { octaveFree: prefs.octaveFree }); runRef.current = r; setRun(r); }}>Restart</button>}
                    </div>

                    <Fretboard neck={neck} marks={marks} target={noteTarget} detected={note?.midi ?? null} root={prompt.root} window={fretWindow} />
                    <Trace engine={engine} range={range} target={noteTarget?.midi ?? null} gateDb={prefs.notes.gateDb} clarity={prefs.notes.clarity} />
                    <p className="ip-legend"><i className="lg-dot" /> pitch estimate (grey: under the clarity setting) <i className="lg-on" /> note <i className="lg-onset" /> onset <i className="lg-unp" /> onset without a steady pitch <i className="lg-level" /> level, gate in brown</p>
                </section>

                <aside className="ip-right">
                    <div className="card readout">
                        <div className="big">{note ? noteName(note.midi) : '–'}</div>
                        <div className="cents"><i style={{ left: `${50 + Math.max(-50, Math.min(50, note?.cents ?? 0))}%` }} /><span>{note ? `${note.cents >= 0 ? '+' : ''}${note.cents.toFixed(0)} ¢` : ''}</span></div>
                        <dl>
                            <dt>Pitch</dt><dd>{s.frame?.hz ? `${s.frame.hz.toFixed(1)} Hz` : '–'}</dd>
                            <dt>Clarity</dt><dd>{s.frame ? s.frame.clarity.toFixed(2) : '–'}</dd>
                            <dt>Level</dt><dd>{s.frame ? fmtDb(s.frame.db) : '–'}</dd>
                            <dt>Settle time</dt><dd title="From the onset to the note being reported, last 12 notes">{meanLatency != null ? `${meanLatency.toFixed(0)} ms` : '–'}</dd>
                        </dl>
                    </div>

                    <div className="card">
                        <h3>Chroma{prompt.kind === 'chord' ? ' vs the grip' : ''}</h3>
                        <div className="chroma">
                            {s.chroma.map((v, i) => (
                                <div key={i} className={`chroma-col${s.chord?.template?.[i] > 0.08 ? ' expected' : ''}`}>
                                    <div className="chroma-bars">
                                        <i style={{ height: `${v * 100}%` }} />
                                        {s.chord && <em style={{ bottom: `${(s.chord.template[i] ?? 0) * 100}%` }} />}
                                    </div>
                                    <span>{NOTE_NAMES[i]}</span>
                                </div>
                            ))}
                        </div>
                        {prompt.kind === 'chord' && s.chord && <>
                            <div className="presence">
                                {prompt.grip.map((g, i) => (
                                    <div key={i} className={(s.chord.presence[i] ?? 0) >= prefs.pass.presence ? 'ok' : ''}>
                                        <span>{neck.strings.length - g.string}</span><b>{noteName(g.midi)}</b>
                                        <span className="bar"><i style={{ width: `${(s.chord.presence[i] ?? 0) * 100}%` }} /><em style={{ left: `${prefs.pass.presence * 100}%` }} /></span>
                                    </div>
                                ))}
                            </div>
                            <p className="nums">match {s.chord.match.toFixed(2)} · outside {s.chord.outside.toFixed(2)}</p>
                            {s.lastChordCheck && <p className="nums">last strum: match {s.lastChordCheck.match.toFixed(2)}, outside {s.lastChordCheck.outside.toFixed(2)}, weakest string {Math.min(...s.lastChordCheck.presence).toFixed(2)}</p>}
                        </>}
                    </div>

                    <details className="card" open>
                        <summary>Detector settings</summary>
                        <Slider label="Gate" value={prefs.notes.gateDb} min={-80} max={-20} step={1} unit=" dB" onChange={(v) => update({ notes: { ...prefs.notes, gateDb: v } })} />
                        <Slider label="Clarity" value={prefs.notes.clarity} min={0.5} max={0.97} step={0.01} onChange={(v) => update({ notes: { ...prefs.notes, clarity: v } })} />
                        <Slider label="Onset rise" value={prefs.notes.onsetRiseDb} min={3} max={18} step={0.5} unit=" dB" onChange={(v) => update({ notes: { ...prefs.notes, onsetRiseDb: v } })} />
                        <Slider label="Release" value={prefs.notes.releaseDb} min={12} max={50} step={1} unit=" dB" onChange={(v) => update({ notes: { ...prefs.notes, releaseDb: v } })} />
                        {prompt.kind === 'chord' && <>
                            <Slider label="String presence" value={prefs.pass.presence} min={0} max={0.6} step={0.01} onChange={(v) => update({ pass: { ...prefs.pass, presence: v } })} />
                            <Slider label="Chord match" value={prefs.pass.match} min={0.5} max={0.99} step={0.01} onChange={(v) => update({ pass: { ...prefs.pass, match: v } })} />
                            <Slider label="Outside at most" value={prefs.pass.outside} min={0} max={0.6} step={0.01} onChange={(v) => update({ pass: { ...prefs.pass, outside: v } })} />
                        </>}
                        <button onClick={() => update({ notes: DEFAULTS.notes, pass: DEFAULTS.pass })}>Reset to defaults</button>
                    </details>

                    <div className="card">
                        <h3>Events <button className="small" onClick={() => download(new TextEncoder().encode(JSON.stringify({ prefs, settings, events: s.events }, null, 1)), `input-events-${stamp()}.json`, 'application/json')} disabled={!s.events.length}>Save</button></h3>
                        <ol className="log">
                            {s.events.slice(-40).reverse().map((e, i) => (
                                <li key={`${e.t}-${e.type}-${i}`} className={e.type}>
                                    <span>{e.t.toFixed(2)}s</span>
                                    <b>{e.type}</b>
                                    {e.type === 'noteOn' && <span>{noteName(e.midi)} {e.cents >= 0 ? '+' : ''}{e.cents.toFixed(0)}¢ · {((e.detectedAt - e.t) * 1000).toFixed(0)} ms{e.legato ? ' · legato' : ''}</span>}
                                    {e.type === 'noteOff' && <span>{noteName(e.midi)}</span>}
                                    {e.type === 'onset' && <span>{e.db.toFixed(0)} dB</span>}
                                    {e.type === 'chordCheck' && <span>match {e.match.toFixed(2)} · outside {e.outside.toFixed(2)}</span>}
                                </li>
                            ))}
                        </ol>
                    </div>
                </aside>
            </main>
        </div>
    );
}
