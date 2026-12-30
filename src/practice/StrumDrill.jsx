// The chord drill on a guitar: a chord of the key, its grip on the neck, and a strum checked string by string
// (strums.js). Waiting for the player, or on the beat with the same run as the piano's (TimedRun.jsx).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FIFTHS, progressionItem, progressionShort, PROGRESSIONS, describeChord, keyName } from './chords';
import { keyRound } from './voiceLeading';
import { nextItem, newRecord, shownTier } from './mastery';
import { STRUM_PASS, STRUM_TIERS, STRUM_MAX, STRUM_LAG, strumItems, makeStrumPrompt, strumNeck, judgeStrum, judgeStrumSlot, isStrum, placeOf, gripBook, chordRow, gripText } from './strums';
import ChordBox from './ChordBox.jsx';
import ChordSheet from './ChordSheet.jsx';
import { Choice } from './Choice.jsx';
import HelpLevels from './HelpLevels.jsx';
import Slot, { SetupGroup } from './Slots.jsx';
import TimedRun from './TimedRun.jsx';
import { SessionBlock } from './SessionPanel.jsx';

/** A miss counts once this many strums in a row did not pass: one stray touch of a string is not an answer. */
const MISS_AFTER = 2;
const NEXT_MS = 1100;
/** How much of the row of chords is practised, from the sheet. */
const PARTS = [['all', 'All of it', 'Every chord in turn'], ['change', 'One change', 'The chosen chord and the one after it, back and forth'], ['chord', 'One chord', 'Only the chosen chord, again and again']];

/**
 * @param {object} props
 * @param {object} props.drill - the page's settings: tonic, scaleId, size, order, progression, gt (strums.js DEFAULT_GT), timed
 * @param {object} props.input - useInstrumentInput
 * @param {React.ReactNode} props.inputBar / props.top - the input's row, and the drill's settings
 * @param {(item, answer) => string|null} props.onAnswer
 * @param {(cue: { fret: object }|{}) => void} props.onCue
 * @param {object|null} props.session - a practice session's part (PracticePage drillSession)
 */
export default function StrumDrill({ drill, onTimed, records, onAnswer, onTier, onCue, input, inputBar, top, session = null, ensureAudio, stream, delays, band, onBand, onWait }) {
    const { tonic, scaleId, size, gt } = drill, place = placeOf(gt), timedMode = gt.play === 'timed';
    const items = useMemo(() => strumItems({ tonic, scaleId, size, place }), [tonic, scaleId, size, place]);
    const progression = drill.order === 'progression' && !session ? drill.progression ?? 'I-IV-V-I' : null, book = useMemo(() => gripBook(items, progression), [items, progression]);
    const views = useMemo(() => Object.fromEntries(items.map((i) => [i.id, records[i.id] ?? newRecord(Math.min(gt.startTier ?? 0, STRUM_MAX))])), [items, records, gt.startTier]);
    const [current, setCurrent] = useState(null); // { item, next: the item after it, misses, scored }
    const [part, setPart] = useState({ kind: 'all', at: 0 }), partPos = useRef(0); // a PARTS id, and the chord of the row it is about
    const [peek, setPeek] = useState(false); // the sheet looked at above the first help level
    const [verdict, setVerdict] = useState(null); // the last strum's judgeStrum, with the prompt it was for
    const pos = useRef(0), upNext = useRef(null), loud = useRef(null), timer = useRef(0), live = useRef({});
    const prompt = useMemo(() => (current ? makeStrumPrompt(current.item, shownTier(views[current.item.id] ?? newRecord(), 0), book.get(current.item.id)) : null), [current?.item, book, views]);
    const nextPromptUp = useMemo(() => (prompt && current.next ? makeStrumPrompt(current.next, shownTier(views[current.next.id] ?? newRecord(), 0), book.get(current.next.id)) : null), [prompt, current?.next, book, views]);
    live.current = { ...live.current, part, book, current, prompt, items, views, drill, session, verdict };

    // the chord after `lastId`: the session's, the progression's, or by the order setting
    const pick = useCallback((lastId, pool = null) => {
        const { items: all, views: v, drill: d, session: s } = live.current, list = pool ?? all;
        if (s && !pool) return s.next(lastId);
        const { part: p, row } = live.current;
        if (!s && p.kind !== 'all' && row.length) {
            const { item, step } = row[(p.at + (p.kind === 'change' ? partPos.current++ % 2 : 0)) % row.length];
            return step == null ? item : { ...item, step };
        }
        if (!list.length) return null;
        if (d.order !== 'progression') return nextItem(list, v, lastId, d.order);
        for (let i = 0; i < 12; i++) { const item = progressionItem(list, d.progression, pos.current++, null, keyRound(d.tonic === 'all' ? FIFTHS : [d.tonic], d.keyOrder)); if (item) return item; } // past chords without a grip
        return nextItem(list, v, lastId, 'order');
    }, []);
    const ask = useCallback((lastId = null, asked = null) => {
        clearTimeout(timer.current);
        // what was shown as next is what comes, and the one after it is picked now, so the hand can get ready for it
        const item = asked ?? upNext.current ?? pick(lastId);
        upNext.current = item ? (asked && upNext.current) || (live.current.session ? live.current.session.peek(item.id) : pick(item.id)) : null;
        setPeek(false);
        setCurrent(item ? { item, next: upNext.current, misses: 0, scored: false } : null);
        setVerdict(null);
    }, [pick]);
    const askNext = useCallback(() => ask(live.current.current?.item.id ?? null), [ask]);
    useEffect(() => { if (timedMode) return; pos.current = 0; partPos.current = 0; upNext.current = null; ask(); }, [items, drill.order, drill.progression, timedMode, session?.key, ask]);
    useEffect(() => () => clearTimeout(timer.current), []);

    // ---- waiting for the player ------------------------------------------------------------------------
    const on = input.status === 'on', notes = prompt?.notes.join();
    useEffect(() => {
        if (!on || timedMode || !prompt) return undefined;
        const engine = input.engine.current;
        engine.setExpectedChord(prompt.notes);
        return () => engine.setExpectedChord(null);
    }, [on, timedMode, notes]); // eslint-disable-line react-hooks/exhaustive-deps
    const pass = useRef(STRUM_PASS);
    pass.current = { ...STRUM_PASS, ...input.strum }; // as set in the input view
    useEffect(() => {
        if (!on || timedMode) return undefined;
        return input.engine.current.on((e) => {
            const { current: cur, prompt: p, verdict: before } = live.current;
            if (e.type !== 'chordCheck' || !cur || !p || before?.ok || input.quiet?.current) return;
            const said = judgeStrum(e, p, pass.current), misses = cur.misses + (said.ok ? 0 : 1);
            if (said.ok) loud.current = e.after ?? loud.current;
            else if (!isStrum(e, loud.current)) return; // the hand muting the last chord, or finding the next one
            const done = said.ok || misses >= MISS_AFTER;
            const change = done && !cur.scored ? onAnswer(cur.item, { ok: said.ok, clean: said.ok && !misses, hinted: false }) : null;
            const next = { ...cur, misses, scored: cur.scored || done }, shown = { ...said, change, prompt: p };
            live.current.current = next; live.current.verdict = shown;
            setCurrent(next); setVerdict(shown);
            if (said.ok) timer.current = setTimeout(askNext, NEXT_MS);
        });
    }, [on, timedMode, input.engine, onAnswer, askNext]);

    // each string lights as it sounds
    const [sound, setSound] = useState(null);
    useEffect(() => {
        if (!on || timedMode) { setSound(null); return undefined; }
        const id = setInterval(() => {
            const s = input.engine.current?.state, next = s?.chord && s.note ? s.chord.presence.map((p) => Math.round(Math.min(1, p / 0.16) * 5) / 5) : null;
            setSound((was) => (was?.join() === next?.join() ? was : next));
        }, 80);
        return () => clearInterval(id);
    }, [on, timedMode, input.engine]);

    // ---- on the beat -----------------------------------------------------------------------------------
    const [runCue, setRunCue] = useState([null, null]);
    const played = (i) => (views[i.id]?.seen ?? 0) > 0;
    const known = items.filter(played), pool = session || drill.timed.learnedOnly ? known : items;
    const nextPrompt = useCallback((lastId) => {
        const { views: v } = live.current, item = pick(lastId, pool);
        if (!item) return null;
        const p = makeStrumPrompt(item, shownTier(v[item.id] ?? newRecord(), 0), live.current.book.get(item.id));
        return { item, prompt: p };
    }, [pick, pool.map((i) => i.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps
    const strum = useMemo(() => ({
        lag: STRUM_LAG, tiers: STRUM_TIERS, judge: judgeStrumSlot,
        expect: (p) => input.engine.current?.setExpectedChord(p?.notes ?? null),
        /** Every strum of a run: its moment on the page's clock, and whether it was the chord asked. */
        listen: (fn) => input.engine.current?.on((e) => { if (e.type === 'chordCheck' && isStrum(e) && !input.quiet?.current) fn({ perf: input.engine.current.clock?.toPerf(e.t) ?? performance.now(), judge: (p) => judgeStrum(e, p, pass.current) }); }) ?? (() => {}),
    }), [input.engine]);

    const showing = timedMode ? null : verdict?.prompt ?? prompt, record = current ? views[current.item.id] : null;
    useEffect(() => {
        if (timedMode) { onCue(runCue[0] ? { fret: strumNeck(runCue[0], { next: runCue[1] }) } : {}); return; }
        if (!showing) { onCue({}); return; }
        const heard = sound || verdict ? showing.grip.map((_, i) => ({ live: sound?.[i] ?? 0, verdict: verdict ? (verdict.strings[i] ? 'yes' : 'no') : null })) : null;
        onCue({ fret: strumNeck(showing, { heard, next: verdict && !verdict.ok ? null : nextPromptUp, show: !!verdict && (verdict.ok || current?.scored) }) });
    }, [timedMode, runCue, showing, nextPromptUp, sound, verdict]); // eslint-disable-line react-hooks/exhaustive-deps

    // ---- every chord at once -----------------------------------------------------------------------------
    const at = timedMode ? runCue[0] : showing, after = timedMode ? runCue[1] : nextPromptUp, sheetTonic = at?.item.tonic ?? items[0]?.tonic, row = chordRow(items, sheetTonic, progression);
    const find = (item) => (item ? row.findIndex((r) => r.item.id === item.id && (r.step == null || item.step == null || r.step === item.step)) : -1);
    live.current.row = row;
    const picked = part.kind === 'all' || session ? null : part.kind === 'chord' ? [part.at % row.length] : [part.at % row.length, (part.at + 1) % row.length];
    /** On from chord i of the row: with all of it, that one alone, or that one and the next. */
    const goTo = (i, kind = part.kind) => {
        live.current.part = { kind, at: i };
        setPart(live.current.part);
        upNext.current = null; partPos.current = 0;
        const { item, step } = row[i];
        if (step != null) pos.current = Math.max(0, keyRound(tonic === 'all' ? FIFTHS : [tonic], drill.keyOrder).indexOf(sheetTonic)) * (PROGRESSIONS[progression] ?? PROGRESSIONS['I-IV-V-I']).degrees.length + step;
        if (!timedMode) ask(null, step == null && kind === 'all' ? item : null);
    };
    const sheetTitle = `${progression ? progressionShort(PROGRESSIONS[progression] ?? PROGRESSIONS['I-IV-V-I']) : 'The chords'} in ${keyName(sheetTonic ?? 0, scaleId)}`;
    const tier = at?.tier ?? 0, folded = tier > 0 && !peek;
    const sheet = !row.length ? null : <Slot name="under"><ChordSheet title={sheetTitle} open={gt.sheet !== false && !folded} names={tier < 3 || peek} now={find(at?.item)} next={find(after?.item)} picked={picked} onPick={session ? null : (i) => goTo(i)}
        controls={!session && <div className="pr-sheetparts"><Choice label="Practise" value={part.kind} options={PARTS} onChange={(v) => goTo(Math.max(0, part.kind === 'all' ? find(at?.item) : part.at), v)} />
            <span>{part.kind === 'all' ? 'Click a chord to go on from there.' : 'Click a chord to choose it.'}</span>
            {folded && gt.sheet !== false && <button onClick={() => setPeek(true)}>Show the grips</button>}</div>}
        chords={row.map(({ item, step }) => { const c = describeChord(item), held = book.get(item.id), low = Math.min(...held.grip.map((g) => g.fret)); return { key: `${item.id}:${step}`, symbol: c.symbol, numeral: c.numeral, where: held.shape ? `${held.shape} shape` : low ? `fret ${low}` : 'open', text: gripText(held.grip), grip: held.grip }; })} /></Slot>;

    if (timedMode) return <>
        {sheet}
        <TimedRun strum={strum} settings={{ ...drill.timed, beatsPerChord: Math.max(2, drill.timed.beatsPerChord) }} onSettings={onTimed} ensureAudio={ensureAudio} stream={stream} delays={delays} nextPrompt={nextPrompt}
            onAnswer={(item, r) => onAnswer(item, { ok: r.ok, clean: r.clean, hinted: false })} onCue={(now, next) => setRunCue([now, next])} band={band} onBand={onBand}
            top={<>{session ? <SessionBlock session={session} /> : top}{inputBar}</>} ready={on ? pool.length : 0} total={items.length} onLearn={onWait}
            notReady={!on ? 'Connect the guitar to start a run.' : null} onRunning={session?.onRunning} onRunEnd={session?.onRun} />
    </>;
    return (
        <>{sheet}<div className={`pr-card strums frets${verdict ? (verdict.ok ? ' ok' : ' miss') : ''}`}>
            {session ? <SessionBlock session={session} /> : top}
            {!showing && inputBar}
            {!showing && !session && <div className="pr-empty"><div className="pr-prompt long">No grips for this key's chords</div><p className="pr-lesson-text">Its chords are ones the guitar shapes here do not cover. Try triads, or another scale.</p></div>}
            {showing && <>
                {nextPromptUp && nextPromptUp.item.id !== showing.item.id && <div className="pr-chordnext"><em>Up next</em><b>{nextPromptUp.cue.title}</b>
                    {nextPromptUp.tier === 0 ? <ChordBox grip={nextPromptUp.grip} label={`${nextPromptUp.cue.title}: ${nextPromptUp.cue.frets}`} /> : <span>{nextPromptUp.cue.text}</span>}</div>}
                <div className="pr-cardhead"><HelpLevels tiers={STRUM_TIERS} value={showing.tier} offer={record?.offer} disabled={session?.block === 'recall'} onPick={(t) => { onTier(current.item, t); setVerdict(null); }} onDismiss={() => onTier(current.item, null)} />{inputBar}</div>
                <div className="pr-prompt">{showing.cue.title}</div>
                <div className="pr-sub">{showing.cue.text}{showing.cue.frets && <> · <b className="pr-frets" title="Frets from the low string up; x is not played">{showing.cue.frets}</b></>}</div>
                <div className="pr-how"><b>Strum</b><span>All the grip's strings together, then let them ring.</span></div>
                <div className="pr-bottom"><div className="pr-slot">
                    {!verdict ? <div className="pr-help">{on ? showing.cue.help : 'Connect the guitar above to have your strums checked.'}</div> : <div className="pr-result">
                        <strong>{verdict.ok ? 'Right' : 'Not quite'}</strong>
                        <span className="pr-answer">{showing.chord.symbol} · {showing.chord.numeral} in {showing.chord.key}</span>
                        <span className="pr-detail">{verdict.text}{verdict.ok ? '' : ' · strum it again'}</span>
                    </div>}
                </div>
                <div className="pr-actions"><button onClick={askNext}>Skip</button></div></div>
                <p className="pr-help">A muted string shows only when no other string of the grip plays the same note.</p>
            </>}
            {items.length > 0 && !session && <Slot name="progress"><SetupGroup title="This drill"><div className="pr-ivgrid">
                {[...new Set(items.map((i) => i.tonic))].map((t) => (
                    <div className="pr-row" key={t}>
                        <span className="pr-rowkey">{keyName(t, scaleId).split(' ')[0]}</span>
                        {items.filter((i) => i.tonic === t).map((item) => {
                            const r = views[item.id], c = describeChord(item);
                            return (
                                <button key={item.id} className={`pr-cell${item.id === current?.item.id ? ' now' : ''}${r.seen ? '' : ' new'}`} title={`${c.symbol} (${c.numeral}): ${STRUM_TIERS[r.tier].label}${r.seen ? `, ${r.clean} clean of ${r.seen}` : ', not asked yet'}`}
                                    onClick={() => ask(null, item)}>
                                    <span>{c.symbol}</span>
                                    <span className="pr-dots">{STRUM_TIERS.map((x, k) => <i key={x.id} className={k <= r.tier && r.seen ? 'on' : ''} />)}</span>
                                </button>
                            );
                        })}
                    </div>
                ))}
            </div></SetupGroup></Slot>}
        </div></>
    );
}
