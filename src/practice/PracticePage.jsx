// /practice: piano practice from a MIDI keyboard (docs/PIANO_PRACTICE_PLAN.md, phase 0).
// The diatonic chord drill: each chord of a key is asked at its own tier of the cue ladder (lit keys, chord in
// one octave, build from the root, note names, chord symbol, numeral in the key). The level is the player's: the
// Help buttons on each card pick any level; three clean answers in a row offer less help, two misses in the last
// four offer more (mastery.js), never a silent change. A miss is retried at once: only the first try is scored.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PracticeKeys from './PracticeKeys';
import TimedRun from './TimedRun.jsx';
import DelayCheck, { loadDelays, saveDelays } from './DelayCheck.jsx';
import LessonView from './LessonView.jsx';
import ScaleView from './ScaleView.jsx';
import IntervalDrill from './IntervalDrill.jsx';
import { lessonPages, lessonQueue, introduced, LESSON_BATCH, intervalPages, INTERVALS } from './lessons';
import { DEFAULT_IV, IV_MAX, walksOf, ivTiers, intervalItems } from './intervals';
import { DEFAULT_SC, SC_MAX, scaleItems, isFret, tiersFor } from './scales';
import { DEFAULT_FRET, INSTRUMENTS } from './frets';
import { useInstrumentInput } from './useInstrumentInput';
import InputBar, { InputChip } from './InputBar.jsx';
import InputView from './InputView.jsx';
import { SlotContext, SetupGroup } from './Slots.jsx';
import ProgressionBoard from './ProgressionBoard.jsx';
import { addRound, describeMove, handKeys, keyRound, playedChord, progressionRecordId } from './voiceLeading';
import StrumDrill from './StrumDrill.jsx';
import { DEFAULT_GT, NECK, STRUM_MAX, STRUM_TIERS, placeOf, strumItems } from './strums';
import JamView, { DEFAULT_JAM } from './JamView.jsx';
import { DEFAULT_BAND } from './backing';
import Fretboard from '../input/Fretboard.jsx';
import ScaleDrill from './ScaleDrill.jsx';
import SongView from './songs/SongView.jsx';
import SongRoll from './songs/SongRoll.jsx';
import ChordStaff from './ChordStaff.jsx';
import ChordBar from './ChordBar.jsx';
import HelpLevels from './HelpLevels.jsx';
import { Choice, Toggle } from './Choice.jsx';
import { SessionPanel, SessionClose } from './SessionPanel.jsx';
import { planSession, recallQueue, sessionItem, NEW_PER_SESSION, SESSION_ITEM, addToLog, BLOCKS } from './sessionPlan';
import { PROGRESSIONS, progressionItem, itemKeys } from './chords';
import { DRILL_FAMILIES, modeLabel, splitScaleId, TIERS, MAX_TIER, drillItems, makePrompt, describeChord, keyName, keyboardNames, spelledOctave, FIFTHS, shapeId, leftKey, INVERSION_SHORT, inversionOrder, figuredNumeral } from './chords';
import { pickItemTier, setTier, dismissOffer, nextItem, shownTier, readyForTempo, itemView, itemViews, applyAnswer, migrateRecords, recordAnswer, newRecord } from './mastery';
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
    kind: 'chords', instrument: 'piano', gt: { ...DEFAULT_GT }, band: { ...DEFAULT_BAND }, jam: { ...DEFAULT_JAM }, iv: { ...DEFAULT_IV, startTier: 0 }, sc: { ...DEFAULT_SC } };
/** What each instrument can practise. A bass plays a chord's notes one at a time: that is "One chord" under Scales. */
const KINDS = { piano: ['chords', 'intervals', 'scales', 'songs'], guitar: ['chords', 'intervals', 'scales'], bass: ['intervals', 'scales'] };
/** One instrument for the whole page (user, 2026-12-30), handed on to each drill's settings. */
const withInstrument = (d, instrument) => ({ ...d, instrument, kind: KINDS[instrument].includes(d.kind) ? d.kind : 'scales',
    gt: { ...d.gt, on: instrument === 'guitar' }, iv: { ...d.iv, instrument }, sc: { ...d.sc, instrument } });
/** Settings from before then had it drill by drill: the one last open decides. */
const instrumentOf = (d) => (INSTRUMENTS[d.instrument] ? d.instrument : d.kind === 'scales' && INSTRUMENTS[d.sc?.instrument] ? d.sc.instrument : (d.kind ?? 'chords') === 'chords' && d.gt?.on ? 'guitar' : 'piano');
const mergeDrill = (d = {}) => withInstrument(mergeSettings(d), instrumentOf(d));
const mergeSettings = (d) => ({ ...DEFAULT_DRILL, ...d, timed: { ...DEFAULT_DRILL.timed, ...d.timed }, gt: { ...DEFAULT_GT, ...d.gt }, band: { ...DEFAULT_BAND, ...d.band }, jam: { ...DEFAULT_JAM, ...d.jam }, iv: { ...DEFAULT_DRILL.iv, ...d.iv }, sc: { ...DEFAULT_DRILL.sc, ...d.sc } });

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
    const [view, setView] = useState('drill'); // 'drill' | 'scale' | 'jam' | 'delay'; a lesson, when one runs, takes the card over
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
    const [upNext, setUpNext] = useState(null); // the chord after this one, shown under it (not in sessions or quizzes)
    const prog = useRef({ pos: 0 }); // how far round the progression the drill has gone
    live.current = { drill, records, current, attempt, feedback, items, views, ready, lesson, view, upNext };

    useEffect(() => save({ drill, records, log, lessons: taught }), [drill, records, log, taught]);

    const prompt = useMemo(() => {
        if (!current) return null;
        return makePrompt(current.item, shownTier(itemView(records, current.item, drill.startTier), current.hints));
    }, [current, records, drill.startTier]);

    // ---- asking ----------------------------------------------------------------------------------------
    const ask = useCallback((item) => {
        const next = item ? { item, hints: 0, scored: false } : null;
        Object.assign(live.current, { current: next, attempt: null, feedback: null });
        setCurrent(next); setAttempt(null); setFeedback(null);
    }, []);
    // ---- voice leading: how far the hand moves between a progression's chords --------------------------------
    const [lead, setLead] = useState(null);
    const leading = useRef(null);
    const keysOf = (d) => keyRound(d.tonic === 'all' ? FIFTHS : [d.tonic], d.keyOrder);
    /** After each chord of a progression: the move is measured, and a round played through goes on its key's record. */
    const followHand = useCallback((item, result, left) => {
        const d = live.current.drill;
        if (d.order !== 'progression' || d.inversions === 'named' || sess.current) { leading.current = null; setLead(null); return null; }
        const id = d.progression ?? 'I-IV-V-I', next = playedChord(leading.current, { item, id, ok: result.ok, clean: result.clean, keys: result.ok ? handKeys(result.sounding ?? result.played, left) : [] });
        leading.current = next;
        setLead(next);
        if (next?.round) {
            const key = progressionRecordId({ ...d, progression: id, tonic: item.tonic }), recs = { ...live.current.records, [key]: addRound(live.current.records[key], next.round) };
            live.current.records = recs;
            setRecords(recs);
        }
        return next;
    }, []);
    // the chord after `last`: round the progression, or by the order setting
    const pick = useCallback((last) => {
        const { drill: d, items: list, ready: r, views: v } = live.current;
        if (d.order === 'progression') return progressionItem(list, d.progression, prog.current.pos++, last ? itemKeys(last).right : null, keysOf(d));
        return nextItem(r, v, last?.id ?? null, d.order);
    }, []);
    const askNext = useCallback(() => {
        const { items: list, current: cur } = live.current;
        if (sess.current) { sessionFns.current.next(cur?.item.id ?? null); return; }
        while (quiz.current.length) {
            const id = quiz.current.shift(), item = list.find((i) => i.id === id);
            if (item) { ask(item); return; }
        }
        const item = live.current.upNext ?? pick(cur?.item ?? null);
        ask(item);
        const after = item ? pick(item) : null;
        live.current.upNext = after;
        setUpNext(after);
    }, [ask, pick]);
    // a new drill starts from its first item
    useEffect(() => {
        prog.current.pos = 0; leading.current = null; setLead(null);
        const first = pick(null), after = first ? pick(first) : null;
        ask(first); live.current.upNext = after; setUpNext(after);
    }, [items, drill.order, drill.progression, drill.keyOrder, ask, pick]);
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
        if (l.after === 'session') { if (l.items.length) ask(l.items[0]); return; } // the interval drill comes back and asks for the one just taught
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
        if (live.current.lesson || live.current.view !== 'drill' || live.current.drill.kind !== 'chords' || live.current.drill.gt.on) return; // a lesson listens for itself; the explorer only sounds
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
            live.current.feedback = null;
            setFeedback(null);
        }
        const next = chordAttemptStep(a, event);
        live.current.attempt = next; // at once: a chord's keys can all arrive before the page draws again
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
            live.current.current = { ...cur, scored: true };
            setCurrent(live.current.current);
            setSession((s) => ({ asked: s.asked + 1, clean: s.clean + (next.result.ok && next.result.clean && !cur.hints ? 1 : 0), ups: s.ups + (change === 'up'), downs: s.downs + (change === 'down') }));
        }
        // a retry that came right still counts for the hand's way there, not as clean
        if (next.result.ok) followHand(cur.item, { ...next.result, clean: next.result.clean && !cur.scored }, shown.left);
        live.current.feedback = { result: next.result, prompt: shown, change, marks: answerMarks(shown, next.result) };
        setFeedback(live.current.feedback);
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
            // MIDI is the piano's input; a guitar or bass is heard through the audio input
            on: (key, note, v, time) => { if (live.current.drill.instrument !== 'piano') return; const vel = mapVelocity(v); play(key, note, vel); stream.press(note, vel, 'midi', time || undefined); },
            off: (key, time) => { stop(key); const note = Number(key.split(':').pop()); stream.release(note, 'midi', time || undefined); },
            sustain: (on) => player.current?.sustain(on), control() {},
            panic: () => { player.current?.panic(); stream.releaseAll(); },
            onStatus: (inputs) => setMidi({ inputs, status: inputs.length ? inputs.map((i) => i.name).join(', ') : 'MIDI ready: plug in a keyboard.' }),
        });
        midiRef.current = m;
        // connected before and still allowed: again by itself, on opening the page or coming back to it
        const again = () => { m.reconnect().catch(() => {}); };
        again();
        window.addEventListener('focus', again);
        return () => { window.removeEventListener('focus', again); m.dispose(); };
    }, [stream, play, stop]);
    const connectMidi = async () => { try { await midiRef.current.connect(); } catch (e) { setMidi((s) => ({ ...s, status: e.message })); } };

    // computer keys: A W S E D F ... (labs/input.js), Z / X octave
    const octave = useRef(4);
    useEffect(() => {
        const notes = new Map();
        return bindLabKeyboard(window, {
            times: true, // the key's own time, as for MIDI
            on: (key, note, v, time) => { notes.set(key, note); play(key, note, v); stream.press(note, v, 'keys', time || undefined); },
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

    const screenDown = (note, v) => { const time = performance.now(); startAudio(); play(`screen:${note}`, note, v); stream.press(note, v, 'screen', time); };
    const screenUp = (note) => { stop(`screen:${note}`); stream.release(note, 'screen'); };

    // ---- timed mode -------------------------------------------------------------------------------------
    const [timedCue, setTimedCue] = useState(null);
    const [timedNext, setTimedNext] = useState(null);
    const onTimedCue = useCallback((prompt, next) => { setTimedCue(prompt); setTimedNext(next); }, []);
    const nextTimedPrompt = useCallback((lastId) => {
        const { items: list, records: recs, drill: d } = live.current;
        const v = itemViews(list, recs, d.startTier);
        // only chords learned in Wait for me, when asked for (user, 2026-12-15: not a requirement any more)
        const ready = d.timed.learnedOnly ? list.filter((i) => readyForTempo(v[i.id])) : list;
        const item = d.order === 'progression'
            ? progressionItem(ready, d.progression, prog.current.pos++, prog.current.lastTimed ? itemKeys(prog.current.lastTimed).right : null, keysOf(d))
            : nextItem(ready, v, lastId, d.order);
        prog.current.lastTimed = item;
        if (!item) return null; // every chord has dropped back to lit keys: the run ends
        return { item, prompt: makePrompt(item, shownTier(v[item.id], 0)) };
    }, []);
    const onTimedAnswer = useCallback((item, result, prompt) => {
        const out = applyAnswer(live.current.records, item, { ok: result.ok, clean: result.clean }, { startTier: live.current.drill.startTier });
        const next = out.records;
        live.current.records = next; // two chords judged in one frame still chain
        setRecords(next);
        setSession((s) => ({ asked: s.asked + 1, clean: s.clean + (result.clean ? 1 : 0), ups: s.ups + (out.change === 'up'), downs: s.downs + (out.change === 'down') }));
        const last = followHand(item, result, prompt?.left)?.last;
        return last ? `moved ${last.moved}${last.moved > last.least ? ` (${last.least} would do)` : ''}` : null;
    }, [followHand]);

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
    // a pattern's own tempo, by how many notes go to a beat, kept with its record
    const onScTempo = useCallback((item, key, tempo) => {
        const recs = live.current.records, rec = recs[item.id] ?? newRecord(Math.min(live.current.drill.sc.startTier ?? 0, SC_MAX));
        const next = { ...recs, [item.id]: { ...rec, tempo: { ...rec.tempo, [key]: tempo } } };
        live.current.records = next;
        setRecords(next);
    }, []);
    // the player picks a level for an interval or a pattern (null: the offer waved away)
    const tierOn = (key, maxTier) => (item, tier) => {
        const recs = live.current.records, start = Math.min(live.current.drill[key].startTier ?? 0, maxTier), rec = recs[item.id] ?? newRecord(start);
        const next = { ...recs, [item.id]: tier == null ? dismissOffer(rec) : setTier(rec, tier) };
        if (tier != null && tier !== rec.tier) setSession((st) => ({ ...st, ups: st.ups + (tier > rec.tier), downs: st.downs + (tier < rec.tier) }));
        live.current.records = next;
        setRecords(next);
    };
    const onIvTier = useCallback(tierOn('iv', IV_MAX), []); // eslint-disable-line react-hooks/exhaustive-deps
    const onScTier = useCallback(tierOn('sc', SC_MAX), []); // eslint-disable-line react-hooks/exhaustive-deps
    const [scCue, setScCue] = useState({});
    const neckShow = { ...DEFAULT_FRET, ...drill.sc.fret }, setFretShow = (patch) => setSc({ fret: { ...neckShow, ...patch } });
    const setSc = (patch) => setDrill((d) => ({ ...d, sc: { ...d.sc, ...patch } }));
    const strumMode = drill.kind === 'chords' && drill.gt.on, scMode = drill.kind === 'scales', chordMode = drill.kind === 'chords' && !strumMode, songMode = drill.kind === 'songs';
    // a guitar or bass plugged in, for the scale drill or strummed chords
    const neckOf = drill.instrument === 'piano' ? null : drill.instrument, onNeck = !!neckOf;
    // the interval lessons are taught on the keys, so on the neck the drill asks straight away
    const lessonsFirst = drill.lessonsFirst && !onNeck;
    const input = useInstrumentInput({ instrument: neckOf ?? 'piano', stream });
    // where the drills put their settings, their progress and the last run's report (Slots.jsx)
    const [setupEl, setSetupEl] = useState(null), [progressEl, setProgressEl] = useState(null), [reportEl, setReportEl] = useState(null), [underEl, setUnderEl] = useState(null);
    const slots = useMemo(() => ({ setup: setupEl, progress: progressEl, report: reportEl, under: underEl }), [setupEl, progressEl, reportEl, underEl]);

    const [gtCue, setGtCue] = useState({});
    const setGt = (patch) => setDrill((d) => ({ ...d, gt: { ...d.gt, ...patch } }));
    const onGtAnswer = useCallback(answerOn('gt', STRUM_MAX), []); // eslint-disable-line react-hooks/exhaustive-deps
    const onGtTier = useCallback(tierOn('gt', STRUM_MAX), []); // eslint-disable-line react-hooks/exhaustive-deps
    const neckBar = onNeck ? <InputChip input={input} instrument={neckOf} names={keyboardNames(drill.tonic === 'all' ? 0 : drill.tonic, drill.scaleId)} /> : null;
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
    const ivWaiting = ivMode && !onNeck ? [...new Set(ivItems.map((i) => i.n))].filter((n) => !taught[`interval|${n}`] && !ivItems.some((i) => i.n === n && records[i.id])) : [];

    // ---- practice session ------------------------------------------------------------------------------
    const keyLabelOf = (d) => `${d.tonic === 'all' ? 'All keys' : keyName(d.tonic, d.scaleId).split(' ')[0]} ${modeLabel(d.scaleId).replace(/ \(.*\)/, '')}`;
    const drillLabel = (d) => d.kind === 'chords' ? chordDrillLabel(d) : `${d.tonic === 'all' ? 'All keys' : keyName(d.tonic, d.scaleId).split(' ')[0]} ${modeLabel(d.scaleId).replace(/ \(.*\)/, '')} ${d.kind === 'intervals' ? (d.instrument === 'piano' ? 'intervals' : `intervals on ${d.instrument}`) : isFret(d.sc) ? `${d.sc.instrument} patterns` : 'patterns'}`;
    const chordDrillLabel = (d) => d.gt.on ? `${keyLabelOf(d)} ${d.size === 4 ? 'sevenths' : 'triads'} on guitar` : `${d.tonic === 'all' ? 'All keys' : keyName(d.tonic, d.scaleId).split(' ')[0]} ${modeLabel(d.scaleId).replace(/ \(.*\)/, '')} ${d.size === 4 ? 'sevenths' : 'triads'}${d.inversions === 'named' ? ', inversions' : ''}${d.leftHand && d.leftHand !== 'none' ? `, left hand ${d.leftHand === 'bass' && d.inversions === 'named' ? 'slash bass' : 'root'}` : ''}`;
    // what a session draws from, whatever the drill: its items, a record for each, and which can take the metronome
    const deck = () => {
        const { drill: d, records: recs } = live.current;
        if (d.kind === 'chords' && d.gt.on) {
            const list = strumItems({ ...d, place: placeOf(d.gt) }), v = Object.fromEntries(list.map((i) => [i.id, recs[i.id] ?? newRecord(Math.min(d.gt.startTier ?? 0, STRUM_MAX))]));
            return { items: list, views: v, maxTier: STRUM_MAX, enough: 2, ready: (i) => v[i.id].seen > 0 };
        }
        if (d.kind === 'chords') { const v = itemViews(live.current.items, recs, d.startTier); return { items: live.current.items, views: v, maxTier: MAX_TIER, enough: 2, ready: (i) => readyForTempo(v[i.id]) }; }
        const scales = d.kind === 'scales', maxTier = scales ? SC_MAX : IV_MAX;
        const list = scales ? scaleItems(d.sc, { tonics: d.tonic === 'all' ? FIFTHS : [d.tonic], scaleId: d.scaleId }) : intervalItems(d.iv);
        const v = Object.fromEntries(list.map((i) => [i.id, recs[i.id] ?? newRecord(Math.min((scales ? d.sc : d.iv).startTier ?? 0, maxTier))]));
        return { items: list, views: v, maxTier, enough: 1, ready: (i) => scales && v[i.id].seen > 0 }; // a scale's metronome shows the notes too: played once is enough
    };
    const setPlay = (kind, value) => { if (kind === 'chords') setD({ play: value }); else if (kind === 'scales') setSc({ play: value }); else if (kind === 'strums') setGt({ play: value }); };
    const enterBlock = (s, index) => {
        const now = Date.now();
        Object.assign(s, { index, used: 0, lastActive: now, lastTick: now });
        const block = s.blocks[index];
        setPlay(s.kind, block.id === 'tempo' ? 'timed' : block.id === 'close' ? s.prevPlay : 'wait');
        setTimedCue(null); setLesson(null); s.taught = null;
        if (block.id === 'recall') { const { items: list, views: v } = deck(); s.recall = recallQueue(list, v); }
        // the other drills ask for their items themselves (drillSession)
        if (s.kind === 'chords' && (block.id === 'recall' || block.id === 'learn')) pickNext(s, null);
        if (block.id === 'close') ask(null);
        setTick((t) => t + 1);
    };
    const advance = (s) => enterBlock(s, Math.min(s.index + 1, s.blocks.length - 1));
    const pickNext = (s, lastId) => {
        const item = sessionItem(s, s.blocks[s.index].id, deck(), lastId);
        if (!item) { advance(s); return; }
        // a chord new to the player gets its lesson first, inside the session
        if (live.current.drill.lessonsFirst && !introduced(item, taughtRef.current, live.current.records)) { ask(null); startLessonRef.current([item], 'session'); return; }
        ask(item);
    };
    sessionFns.current.advance = advance;
    // the interval and scale drills ask here for each item; null: the part is over (the next one follows with a new key)
    sessionFns.current.item = (lastId) => {
        const s = sess.current, block = s?.blocks[s.index];
        if (!s || block.id === 'close') return null;
        if (s.taught) { const item = s.taught; s.taught = null; return item; }
        if (s.used >= block.sec) { advance(s); return null; }
        const d = deck(), items = d.items.filter((i) => !s.left.has(i.n));
        const item = sessionItem(s, block.id, { ...d, items: items.length ? items : d.items }, lastId);
        if (!item) { advance(s); return null; }
        const known = s.kind !== 'intervals' || !live.current.drill.lessonsFirst || live.current.drill.instrument !== 'piano' || s.left.has(item.n) || taughtRef.current[`interval|${item.n}`] || d.items.some((i) => i.n === item.n && live.current.records[i.id]);
        if (known) return item;
        s.taught = item;
        const { tonic, scaleId } = live.current.drill;
        startLessonRef.current([], 'session', intervalPages(item.n, { tonic: tonic === 'all' ? 0 : tonic, scaleId }));
        return null;
    };
    // the item after `lastId`, for "Up next": null rather than going on to the next part, which `item` does when it is asked for
    sessionFns.current.peek = (lastId) => {
        const s = sess.current, block = s?.blocks[s.index];
        return !s || block.id === 'close' || s.used >= block.sec || (block.id === 'recall' && !s.recall.length) ? null : sessionItem(s, block.id, deck(), lastId);
    };
    const taughtRef = useRef(taught); taughtRef.current = taught;
    const startLessonRef = useRef(startLesson); startLessonRef.current = startLesson;
    sessionFns.current.next = (lastId) => {
        const s = sess.current, block = s.blocks[s.index];
        if (block.id === 'close' || block.id === 'tempo') return;
        if (s.used >= block.sec) advance(s); else pickNext(s, lastId);
    };
    const startSession = (minutes) => {
        startAudio();
        const d = deck(), seen = d.items.filter((i) => d.views[i.id].seen).length, ready = d.items.filter(d.ready).length;
        // left: intervals whose lesson was left early, not brought up again this session
        const s = { kind: strumMode ? 'strums' : drill.kind, left: new Set(), taught: null, minutes, blocks: planSession(minutes, { seen, ready, enough: d.enough }), newCap: NEW_PER_SESSION[minutes], introduced: new Set(), tempo: [], tempoRunning: false,
            prevPlay: scMode ? drill.sc.play : strumMode ? drill.gt.play : drill.play, startedAt: Date.now(), active: 0, drill: drillLabel(drill) };
        sess.current = s;
        setSession({ asked: 0, clean: 0, ups: 0, downs: 0 });
        enterBlock(s, 0);
    };
    const endSession = () => {
        const s = sess.current;
        if (!s) return;
        if (s.blocks[s.index].id === 'close') return;
        if (!live.current.session.asked) { sess.current = null; setPlay(s.kind, s.prevPlay); setLesson(null); ask(nextItem(items, views, null, drill.order)); setTick((t) => t + 1); return; }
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
    const drilling = !inSession || block.id !== 'close'; // the interval and scale drills run in a session too
    const drillSession = inSession && drilling ? { key: `${inSession.startedAt}|${inSession.index}`, block: block.id, text: BLOCKS[block.id].text(SESSION_ITEM[inSession.kind]),
        next: sessionFns.current.item, peek: sessionFns.current.peek, onRunning: onTempoRunning, onRun: onTempoRunEnd, over: () => sess.current?.used >= block.sec } : null;

    // ---- controls ---------------------------------------------------------------------------------------
    // the player's own level for this chord (null: the offer waved away)
    const countPick = (from, to) => { if (to != null && to !== from) setSession((st) => ({ ...st, ups: st.ups + (to > from), downs: st.downs + (to < from) })); };
    const pickChordTier = (tier) => { if (!current) return; countPick(itemView(live.current.records, current.item, drill.startTier).tier, tier); const next = pickItemTier(live.current.records, current.item, tier, drill.startTier); live.current.records = next; setRecords(next); setAttempt(null); setFeedback(null); };
    // the progression from its first chord in the key picked
    const startAt = (tonic) => {
        const id = drill.progression ?? 'I-IV-V-I';
        prog.current.pos = keysOf(drill).indexOf(tonic) * PROGRESSIONS[id].degrees.length;
        leading.current = null; setLead(null);
        const first = pick(null), after = first ? pick(first) : null;
        ask(first); live.current.upNext = after; setUpNext(after);
    };
    const setD = (patch) => setDrill((d) => ({ ...d, ...patch }));
    const setBand = (patch) => setDrill((d) => ({ ...d, band: { ...d.band, ...patch } }));
    // the chord bar: leaving metronome mode drops its cue
    const setChordDrill = (patch) => { if ('play' in patch) setTimedCue(null); setD(patch); };
    const { family, mode } = splitScaleId(drill.scaleId);
    const resetProgress = () => {
        if (strumMode) {
            if (!window.confirm('Forget the progress of the guitar chords picked here?')) return;
            const drop = new Set(strumItems({ ...drill, place: placeOf(drill.gt) }).map((i) => i.id));
            setRecords((r) => Object.fromEntries(Object.entries(r).filter(([id]) => !drop.has(id))));
            return;
        }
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
    const cue = page ? page.cue : view === 'delay' && !inSession ? {} : (view === 'scale' || view === 'jam') && !inSession ? scaleCue ?? {} : strumMode ? {} : ivMode ? ivCue : scMode ? scCue : songMode ? songCue : timed ? timedCue?.cue ?? {} : feedback?.result.ok ? { exact: [], outline: [], dim: [], root: [] } : prompt?.cue ?? {};
    const scaleTonic = current?.item.tonic ?? (drill.tonic === 'all' ? 0 : drill.tonic);
    const result = feedback?.result;
    const chord = showing?.chord;
    // the chord after this one, at its own level (only outside sessions and lesson quizzes)
    const nextShown = useMemo(() => (upNext && !inSession && !quiz.current.length ? makePrompt(upNext, shownTier(itemView(records, upNext, drill.startTier), 0)) : null), [upNext, inSession, records, drill.startTier]); // eslint-disable-line react-hooks/exhaustive-deps
    // every key's name in the current key and scale: on the keys and in the feedback, so the two always agree
    const namesTonic = (view === 'jam' && !lesson ? scaleCue?.tonic : null) ?? (page ? lesson.items.find((i) => i.id === page.id)?.tonic ?? lesson.items[0]?.tonic : null) ?? (timed ? timedCue?.item.tonic : null) ?? (ivMode ? null : scMode ? scCue.tonic : songMode ? songCue.tonic : current?.item.tonic) ?? (drill.tonic === 'all' ? 0 : drill.tonic);
    // one array per key and scale: the interval drill's prompts depend on it, so a new array each render would loop
    const keyNames = useMemo(() => keyboardNames(namesTonic, drill.scaleId), [namesTonic, drill.scaleId]);

    return (
        <SlotContext.Provider value={slots}><div className="practice">
            <header className="pr-head">
                <div className="pr-title"><a className="pr-home" href={import.meta.env.BASE_URL}>← calmbgm</a><h1>Practice</h1></div>
                <fieldset className="pr-kind instrument" disabled={!!inSession} title={inSession ? 'The instrument is fixed while a session runs' : 'What you play: every drill follows it'}><Choice value={drill.instrument} options={Object.entries(INSTRUMENTS)}
                    onChange={(v) => { stream.releaseAll(); setTimedCue(null); setDrill((d) => withInstrument(d, v)); setLesson(null); if (view === 'delay') setView('drill'); }} /></fieldset>
                <fieldset className="pr-kind" disabled={!!inSession} title={inSession ? 'The drill is fixed while a session runs' : undefined}><Choice value={drill.kind} onChange={(v) => { setD({ kind: v }); setLesson(null); setView('drill'); }}
                    options={[['chords', 'Chords', 'The chords of a key'], ['intervals', 'Intervals', 'The two-note steps chords are built from'], ['scales', 'Scales', 'The key\'s scale in patterns and arpeggios'], ['songs', 'Songs', 'Pieces with notation']].filter(([k]) => KINDS[drill.instrument].includes(k))} /></fieldset>
                <div className="pr-io">
                    <button className={audio === 'on' ? '' : 'primary'} onClick={startAudio}>{audio === 'on' ? 'Sound on' : audio === 'starting' ? 'Starting…' : 'Start sound'}</button>
                    {!onNeck && <>{!midi.inputs.length && <button onClick={connectMidi}>Connect MIDI</button>}
                    <span className="pr-status">{midi.status}</span></>}
                </div>
            </header>

            <nav className="pr-tabs">
                <button className={view === 'drill' && !lesson ? 'now' : ''} onClick={() => { setLesson(null); setView('drill'); }}>Drill</button>
                {(() => {
                    const n = scMode || songMode || onNeck ? 0 : ivMode ? ivWaiting.length : waiting.length, what = ivMode ? 'interval' : 'chord';
                    return <button className={lesson ? 'now' : ''} disabled={!n || !!inSession} onClick={() => (ivMode ? startIntervalLesson(ivWaiting.slice(0, LESSON_BATCH)) : startLesson(waiting.slice(0, LESSON_BATCH)))}
                        title={n ? `${n} ${what}${n > 1 ? 's' : ''} of this drill not introduced yet` : `Every ${what} of this drill has had its lesson`}>
                        Lessons {n > 0 && <b className="pr-count">{n}</b>}
                    </button>;
                })()}
                <button className={view === 'scale' && !lesson ? 'now' : ''} disabled={!!inSession} onClick={() => { setLesson(null); setView('scale'); }}>Explore the scale</button>
                {!songMode && <button className={view === 'jam' && !lesson ? 'now' : ''} disabled={!!inSession} onClick={() => { setLesson(null); setView('jam'); }} title="Drums and bass on a progression in this key, to play over">Play along</button>}
                <button className={view === 'delay' && !lesson ? 'now' : ''} disabled={!!inSession} onClick={() => { setLesson(null); setView('delay'); }}>Key delay</button>
            </nav>

            {inSession && <div className="pr-sessstrip"><SessionPanel session={inSession} log={log} records={records} onNext={() => advance(inSession)} onEnd={endSession} /></div>}

            <main className="pr-main">
                {lesson ? <LessonView lesson={lesson} stream={stream} onIndex={lessonIndex} onPassed={lessonPassed} onPlayed={lessonPlayed} onFinish={lessonFinish}
                    onLeave={() => { const after = lesson.after; setLesson(null); if (after === 'session') { const s = sess.current; if (s.taught) { s.left.add(s.taught.n); s.taught = null; } else sessionFns.current.next(null); } }} /> :
                view === 'delay' && !inSession ? <div className="pr-card"><DelayCheck ensureAudio={startAudio} stream={stream} delays={delays} onDelays={changeDelays} /></div> :
                view === 'jam' && !inSession ? <JamView tonics={keysOf(drill)} scaleId={drill.scaleId} size={drill.size} jam={drill.jam} onJam={(patch) => setDrill((d) => ({ ...d, jam: { ...d.jam, ...patch } }))}
                    band={drill.band} onBand={setBand} instrument={neckOf} ensureAudio={startAudio} onCue={setScaleCue}
                    inputBar={neckBar} /> :
                view === 'scale' && !inSession ? <ScaleView instrument={neckOf} tonic={scaleTonic} scaleId={drill.scaleId} size={drill.size} onCue={setScaleCue} onSound={sound} /> :
                songMode && !inSession ? <SongView stream={stream} onCue={setSongCue} onRoll={setSongRoll} playNote={playNote} ensureAudio={startAudio} delays={delays} /> :
                scMode && drilling ? <ScaleDrill band={drill.band} onBand={setBand} session={drillSession} settings={drill.sc} onSettings={setSc} onTier={onScTier} tonic={drill.tonic} scaleId={drill.scaleId} order={drill.order} records={records} onAnswer={onScAnswer} onTempo={onScTempo} stream={stream} onCue={setScCue} ensureAudio={startAudio} delays={delays}
                    inputBar={neckBar} /> :
                ivMode && drilling ? <IntervalDrill session={drillSession} settings={drill.iv} onSettings={setIv} onTier={onIvTier} tonic={drill.tonic} scaleId={drill.scaleId} order={drill.order} startTier={drill.iv.startTier ?? 0}
                    records={records} taught={taught} lessonsFirst={lessonsFirst} inputBar={neckBar} onAnswer={onIvAnswer} onLesson={startIntervalLesson} stream={stream} names={keyNames} onCue={setIvCue} /> :
                strumMode && drilling ? <StrumDrill drill={drill} session={drillSession} top={<ChordBar drill={drill} onChange={setChordDrill} onGuitar={setGt} />} inputBar={neckBar} input={input} records={records} onAnswer={onGtAnswer} onTier={onGtTier}
                    onTimed={(patch) => setD({ timed: { ...drill.timed, ...patch } })} onWait={() => (inSession ? advance(inSession) : setGt({ play: 'wait' }))} onCue={setGtCue} band={drill.band} onBand={setBand} ensureAudio={startAudio} stream={stream} delays={delays} /> :
                block?.id === 'close' ? <SessionClose session={inSession} stats={session} last={log.sessions?.[0]} onDone={finishSession} /> :
                timed ? <TimedRun band={drill.band} onBand={setBand} settings={drill.timed} onSettings={(patch) => setD({ timed: { ...drill.timed, ...patch } })} ensureAudio={startAudio} stream={stream} delays={delays}
                    nextPrompt={nextTimedPrompt} onAnswer={onTimedAnswer} onCue={onTimedCue} top={!block && <ChordBar drill={drill} onChange={setChordDrill} onGuitar={setGt} disabled={!!inSession} />}
                    ready={drill.timed.learnedOnly ? items.filter((i) => readyForTempo(views[i.id])).length : items.length} total={items.length} onLearn={() => (inSession ? advance(inSession) : setD({ play: 'wait' }))} onRunning={onTempoRunning} onRunEnd={onTempoRunEnd} /> :
                <div className={`pr-card${result ? (result.ok ? ' ok' : ' miss') : ''}`}>
                    {!block && <ChordBar drill={drill} onChange={setChordDrill} onGuitar={setGt} disabled={!!inSession} />}
                    {!showing && !ready.length && waiting.length > 0 && <div className="pr-empty">
                        <div className="pr-prompt long">New chords start with a lesson</div>
                        <p className="pr-lesson-text">Each chord is introduced first: what it is, how it is fingered, where it sits in the key, and playing it once. Then the drill asks for it, with the keys lit at first.</p>
                        <div className="pr-actions"><button className="primary" onClick={() => startLesson(waiting.slice(0, LESSON_BATCH))}>Start: {waiting.slice(0, LESSON_BATCH).map((i) => describeChord(i).symbol).join(', ')}</button></div>
                    </div>}
                    {showing && <>
                        {block && <div className="pr-block"><b>{BLOCKS[block.id].label}</b> {BLOCKS[block.id].text('chord')}</div>}
                        <HelpLevels tiers={TIERS} value={showing.tier} offer={record?.offer} how={showing.cue.inversion ?? ''} disabled={block?.id === 'recall'}
                            onPick={(t) => pickChordTier(t)} onDismiss={() => pickChordTier(null)} />
                        <div className={`pr-prompt${showing.cue.title.length > 22 ? ' long' : ''}`}>{showing.cue.title}</div>
                        {showing.cue.text && <div className="pr-sub">{showing.cue.text}</div>}
                        {showing.cue.hands && <div className="pr-sub pr-hands">{showing.cue.hands}</div>}
                        {drill.sheet !== false && showing.tier <= 3 && <ChordStaff now={itemKeys(showing.item)} next={nextShown && nextShown.tier <= 3 ? itemKeys(nextShown.item) : null} tonic={showing.item.tonic} scaleId={showing.item.scaleId} />}
                        {nextShown && <div className="pr-next-up"><em>Up next</em> {nextShown.tier <= 2 ? `${nextShown.chord.numeral} · ${nextShown.chord.symbol}${nextShown.item.inv ? `/${nextShown.chord.names[nextShown.item.inv]}` : ''}` : nextShown.cue.title}{drill.order === 'progression' ? ` · ${PROGRESSIONS[drill.progression ?? 'I-IV-V-I'].label}` : ''}</div>}
                        <div className="pr-how"><b>{showing.cue.how.label}</b><span>{showing.cue.how.text}</span></div>
                        <div className="pr-bottom"><div className="pr-slot">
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
                                {result.ok && <span className="pr-detail">{lead?.last ? `${describeMove(lead.last, keyNames)} · ` : ''}let go of the keys for the next chord</span>}
                            </div>
                        )}
                        </div>
                        <div className="pr-actions">
                            <button onClick={askNext}>Skip</button>
                            {!inSession && waiting.length > 0 && <button className="small pr-more" onClick={() => startLesson(waiting.slice(0, LESSON_BATCH))}>{waiting.length} new chord{waiting.length > 1 ? 's' : ''} waiting: lesson</button>}
                        </div></div>
                    </>}
                </div>}

            </main>

            {songMode && songRoll && view === 'drill' && !lesson && !inSession && <SongRoll song={songRoll.song} hands={songRoll.hands} at={songRoll.at} clock={songRoll.clock} />}
            {onNeck && (view === 'jam' || view === 'scale') && !inSession && !lesson && scaleCue?.fret ? <div className="pr-neck"><Fretboard compact {...scaleCue.fret} detected={held.length ? held[held.length - 1] : null} /></div>
                : strumMode && view === 'drill' && !lesson && drilling ? <div className="pr-neck"><Fretboard compact neck={NECK} {...gtCue.fret} /></div>
                : scMode && onNeck && view === 'drill' && !lesson && drilling && scCue.fret ? <div className="pr-neck"><Fretboard compact {...scCue.fret} detected={held.length ? held[held.length - 1] : null} wrong={scCue.marks?.[held[held.length - 1]] === 'wrong'} /></div>
                : onNeck && ivMode && view === 'drill' && !lesson && drilling && ivCue.fret ? <div className="pr-neck"><Fretboard compact {...ivCue.fret} detected={held.length ? held[held.length - 1] : null} wrong={ivCue.marks?.[held[held.length - 1]] === 'wrong'} /></div>
                : <PracticeKeys names={drill.names ? keyNames : null} chordRoot={cue.chordRoot ?? (timed ? timedCue?.chord.root : chord?.root) ?? 0} tonic={(timed ? timedCue?.item.tonic : ivMode ? null : scMode ? scCue.tonic : songMode ? songCue.tonic : current?.item.tonic) ?? scaleTonic} exact={cue.exact} outline={cue.outline} dim={cue.dim} root={cue.root} left={cue.left ?? []} fingers={cue.fingers ?? {}} counts={cue.counts ?? {}} held={held} marks={timed || page || view !== 'drill' ? {} : ivMode || scMode || songMode ? cue.marks ?? {} : feedback?.marks ?? {}} next={timed && timedNext && timedNext.tier <= 2 ? [...timedNext.cue.exact, ...timedNext.cue.outline, ...timedNext.cue.root] : []} onDown={screenDown} onUp={screenUp} />}
            {onNeck && input.view && view !== 'delay' && !lesson && <InputView input={input} instrument={neckOf} chords={strumMode && view === 'drill'}
                target={(view === 'jam' || view === 'scale' ? scaleCue?.fret : scMode ? scCue.fret : ivMode ? ivCue.fret : null)?.target?.midi ?? null} grip={strumMode && view === 'drill' ? gtCue.fret?.marks : null} />}
            <div className="pr-under" ref={setUnderEl} />
            <div className="pr-report" ref={setReportEl} />
            <p className="pr-foot">{onNeck ? strumMode ? 'Strum the connected guitar.' : `Play the connected ${neckOf}. The computer keys work here too.` : 'Play on a MIDI keyboard, click the keys, or use the computer keys (A W S E D F T G Y H U J K, Z / X for the octave).'}</p>


            {/* below the playing: what to practise on the left, how it runs and what is shown on the right */}
            <div className={`pr-below${songMode ? ' only-side' : ''}`}>
                {!songMode && <div className="pr-setup">
                    <SetupGroup title="Key and scale" disabled={!!inSession} >
                        <Choice label="Key" value={drill.tonic} onChange={(v) => setD({ tonic: v })}
                            options={[...FIFTHS.map((pc) => [pc, keyName(pc, drill.scaleId).split(' ')[0]]), ['all', 'All keys', 'Round the circle of fifths']]} />
                        <Choice label="Scale" value={family} onChange={(v) => setD({ scaleId: `${v}-${mode}` })} options={DRILL_FAMILIES.map((f) => [f.family, f.family])}
                            title="The scale family: its seven modes share the same notes from different starting points" />
                        <Choice label="Mode" value={drill.scaleId} onChange={(v) => setD({ scaleId: v })}
                            options={DRILL_FAMILIES.find((f) => f.family === family).modes.map((m, k) => [m.id, modeLabel(m.id), `Mode ${k + 1}`])} />
                    </SetupGroup>
                    <div className="pr-setup-slot" ref={setSetupEl} />
                    {onNeck && (view === 'drill' || view === 'jam') && <SetupGroup title={`${neckOf === 'bass' ? 'Bass' : 'Guitar'} input`}><InputBar input={input} /></SetupGroup>}
                    <div className="pr-progress-slot" ref={setProgressEl} />
                </div>}
                <aside className="pr-side groups">
                    {chordMode && drill.order === 'progression' && drill.inversions !== 'named' && !inSession && view === 'drill' && <ProgressionBoard drill={drill} tonics={drill.tonic === 'all' ? FIFTHS : [drill.tonic]} records={records} state={lead} names={keyNames}
                        now={(timed ? timedCue?.item : current?.item)?.tonic ?? null} onOrder={(v) => setD({ keyOrder: v })} onKey={timed ? null : (t) => startAt(t)} />}
                    {!songMode && <fieldset className="pr-group" disabled={!!inSession} title={inSession ? 'The drill is fixed while a session runs' : undefined}>
                        <h3>Practice</h3>
                        {!chordMode && !strumMode && <Choice label="Order" value={drill.order === 'order' ? 'order' : 'mixed'} onChange={(v) => setD({ order: v })}
                            options={[['order', 'In order'], ['mixed', 'Mixed', 'The ones you miss come round more often']]} />}
                        {ivMode && <Choice label="Range" value={drill.iv.range ?? 'home'} onChange={(v) => setIv({ range: v })} options={Object.entries(walksOf(drill)).map(([id, w]) => [id, w.label, w.text])}
                            title="Where the intervals stay: a chain that would go past the edge goes on from the same note an octave back" />}
                        {ivMode && <Toggle on={drill.iv.walk !== false} onChange={(v) => setIv({ walk: v })} title="The next interval starts on the note the last one ended on; past the top or bottom, on that note an octave back">Carry on from the last note</Toggle>}
                        {scMode && !onNeck && drill.sc.play !== 'timed' && <Toggle on={!!drill.sc.strict} onChange={(v) => setSc({ strict: v })} title="Off: a wrong key is marked and counted, and you play on. On: a wrong key ends the run and you start from the top">Start over after a wrong key</Toggle>}
                        {!scMode && !onNeck && <Toggle on={drill.lessonsFirst} onChange={(v) => setD({ lessonsFirst: v })} title="On: a chord or interval is asked only after its lesson. Off: everything is asked straight away">Lessons first</Toggle>}
                        {strumMode ? <Choice wrap label="New chords start at" value={drill.gt.startTier ?? 0} onChange={(v) => setGt({ startTier: v })} options={STRUM_TIERS.map((t, k) => [k, t.label, t.help])} />
                            : scMode ? <Choice wrap label="New patterns start at" value={drill.sc.startTier ?? 0} onChange={(v) => setSc({ startTier: v })} options={tiersFor(drill.sc).map((t, k) => [k, t.label, t.help])} />
                            : ivMode ? <Choice wrap label="New intervals start at" value={drill.iv.startTier ?? 0} onChange={(v) => setIv({ startTier: v })} options={ivTiers(drill).map((t, k) => [k, t.label, t.help])} />
                            : <Choice wrap label="New chords start at" value={drill.startTier} onChange={(v) => setD({ startTier: v })} options={TIERS.map((t, k) => [k, t.label, t.help])} />}
                    </fieldset>}
                    {strumMode && <div className="pr-group">
                        <h3>Show</h3>
                        <Toggle on={drill.gt.sheet !== false} onChange={(v) => setGt({ sheet: v })} title="Every chord of the progression with its grip, as chord boxes and as tab. Above the first help level it stays folded until you ask for it">All the chords, with tab</Toggle>
                    </div>}
                    {!strumMode && !(onNeck && !scMode) && <div className="pr-group">
                        <h3>Show</h3>
                        {!onNeck && <Toggle on={drill.names} onChange={(v) => setD({ names: v })} title="Every key named as the current key and scale spell it (D♯ or E♭, F𝄪 ...)">Note names on the keys</Toggle>}
                        {chordMode && <Toggle on={drill.sheet !== false} onChange={(v) => setD({ sheet: v })} title="The chord asked for, and the next one, on a staff">Staff</Toggle>}
                        {ivMode && !onNeck && <Toggle on={drill.iv.sheet !== false} onChange={(v) => setIv({ sheet: v })} title="This interval and the next on a staff">Staff</Toggle>}
                        {scMode && onNeck && <>
                            <Choice label="On the dots" value={neckShow.dots} onChange={(v) => setFretShow({ dots: v })} options={[['names', 'Note names'], ['intervals', 'Intervals', 'How far each note is from the key note: R the root, m3 a minor third, P5 a fifth']]} />
                            <Toggle on={neckShow.fingers} onChange={(v) => setFretShow({ fingers: v })} title="Which finger to fret each note with, on the neck and under the tab: 1 index, 2 middle, 3 ring, 4 little finger, ○ an open string">Suggested fingers</Toggle>
                            <Toggle on={neckShow.tab} onChange={(v) => setFretShow({ tab: v })} title="The run as frets on strings, the note due now in colour">Tab</Toggle>
                            <Toggle on={neckShow.staff} onChange={(v) => setFretShow({ staff: v })} title="Written an octave above where it sounds, as guitar and bass music is">Staff notation</Toggle>
                        </>}
                        {scMode && !onNeck && <Toggle on={drill.sc.sheet !== false} onChange={(v) => setSc({ sheet: v })} title="The run on a staff, the note due now in colour">Staff</Toggle>}
                        {scMode && !onNeck && <Toggle on={drill.sc.fingers !== false} onChange={(v) => setSc({ fingers: v })} title="Fingers worked out for each key, pattern and hand: in the notes, on the staff and on the keys">Fingering</Toggle>}
                    </div>}
                    {!inSession && <SessionPanel session={null} log={log} records={records} onStart={songMode ? null : startSession} onNext={() => advance(inSession)} onEnd={endSession}
                        state={{ drill, records, log, lessons: taught }} onRestore={(data) => { if (data.drill) setDrill(mergeDrill(data.drill)); setRecords(migrateRecords(data.records)); setLog(data.log ?? {}); setTaught(loadTaught(data)); }} />}
                    {chordMode && <h2>This drill</h2>}
                    {chordMode && <ProgressGrid items={items} views={views} currentId={current?.item.id} isReady={(i) => !drill.lessonsFirst || introduced(i, taught, records)}
                        onPick={(i) => { if (inSession) return; if (!drill.lessonsFirst || introduced(i, taught, records)) { setLesson(null); setView('drill'); ask(i); } else startLesson([i]); }} />}
                    <p className="pr-session">{inSession ? 'This session' : 'Since the page opened'}: {session.asked} asked · {session.clean} clean{session.ups ? ` · ${session.ups} up` : ''}{session.downs ? ` · ${session.downs} down` : ''}</p>
                    <button className="small" onClick={resetProgress}>Reset this drill</button>
                </aside>
            </div>
        </div></SlotContext.Provider>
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
