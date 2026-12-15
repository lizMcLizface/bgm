// A song in time (docs/PIANO_PRACTICE_PLAN.md 5b phase b): after a bar of count-in the notes fall at the chosen
// tempo against the metronome, and each press is judged as it lands (timedSong.js). The other hand sounds on
// the beat. A pass ends with the bars to loop; with Repeat on it goes round again, a notch faster after a clean
// pass when "Speed up when clean" is on. Presses and clicks share the clock of what is heard (metronome.js),
// less the measured key delay.

import React, { useEffect, useRef, useState } from 'react';
import { createMetronome, heardContextTime } from '../../app/session/metronome';
import { secondsPerQuarter } from './model';
import { leadIn, metronomeFor, createTimedJudge, summarizeTimed, describeOffset, describeBar, speedUp, WINDOW, CLOSE } from './timedSong';

/**
 * @param {object} props
 * @param {object} props.song
 * @param {object[]} props.steps - the steps of the hand(s) played, over the bars chosen
 * @param {object[]} props.others - the other hand's notes (sounded along), or []
 * @param {object} props.settings - { speed, click, repeat, speedUp, along }
 * @param {(patch: object) => void} props.onSettings
 * @param {() => Promise<AudioContext|null>} props.ensureAudio
 * @param {object} props.stream
 * @param {Record<string, number>} props.delays - ms per source
 * @param {(midi: number, ms: number, velocity: number) => void} props.playNote
 * @param {(cue: object) => void} props.onCue
 * @param {(clock: Function|null) => void} props.onClock - the falling notes' clock while running
 * @param {(start: number|null) => void} props.onAt - the score's cursor
 * @param {(missed: Set<number>) => void} props.onMissed - starts of steps with a missed note, for the score
 * @param {(summary: object) => void} props.onPass
 * @param {(bar: number) => void} props.onLoopBar
 */
export default function TimedSong({ song, steps, others, settings, onSettings, ensureAudio, stream, delays, playNote, onCue, onClock, onAt, onMissed, onPass, onLoopBar, tonic }) {
    const run = useRef(null);
    const [view, setView] = useState(null);
    const [summary, setSummary] = useState(null);
    const props = useRef({});
    props.current = { song, steps, others, settings, onSettings, playNote, onCue, onClock, onAt, onMissed, onPass, delays, tonic };

    const stop = () => {
        const r = run.current;
        if (!r) return;
        run.current = null;
        cancelAnimationFrame(r.raf);
        r.timers.forEach(clearTimeout);
        r.metronome.stop();
        r.unsubscribe();
        props.current.onClock(null);
        setView(null);
    };
    useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps
    // a change of song, hands, bars or tempo ends the run
    useEffect(() => { stop(); setSummary(null); }, [song, steps, settings.speed]); // eslint-disable-line react-hooks/exhaustive-deps

    const start = async (speed = props.current.settings.speed) => {
        if (run.current) return;
        const ctx = await ensureAudio();
        if (!ctx || run.current) return;
        const { song: sg, steps: st, others: oth } = props.current;
        if (!st.length) return;
        const metro = metronomeFor(sg, speed);
        const metronome = createMetronome(ctx, { ...metro, audible: () => props.current.settings.click });
        const spq = secondsPerQuarter(sg, speed), first = st[0].start, lead = leadIn(sg, st);
        const t0 = metronome.start();
        const timeOf = (q) => t0 + (q - first + lead) * spq;
        const posAt = (t) => first - lead + (t - t0) / spq;
        const judge = createTimedJudge(st, timeOf);
        const last = st[st.length - 1], end = timeOf(Math.max(...last.notes.map((n) => n.start + n.dur)));
        const along = props.current.settings.along ? oth.filter((n) => n.start >= first - 1e-6 && n.start <= last.start + 1e-6) : [];
        const delay = { ...props.current.delays };
        const r = { metronome, judge, timers: [], raf: 0, alongAt: 0, shownStep: -1, flash: null, lastHit: null, missed: new Set(), speed };
        r.unsubscribe = stream.subscribe((e) => {
            if (e.type !== 'on' || run.current !== r) return;
            const t = heardContextTime(ctx, e.time) - (delay[e.source] || 0) / 1000;
            if (t < timeOf(first) - WINDOW) return; // during the count-in
            const res = judge.press(e.midi, t);
            if (res.extra) r.flash = { midi: e.midi, until: performance.now() + 300 };
            else r.lastHit = res.offset;
        });
        // each note's outcome for the falling notes: hit or missed, by its start and pitch
        const outcome = new Map();
        const state = (n) => outcome.get(`${n.start}:${n.midi}`) ?? null;
        props.current.onClock(() => ({ pos: posAt(heardContextTime(ctx)), state }));
        run.current = r;
        setSummary(null);
        const frame = () => {
            if (run.current !== r) return;
            const now = heardContextTime(ctx);
            for (const n of judge.close(now)) { outcome.set(`${n.start}:${n.midi}`, 'miss'); r.missed.add(n.start); props.current.onMissed(new Set(r.missed)); }
            for (const n of judge.notes) if (n.hit && !outcome.has(`${n.start}:${n.midi}`)) outcome.set(`${n.start}:${n.midi}`, 'hit');
            // the other hand: sounded a little ahead on the context clock, so it is heard on its beat
            while (r.alongAt < along.length && timeOf(along[r.alongAt].start) < ctx.currentTime + 0.1) {
                const n = along[r.alongAt++];
                r.timers.push(setTimeout(() => props.current.playNote(n.midi, n.dur * spq * 1000, 0.45), Math.max(0, (timeOf(n.start) - ctx.currentTime) * 1000)));
            }
            // the keys lit: the next step not yet over
            const i = st.findIndex((s) => timeOf(s.start) + WINDOW > now);
            const flash = r.flash && r.flash.until > performance.now() ? r.flash.midi : null;
            if (i !== r.shownStep || flash !== r.shownFlash) {
                r.shownStep = i; r.shownFlash = flash;
                const s = st[i], marks = flash != null ? { [flash]: 'wrong' } : {};
                const tn = props.current.tonic;
                props.current.onCue(s ? { start: s.start, exact: s.midis, left: s.notes.filter((n) => n.hand === 'left').map((n) => n.midi), tonic: tn, chordRoot: tn, marks } : { tonic: tn, chordRoot: tn, marks });
                props.current.onAt(s ? s.start : null);
            }
            const pos = posAt(now), countIn = pos < first;
            const done = judge.done && now > end + 0.2;
            setView({
                countIn: countIn ? Math.ceil((first - pos) / (4 / (sg.unit ?? 4)) - 1e-6) : 0, // beats left
                bar: st[Math.max(0, i)]?.bar ?? last.bar, hit: judge.notes.filter((n) => n.hit).length, missed: judge.notes.filter((n) => n.missed).length,
                extra: judge.extras.length, last: r.lastHit,
            });
            if (!done) { r.raf = requestAnimationFrame(frame); return; }
            const sum = { ...summarizeTimed(judge), speed: r.speed };
            setSummary(sum);
            props.current.onPass(sum);
            const { settings: s2 } = props.current;
            stop();
            if (s2.repeat) {
                const clean = sum.clean === sum.bars && sum.missed === 0;
                const next = clean && s2.speedUp ? speedUp(r.speed) : r.speed;
                if (next !== r.speed) props.current.onSettings({ speed: next });
                // a moment to read the result, then round again (at the new tempo once it is set)
                pendingAgain.current = setTimeout(() => { pendingAgain.current = 0; props.current.onMissed(new Set()); start(next); }, 1500);
            }
        };
        r.raf = requestAnimationFrame(frame);
    };
    const pendingAgain = useRef(0);
    useEffect(() => () => clearTimeout(pendingAgain.current), []);
    const halt = () => { clearTimeout(pendingAgain.current); pendingAgain.current = 0; stop(); props.current.onMissed(new Set()); };
    useEffect(() => { clearTimeout(pendingAgain.current); pendingAgain.current = 0; }, [song, steps]);

    const running = !!view;
    const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
    return (
        <div className="pr-song-status">
            {running ? <>
                <button className="small" onClick={halt}>Stop</button>
                {view.countIn > 0 ? <strong className="pr-countin">count-in {view.countIn}</strong> : <span>Bar {view.bar + 1}</span>}
                <span>{view.hit} hit{view.missed ? ` · ${view.missed} missed` : ''}{view.extra ? ` · ${view.extra} extra` : ''}</span>
                {view.last != null && <span className={`pr-offset${Math.abs(view.last) <= CLOSE ? ' ok' : ''}`}>{describeOffset(view.last)}</span>}
            </> : <>
                <button className="primary" onClick={() => { halt(); start(); }}>{summary ? 'Again' : 'Start'}</button>
                {pendingAgain.current && settings.repeat && summary ? <button className="small" onClick={halt}>Stop repeating</button> : null}
                {summary && <>
                    <strong>{summary.clean === summary.bars && !summary.missed ? 'Clean pass' : `${summary.clean} of ${summary.bars} bars clean`}</strong>
                    <span>{pct(summary.hit, summary.notes)}% of notes played, {pct(summary.onTime, summary.hit)}% of them on time{summary.mean != null && Math.abs(summary.mean) > 0.03 ? `, ${summary.mean > 0 ? 'late' : 'early'} by ${Math.round(Math.abs(summary.mean) * 1000)} ms on average` : ''}</span>
                    {summary.trouble.length > 0 && <span>Trouble: {summary.trouble.map((t) => <button key={t.bar} className="small" onClick={() => onLoopBar(t.bar)} title={describeBar(t)}>bar {t.bar} ({describeBar(t)})</button>)}</span>}
                </>}
            </>}
        </div>
    );
}
