// The input view: what the detector hears of the guitar or bass, under the neck when it is asked for. A tuner,
// the pitch over the last seconds, the chroma with the chord's strings, and the detector's settings. The same
// parts and the same saved settings as /input; how a strum is judged is the practice page's own.

import React, { useState } from 'react';
import { Toggle } from './Choice.jsx';
import Trace from '../input/Trace';
import { Chroma, DetectorSettings, TraceLegend, DEFAULT_NOTES, useTick } from '../input/Monitor';
import { NECKS, noteName } from '../input/positions';
import { readTuning, tuningWords, IN_TUNE } from '../input/tuner';
import { STRUM_PASS } from './strums';

const RANGE = { guitar: { lo: 40, hi: 88 }, bass: { lo: 28, hi: 67 } };

function Tuner({ state, clarity, strings, tuning, onTuning, instrument }) {
    const r = readTuning(state.trace, { clarity, strings: tuning ? strings : null });
    const off = r ? Math.max(-50, Math.min(50, r.cents)) : 0;
    return (
        <section className="pr-iv-card">
            <h3>{tuning ? 'Tuner' : 'Pitch'}</h3>
            <div className={`pr-iv-note${r && !r.stale ? Math.abs(r.cents) <= IN_TUNE ? ' yes' : '' : ' quiet'}`}>{r ? noteName(r.midi) : '–'}</div>
            <div className="cents">{r && <i style={{ left: `${50 + off}%` }} />}</div>
            <p className="pr-iv-words">{r ? tuning ? tuningWords(r) : `${r.cents >= 0 ? '+' : '−'}${Math.abs(r.cents).toFixed(0)} cents` : tuning ? 'Pluck one open string' : 'Play a note'}<span>{r ? `${r.hz.toFixed(1)} Hz` : ''}</span></p>
            <div className="pr-iv-strings" aria-label="Open strings">{strings.map((m, i) => <span key={i} className={tuning && r?.string === i ? 'on' : ''}>{noteName(m)}</span>)}</div>
            <Toggle on={tuning} onChange={onTuning} title={`Compares with the ${instrument}'s open strings. The drill does not listen meanwhile`}>Tune the strings</Toggle>
            {tuning && <small className="pr-muted">The drill is not listening while you tune.</small>}
        </section>
    );
}

/** @param {{ input: object, instrument: 'guitar'|'bass', target: number|null, grip: object[]|null, chords: boolean }} props - input: useInstrumentInput's; target: the note
 *   asked for; grip: the chord asked for, where the help shows it; chords: strums are being judged */
export default function InputView({ input, instrument, target = null, grip = null, chords = false }) {
    useTick(20);
    const [settings, setSettings] = useState(false);
    const s = input.engine.current?.state, notes = { ...DEFAULT_NOTES, ...input.notes }, pass = { ...STRUM_PASS, ...input.strum }, { strings } = NECKS[instrument];
    return (
        <div className="pr-inputview">
            <header>
                <h2>{instrument === 'bass' ? 'Bass' : 'Guitar'} input</h2>
                {input.status === 'on' && <Toggle on={settings} onChange={setSettings} title="How the detector decides what is a note">Detector settings</Toggle>}
                <button type="button" className="small" onClick={() => input.pick({ view: false })}>Hide</button>
            </header>
            {input.status !== 'on' || !s?.trace ? <p className="pr-muted">Connect the {instrument} to see what it sends. {input.status !== 'on' && <button type="button" disabled={input.status === 'starting'} onClick={input.connect}>{input.status === 'starting' ? 'Connecting…' : 'Connect'}</button>}</p>
                : <div className="pr-iv-parts">
                    <Tuner state={s} clarity={notes.clarity} strings={strings} tuning={input.tuning} onTuning={input.setTuning} instrument={instrument} />
                    <section className="pr-iv-card">
                        <h3>Notes in the sound</h3>
                        <Chroma state={s} grip={grip && s.chord?.presence.length === grip.length ? grip : null} strings={strings.length} pass={pass} />
                    </section>
                    <section className="pr-iv-card wide">
                        <h3>The last 8 seconds</h3>
                        <Trace engine={input.engine.current} range={RANGE[instrument]} target={target} gateDb={notes.gateDb} clarity={notes.clarity} />
                        <TraceLegend />
                    </section>
                    {settings && <section className="pr-iv-card wide">
                        <h3>Detector settings</h3>
                        <div className="pr-iv-settings">
                            <DetectorSettings notes={notes} pass={chords ? pass : null} onNotes={(v) => input.pick({ notes: v })} onPass={(v) => input.pick({ strum: v })} onReset={() => input.pick({ notes: DEFAULT_NOTES, strum: undefined })} />
                        </div>
                    </section>}
                </div>}
        </div>
    );
}
