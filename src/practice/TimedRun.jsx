// Timed mode: the chord drill against a metronome (docs/PIANO_PRACTICE_PLAN.md phase 2).
// After a bar of count-in a chord is due every `beatsPerChord` beats. Each chord is shown a little ahead
// (the keyboard switches to it before its beat, and the next one is always written underneath), and judged
// after its slot closes: right or wrong notes, how far from the beat the first key landed, and how long the
// chord took to complete. The beat is shown in time with what is heard (the click's output time, not the
// context's), and key presses are judged on the same clock.

import React, { useEffect, useRef, useState } from 'react';
import { TIERS } from './chords';
import { Choice, Toggle } from './Choice.jsx';
import { slotBeats, createEventLog, describeTiming, summarize } from './runTiming';
import BandBar from './BandBar.jsx';
import { createBand, DEFAULT_BAND } from './backing';
import { createMetronome, heardContextTime } from '../app/session/metronome';
import { judgeChordSlot } from '../app/session/judge';

const BEATS_PER_BAR = 4;

/**
 * @param {object} props
 * @param {object} props.settings - { bpm, beatsPerChord, runLength (0: endless), click }
 * @param {(patch: object) => void} props.onSettings
 * @param {() => Promise<AudioContext>} props.ensureAudio
 * @param {object} props.stream - noteStream
 * @param {Record<string, number>} [props.delays] - measured key delay per source, ms (DelayCheck): taken off each press before judging
 * @param {(lastId: string|null) => { item: object, prompt: object }} props.nextPrompt - the next item and its prompt at the item's tier
 * @param {(item: object, result: object) => void} props.onAnswer
 * @param {number} props.ready / props.total - chords learned well enough for the metronome (mastery.js readyForTempo), of all in the drill
 * @param {() => void} props.onLearn - back to Wait for me
 * @param {(running: boolean) => void} [props.onRunning]
 * @param {(summary: object) => void} [props.onRunEnd] - the run's summary (runTiming.js summarize, plus finished and bpm)
 * @param {object|null} [props.strum] - chords strummed on a guitar (StrumDrill.jsx) rather than keys: { listen, expect, judge, lag, tiers }
 * @param {(prompt: object|null, next: object|null) => void} props.onCue - the chord the keyboard should show, and the one after it (marked with dots)
 */
export default function TimedRun({ top = null, settings, onSettings, ensureAudio, stream, delays = {}, nextPrompt, onAnswer, onCue, ready, total, onLearn, onRunning, onRunEnd, band = DEFAULT_BAND, onBand, strum = null, notReady = null }) {
    const [running, setRunning] = useState(false);
    const [view, setView] = useState(null); // { beat, current, next, countIn }
    const [results, setResults] = useState([]); // { item, prompt, result, label }
    const [summary, setSummary] = useState(null);
    const run = useRef(null);
    const clickRef = useRef(settings.click);
    clickRef.current = settings.click;
    const bandRef = useRef(band);
    bandRef.current = band;
    const callbacks = useRef({});
    callbacks.current = { nextPrompt, onAnswer, onCue, onRunning, onRunEnd };

    const stop = (finished = false) => {
        const r = run.current;
        if (!r) return;
        r.metronome.stop(); r.band.stop(); r.unsubscribe(); strum?.expect(null); cancelAnimationFrame(r.raf);
        run.current = null;
        setRunning(false); setView(null); callbacks.current.onCue(null, null);
        const sum = { ...summarize(r.all, r.metronome.beatSec), finished, bpm: r.metronome.bpm };
        setSummary(sum);
        callbacks.current.onRunning?.(false);
        callbacks.current.onRunEnd?.(sum);
    };
    useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps

    const starting = useRef(false);
    const start = async () => {
        // the button stays live while the sound starts: a second click must not start a second run
        if (run.current || starting.current) return;
        starting.current = true;
        const ctx = await ensureAudio().finally(() => { starting.current = false; });
        if (!ctx || run.current) return;
        const metronome = createMetronome(ctx, { bpm: settings.bpm, beatsPerBar: BEATS_PER_BAR, onBeat: (n, at) => r.band.beat(n, at), audible: () => clickRef.current });
        const log = createEventLog();
        const shape = { countIn: BEATS_PER_BAR, beatsPerChord: settings.beatsPerChord };
        const r = { metronome, log, shape, slots: [], made: 0, lastId: null, all: [], raf: 0, shown: null, runLength: settings.runLength };
        const addSlot = () => {
            if (r.runLength && r.made >= r.runLength) return;
            const next = callbacks.current.nextPrompt(r.lastId);
            if (!next) return;
            const { item, prompt } = next;
            r.lastId = item.id;
            r.slots.push({ k: r.made, item, prompt, ...slotBeats(r.made, shape) });
            r.made++;
        };
        for (let i = 0; i < (strum ? 5 : 3); i++) addSlot(); // a strum's check comes late, so its slot stays open longer
        // the bass plays the chord that is due
        r.band = createBand(ctx, { beatSec: metronome.beatSec, countIn: BEATS_PER_BAR, settings: () => bandRef.current,
            chordAt: (n) => { const s = r.slots.find((x) => n >= x.due && n < x.due + shape.beatsPerChord); return s ? { pcs: s.prompt.chord.pcs, start: s.due, length: shape.beatsPerChord } : null; } });
        const delay = { ...delays }; // fixed for the run
        const strums = [], lagBeats = strum ? strum.lag / metronome.beatSec : 0;
        if (strum) r.unsubscribe = strum.listen(({ perf, judge }) => strums.push({ time: heardContextTime(ctx, perf) - (delay.guitar || 0) / 1000, judge }));
        else r.unsubscribe = stream.subscribe((e) => log.push({ type: e.type, midi: e.midi, time: heardContextTime(ctx, e.time) - (delay[e.source] || 0) / 1000 }));
        metronome.start();
        run.current = r;
        setResults([]); setSummary(null); setRunning(true); callbacks.current.onRunning?.(true);
        // the keyboard shows a chord this long before its beat: one beat, or half the chord's length if shorter
        const lead = Math.min(1, settings.beatsPerChord / 2);
        const frame = () => {
            if (run.current !== r) return;
            const now = heardContextTime(ctx), beat = metronome.beatAt(now);
            // judge every slot that has closed
            while (r.slots.length && beat >= r.slots[0].end + lagBeats) {
                const s = r.slots.shift(), t = metronome.timeOfBeat;
                const inSlot = strums.filter((x) => x.time >= t(s.start) && x.time < t(s.end)).map((x) => ({ time: x.time, ok: x.judge(s.prompt).ok }));
                const result = strum ? strum.judge(inSlot, { due: t(s.due), beatSec: metronome.beatSec }) : judgeChordSlot(s.prompt.target, log.between(t(s.start), t(s.end)), { due: t(s.due), beatSec: metronome.beatSec, carried: log.heldAt(t(s.start)) });
                r.all.push(result);
                const note = callbacks.current.onAnswer(s.item, result, s.prompt); // more to say about it: how far the hand moved
                setResults((list) => [{ k: s.k, prompt: s.prompt, result, label: `${describeTiming(result, metronome.beatSec)}${typeof note === 'string' && note.includes('moved') ? `, ${note}` : ''}` }, ...list].slice(0, 8));
                log.trim(t(s.start));
                addSlot();
            }
            if (!r.slots.length) { stop(true); return; }
            // the check listens for the chord whose slot this is
            const slot = strum && r.slots.find((s) => beat >= s.start && beat < s.end);
            if (slot && r.expected !== slot) { r.expected = slot; strum.expect(slot.prompt); }
            // the latest chord whose lead-in has begun; the one after it is "next"
            const begun = r.slots.filter((s) => beat >= s.due - lead);
            const current = begun[begun.length - 1] ?? null;
            const upcoming = r.slots.find((s) => beat < s.due - lead) ?? null;
            if (r.shown !== current) { r.shown = current; callbacks.current.onCue(current?.prompt ?? null, upcoming?.prompt ?? null); }
            setView({ beat, current, next: upcoming, countIn: beat < shape.countIn });
            r.raf = requestAnimationFrame(frame);
        };
        r.raf = requestAnimationFrame(frame);
    };

    const beatInBar = view ? Math.floor(view.beat) : -1;
    const phase = view ? view.beat - Math.floor(view.beat) : 1;
    const bpmStep = (d) => onSettings({ bpm: Math.max(30, Math.min(200, settings.bpm + d)) });
    const last = results[0];

    return (
        <div className={`pr-card timed${last && running ? (last.result.clean ? ' ok' : last.result.ok ? '' : ' miss') : ''}`}>
            {!running && top}
            <div className="pr-tier">
                <span>With metronome · {settings.bpm} bpm · a chord every {settings.beatsPerChord} beat{settings.beatsPerChord > 1 ? 's' : ''}</span>
            </div>

            {running && view && <>
                <div className="pr-beats" aria-label={`beat ${(beatInBar % BEATS_PER_BAR) + 1}`}>
                    {Array.from({ length: BEATS_PER_BAR }, (_, i) => (
                        <i key={i} className={`${i === 0 ? 'down' : ''}${beatInBar >= 0 && beatInBar % BEATS_PER_BAR === i ? ' now' : ''}`} style={beatInBar % BEATS_PER_BAR === i ? { opacity: 1 - 0.6 * phase } : undefined} />
                    ))}
                    {view.countIn && <span className="pr-countin">count-in {BEATS_PER_BAR - Math.max(0, beatInBar)}</span>}
                </div>
                {view.current
                    ? <>
                        <div className="pr-tierline">{(strum?.tiers ?? TIERS)[view.current.prompt.tier].label}{view.current.prompt.cue.inversion ? ` · ${view.current.prompt.cue.inversion}` : ''}</div>
                        <div className={`pr-prompt${view.current.prompt.cue.title.length > 22 ? ' long' : ''}`}>{view.current.prompt.cue.title}</div>
                        {view.current.prompt.cue.text && <div className="pr-sub">{view.current.prompt.cue.text}</div>}
                        {view.current.prompt.cue.hands && <div className="pr-sub pr-hands">{view.current.prompt.cue.hands}</div>}
                    </>
                    : <div className="pr-prompt long">Get ready</div>}
                {view.next && <div className="pr-next">next {!strum && view.next.prompt.tier <= 2
                    ? <>marked with <span className="pr-nextdot" /> on the keys</>
                    : <><b>{view.next.prompt.cue.title}</b>{view.next.prompt.cue.text ? ` ${view.next.prompt.cue.text}` : ''}{view.next.prompt.cue.frets ? ` · ${view.next.prompt.cue.frets}` : ''}</>}</div>}
                <div className="pr-how"><b>On the beat</b><span>{strum ? 'Strum the grip on the beat it is due, once, and let it ring.' : "Strike all the chord's notes together on the beat it is due. A note held over from the last chord counts."}</span></div>
            </>}

            {!running && !summary && <>
                <div className="pr-prompt long">Chords on the beat</div>
                <div className="pr-ready">
                    {notReady ?? (!settings.learnedOnly ? <>Every chord of the drill comes round, each shown at its own level: the new ones with their keys lit.</>
                        : ready === 0 ? <>No chord of this drill is learned yet. Learn them first in <button className="small" onClick={onLearn}>Wait for me</button>, or untick "only learned chords".</>
                        : <>{ready} of {total} chords are learned well enough for the metronome{ready < total ? <>; the other {total - ready} stay in <button className="small" onClick={onLearn}>Wait for me</button> until they are past the lit-keys level</> : ''}.</>)}
                    {' '}<Toggle on={!!settings.learnedOnly} onChange={(v) => onSettings({ learnedOnly: v })} title="On: only chords already past the lit-keys level in Wait for me come round. Off: all of them">only learned chords</Toggle>
                </div>
                <div className="pr-help">After a bar of count-in, a chord is due every {settings.beatsPerChord} beat{settings.beatsPerChord > 1 ? 's' : ''}. Each one is judged on its notes{strum ? ' and' : ','} on how close to the beat it lands{strum ? '' : ', and on how tightly its notes are struck together'}. The next chord is always shown underneath.</div>
            </>}

            {!running && summary && <RunSummary summary={summary} />}

            {results.length > 0 && (
                <ol className="pr-results">
                    {results.map((r) => (
                        <li key={r.k} className={r.result.clean && r.result.timing === 'on' ? 'good' : r.result.ok ? 'fair' : 'bad'}>
                            <b>{r.prompt.chord.symbol}</b> {r.label}
                        </li>
                    ))}
                </ol>
            )}

            <div className="pr-actions timed">
                {running ? <button onClick={() => stop(false)}>Stop</button> : <button className="primary" onClick={start} disabled={!ready}>{summary ? 'Again' : 'Start'}</button>}
                <span className="pr-bpm">
                    <button onClick={() => bpmStep(-5)} disabled={running} aria-label="Slower">−</button>
                    <b>{settings.bpm}</b> bpm
                    <button onClick={() => bpmStep(5)} disabled={running} aria-label="Faster">+</button>
                </span>
                <Choice label="Chord every" value={settings.beatsPerChord} disabled={running} options={(strum ? [2, 4, 8] : [1, 2, 4, 8]).map((n) => [n, `${n} beat${n > 1 ? 's' : ''}`])} onChange={(v) => onSettings({ beatsPerChord: v })} />
                <Choice label="Run" value={settings.runLength} disabled={running} options={[[8, '8'], [16, '16'], [32, '32'], [0, 'Until stopped']]} onChange={(v) => onSettings({ runLength: v })} />
                <Toggle on={!!settings.click} onChange={(v) => onSettings({ click: v })}>Click</Toggle>
            </div>
            {onBand && <BandBar band={band} onBand={onBand} />}
        </div>
    );
}

function RunSummary({ summary: s }) {
    if (!s.count) return <div className="pr-prompt long">Stopped before the first chord</div>;
    const pct = (n) => `${Math.round((100 * n) / s.count)}%`;
    return (
        <div className="pr-summary">
            <div className="pr-prompt long">{s.finished ? 'Run done' : 'Stopped'} · {s.clean} of {s.count} clean</div>
            <dl>
                <div><dt>right notes</dt><dd>{s.right} ({pct(s.right)})</dd></div>
                <div><dt>on the beat</dt><dd>{s.onBeat} ({pct(s.onBeat)})</dd></div>
                <div><dt>missed</dt><dd>{s.missed}</dd></div>
                <div><dt>timing</dt><dd>{s.meanOffsetMs === null ? '–' : `${s.tendency}, ${s.meanOffsetMs > 0 ? '+' : ''}${s.meanOffsetMs} ms on average`}</dd></div>
                {s.meanSpreadMs !== null && <div><dt>chord spread</dt><dd>{s.meanSpreadMs === null ? '–' : `${s.meanSpreadMs} ms first to last note`}</dd></div>}
            </dl>
            <p className="pr-help">{s.clean === s.count ? `Every chord clean at ${s.bpm} bpm: try 5 bpm faster.` : s.clean / s.count < 0.6 ? `Fewer than 6 in 10 clean: try 5 bpm slower, or fewer chords.` : 'Again at this tempo until every chord is clean.'}</p>
        </div>
    );
}
