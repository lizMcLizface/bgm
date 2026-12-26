// Key delay: tap along to a click to measure how late presses reach the page from each input (a MIDI
// keyboard and its driver, the computer keys, the on-screen keys) on top of the player's own habit.
// Metronome mode subtracts the saved delay per input before judging (TimedRun `delays`).

import React, { useEffect, useRef, useState } from 'react';
import { createMetronome, heardContextTime } from '../app/session/metronome';
import { calibrate } from './runTiming';

const BPM = 90, COUNT_IN = 4, TAPS = 16;
export const SOURCES = { midi: 'MIDI keyboard', keys: 'Computer keys', screen: 'On-screen keys', guitar: 'Guitar', bass: 'Bass' };

export function loadDelays() {
    try { const d = JSON.parse(localStorage.getItem('keyDelay') || '{}'); return d && typeof d === 'object' ? d : {}; } catch { return {}; }
}
export function saveDelays(d) { try { localStorage.setItem('keyDelay', JSON.stringify(d)); } catch { /* private mode */ } }

/**
 * @param {object} props
 * @param {() => Promise<AudioContext>} props.ensureAudio
 * @param {object} props.stream - noteStream
 * @param {Record<string, number>} props.delays - saved delay per source, ms (positive: presses arrive late)
 * @param {(delays: Record<string, number>) => void} props.onDelays
 */
export default function DelayCheck({ ensureAudio, stream, delays, onDelays }) {
    const [phase, setPhase] = useState('idle'); // idle | running | done
    const [beat, setBeat] = useState(null);
    const [taps, setTaps] = useState(0);
    const [result, setResult] = useState(null); // { source, ms, spreadMs, count } | { error }
    const run = useRef(null);

    const stop = () => {
        const r = run.current;
        if (!r) return;
        r.metronome.stop(); r.unsubscribe(); cancelAnimationFrame(r.raf);
        run.current = null;
    };
    useEffect(() => () => stop(), []);

    const finish = (r) => {
        stop();
        setPhase('done'); setBeat(null);
        // judge the input that did most of the tapping
        const bySource = {};
        for (const t of r.taps) (bySource[t.source] ||= []).push(t.time);
        const [source, times] = Object.entries(bySource).sort((a, b) => b[1].length - a[1].length)[0] ?? [];
        const beats = Array.from({ length: TAPS + 1 }, (_, i) => r.metronome.timeOfBeat(COUNT_IN + i));
        const got = source ? calibrate(times, beats, r.metronome.beatSec) : null;
        setResult(got ? { source, ...got } : { error: `Only ${r.taps.length} taps near the clicks: at least 6 are needed. Try again.` });
    };

    const start = async () => {
        if (run.current) return;
        const ctx = await ensureAudio();
        if (!ctx || run.current) return;
        const metronome = createMetronome(ctx, { bpm: BPM, beatsPerBar: 4 });
        const r = { metronome, taps: [], raf: 0 };
        r.unsubscribe = stream.subscribe((e) => {
            if (e.type !== 'on') return;
            const time = heardContextTime(ctx, e.time);
            if (metronome.beatAt(time) < COUNT_IN - 0.5) return; // taps during the count-in don't count
            r.taps.push({ time, source: e.source }); setTaps(r.taps.length);
        });
        metronome.start();
        run.current = r;
        setPhase('running'); setResult(null); setTaps(0);
        const frame = () => {
            if (run.current !== r) return;
            const b = metronome.beatAt(heardContextTime(ctx));
            if (b >= COUNT_IN + TAPS + 0.5) { finish(r); return; }
            setBeat(b);
            r.raf = requestAnimationFrame(frame);
        };
        r.raf = requestAnimationFrame(frame);
    };

    const whole = beat === null ? null : Math.floor(beat);
    const flash = beat !== null && beat >= 0 && beat - whole < 0.15;
    const counting = beat !== null && beat < COUNT_IN;
    const set = (source, ms) => onDelays({ ...delays, [source]: ms });

    return (
        <div className="pr-delay">
            <div className="pr-eyebrow">Key delay</div>
            <h2 className="pr-prompt">Tap along to the click</h2>
            <p className="pr-lesson-text">
                A press takes a moment to reach the page: the keyboard, its cable or driver, the browser. People also tend to
                tap a little ahead of a click. Tap any key on every click and the median gap becomes this input's delay;
                the metronome mode then judges your presses with it taken off, so "on the beat" means on the beat for you.
            </p>
            <p className="pr-lesson-text">{BPM} bpm: four clicks to listen, then tap the next {TAPS}. Tap with the input you want to measure; for guitar or bass, connect it in the scale drill first and pluck any note.</p>
            <div className="pr-delay-run">
                <span className={`pr-delay-dot ${flash ? 'on' : ''} ${counting ? 'count' : ''}`} />
                {phase === 'running' ?
                    <span>{counting ? `listen… ${COUNT_IN - whole}` : `tap · ${Math.min(TAPS, Math.max(0, whole - COUNT_IN + 1))} / ${TAPS} · ${taps} taps`}</span> :
                    <button className="primary" onClick={start}>{phase === 'done' ? 'Measure again' : 'Start'}</button>}
                {phase === 'running' && <button className="small" onClick={() => { stop(); setPhase('idle'); setBeat(null); }}>Stop</button>}
            </div>
            {result && (result.error ? <p className="pr-delay-result bad">{result.error}</p> :
                <div className="pr-delay-result">
                    <p>
                        <b>{SOURCES[result.source] ?? result.source}</b>: your taps land <b>{Math.abs(result.ms)} ms {result.ms >= 0 ? 'late' : 'early'}</b>,
                        steady within ±{result.spreadMs} ms ({result.count} taps).
                        {result.spreadMs > 40 && ' That is quite uneven: another try may give a truer number.'}
                    </p>
                    <button className="primary" onClick={() => set(result.source, result.ms)}>Use {result.ms} ms for {SOURCES[result.source] ?? result.source}</button>
                </div>)}
            <table className="pr-delay-table">
                <tbody>
                    {Object.entries(SOURCES).map(([source, label]) => (
                        <tr key={source}>
                            <td>{label}</td>
                            <td>
                                <input type="number" step="5" value={delays[source] ?? 0}
                                    onChange={(e) => set(source, Number(e.target.value) || 0)} /> ms
                            </td>
                            <td>{delays[source] ? <button className="small" onClick={() => set(source, 0)}>Reset</button> : <span className="pr-muted">not set</span>}</td>
                        </tr>))}
                </tbody>
            </table>
            <p className="pr-muted">Positive: presses arrive late, and are moved earlier before judging. Used by "Play: With metronome".</p>
        </div>
    );
}
