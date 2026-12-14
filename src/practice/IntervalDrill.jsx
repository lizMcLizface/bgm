// The interval drill in the card area (intervals.js). Wait-for-me only: each prompt waits for the player. The
// keyboard's cue and marks go up to the page through onCue. An interval not taught yet is not asked; the card
// offers its lesson instead (lessons.js intervalPages, run by the page's lesson view).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IV_TIERS, IV_MAX, intervalItems, startNotes, makeIntervalPrompt, startIntervalAttempt, intervalStep, describeMiss, intervalMarks, pickStart, aName } from './intervals';
import { INTERVALS } from './lessons';
import { nextItem, newRecord, shownTier } from './mastery';

/**
 * @param {object} props
 * @param {object} props.settings - { intervals, dir, how, from } (intervals.js DEFAULT_IV)
 * @param {number|'all'} props.tonic
 * @param {string} props.scaleId
 * @param {'order'|'mixed'} props.order
 * @param {number} props.startTier
 * @param {object} props.records
 * @param {object} props.taught - lessons taught (lessons.js)
 * @param {boolean} [props.lessonsFirst] - ask only intervals that have had their lesson
 * @param {(item: object, answer: object) => 'up'|'down'|null} props.onAnswer - scores it, returns the tier change
 * @param {(intervals: number[]) => void} props.onLesson
 * @param {object} props.stream
 * @param {string[]} props.names - a name per pitch class
 * @param {(cue: object) => void} props.onCue
 */
export default function IntervalDrill({ settings, tonic, scaleId, order, startTier, records, taught, lessonsFirst = true, onAnswer, onLesson, stream, names, onCue }) {
    const items = useMemo(() => intervalItems(settings), [settings]);
    const known = (n) => !!taught[`interval|${n}`] || items.some((i) => i.n === n && records[i.id]);
    const ready = useMemo(() => (lessonsFirst ? items.filter((i) => known(i.n)) : items), [items, taught, records, lessonsFirst]); // eslint-disable-line react-hooks/exhaustive-deps
    const waiting = useMemo(() => [...new Set(items.map((i) => i.n))].filter((n) => !known(n)), [items, taught, records]); // eslint-disable-line react-hooks/exhaustive-deps
    const views = useMemo(() => Object.fromEntries(items.map((i) => [i.id, records[i.id] ?? newRecord(Math.min(startTier, IV_MAX))])), [items, records, startTier]);
    const starts = useMemo(() => startNotes(tonic === 'all' ? 0 : tonic, scaleId, tonic === 'all' ? 'all' : settings.from), [tonic, scaleId, settings.from]);

    const [current, setCurrent] = useState(null); // { item, from, hints, scored }
    const [feedback, setFeedback] = useState(null); // { result, prompt, change }
    const attempt = useRef(null);
    const live = useRef({});
    const prompt = useMemo(() => (current ? makeIntervalPrompt(current.item, shownTier(views[current.item.id], current.hints), current.from, names) : null), [current, views, names]);
    live.current = { current, feedback, prompt, ready, views, starts, order };

    const ask = useCallback((lastId = null, lastFrom = null) => {
        const { ready: list, views: v, starts: s, order: o } = live.current;
        const item = nextItem(list, v, lastId, o);
        setCurrent(item ? { item, from: pickStart(s, lastFrom), hints: 0, scored: false } : null);
        setFeedback(null); attempt.current = null;
    }, []);
    const askNext = useCallback(() => { const c = live.current.current; ask(c?.item.id ?? null, c?.from ?? null); }, [ask]);
    // a new setting starts again; the first interval taught starts the drill
    useEffect(() => { ask(); }, [items, starts, ask]);
    useEffect(() => { if (!live.current.current && ready.length) ask(); }, [ready.length, ask]);

    useEffect(() => stream.subscribe((e) => {
        const { current: cur, feedback: fb, prompt: p } = live.current;
        if (!cur || !p) return;
        if (fb?.result.ok) { if (e.type === 'off' && stream.held().length === 0) askNext(); return; }
        let a = attempt.current;
        if (!a || a.result) { if (e.type !== 'on') return; a = startIntervalAttempt(p.target); setFeedback(null); }
        a = intervalStep(a, e);
        attempt.current = a;
        if (!a.result) return;
        let change = null;
        if (!cur.scored) {
            change = onAnswer(cur.item, { ok: a.result.ok, clean: a.result.clean, hinted: cur.hints > 0 });
            setCurrent({ ...cur, scored: true });
        }
        setFeedback({ result: a.result, prompt: p, change });
        // a melodic answer ends on a key down: if everything is already up, move on after a moment
        if (a.result.ok && stream.held().length === 0) setTimeout(askNext, 700);
    }), [stream, askNext, onAnswer]);

    const result = feedback?.result, showing = feedback?.prompt ?? prompt;
    useEffect(() => {
        if (!showing) { onCue({}); return; }
        const marks = result ? intervalMarks(showing, result) : {};
        onCue(result?.ok ? { marks, chordRoot: showing.from } : { ...showing.cue, marks });
    }, [showing, result]); // eslint-disable-line react-hooks/exhaustive-deps

    const hint = () => { if (!current || !prompt || prompt.tier === 0) return; setCurrent({ ...current, hints: current.hints + 1 }); setFeedback(null); attempt.current = null; };
    const record = current ? views[current.item.id] : null;
    const rows = settings.dir === 'both' ? ['up', 'down'] : [settings.dir];

    return (
        <div className={`pr-card intervals${result ? (result.ok ? ' ok' : ' miss') : ''}`}>
            {!showing && <div className="pr-empty">
                <div className="pr-prompt long">{items.length ? 'New intervals start with a lesson' : 'Pick some intervals'}</div>
                {items.length > 0 && <>
                    <p className="pr-lesson-text">Each interval is introduced first: how many half steps it is, how it looks and sounds, and playing it once.</p>
                    <div className="pr-actions"><button className="primary" onClick={() => onLesson(waiting.slice(0, 3))}>Start: {waiting.slice(0, 3).map((n) => INTERVALS[n].name).join(', ')}</button></div>
                </>}
            </div>}
            {showing && <>
                <div className="pr-tier">
                    <span>{IV_TIERS[showing.tier].label} · {showing.cue.how.label.toLowerCase()}</span>
                    {current?.hints > 0 && <em>hint · this answer does not count toward the streak</em>}
                </div>
                <div className={`pr-prompt${showing.cue.title.length > 22 ? ' long' : ''}`}>{showing.cue.title}</div>
                {showing.cue.text && <div className="pr-sub">{showing.cue.text}</div>}
                {!result?.ok && <div className="pr-how"><b>{showing.cue.how.label}</b><span>{showing.cue.how.text}</span></div>}
                {!result && <div className="pr-help">{showing.cue.help}</div>}
                {result && <div className="pr-result">
                    <strong>{result.ok ? (result.clean ? 'Right' : 'Right, after a correction') : 'Not quite'}</strong>
                    <span className="pr-answer">{showing.notes.join(' → ')} · {aName(showing.item.n)} {showing.item.dir}</span>
                    <span className="pr-detail">{result.ok ? (showing.target.how === 'together' ? 'let go of the keys for the next one' : 'next one coming') : `${describeMiss(result, showing.target, names)} · play it again`}</span>
                    {feedback.change === 'up' && <span className="pr-change up">Up a tier: next time {IV_TIERS[Math.min(IV_MAX, record.tier)].label.toLowerCase()}</span>}
                    {feedback.change === 'down' && <span className="pr-change down">Down a tier: next time {IV_TIERS[record.tier].label.toLowerCase()}</span>}
                </div>}
                <div className="pr-actions">
                    <button onClick={hint} disabled={!prompt || prompt.tier === 0 || !!result?.ok}>Hint (easier cue)</button>
                    <button onClick={askNext}>Skip</button>
                    {waiting.length > 0 && <button className="small pr-more" onClick={() => onLesson(waiting.slice(0, 3))}>{waiting.length} new interval{waiting.length > 1 ? 's' : ''} waiting: lesson</button>}
                </div>
            </>}
            {items.length > 0 && <div className="pr-ivgrid">
                {rows.map((dir) => (
                    <div className="pr-row" key={dir}>
                        <span className="pr-rowkey">{dir === 'up' ? '↑' : '↓'}</span>
                        {items.filter((i) => i.dir === dir).map((item) => {
                            const r = views[item.id], locked = lessonsFirst && !known(item.n);
                            return (
                                <button key={item.id} className={`pr-cell${item.id === current?.item.id ? ' now' : ''}${r.seen ? '' : ' new'}${locked ? ' locked' : ''}`}
                                    title={locked ? `${INTERVALS[item.n].name}: not introduced yet. Click for its lesson` : `${INTERVALS[item.n].name} ${dir}: ${IV_TIERS[r.tier].label}${r.seen ? `, ${r.clean} clean of ${r.seen}` : ', not asked yet'}`}
                                    onClick={() => (locked ? onLesson([item.n]) : (setCurrent({ item, from: pickStart(starts, current?.from), hints: 0, scored: false }), setFeedback(null), (attempt.current = null)))}>
                                    <span>{INTERVALS[item.n].label}</span>
                                    <span className="pr-dots">{IV_TIERS.map((t, k) => <i key={t.id} className={k <= r.tier && r.seen ? 'on' : ''} />)}</span>
                                </button>
                            );
                        })}
                    </div>
                ))}
            </div>}
        </div>
    );
}
