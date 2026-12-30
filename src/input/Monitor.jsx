// What the detector sees, in parts shared by /input and the practice page's input view: the chroma with the
// chord's strings, the pitch trace's legend, and the detector's settings.

import React, { useEffect, useState } from 'react';
import { DEFAULT_NOTE_OPTIONS } from './notes';
import { NOTE_NAMES, noteName } from './positions';
import './monitor.css';

/** The settings the sliders change, as the detector starts out. */
export const DEFAULT_NOTES = { gateDb: DEFAULT_NOTE_OPTIONS.gateDb, clarity: DEFAULT_NOTE_OPTIONS.clarity, onsetRiseDb: DEFAULT_NOTE_OPTIONS.onsetRiseDb, releaseDb: DEFAULT_NOTE_OPTIONS.releaseDb };

/** Redraws the component `fps` times a second: the detector's state is read, not subscribed to. */
export const useTick = (fps = 30) => {
    const [, set] = useState(0);
    useEffect(() => { let raf = 0, last = 0; const loop = (t) => { raf = requestAnimationFrame(loop); if (t - last > 1000 / fps) { last = t; set((n) => n + 1); } }; raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf); }, [fps]);
};

function Slider({ label, title, value, min, max, step, unit = '', onChange }) {
    return (
        <label className="slider" title={title}>
            <span>{label}</span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
            <output>{value}{unit}</output>
        </label>
    );
}

/** @param {{ notes: object, pass: object|null, onNotes: (n: object) => void, onPass: (p: object) => void, onReset: () => void }} props - pass: null leaves the chord's settings out */
export function DetectorSettings({ notes, pass, onNotes, onPass, onReset }) {
    const note = (key) => (v) => onNotes({ ...notes, [key]: v }), chord = (key) => (v) => onPass({ ...pass, [key]: v });
    return <>
        <Slider label="Gate" title="Anything quieter than this is not a note" value={notes.gateDb} min={-80} max={-20} step={1} unit=" dB" onChange={note('gateDb')} />
        <Slider label="Clarity" title="How clean a pitch must be to count. Lower it when notes are missed, raise it when noise is read as notes" value={notes.clarity} min={0.5} max={0.97} step={0.01} onChange={note('clarity')} />
        <Slider label="Onset rise" title="How much louder it must get to be a new pluck. Lower it when repeated notes are missed" value={notes.onsetRiseDb} min={3} max={18} step={0.5} unit=" dB" onChange={note('onsetRiseDb')} />
        <Slider label="Release" title="How far a note may fade before it ends" value={notes.releaseDb} min={12} max={50} step={1} unit=" dB" onChange={note('releaseDb')} />
        {pass && <>
            <Slider label="String presence" title="How strongly each string of the chord must be heard" value={pass.presence} min={0} max={0.6} step={0.01} onChange={chord('presence')} />
            <Slider label="Chord match" title="How closely the whole strum must look like the chord" value={pass.match} min={0.5} max={0.99} step={0.01} onChange={chord('match')} />
            <Slider label="Outside at most" title="How much of the sound may be notes that are not in the chord" value={pass.outside} min={0} max={0.6} step={0.01} onChange={chord('outside')} />
        </>}
        <button type="button" onClick={onReset}>Reset to defaults</button>
    </>;
}

/** @param {{ state: object, grip: object[]|null, strings: number, pass: object }} props - grip: the chord asked for, a line per string */
export function Chroma({ state: s, grip, strings, pass }) {
    const chord = grip && s.chord ? s.chord : null, last = grip ? s.lastChordCheck : null;
    return <>
        <div className="chroma">
            {s.chroma.map((v, i) => (
                <div key={i} className={`chroma-col${chord?.template?.[i] > 0.08 ? ' expected' : ''}`}>
                    <div className="chroma-bars">
                        <i style={{ height: `${v * 100}%` }} />
                        {chord && <em style={{ bottom: `${(chord.template[i] ?? 0) * 100}%` }} />}
                    </div>
                    <span>{NOTE_NAMES[i]}</span>
                </div>
            ))}
        </div>
        {chord && <>
            <div className="presence">
                {grip.map((g, i) => (
                    <div key={i} className={(chord.presence[i] ?? 0) >= pass.presence ? 'ok' : ''}>
                        <span>{strings - g.string}</span><b>{noteName(g.midi)}</b>
                        <span className="bar"><i style={{ width: `${(chord.presence[i] ?? 0) * 100}%` }} /><em style={{ left: `${pass.presence * 100}%` }} /></span>
                    </div>
                ))}
            </div>
            <p className="nums">match {chord.match.toFixed(2)} · outside {chord.outside.toFixed(2)}</p>
            <p className="nums">last strum: {last ? `match ${last.match.toFixed(2)}, outside ${last.outside.toFixed(2)}, weakest string ${Math.min(...last.presence).toFixed(2)}` : '–'}</p>
        </>}
    </>;
}

export function TraceLegend() {
    return <p className="ip-legend"><span><i className="lg-dot" />pitch (grey: not clear enough to count)</span><span><i className="lg-on" />note</span><span><i className="lg-onset" />pluck</span><span><i className="lg-unp" />pluck without a steady pitch</span>
        <span><i className="lg-level" />level</span><span title="The gate, raised to the input's noise floor + 12 dB when that is higher">brown: the gate, dashed as in use. Nothing under it counts</span></p>;
}
