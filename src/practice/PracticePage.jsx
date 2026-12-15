// /practice: piano practice from a MIDI keyboard (docs/PIANO_PRACTICE_PLAN.md, phase 0).
// The diatonic chord drill: each chord of a key is asked at its own tier of the cue ladder (lit keys, chord in
// one octave, build from the root, note names, chord symbol, numeral in the key). Three clean answers in a
// row step an item up, two misses in its last four step it down. "Hint" drops one tier for this prompt only,
// and that answer does not count toward the streak. A miss is retried at once: only the first try is scored.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PracticeKeys from './PracticeKeys';
import TimedRun from './TimedRun.jsx';
import DelayCheck, { loadDelays, saveDelays } from './DelayCheck.jsx';
import LessonView from './LessonView.jsx';
import ScaleView from './ScaleView.jsx';
import IntervalDrill from './IntervalDrill.jsx';
import { lessonPages, lessonQueue, introduced, LESSON_BATCH, intervalPages, INTERVALS } from './lessons';
import { DEFAULT_IV, IV_TIERS, IV_MAX, HOWS, intervalItems } from './intervals';
import { DEFAULT_SC, SC_TIERS, SC_MAX, PATTERNS, HANDS, scaleItems } from './scales';
import ScaleDrill from './ScaleDrill.jsx';
import SongView from './songs/SongView.jsx';
import SongRoll from './songs/SongRoll.jsx';
import { SessionPanel, SessionClose } from './SessionPanel.jsx';
import { planSession, recallQueue, learnPool, NEW_PER_SESSION, addToLog, BLOCKS } from './sessionPlan';
import { DRILL_FAMILIES, modeLabel, splitScaleId, TIERS, MAX_TIER, drillItems, makePrompt, describeChord, keyName, keyboardNames, spelledOctave, FIFTHS, shapeId, leftKey, INVERSION_SHORT, inversionOrder, figuredNumeral } from './chords';
import { nextItem, shownTier, readyForTempo, itemView, itemViews, applyAnswer, migrateRecords, recordAnswer, newRecord } from './mastery';
import { createNoteStream } from '../app/session/noteStream';
import { startChordAttempt, chordAttemptStep } from '../app/session/judge';
import { LabMidi, bindLabKeyboard, mapVelocity } from '../labs/input';
import PianoPlayer from '../synths/piano/player';
import { preloadCalibratedPiano } from '../app/engine/calibratedPiano';
import './practice.css';

const STORE = 'calmbgm.practice';
const PIANO = { pianoType: 'measured', pianoDecay: 2.5, pianoBrightness: 0.5, pianoHammer: 0.4, pianoUnison: 0.3, pianoResonance: 0.5, pianoWear: 0, pianoSeed: 11,
    pianoTemperament: 'equal', pianoTonic: 'C', pianoA4: 440, pianoStretch: 0 };
const DEFAULT_DRILL = { tonic: 0, scaleId: 'Major-1', size: 3, order: 'order', startTier: 0, names: true, lessonsFirst: true, inversions: 'any', leftHand: 'none', play: 'wait', timed: { bpm: 60, beatsPerChord: 4, runLength: 16, click: true },
    // what to practise: the chord drill or the interval drill (intervals.js), each with its own settings
    kind: 'chords', iv: { ...DEFAULT_IV, startTier: 0 }, sc: { ...DEFAULT_SC } };
const mergeDrill = (d = {}) => ({ ...DEFAULT_DRILL, ...d, timed: { ...DEFAULT_DRILL.timed, ...d.timed }, iv: { ...DEFAULT_DRILL.iv, ...d.iv }, sc: { ...DEFAULT_DRILL.sc, ...d.sc } });

// taught: what lessons have covered (lessons.js); progress from before lessons existed counts as taught (_legacy)
const loadTaught = (s) => s.lessons ?? (Object.keys(s.records ?? {}).length ? { _legacy: 1 } : {});
const load = () => { try { const s = JSON.parse(localStorage.getItem(STORE) || '{}'); return { drill: mergeDrill(s.drill), records: migrateRecords(s.records ?? {}), log: s.log ?? {}, lessons: loadTaught(s) }; } catch { return { drill: DEFAULT_DRILL, records: {}, log: {}, lessons: {} }; } };
/** Idle this long and the session clock stops until the next key. */
const IDLE_MS = 20000;
const save = (state) => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* private window */ } };

/** What the keyboard shows after a judged answer: played keys right or wrong, and where the missing notes are. */
function answerMarks(prompt, result) {
    const marks = {}, pcs = new Set(prompt.chord.pcs), exact = prompt.target.mode === 'exact';
    for (const m of result.played) marks[m] = (exact ? prompt.target.midis.includes(m) : pcs.has(m % 12)) ? 'right' : 'wrong';
    // a named inversion with the wrong note lowest: that key is the mistake, though its note belongs to the chord
    // with two hands, the left hand's key is the lowest and the right hand's lowest is the one above it
    const keys = [...new Set(result.played)].sort((x, y) => x - y), hands = prompt.target.mode === 'hands';
    const rhKeys = !hands ? keys : keys[1] === keys[0] + 12 && keys[0] % 12 === prompt.target.left ? keys.slice(2) : keys.slice(1);
    if (result.bass != null && rhKeys.length) marks[rhKeys[0]] = 'wrong';
    if (hands && result.lowHand != null && keys.length) marks[keys[0]] = 'wrong';
    // the right hand alone: the left hand's note goes an octave or so below it
    if (hands && result.noLeft && keys.length) marks[leftKey(prompt.target.left, keys[0])] = 'missing';
    if (!result.ok) {
        // the missing notes, shown where they belong: the exact keys, or the chord's home voicing
        // a missing pitch class goes on the key of that name nearest the middle of what was played
        const centre = result.played.length ? Math.round(result.played.reduce((a, b) => a + b, 0) / result.played.length) : 60;
        const nearest = (p) => { const up = centre + (((p - centre) % 12) + 12) % 12; return up - centre > 6 ? up - 12 : up; };
        const show = exact ? result.missing : result.missing.map(nearest);
        for (const m of show) if (!marks[m]) marks[m] = 'missing';
    }
    return marks;
}

export default function PracticePage() {
    const initial = useMemo(load, []);
    const [drill, setDrill] = useState(initial.drill);
    const [records, setRecords] = useState(initial.records);
    const [log, setLog] = useState(initial.log);
    const [taught, setTaught] = useState(initial.lessons);
    const [delays, setDelays] = useState(loadDelays);
    const changeDelays = (d) => { setDelays(d); saveDelays(d); };
    const [view, setView] = useState('drill'); // 'drill' | 'scale' | 'delay'; a lesson, when one runs, takes the card over
    const [lesson, setLesson] = useState(null); // { items, pages, index, played: Set, after: 'drill'|'session' }
    const quiz = useRef([]); // ids just taught, asked first
    const sess = useRef(null); // the running practice session (mutable: the clock ticks it), see sessionPlan.js
    const [, setTick] = useState(0);
    const sessionFns = useRef({});
    const [current, setCurrent] = useState(null); // { item, hints, scored }
    const [attempt, setAttempt] = useState(null);
    const [feedback, setFeedback] = useState(null); // { result, prompt, change, marks }
    const [held, setHeld] = useState([]);
    const [session, setSession] = useState({ asked: 0, clean: 0, ups: 0, downs: 0 });
    const [audio, setAudio] = useState('off');
    const [midi, setMidi] = useState({ inputs: [], status: 'MIDI not connected.' });

    const items = useMemo(() => drillItems(drill), [drill.tonic, drill.scaleId, drill.size, drill.inversions, drill.leftHand]);
    const stream = useMemo(() => createNoteStream(), []);
    const player = useRef(null), midiRef = useRef(null);
    const live = useRef({});
    // each chord's progress, its shape's below SHAPE_TOP and its own in this key above (mastery.js itemView)
    const views = useMemo(() => itemViews(items, records, drill.startTier), [items, records, drill.startTier]);
    // only chords that have had their lesson are drilled
    // with "Lessons first" off, every chord is asked at once; its lesson stays in the Lessons tab
    const ready = useMemo(() => (drill.lessonsFirst ? items.filter((i) => introduced(i, taught, records)) : items), [items, taught, records, drill.lessonsFirst]);
    const waiting = useMemo(() => lessonQueue(items, taught, records), [items, taught, records]);
    live.current = { drill, records, current, attempt, feedback, items, views, ready, lesson, view };

    useEffect(() => save({ drill, records, log, lessons: taught }), [drill, records, log, taught]);

    const prompt = useMemo(() => {
        if (!current) return null;
        return makePrompt(current.item, shownTier(itemView(records, current.item, drill.startTier), current.hints));
    }, [current, records, drill.startTier]);

    // ---- asking ----------------------------------------------------------------------------------------
    const ask = useCallback((item) => {
        setCurrent(item ? { item, hints: 0, scored: false } : null);
        setAttempt(null); setFeedback(null);
    }, []);
    const askNext = useCallback(() => {
        const { items: list, current: cur, drill: d } = live.current;
        if (sess.current) { sessionFns.current.next(cur?.item.id ?? null); return; }
        while (quiz.current.length) {
            const id = quiz.current.shift(), item = list.find((i) => i.id === id);
            if (item) { ask(item); return; }
        }
        ask(nextItem(live.current.ready, live.current.views, cur?.item.id ?? null, d.order));
    }, [ask]);
    // a new drill starts from its first item
    useEffect(() => { ask(nextItem(live.current.ready, live.current.views, null, live.current.drill.order)); }, [items, ask]);
    // the first lesson done in a drill with none before: start asking
    useEffect(() => { if (!live.current.current && !lesson && ready.length && !sess.current) askNext(); }, [ready.length, lesson, askNext]);

    // ---- lessons ---------------------------------------------------------------------------------------
    const startLesson = useCallback((list, after = 'drill', pages = null) => {
        if (!list.length && !pages?.length) return;
        stream.releaseAll();
        setLesson({ items: list, pages: pages ?? lessonPages(list, taught), index: 0, played: new Set(), after });
        setFeedback(null); setAttempt(null);
    }, [taught, stream]);
    // the interval drill's lessons: one interval's two pages each (lessons.js intervalPages)
    const startIntervalLesson = (ns) => startLesson([], 'intervals', ns.flatMap((n) => intervalPages(n, { tonic: drill.tonic === 'all' ? 0 : drill.tonic, scaleId: drill.scaleId })));
    const lessonActive = () => { if (sess.current) sess.current.lastActive = Date.now(); };
    const lessonIndex = (index) => { lessonActive(); setLesson((l) => ({ ...l, index: Math.max(0, Math.min(l.pages.length - 1, index)) })); };
    const lessonPassed = (page) => setTaught((t) => (t[page.id] ? t : { ...t, [page.id]: Date.now() }));
    const lessonPlayed = (index) => { lessonActive(); setLesson((l) => ({ ...l, played: new Set([...l.played, index]) })); };
    const lessonFinish = () => {
        const l = lesson;
        setLesson(null);
        if (l.after === 'session') { ask(l.items[0]); return; }
        setView('drill');
        if (l.after === 'intervals') return; // the interval drill picks the new ones up itself
        quiz.current = l.items.map((i) => i.id);
        const first = quiz.current.shift();
        ask(l.items.find((i) => i.id === first));
    };

    // ---- judging ---------------------------------------------------------------------------------------
    const onNote = useCallback((event) => {
        setHeld(stream.held());
        if (sess.current) sess.current.lastActive = Date.now();
        if (live.current.lesson || live.current.view !== 'drill' || live.current.drill.kind !== 'chords') return; // a lesson listens for itself; the explorer only sounds
        if (live.current.drill.play === 'timed') return; // TimedRun judges against the clock
        const { current: cur, feedback: fb, records: recs, drill: d } = live.current;
        if (!cur) return;
        // after a passed answer, letting go of every key moves on
        if (fb?.result.ok) { if (event.type === 'off' && stream.held().length === 0) askNext(); return; }
        // after a miss, the next key down starts a retry of the same prompt
        let a = live.current.attempt;
        if (!a || a.result) {
            if (event.type !== 'on') return;
            const record = itemView(recs, cur.item, d.startTier);
            a = startChordAttempt(makePrompt(cur.item, shownTier(record, cur.hints)).target);
            setFeedback(null);
        }
        const next = chordAttemptStep(a, event);
        setAttempt(next);
        if (!next.result) return;
        const record = itemView(recs, cur.item, d.startTier);
        const shown = makePrompt(cur.item, shownTier(record, cur.hints));
        let change = null;
        if (!cur.scored) {
            const out = applyAnswer(recs, cur.item, { ok: next.result.ok, clean: next.result.clean, hinted: cur.hints > 0 }, { startTier: d.startTier });
            change = out.change;
            live.current.records = out.records;
            setRecords(out.records);
            setCurrent({ ...cur, scored: true });
            setSession((s) => ({ asked: s.asked + 1, clean: s.clean + (next.result.ok && next.result.clean && !cur.hints ? 1 : 0), ups: s.ups + (change === 'up'), downs: s.downs + (change === 'down') }));
        }
        setFeedback({ result: next.result, prompt: shown, change, marks: answerMarks(shown, next.result) });
        // a chord passed with every key already up (cannot happen in wait mode, but be safe)
        if (next.result.ok && stream.held().length === 0) setTimeout(askNext, 600);
    }, [stream, askNext]);

    useEffect(() => stream.subscribe(onNote), [stream, onNote]);

    // ---- sound and input -------------------------------------------------------------------------------
    const startAudio = useCallback(async () => {
        if (player.current) { await player.current.context.resume(); setAudio('on'); return player.current.context; }
        setAudio('starting');
        try {
            preloadCalibratedPiano('measured');
            const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
            await ctx.resume();
            const p = new PianoPlayer(ctx);
            p.set(PIANO, 0.9, 0.2);
            player.current = p;
            setAudio('on');
            return ctx;
        } catch (e) { setAudio(`error: ${e.message}`); return null; }
    }, []);
    const play = useCallback((key, note, velocity) => { player.current?.down(key, note, velocity); }, []);
    const stop = useCallback((key) => { player.current?.up(key); }, []);

    useEffect(() => {
        const m = new LabMidi({
            // the MIDI message's own time, so a busy page does not shift the timed judge
            on: (key, note, v, time) => { const vel = mapVelocity(v); play(key, note, vel); stream.press(note, vel, 'midi', time || undefined); },
            off: (key, time) => { stop(key); const note = Number(key.split(':').pop()); stream.release(note, 'midi', time || undefined); },
            sustain: (on) => player.current?.sustain(on), control() {},
            panic: () => { player.current?.panic(); stream.releaseAll(); },
            onStatus: (inputs) => setMidi({ inputs, status: inputs.length ? inputs.map((i) => i.name).join(', ') : 'MIDI ready: plug in a keyboard.' }),
        });
        midiRef.current = m;
        m.reconnect().catch(() => {});
        return () => m.dispose();
    }, [stream, play, stop]);
    const connectMidi = async () => { try { await midiRef.current.connect(); } catch (e) { setMidi((s) => ({ ...s, status: e.message })); } };

    // computer keys: A W S E D F ... (labs/input.js), Z / X octave
    const octave = useRef(4);
    useEffect(() => {
        const notes = new Map();
        return bindLabKeyboard(window, {
            on: (key, note, v) => { notes.set(key, note); play(key, note, v); stream.press(note, v, 'keys'); },
            off: (key) => { stop(key); const note = notes.get(key); notes.delete(key); if (note !== undefined) stream.release(note, 'keys'); },
            panic: () => { player.current?.panic(); stream.releaseAll(); },
            octave: () => octave.current, shift: (d) => { octave.current = Math.max(1, Math.min(7, octave.current + d)); },
        });
    }, [stream, play, stop]);

    // the explorer's Play: a scale up, or a chord struck
    const sound = async (notes, arpeggio) => {
        const ctx = await startAudio();
        if (!ctx) return;
        notes.forEach((n, i) => {
            const key = `show:${n}:${i}`, at = arpeggio ? i * 280 : 0;
            setTimeout(() => play(key, n, 0.6), at);
            setTimeout(() => stop(key), at + (arpeggio ? 420 : 1400));
        });
    };
    const [scaleCue, setScaleCue] = useState(null);

    const screenDown = (note, v) => { startAudio(); play(`screen:${note}`, note, v); stream.press(note, v, 'screen'); };
    const screenUp = (note) => { stop(`screen:${note}`); stream.release(note, 'screen'); };

    // ---- timed mode -------------------------------------------------------------------------------------
    const [timedCue, setTimedCue] = useState(null);
    const [timedNext, setTimedNext] = useState(null);
    const onTimedCue = useCallback((prompt, next) => { setTimedCue(prompt); setTimedNext(next); }, []);
    const nextTimedPrompt = useCallback((lastId) => {
        const { items: list, records: recs, drill: d } = live.current;
        const v = itemViews(list, recs, d.startTier);
        const ready = list.filter((i) => readyForTempo(v[i.id]));
        const item = nextItem(ready, v, lastId, d.order);
        if (!item) return null; // every chord has dropped back to lit keys: the run ends
        return { item, prompt: makePrompt(item, shownTier(v[item.id], 0)) };
    }, []);
    const onTimedAnswer = useCallback((item, result) => {
        const out = applyAnswer(live.current.records, item, { ok: result.ok, clean: result.clean }, { startTier: live.current.drill.startTier });
        const next = out.records;
        live.current.records = next; // two chords judged in one frame still chain
        setRecords(next);
        setSession((s) => ({ asked: s.asked + 1, clean: s.clean + (result.clean ? 1 : 0), ups: s.ups + (out.change === 'up'), downs: s.downs + (out.change === 'down') }));
    }, []);

    // ---- interval drill ----------------------------------------------------------------------------------
    const [ivCue, setIvCue] = useState({});
    // intervals and scales keep a plain record per item, on their own ladders
    const answerOn = (key, maxTier) => (item, answer) => {
        const recs = live.current.records, start = Math.min(live.current.drill[key].startTier ?? 0, maxTier);
        const out = recordAnswer(recs[item.id] ?? newRecord(start), answer, { maxTier });
        const next = { ...recs, [item.id]: out.record };
        live.current.records = next;
        setRecords(next);
        setSession((st) => ({ asked: st.asked + 1, clean: st.clean + (answer.ok && answer.clean && !answer.hinted ? 1 : 0), ups: st.ups + (out.change === 'up'), downs: st.downs + (out.change === 'down') }));
        return out.change;
    };
    const onIvAnswer = useCallback(answerOn('iv', IV_MAX), []); // eslint-disable-line react-hooks/exhaustive-deps
    const onScAnswer = useCallback(answerOn('sc', SC_MAX), []); // eslint-disable-line react-hooks/exhaustive-deps
    const [scCue, setScCue] = useState({});
    const setSc = (patch) => setDrill((d) => ({ ...d, sc: { ...d.sc, ...patch } }));
    const scMode = drill.kind === 'scales', chordMode = drill.kind === 'chords', songMode = drill.kind === 'songs';
    const [songCue, setSongCue] = useState({});
    const [songRoll, setSongRoll] = useState(null);
    // a note of the other hand in song practice, held for its length
    const playNote = useCallback(async (midi, ms, velocity) => {
        const ctx = await startAudio();
        if (!ctx) return;
        const key = `song:${midi}:${Math.random()}`;
        play(key, midi, velocity);
        setTimeout(() => stop(key), Math.max(120, ms * 0.95));
    }, [startAudio, play, stop]);
    const setIv = (patch) => setDrill((d) => ({ ...d, iv: { ...d.iv, ...patch } }));
    const ivMode = drill.kind === 'intervals';
    const ivItems = useMemo(() => intervalItems(drill.iv), [drill.iv]);
    const ivWaiting = ivMode ? [...new Set(ivItems.map((i) => i.n))].filter((n) => !taught[`interval|${n}`] && !ivItems.some((i) => i.n === n && records[i.id])) : [];

    // ---- practice session ------------------------------------------------------------------------------
    const drillLabel = (d) => `${d.tonic === 'all' ? 'All keys' : keyName(d.tonic, d.scaleId).split(' ')[0]} ${modeLabel(d.scaleId).replace(/ \(.*\)/, '')} ${d.size === 4 ? 'sevenths' : 'triads'}${d.inversions === 'named' ? ', inversions' : ''}${d.leftHand && d.leftHand !== 'none' ? `, left hand ${d.leftHand === 'bass' && d.inversions === 'named' ? 'slash bass' : 'root'}` : ''}`;
    const enterBlock = (s, index) => {
        const now = Date.now();
        Object.assign(s, { index, used: 0, lastActive: now, lastTick: now });
        const block = s.blocks[index];
        setD({ play: block.id === 'tempo' ? 'timed' : block.id === 'close' ? s.prevPlay : 'wait' });
        setTimedCue(null);
        if (block.id === 'recall') s.recall = recallQueue(live.current.items, itemViews(live.current.items, live.current.records, live.current.drill.startTier));
        if (block.id === 'recall' || block.id === 'learn') pickNext(s, null);
        if (block.id === 'close') ask(null);
        setTick((t) => t + 1);
    };
    const advance = (s) => enterBlock(s, Math.min(s.index + 1, s.blocks.length - 1));
    const pickNext = (s, lastId) => {
        const { items: list, records, drill: d } = live.current, recs = itemViews(list, records, d.startTier);
        const block = s.blocks[s.index];
        if (block.id === 'recall') {
            const id = s.recall.shift();
            if (!id) { advance(s); return; }
            ask(list.find((i) => i.id === id));
            return;
        }
        const { pool } = learnPool(list, recs, { newCap: s.newCap, introduced: s.introduced });
        const item = nextItem(pool, recs, lastId, 'mixed');
        if (item && !recs[item.id].seen) s.introduced.add(item.id);
        // a chord new to the player gets its lesson first, inside the session
        if (item && live.current.drill.lessonsFirst && !introduced(item, taughtRef.current, records)) { ask(null); startLessonRef.current([item], 'session'); return; }
        ask(item);
    };
    sessionFns.current.advance = advance;
    const taughtRef = useRef(taught); taughtRef.current = taught;
    const startLessonRef = useRef(startLesson); startLessonRef.current = startLesson;
    sessionFns.current.next = (lastId) => {
        const s = sess.current, block = s.blocks[s.index];
        if (block.id === 'close' || block.id === 'tempo') return;
        if (s.used >= block.sec) advance(s); else pickNext(s, lastId);
    };
    const startSession = (minutes) => {
        startAudio();
        const seen = items.filter((i) => views[i.id].seen).length, ready = items.filter((i) => readyForTempo(views[i.id])).length;
        const s = { minutes, blocks: planSession(minutes, { seen, ready }), newCap: NEW_PER_SESSION[minutes], introduced: new Set(), tempo: [], tempoRunning: false,
            prevPlay: drill.play, startedAt: Date.now(), active: 0, drill: drillLabel(drill) };
        sess.current = s;
        setSession({ asked: 0, clean: 0, ups: 0, downs: 0 });
        enterBlock(s, 0);
    };
    const endSession = () => {
        const s = sess.current;
        if (!s) return;
        if (s.blocks[s.index].id === 'close') return;
        if (!live.current.session.asked) { sess.current = null; setD({ play: s.prevPlay }); ask(nextItem(items, views, null, drill.order)); setTick((t) => t + 1); return; }
        enterBlock(s, s.blocks.length - 1);
    };
    const finishSession = (note) => {
        const s = sess.current, st = live.current.session;
        const runs = s.tempo, best = runs.length ? runs.reduce((a, b) => (b.clean / b.count > a.clean / a.count ? b : a)) : null;
        setLog((l) => addToLog(l, { at: s.startedAt, minutes: s.minutes, active: Math.round(s.active / 60), drill: s.drill, asked: st.asked, clean: st.clean,
            fresh: s.introduced.size, ups: st.ups, downs: st.downs, tempo: best ? { runs: runs.length, bpm: best.bpm, clean: best.clean, count: best.count } : null, note: note.trim() || undefined }));
        sess.current = null;
        ask(nextItem(items, views, null, drill.order));
        setTick((t) => t + 1);
    };
    // the clock: runs only while playing (a key in the last IDLE_MS, or a metronome run going)
    useEffect(() => {
        const id = setInterval(() => {
            const s = sess.current;
            if (!s) return;
            const now = Date.now(), block = s.blocks[s.index];
            s.paused = !(s.tempoRunning || now - s.lastActive < IDLE_MS);
            if (block.id !== 'close' && !s.paused) { s.used += (now - s.lastTick) / 1000; s.active += (now - s.lastTick) / 1000; }
            s.lastTick = now;
            if (block.id === 'tempo' && s.used >= block.sec && !s.tempoRunning) sessionFns.current.advance(s);
            setTick((t) => t + 1);
        }, 500);
        return () => clearInterval(id);
    }, []); // once: re-made on every render, a page re-rendering faster than every 500 ms (keys, timed mode) would starve it
    const onTempoRunning = useCallback((on) => { if (sess.current) { sess.current.tempoRunning = on; sess.current.lastActive = Date.now(); } }, []);
    const onTempoRunEnd = useCallback((sum) => { if (sess.current && sum.count) sess.current.tempo.push(sum); }, []);
    live.current.session = session;
    const inSession = sess.current, block = inSession?.blocks[inSession.index];

    // ---- controls ---------------------------------------------------------------------------------------
    const hint = () => { if (!current || !prompt || prompt.tier === 0 || block?.id === 'recall') return; setCurrent({ ...current, hints: current.hints + 1 }); setAttempt(null); setFeedback(null); };
    const setD = (patch) => setDrill((d) => ({ ...d, ...patch }));
    const { family, mode } = splitScaleId(drill.scaleId);
    const resetProgress = () => {
        if (scMode) {
            if (!window.confirm('Forget the progress of the scale patterns picked here?')) return;
            const drop = new Set(scaleItems(drill.sc, { tonics: drill.tonic === 'all' ? FIFTHS : [drill.tonic], scaleId: drill.scaleId }).map((i) => i.id));
            setRecords((r) => Object.fromEntries(Object.entries(r).filter(([id]) => !drop.has(id))));
            return;
        }
        if (ivMode) {
            if (!window.confirm('Forget the progress of the intervals picked here?')) return;
            const drop = new Set(ivItems.map((i) => i.id));
            setRecords((r) => Object.fromEntries(Object.entries(r).filter(([id]) => !drop.has(id))));
            return;
        }
        if (!window.confirm('Forget the progress of every chord in this drill? Their hand shapes are shared with other keys and modes, and are forgotten there too.')) return;
        const drop = new Set(items.flatMap((i) => [i.id, shapeId(i)]));
        setRecords((r) => Object.fromEntries(Object.entries(r).filter(([id]) => !drop.has(id))));
    };

    const record = current ? views[current.item.id] : null;
    const showing = feedback?.prompt ?? prompt;
    // after a pass the keys show only the marks; after a miss the cue stays, so the retry has it
    const timed = chordMode && drill.play === 'timed';
    const page = lesson?.pages[lesson.index];
    const cue = page ? page.cue : view === 'delay' && !inSession ? {} : view === 'scale' && !inSession ? scaleCue ?? {} : ivMode ? ivCue : scMode ? scCue : songMode ? songCue : timed ? timedCue?.cue ?? {} : feedback?.result.ok ? { exact: [], outline: [], dim: [], root: [] } : prompt?.cue ?? {};
    const scaleTonic = current?.item.tonic ?? (drill.tonic === 'all' ? 0 : drill.tonic);
    const result = feedback?.result;
    const chord = showing?.chord;
    // every key's name in the current key and scale: on the keys and in the feedback, so the two always agree
    const namesTonic = (page ? lesson.items.find((i) => i.id === page.id)?.tonic ?? lesson.items[0]?.tonic : null) ?? (timed ? timedCue?.item.tonic : null) ?? (ivMode ? null : scMode ? scCue.tonic : songMode ? songCue.tonic : current?.item.tonic) ?? (drill.tonic === 'all' ? 0 : drill.tonic);
    // one array per key and scale: the interval drill's prompts depend on it, so a new array each render would loop
    const keyNames = useMemo(() => keyboardNames(namesTonic, drill.scaleId), [namesTonic, drill.scaleId]);

    return (
        <div className="practice">
            <header className="pr-head">
                <div className="pr-title"><h1>Practice</h1><span>{ivMode ? 'Intervals, the building blocks of chords' : scMode ? 'Scales and patterns' : songMode ? 'Songs' : 'Diatonic chords on the cue ladder'}</span></div>
                <div className="pr-io">
                    <button className={audio === 'on' ? '' : 'primary'} onClick={startAudio}>{audio === 'on' ? 'Sound on' : audio === 'starting' ? 'Starting…' : 'Start sound'}</button>
                    <button onClick={connectMidi}>Connect MIDI</button>
                    <span className="pr-status">{midi.status}</span>
                </div>
            </header>

            <fieldset className="pr-drill" disabled={!!inSession} title={inSession ? 'The drill is fixed while a session runs' : undefined}>
                <label title="Chords of a key, the intervals they are built from, or the key's scale in patterns">Practise
                    <select value={drill.kind} onChange={(e) => { setD({ kind: e.target.value }); setLesson(null); setView('drill'); }}>
                        <option value="chords">Chords</option><option value="intervals">Intervals</option><option value="scales">Scales</option><option value="songs">Songs</option>
                    </select>
                </label>
                {!songMode && <>
                <label>Key
                    <select value={drill.tonic} onChange={(e) => setD({ tonic: e.target.value === 'all' ? 'all' : +e.target.value })}>
                        {FIFTHS.map((pc) => <option key={pc} value={pc}>{keyName(pc, drill.scaleId).split(' ')[0]}</option>)}
                        <option value="all">All keys (circle of fifths)</option>
                    </select>
                </label>
                <label title="The scale family: its seven modes share the same notes from different starting points">Scale family
                    <select value={family} onChange={(e) => setD({ scaleId: `${e.target.value}-${mode}` })}>
                        {DRILL_FAMILIES.map((f) => <option key={f.family} value={f.family}>{f.family}</option>)}
                    </select>
                </label>
                <label>Mode
                    <select value={drill.scaleId} onChange={(e) => setD({ scaleId: e.target.value })}>
                        {DRILL_FAMILIES.find((f) => f.family === family).modes.map((m, i) => <option key={m.id} value={m.id}>{i + 1} · {modeLabel(m.id)}</option>)}
                    </select>
                </label>
                {scMode ? <>
                    <div className="pr-ivpick">Patterns
                        <span className="pr-chips">
                            {Object.entries(PATTERNS).map(([id, p]) => {
                                const on = drill.sc.patterns.includes(id);
                                return <button key={id} className={`pr-chip${on ? ' on' : ''}`} title={p.text}
                                    onClick={() => setSc({ patterns: on ? drill.sc.patterns.filter((x) => x !== id) : [...drill.sc.patterns, id] })}>{p.label}</button>;
                            })}
                        </span>
                    </div>
                    <label title="Contrary motion is kept to one octave so both hands stay on the keyboard">Range
                        <select value={drill.sc.hands === 'contrary' ? 1 : drill.sc.octaves} disabled={drill.sc.hands === 'contrary'} onChange={(e) => setSc({ octaves: +e.target.value })}>
                            <option value={1}>1 octave</option><option value={2}>2 octaves</option>
                        </select>
                    </label>
                    <label className="pr-check" title="Fingers worked out for each key, pattern and hand: written in the card and shown on the keys">
                        <input type="checkbox" checked={drill.sc.fingers !== false} onChange={(e) => setSc({ fingers: e.target.checked })} />
                        Fingering
                    </label>
                    <label className="pr-check" title="Off: a wrong key is marked and counted, and the run waits for the right one. On: a wrong key ends the run and you start from the top">
                        <input type="checkbox" checked={!!drill.sc.strict} onChange={(e) => setSc({ strict: e.target.checked })} />
                        Start over after a wrong key
                    </label>
                    <label>Hands
                        <select value={drill.sc.hands} onChange={(e) => setSc({ hands: e.target.value })}>
                            {Object.entries(HANDS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                        </select>
                    </label>
                </> : ivMode ? <>
                    {/* a div, not a label: a label would pass a click on its text to the first chip */}
                    <div className="pr-ivpick">Intervals
                        <span className="pr-chips">
                            {Object.entries(INTERVALS).map(([n, iv]) => {
                                const on = drill.iv.intervals.includes(+n);
                                return <button type="button" key={n} className={on ? 'on' : ''} title={`${iv.name}, ${n} half step${n > 1 ? 's' : ''}`}
                                    onClick={() => setIv({ intervals: on ? drill.iv.intervals.filter((x) => x !== +n) : [...drill.iv.intervals, +n] })}>{iv.label}</button>;
                            })}
                        </span>
                    </div>
                    <label>Direction
                        <select value={drill.iv.dir} onChange={(e) => setIv({ dir: e.target.value })}>
                            <option value="up">Up</option><option value="down">Down</option><option value="both">Up and down</option>
                        </select>
                    </label>
                    <label title={Object.values(HOWS).map((h) => `${h.label}: ${h.text}`).join(' ')}>How
                        <select value={drill.iv.how} onChange={(e) => setIv({ how: e.target.value })}>
                            {Object.entries(HOWS).map(([id, h]) => <option key={id} value={id}>{h.label}</option>)}
                        </select>
                    </label>
                    <label title="The key's notes: every start note belongs to the key and mode above (the other note may not). All twelve: any key">Start notes
                        <select value={drill.tonic === 'all' ? 'all' : drill.iv.from} disabled={drill.tonic === 'all'} onChange={(e) => setIv({ from: e.target.value })}>
                            <option value="key">The key's notes</option><option value="all">All twelve</option>
                        </select>
                    </label>
                </> : <>
                <label title="Any: every voicing and inversion counts. Named: each chord is asked in root position and each inversion, in close position with the named note lowest">Inversions
                    <select value={drill.inversions} onChange={(e) => setD({ inversions: e.target.value })}>
                        <option value="any">Any voicing</option><option value="named">Named inversions</option>
                    </select>
                </label>
                <label title="None: one hand, any keys. Root: the left hand plays the chord's root as the lowest note and the right hand plays the chord above it. Slash bass (with named inversions): the left hand plays the inversion's lowest note, so C/E has E in the left hand">Left hand
                    <select value={drill.leftHand === 'bass' && drill.inversions !== 'named' ? 'root' : drill.leftHand} onChange={(e) => setD({ leftHand: e.target.value })}>
                        <option value="none">None</option><option value="root">Root below</option>
                        {drill.inversions === 'named' && <option value="bass">Slash bass below</option>}
                    </select>
                </label>
                <label>Chords
                    <select value={drill.size} onChange={(e) => setD({ size: +e.target.value })}>
                        <option value={3}>Triads</option><option value={4}>Sevenths</option>
                    </select>
                </label>
                </>}
                <label>Order
                    <select value={drill.order} onChange={(e) => setD({ order: e.target.value })}>
                        <option value="order">In order</option><option value="mixed">Mixed</option>
                    </select>
                </label>
                {chordMode && <label title="Wait: each chord waits for you. With metronome: chords come on the beat and are judged on timing too">Play
                    <select value={drill.play} onChange={(e) => { setD({ play: e.target.value }); setTimedCue(null); }}>
                        <option value="wait">Wait for me</option><option value="timed">With metronome</option>
                    </select>
                </label>}
                {scMode ? <label title="The tier a pattern starts at the first time it is asked">New patterns start at
                    <select value={drill.sc.startTier ?? 0} onChange={(e) => setSc({ startTier: +e.target.value })}>
                        {SC_TIERS.map((t, i) => <option key={t.id} value={i}>{t.label}</option>)}
                    </select>
                </label> : ivMode ? <label title="The tier an interval starts at the first time it is asked">New intervals start at
                    <select value={drill.iv.startTier ?? 0} onChange={(e) => setIv({ startTier: +e.target.value })}>
                        {IV_TIERS.map((t, i) => <option key={t.id} value={i}>{t.label}</option>)}
                    </select>
                </label> : <label title="The tier a chord starts at the first time it is asked">New chords start at
                    <select value={drill.startTier} onChange={(e) => setD({ startTier: +e.target.value })}>
                        {TIERS.map((t, i) => <option key={t.id} value={i}>{t.label}</option>)}
                    </select>
                </label>}
                </>}
                <label className="pr-check" title="Every key named as the current key and scale spell it (D♯ or E♭, F𝄪 ...)">
                    <input type="checkbox" checked={drill.names} onChange={(e) => setD({ names: e.target.checked })} />
                    Note names on the keys
                </label>
                {!songMode && <label className="pr-check" title="On: a chord or interval is asked only after its lesson. Off: everything is asked straight away, and the lessons stay in the Lessons tab">
                    <input type="checkbox" checked={drill.lessonsFirst} onChange={(e) => setD({ lessonsFirst: e.target.checked })} />
                    Lessons first
                </label>}
            </fieldset>

            <nav className="pr-tabs">
                <button className={view === 'drill' && !lesson ? 'now' : ''} onClick={() => { setLesson(null); setView('drill'); }}>Drill</button>
                {(() => {
                    const n = scMode || songMode ? 0 : ivMode ? ivWaiting.length : waiting.length, what = ivMode ? 'interval' : 'chord';
                    return <button className={lesson ? 'now' : ''} disabled={!n || !!inSession} onClick={() => (ivMode ? startIntervalLesson(ivWaiting.slice(0, LESSON_BATCH)) : startLesson(waiting.slice(0, LESSON_BATCH)))}
                        title={n ? `${n} ${what}${n > 1 ? 's' : ''} of this drill not introduced yet` : `Every ${what} of this drill has had its lesson`}>
                        Lessons {n > 0 && <b className="pr-count">{n}</b>}
                    </button>;
                })()}
                <button className={view === 'scale' && !lesson ? 'now' : ''} disabled={!!inSession} onClick={() => { setLesson(null); setView('scale'); }}>Explore the scale</button>
                <button className={view === 'delay' && !lesson ? 'now' : ''} disabled={!!inSession} onClick={() => { setLesson(null); setView('delay'); }}>Key delay</button>
            </nav>

            <main className="pr-main">
                {lesson ? <LessonView lesson={lesson} stream={stream} onIndex={lessonIndex} onPassed={lessonPassed} onPlayed={lessonPlayed} onFinish={lessonFinish}
                    onLeave={() => { const after = lesson.after; setLesson(null); if (after === 'session') sessionFns.current.next(null); }} /> :
                view === 'delay' && !inSession ? <div className="pr-card"><DelayCheck ensureAudio={startAudio} stream={stream} delays={delays} onDelays={changeDelays} /></div> :
                view === 'scale' && !inSession ? <ScaleView tonic={scaleTonic} scaleId={drill.scaleId} size={drill.size} onCue={setScaleCue} onSound={sound} /> :
                songMode && !inSession ? <SongView stream={stream} onCue={setSongCue} onRoll={setSongRoll} playNote={playNote} ensureAudio={startAudio} delays={delays} /> :
                scMode && !inSession ? <ScaleDrill settings={drill.sc} tonic={drill.tonic} scaleId={drill.scaleId} order={drill.order} records={records} onAnswer={onScAnswer} stream={stream} onCue={setScCue} /> :
                ivMode && !inSession ? <IntervalDrill settings={drill.iv} tonic={drill.tonic} scaleId={drill.scaleId} order={drill.order} startTier={drill.iv.startTier ?? 0}
                    records={records} taught={taught} lessonsFirst={drill.lessonsFirst} onAnswer={onIvAnswer} onLesson={startIntervalLesson} stream={stream} names={keyNames} onCue={setIvCue} /> :
                block?.id === 'close' ? <SessionClose session={inSession} stats={session} last={log.sessions?.[0]} onDone={finishSession} /> :
                timed ? <TimedRun settings={drill.timed} onSettings={(patch) => setD({ timed: { ...drill.timed, ...patch } })} ensureAudio={startAudio} stream={stream} delays={delays}
                    nextPrompt={nextTimedPrompt} onAnswer={onTimedAnswer} onCue={onTimedCue}
                    ready={items.filter((i) => readyForTempo(views[i.id])).length} total={items.length} onLearn={() => (inSession ? advance(inSession) : setD({ play: 'wait' }))} onRunning={onTempoRunning} onRunEnd={onTempoRunEnd} /> :
                <div className={`pr-card${result ? (result.ok ? ' ok' : ' miss') : ''}`}>
                    {!showing && !ready.length && waiting.length > 0 && <div className="pr-empty">
                        <div className="pr-prompt long">New chords start with a lesson</div>
                        <p className="pr-lesson-text">Each chord is introduced first: what it is, how it is fingered, where it sits in the key, and playing it once. Then the drill asks for it, with the keys lit at first.</p>
                        <div className="pr-actions"><button className="primary" onClick={() => startLesson(waiting.slice(0, LESSON_BATCH))}>Start: {waiting.slice(0, LESSON_BATCH).map((i) => describeChord(i).symbol).join(', ')}</button></div>
                    </div>}
                    {showing && <>
                        {block && <div className="pr-block"><b>{BLOCKS[block.id].label}</b> {BLOCKS[block.id].text}</div>}
                        <div className="pr-tier">
                            <span>{TIERS[showing.tier].label}{showing.cue.inversion ? ` · ${showing.cue.inversion}` : ''}</span>
                            {current?.hints > 0 && <em>hint · this answer does not count toward the streak</em>}
                        </div>
                        <div className={`pr-prompt${showing.cue.title.length > 22 ? ' long' : ''}`}>{showing.cue.title}</div>
                        {showing.cue.text && <div className="pr-sub">{showing.cue.text}</div>}
                        {showing.cue.hands && <div className="pr-sub pr-hands">{showing.cue.hands}</div>}
                        {!result?.ok && <div className="pr-how"><b>{showing.cue.how.label}</b><span>{showing.cue.how.text}</span></div>}
                        {!result && <div className="pr-help">{showing.cue.help}</div>}
                        {result && (
                            <div className="pr-result">
                                <strong>{result.ok ? (result.clean ? 'Right' : 'Right, after a correction') : result.notTogether ? 'The right notes, but not held together' : result.noLeft ? 'Add the left hand' : result.lowHand != null ? 'The wrong note in the left hand' : result.bass != null || result.wide ? 'The right notes, the wrong shape' : 'Not quite'}</strong>
                                <span className="pr-answer">{showing.left != null && <>left {keyNames[showing.left]} · right </>}{showing.item.inv ? `${chord.symbol}/${chord.names[showing.item.inv]}` : chord.symbol} · {inversionOrder(chord.names, showing.item.inv ?? 0).join(' ')} · {showing.item.inv !== undefined ? figuredNumeral(chord.numeral, showing.item.size, showing.item.inv) : chord.numeral} in {chord.key}{showing.cue.inversion ? ` · ${showing.cue.inversion}` : ''}</span>
                                {!result.ok && <span className="pr-detail">
                                    {result.missing.length > 0 && <>missing {result.missing.map((x) => (showing.target.mode === 'exact' ? `${keyNames[x % 12]}${spelledOctave(x, keyNames[x % 12])}` : keyNames[x])).join(', ')}</>}
                                    {result.missing.length > 0 && result.extra.length > 0 && ' · '}
                                    {result.extra.length > 0 && <>extra {result.extra.map((x) => keyNames[x % 12]).join(', ')}</>}
                                    {result.bass != null && <>{result.missing.length + result.extra.length > 0 && ' · '}{keyNames[result.bass]} was lowest, {keyNames[showing.target.bass]} should be</>}
                                    {result.wide && <>{result.missing.length + result.extra.length > 0 || result.bass != null ? ' · ' : ''}keep the notes within an octave, each once</>}
                                    {result.noLeft ? <>the right hand had it: now play {keyNames[showing.target.left]} below it with the left hand</>
                                        : result.lowHand != null && <>{result.missing.length + result.extra.length > 0 || result.bass != null || result.wide ? ' · ' : ''}{keyNames[result.lowHand]} was in the left hand, {keyNames[showing.target.left]} should be</>}
                                    {' · play it again'}
                                </span>}
                                {result.ok && <span className="pr-detail">let go of the keys for the next chord</span>}
                                {feedback.change === 'up' && <span className="pr-change up">Up a tier: next time {TIERS[Math.min(MAX_TIER, record.tier)].label.toLowerCase()}</span>}
                                {feedback.change === 'down' && <span className="pr-change down">Down a tier: next time {TIERS[record.tier].label.toLowerCase()}</span>}
                            </div>
                        )}
                        <div className="pr-actions">
                            <button onClick={hint} disabled={!prompt || prompt.tier === 0 || !!result?.ok || block?.id === 'recall'}>Hint (easier cue)</button>
                            <button onClick={askNext}>Skip</button>
                            {!inSession && waiting.length > 0 && <button className="small pr-more" onClick={() => startLesson(waiting.slice(0, LESSON_BATCH))}>{waiting.length} new chord{waiting.length > 1 ? 's' : ''} waiting: lesson</button>}
                        </div>
                    </>}
                </div>}

                <aside className="pr-side">
                    <SessionPanel session={inSession} log={log} records={records} onStart={chordMode ? startSession : null} onNext={() => advance(inSession)} onEnd={endSession}
                        state={{ drill, records, log, lessons: taught }} onRestore={(data) => { if (data.drill) setDrill(mergeDrill(data.drill)); setRecords(migrateRecords(data.records)); setLog(data.log ?? {}); setTaught(loadTaught(data)); }} />
                    {chordMode && <h2>This drill</h2>}
                    {chordMode && <ProgressGrid items={items} views={views} currentId={current?.item.id} isReady={(i) => !drill.lessonsFirst || introduced(i, taught, records)}
                        onPick={(i) => { if (inSession) return; if (!drill.lessonsFirst || introduced(i, taught, records)) { setLesson(null); setView('drill'); ask(i); } else startLesson([i]); }} />}
                    <p className="pr-session">{inSession ? 'This session' : 'Since the page opened'}: {session.asked} asked · {session.clean} clean{session.ups ? ` · ${session.ups} up` : ''}{session.downs ? ` · ${session.downs} down` : ''}</p>
                    <button className="small" onClick={resetProgress}>Reset this drill</button>
                </aside>
            </main>

            {songMode && songRoll && view === 'drill' && !lesson && !inSession && <SongRoll song={songRoll.song} hands={songRoll.hands} at={songRoll.at} clock={songRoll.clock} />}
            <PracticeKeys names={drill.names ? keyNames : null} chordRoot={cue.chordRoot ?? (timed ? timedCue?.chord.root : chord?.root) ?? 0} tonic={(timed ? timedCue?.item.tonic : ivMode ? null : scMode ? scCue.tonic : songMode ? songCue.tonic : current?.item.tonic) ?? scaleTonic} exact={cue.exact} outline={cue.outline} dim={cue.dim} root={cue.root} left={cue.left ?? []} fingers={cue.fingers ?? {}} held={held} marks={timed || page || view !== 'drill' ? {} : ivMode || scMode || songMode ? cue.marks ?? {} : feedback?.marks ?? {}} next={timed && timedNext && timedNext.tier <= 2 ? [...timedNext.cue.exact, ...timedNext.cue.outline, ...timedNext.cue.root] : []} onDown={screenDown} onUp={screenUp} />
            <p className="pr-foot">Play on a MIDI keyboard, click the keys, or use the computer keys (A W S E D F T G Y H U J K, Z / X for the octave).</p>
        </div>
    );
}


/** Each chord of the drill with its tier on the ladder (one key, or every key in rows). */
function ProgressGrid({ items, views, currentId, isReady, onPick }) {
    const rows = [];
    for (let i = 0; i < items.length; i += 7) rows.push(items.slice(i, i + 7));
    return (
        <div className="pr-grid">
            {rows.map((row) => (
                <div className="pr-row" key={row[0].id}>
                    {rows.length > 1 && <span className="pr-rowkey">{[items[0].tonic !== items[items.length - 1].tonic ? keyName(row[0].tonic, row[0].scaleId).split(' ')[0] : null, row[0].inv !== undefined ? INVERSION_SHORT[row[0].inv] : null].filter(Boolean).join(' ')}</span>}
                    {row.map((item) => {
                        const r = views[item.id], tier = r.tier, c = describeChord(item), locked = !isReady(item);
                        return (
                            <button key={item.id} className={`pr-cell${item.id === currentId ? ' now' : ''}${r.seen ? '' : ' new'}${locked ? ' locked' : ''}`} onClick={() => onPick(item)}
                                title={locked ? `${c.symbol} (${c.numeral}): not introduced yet. Click for its lesson` : `${c.symbol} (${c.numeral}): ${TIERS[tier].label}${r.layer === 'shape' ? ' (the shape, shared with every key it is met in)' : ''}${r.seen ? `, ${r.clean} clean of ${r.seen}` : ', not asked yet'}`}>
                                <span>{c.numeral}</span>
                                <span className="pr-dots">{TIERS.map((t, k) => <i key={t.id} className={k <= tier && (r.seen || r.layer === 'context') ? 'on' : ''} />)}</span>
                            </button>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}
