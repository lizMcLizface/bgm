// /input: checks what the detectors make of a guitar or bass, with no backing. Pick the interface and the
// channel the instrument is on, then play freely, or follow a scale position or a chord grip the page asks
// for. Everything the detectors see is on screen (pitch trace, level, onsets, chroma, per-string presence)
// with their settings beside it, and the last 30 s can be saved as a WAV and played back through the same path.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { InputEngine, listInputs, NECK_RANGE } from './engine';
import { DEFAULT_NOTE_OPTIONS } from './notes';
import { NECKS, SCALES, NOTE_NAMES, CHORDS, GRIP_SHAPES, noteName, upAndDown, chordGrip, chordName, shapesFor } from './positions';
import { SCALE_PATTERNS, scaleRun, NAV_RULES, startNav, navOptions, navStep, PROGRESSIONS, PROGRESSION_PRACTICE, progressionChords, progressionOrder, numeralIn } from './drills';
import { ChordGrid, ScaleGrid, ProgressionList } from './Grids';
import { startRun, currentTarget, judgeNote, judgeChord, retractNote, describeStrum, CHORD_PASS } from './exercise';
import Fretboard from './Fretboard';
import Trace from './Trace';
import './input.css';

const PREFS_KEY = 'calmbgm.input';
const DEFAULTS = {
    deviceId: '', channel: 'left', instrument: 'guitar', mode: 'scale',
    tonic: 9, scale: 'minorPentatonic', position: 0, octave: 0, octaveFree: false,
    chordRoot: 7, quality: 'maj', shape: 'E', chordMode: 'strum', chordNext: 'same',
    pattern: 'updown', navRule: 'either',
    progression: 'pop', progPractice: 'sequence', progPick: 0, progFollow: 'nearest',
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
    const [verdict, setVerdict] = useState(null); // the last strum's result in words: { ok, text, at }
    const [nav, setNav] = useState(null); // the navigation mode's state (drills.js startNav)
    const navRef = useRef(null);
    const [monitor, setMonitor] = useState(false);
    const runRef = useRef(null);
    const fileInput = useRef(null);
    useTick(30);

    const update = (patch) => setPrefs((p) => { const next = { ...p, ...patch }; writePrefs(next); return next; });
    const neck = NECKS[prefs.instrument];
    const s = engine.state;

    // what is asked for
    const keyLabel = `${NOTE_NAMES[prefs.tonic]} ${SCALES[prefs.scale].name}`;
    const shapes = shapesFor(prefs.quality, prefs.instrument), shape = shapes.includes(prefs.shape) ? prefs.shape : shapes[0];
    const progression = PROGRESSIONS.find((p) => p.id === prefs.progression) ?? PROGRESSIONS[0];
    const prompt = useMemo(() => {
        const steps = SCALES[prefs.scale].steps;
        if (prefs.mode === 'scale') {
            const { marks, targets } = scaleRun({ neck, tonic: prefs.tonic, steps, position: prefs.position, octave: prefs.octave, pattern: prefs.pattern });
            const pattern = SCALE_PATTERNS.find((p) => p.id === prefs.pattern) ?? SCALE_PATTERNS[2];
            return { kind: 'notes', root: prefs.tonic, marks, targets, title: `${keyLabel}, ${pattern.id.startsWith('diag') ? `from position ${prefs.position + 1}` : `position ${prefs.position + 1}`} · ${pattern.label.toLowerCase()}` };
        }
        if (prefs.mode === 'navigate') {
            return { kind: 'nav', root: prefs.tonic, marks: [], targets: [], steps, title: `${keyLabel}: up and down the neck · ${NAV_RULES.find((r) => r.id === prefs.navRule)?.label.toLowerCase()}` };
        }
        if (prefs.mode === 'chord') {
            const grip = chordGrip({ neck, root: prefs.chordRoot, quality: prefs.quality, shape, octave: prefs.octave });
            const name = chordName(prefs.chordRoot, prefs.quality), arpeggio = prefs.chordMode === 'arpeggio' || prefs.instrument === 'bass';
            return { kind: arpeggio ? 'notes' : 'chord', root: prefs.chordRoot, marks: grip, grip, title: `${name} · ${prefs.instrument === 'bass' ? 'arpeggio' : `${shape} shape${arpeggio ? ', arpeggio' : ''}`}`,
                targets: arpeggio ? upAndDown(grip) : [{ name, notes: grip.map((g) => g.midi), grip, root: prefs.chordRoot }] };
        }
        if (prefs.mode === 'progression') {
            const chords = progressionChords({ neck, tonic: prefs.tonic, progression, shape: prefs.shape, follow: prefs.progFollow, instrument: prefs.instrument, octave: prefs.octave });
            const order = progressionOrder(chords.length, prefs.progPractice, prefs.progPick);
            const bass = prefs.instrument === 'bass';
            // guitar strums each chord; bass plays each chord's root, where the grip has it
            const targets = order.map((i) => (bass ? { ...chords[i].grip[0], index: i, name: chords[i].name } : { name: chords[i].name, notes: chords[i].notes, grip: chords[i].grip, root: chords[i].root, index: i }));
            const what = prefs.progPractice === 'sequence' ? 'the whole sequence' : prefs.progPractice === 'change' ? `${chords[order[0]].name} to ${chords[order[1]].name}` : chords[order[0]].name;
            return { kind: bass ? 'notes' : 'chord', progression: true, chords, root: prefs.tonic, marks: [], targets, title: `${progression.name} in ${NOTE_NAMES[prefs.tonic]} ${progression.key} · ${what}${bass ? ', roots' : ''}` };
        }
        return { kind: 'free', root: prefs.tonic, marks: [], targets: [], title: 'Free play' };
    }, [prefs.mode, prefs.instrument, prefs.tonic, prefs.scale, prefs.position, prefs.octave, prefs.chordRoot, prefs.quality, shape, prefs.shape, prefs.chordMode, prefs.pattern, prefs.navRule,
        progression, prefs.progPractice, prefs.progPick, prefs.progFollow, neck, keyLabel]);

    // engine settings follow the prefs
    useEffect(() => { engine.setInstrument(prefs.instrument); }, [engine, prefs.instrument]);
    useEffect(() => { engine.setChannel(prefs.channel); }, [engine, prefs.channel]);
    useEffect(() => { engine.setNoteOptions(prefs.notes); }, [engine, prefs.notes]);
    useEffect(() => { const r = prompt.targets.length ? startRun(prompt.targets, { octaveFree: prefs.octaveFree }) : null; runRef.current = r; setRun(r); }, [prompt, prefs.octaveFree]);
    // the chord check listens for the chord asked now (a progression moves it on with each hit)
    // the run of this prompt (for one render after a change, `run` is still the last prompt's)
    const live = run && run.targets === prompt.targets ? run : null;
    const chordNow = prompt.kind === 'chord' && live ? currentTarget(live) : null;
    useEffect(() => { engine.setExpectedChord(chordNow?.notes ?? null); }, [engine, chordNow?.notes?.join()]); // eslint-disable-line react-hooks/exhaustive-deps
    const restartNav = () => { const n = prompt.kind === 'nav' ? startNav({ neck, tonic: prefs.tonic, steps: prompt.steps, rule: prefs.navRule }) : null; navRef.current = n; setNav(n); };
    useEffect(restartNav, [prompt]); // eslint-disable-line react-hooks/exhaustive-deps

    // judging
    const prefsRef = useRef(prefs);
    prefsRef.current = prefs;
    useEffect(() => engine.on((e) => {
        if (prompt.kind === 'nav') {
            if (e.type !== 'noteOn' || !navRef.current) return;
            const step = navStep(navRef.current, e.midi, neck);
            navRef.current = step.nav;
            setNav(step.nav);
            setFlash({ result: step.result === 'miss' ? 'miss' : 'hit', at: performance.now() });
            return;
        }
        const r = runRef.current;
        if (!r) return;
        let judged = null;
        if (e.type === 'noteOn' && prompt.kind === 'notes') judged = judgeNote(r, e);
        if (e.type === 'noteOff' && (e.ghost || e.corrected)) { // a withdrawn note: no miss for it
            const back = retractNote(r, e);
            if (back !== r) { runRef.current = back; setRun(back); }
            return;
        }
        if (e.type === 'chordCheck' && prompt.kind === 'chord') {
            const asked = currentTarget(r);
            judged = judgeChord(r, e, e.t, prefsRef.current.pass);
            setVerdict({ ...describeStrum(e, { name: asked.name, grip: asked.grip, strings: neck.strings.length }, prefsRef.current.pass), at: performance.now() });
        }
        if (!judged || judged.result === 'ignored') return;
        runRef.current = judged.run;
        setRun(judged.run);
        setFlash({ result: judged.result, at: performance.now() });
        if (judged.result === 'hit' && prompt.kind === 'chord' && prefsRef.current.mode === 'chord' && prefsRef.current.chordNext !== 'same') {
            const root = Math.floor(Math.random() * 12), offered = shapesFor(prefsRef.current.quality, prefsRef.current.instrument);
            const next = prefsRef.current.chordNext === 'shape' ? offered[Math.floor(Math.random() * offered.length)] : prefsRef.current.shape;
            setTimeout(() => update({ chordRoot: root, shape: next }), 350);
        }
    }), [engine, prompt, neck]);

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

    const target = live ? currentTarget(live) : null;
    const noteTarget = target && target.midi != null ? target : null;
    const recent = flash && performance.now() - flash.at < 1200 ? flash.result : null;
    const said = verdict && performance.now() - verdict.at < 4000 ? verdict : null;
    // what the spectrum hears of each string of the grip: live while the input is over the gate, and the last strum's verdict
    const sounding = s.frame && s.frame.db > (s.frame.gate ?? prefs.notes.gateDb);
    const heard = prompt.kind === 'chord' && s.chord && chordNow ? chordNow.grip.map((g, i) => ({
        live: sounding ? Math.min(1, (s.chord.presence[i] ?? 0) / Math.max(prefs.pass.presence * 2, 0.01)) : 0,
        verdict: s.lastChordCheck ? ((s.lastChordCheck.presence[i] ?? 0) >= prefs.pass.presence ? 'yes' : 'no') : null,
    })) : null;
    // what the neck shows: the prompt's notes; a progression's current chord (and the next one faint); the
    // navigation's place with the next note up and down
    let marks = prompt.marks, upcoming = [], markRoot = prompt.root, navNext = null;
    if (prompt.progression && live) {
        const now = prompt.chords[target?.index ?? 0], nextTarget = live.targets[(live.index + 1) % live.targets.length], next = prompt.chords[nextTarget.index];
        markRoot = now.root;
        marks = prompt.kind === 'chord' ? now.grip : [{ ...target }];
        if (next !== now) upcoming = next.grip.map((g) => ({ ...g, root: next.root }));
    }
    if (prompt.kind === 'nav' && nav) {
        navNext = navOptions(nav, neck);
        marks = [...nav.places.map((p) => ({ ...p, midi: nav.midi, current: true })),
            ...(navNext.up?.places ?? []).map((p) => ({ ...p, midi: navNext.up.midi, label: '↑', kind: 'up' })),
            ...(navNext.down?.places ?? []).map((p) => ({ ...p, midi: navNext.down.midi, label: '↓', kind: 'down' }))];
    }
    const shown = [...marks, ...upcoming];
    const fretWindow = shown.length ? [Math.min(...shown.map((m) => m.fret)), Math.max(...shown.map((m) => m.fret))] : null;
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
                            {[['free', 'Free'], ['scale', 'Scale'], ['navigate', 'Navigate'], ['chord', 'Chord'], ['progression', 'Progression']].map(([m, l]) => <button key={m} className={prefs.mode === m ? 'on' : ''} onClick={() => update({ mode: m })}>{l}</button>)}
                        </div>
                    </div>
                    <div className="ip-controls">
                        {prefs.mode === 'scale' && <>
                            <div className="seg" role="group" aria-label="Pattern">
                                {SCALE_PATTERNS.map((p) => <button key={p.id} className={prefs.pattern === p.id ? 'on' : ''} title={p.about} onClick={() => update({ pattern: p.id })}>{p.label}</button>)}
                            </div>
                            <div className="seg" role="group" aria-label={prefs.pattern.startsWith('diag') ? 'Starting position' : 'Position'}>
                                {SCALES[prefs.scale].steps.map((_, p) => <button key={p} className={prefs.position === p ? 'on' : ''} title={`Position ${p + 1}: starts on degree ${p + 1} on the lowest string`} onClick={() => update({ position: p })}>{p + 1}</button>)}
                            </div>
                        </>}
                        {prefs.mode === 'navigate' && <div className="seg" role="group" aria-label="Where the next note may be">
                            {NAV_RULES.map((r) => <button key={r.id} className={prefs.navRule === r.id ? 'on' : ''} title={r.about} onClick={() => update({ navRule: r.id })}>{r.label}</button>)}
                        </div>}
                        {(prefs.mode === 'chord' || prefs.mode === 'progression') && <>
                            <div className="seg" role="group" aria-label={prefs.mode === 'progression' ? 'Starting shape' : 'Shape'}>
                                {(prefs.instrument === 'bass' ? ['E', 'A'] : GRIP_SHAPES).map((g) => {
                                    const has = prefs.mode === 'progression' || shapes.includes(g);
                                    return <button key={g} className={(prefs.mode === 'chord' ? shape : prefs.shape) === g ? 'on' : ''} disabled={!has} title={has ? '' : `No ${g}-shape grip for ${CHORDS[prefs.quality].name}`} onClick={() => update({ shape: g })}>{prefs.instrument === 'bass' ? `from ${g}` : `${g} shape`}</button>;
                                })}
                            </div>
                        </>}
                        {prefs.mode === 'chord' && <>
                            {prefs.instrument === 'guitar' && <div className="seg" role="group" aria-label="Chord mode">
                                {[['strum', 'Strum'], ['arpeggio', 'Arpeggio']].map(([m, l]) => <button key={m} className={prefs.chordMode === m ? 'on' : ''} onClick={() => update({ chordMode: m })}>{l}</button>)}
                            </div>}
                            <div className="seg" role="group" aria-label="After a hit">
                                {[['same', 'Same chord again'], ['root', 'Then any root'], ['shape', 'Any root and shape']].map(([m, l]) => <button key={m} className={prefs.chordNext === m ? 'on' : ''} onClick={() => update({ chordNext: m })}>{l}</button>)}
                            </div>
                        </>}
                        {prefs.mode === 'progression' && <>
                            <div className="seg" role="group" aria-label="Shapes through the progression">
                                {[['nearest', 'Nearest shape'], ['fixed', 'Keep the shape']].map(([m, l]) => <button key={m} className={prefs.progFollow === m ? 'on' : ''} title={m === 'nearest' ? 'Each chord in whichever shape sits closest to the last' : 'Every chord in the starting shape, where it has one'} onClick={() => update({ progFollow: m })}>{l}</button>)}
                            </div>
                            <div className="seg" role="group" aria-label="Practise">
                                {PROGRESSION_PRACTICE.map((p) => <button key={p.id} className={prefs.progPractice === p.id ? 'on' : ''} title={p.about} onClick={() => update({ progPractice: p.id })}>{p.label}</button>)}
                            </div>
                        </>}
                        {prefs.mode !== 'free' && prefs.mode !== 'navigate' && <label className="check"><input type="checkbox" checked={!!prefs.octave} onChange={(e) => update({ octave: e.target.checked ? 1 : 0 })} />12 frets up</label>}
                        {prompt.kind === 'notes' && <label className="check"><input type="checkbox" checked={prefs.octaveFree} onChange={(e) => update({ octaveFree: e.target.checked })} />Any octave</label>}
                    </div>

                    <div className={`ip-prompt${recent ? ` ${recent}` : ''}`}>
                        <div>
                            <h2>{prompt.title}</h2>
                            {said && <p className={`ip-verdict ${said.ok ? 'yes' : 'no'}`}>{said.ok ? '✓ ' : '✗ '}{said.text}</p>}
                            {run && <p>{prompt.kind === 'chord' ? 'Strum the grip and let it ring.' : 'Play the ringed note; it moves on when it hears it.'} {run.hits} hit · {run.misses} other{run.misses === 1 ? '' : 's'} · lap {run.laps + 1}</p>}
                            {!run && prompt.kind === 'free' && <p>Play anything: the detected note shows on the neck, at every place it can be fretted.</p>}
                            {prompt.kind === 'nav' && <p>Play the next note of the scale up (↑) or down (↓), wherever the arrows allow: the page follows you along the neck.</p>}
                            {prompt.progression && live && <div className="prog-strip" role="group" aria-label="The progression">
                                {prompt.chords.map((c, i) => {
                                    const asked = live.targets.some((t) => t.index === i), now = target?.index === i;
                                    return <button key={i} className={`${now ? 'now' : ''}${asked ? ' asked' : ''}`} title={prefs.progPractice === 'sequence' ? c.name : `Practise from ${c.name}`}
                                        onClick={() => update({ progPick: i, ...(prefs.progPractice === 'sequence' ? { progPractice: 'chord' } : {}) })}><b>{c.name}</b><small>{c.numeral}</small></button>;
                                })}
                            </div>}
                        </div>
                        {noteTarget && <div className="ip-next"><small>Next</small><b>{noteName(noteTarget.midi)}</b><small>string {neck.strings.length - noteTarget.string}, fret {noteTarget.fret}</small></div>}
                        {navNext && <div className="ip-next"><small>Up</small><b>{navNext.up ? noteName(navNext.up.midi) : '–'}</b><small>down {navNext.down ? noteName(navNext.down.midi) : '–'}</small></div>}
                        {prompt.kind === 'nav' && nav && <div className="ip-nav-count"><b>{nav.moves}</b> moves · {nav.misses} other{nav.misses === 1 ? '' : 's'}<button onClick={restartNav}>Back to the tonic</button></div>}
                        {run && <button onClick={() => { const r = startRun(prompt.targets, { octaveFree: prefs.octaveFree }); runRef.current = r; setRun(r); }}>Restart</button>}
                    </div>

                    <Fretboard neck={neck} marks={marks} target={noteTarget} detected={prompt.kind === 'chord' || prompt.kind === 'nav' ? null : note?.midi ?? null} root={markRoot} window={fretWindow} heard={heard} upcoming={upcoming} scale={prompt.kind === 'nav' ? nav?.pcs ?? null : null} />
                    <Trace engine={engine} range={range} target={noteTarget?.midi ?? null} gateDb={prefs.notes.gateDb} clarity={prefs.notes.clarity} />
                    <p className="ip-legend"><i className="lg-dot" /> pitch estimate (grey: under the clarity setting) <i className="lg-on" /> note <i className="lg-onset" /> onset <i className="lg-unp" /> onset without a steady pitch <i className="lg-level" /> level, gate in brown; dashed: the gate in use, raised to the input's noise floor + 12 dB when that is higher. Nothing under it is drawn or counted.</p>
                </section>

                <aside className="ip-right">
                    <div className="card readout">
                        {/* a chord: the last strum's verdict; one pitch reading of a chord would only be its lowest string */}
                        {prompt.kind === 'chord'
                            ? <div className={`big${said ? (said.ok ? ' yes' : ' no') : ''}`} title="The last strum">{said ? `${said.ok ? '✓' : '✗'} ${prompt.targets[0].name}` : '–'}</div>
                            : <div className="big">{note ? noteName(note.midi) : '–'}</div>}
                        {prompt.kind !== 'chord' && <div className="cents"><i style={{ left: `${50 + Math.max(-50, Math.min(50, note?.cents ?? 0))}%` }} /><span>{note ? `${note.cents >= 0 ? '+' : ''}${note.cents.toFixed(0)} ¢` : ''}</span></div>}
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
                                    {e.type === 'noteOff' && <span>{noteName(e.midi)}{e.ghost ? ' · withdrawn: a touch before the pluck' : e.corrected ? ' · withdrawn: the attack was misread' : ''}</span>}
                                    {e.type === 'onset' && <span>{e.db.toFixed(0)} dB</span>}
                                    {e.type === 'chordCheck' && <span>match {e.match.toFixed(2)} · outside {e.outside.toFixed(2)}</span>}
                                </li>
                            ))}
                        </ol>
                    </div>
                </aside>
            </main>

            {prefs.mode !== 'free' && <div className="ip-grids">
                {prefs.mode === 'progression' && <ProgressionList value={progression.id} onPick={(id) => update({ progression: id, progPick: 0 })} />}
                {prefs.mode === 'chord' && <ChordGrid tonic={prefs.tonic} steps={SCALES[prefs.scale].steps} keyLabel={keyLabel} root={prefs.chordRoot} quality={prefs.quality}
                    onPick={(r, q) => update({ chordRoot: r, quality: q, ...(shapesFor(q, prefs.instrument).includes(prefs.shape) ? {} : { shape: shapesFor(q, prefs.instrument)[0] }) })} />}
                <ScaleGrid tonic={prefs.tonic} scale={prefs.scale} onPick={(t, id) => update({ tonic: t, scale: id, ...(id !== prefs.scale ? { position: 0 } : {}) })} />
            </div>}
        </div>
    );
}
