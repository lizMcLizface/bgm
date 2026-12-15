// The scale and pattern drill in the card area (scales.js). Wait-for-me: each run waits for the player, and is
// judged note by note; a wrong key ends the run, and the next key starts it again from the top. A clean run
// reports how even it was. The keyboard's cue and marks go up to the page through onCue.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SC_TIERS, SC_MAX, PATTERNS, scaleItems, makeScalePrompt, startScaleAttempt, scaleStep, progress, liveCue, describeScaleMiss, scaleMarks, evenness, describeEvenness, fingeringLine } from './scales';
import { FIFTHS, keyName } from './chords';
import { nextItem, newRecord, shownTier } from './mastery';

/**
 * @param {object} props
 * @param {object} props.settings - { patterns, octaves, hands, startTier } (scales.js DEFAULT_SC)
 * @param {number|'all'} props.tonic
 * @param {string} props.scaleId
 * @param {'order'|'mixed'} props.order
 * @param {object} props.records
 * @param {(item: object, answer: object) => 'up'|'down'|null} props.onAnswer - scores it, returns the tier change
 * @param {object} props.stream
 * @param {(cue: object) => void} props.onCue
 */
/** The fingering written out per hand, the crossings marked, the finger due next highlighted. */
function Fingering({ prompt, at }) {
    const n = prompt.steps.length;
    return (
        <div className="pr-fingering" title="Fingers: 1 is the thumb, 5 the little finger. ⤻ marks where the hand crosses: the thumb passing under, or a finger crossing over it. Worked out for this key, pattern and hand">
            {fingeringLine(prompt).map((line) => (
                <div key={line.hand}>
                    <span className="pr-hand">{line.hand === 'right' ? 'RH' : 'LH'}</span>
                    {line.fingers.map((x) => (
                        <span key={x.i} className={`${x.cross ? 'cross' : ''}${x.i === at || (line.mirrored && n - 1 - x.i === at) ? ' now' : ''}`}>{x.f}</span>
                    ))}
                    {line.mirrored && <em>and the same coming back</em>}
                </div>
            ))}
        </div>
    );
}

export default function ScaleDrill({ settings, tonic, scaleId, order, records, onAnswer, stream, onCue }) {
    const tonics = useMemo(() => (tonic === 'all' ? FIFTHS : [tonic]), [tonic]);
    const items = useMemo(() => scaleItems(settings, { tonics, scaleId }), [settings, tonics, scaleId]);
    const startTier = Math.min(settings.startTier ?? 0, SC_MAX);
    const views = useMemo(() => Object.fromEntries(items.map((i) => [i.id, records[i.id] ?? newRecord(startTier)])), [items, records, startTier]);

    const [current, setCurrent] = useState(null); // { item, hints, scored }
    const [attempt, setAttempt] = useState(null);
    const [feedback, setFeedback] = useState(null); // { result, prompt, change, even }
    const [last, setLast] = useState(null); // the previous clean run's report, shown on the next card
    const live = useRef({});
    const prompt = useMemo(() => (current ? makeScalePrompt(current.item, shownTier(views[current.item.id], current.hints), { fingers: settings.fingers !== false }) : null), [current, views, settings.fingers]);
    live.current = { current, attempt, feedback, prompt, items, views, order };

    const ask = useCallback((lastId = null) => {
        const { items: list, views: v, order: o } = live.current;
        const item = nextItem(list, v, lastId, o);
        setCurrent(item ? { item, hints: 0, scored: false } : null);
        setFeedback(null); setAttempt(null);
    }, []);
    const askNext = useCallback(() => ask(live.current.current?.item.id ?? null), [ask]);
    useEffect(() => { ask(); }, [items, ask]);

    const timer = useRef(0);
    useEffect(() => () => clearTimeout(timer.current), []);
    useEffect(() => stream.subscribe((e) => {
        const { current: cur, prompt: p, feedback: fb } = live.current;
        if (!cur || !p || e.type !== 'on' || fb?.result.ok) return;
        let a = live.current.attempt;
        if (!a || a.result) { a = startScaleAttempt(p.target); setFeedback(null); }
        a = scaleStep(a, e);
        live.current.attempt = a;
        setAttempt(a);
        if (!a.result) return;
        let change = null;
        if (!cur.scored) {
            change = onAnswer(cur.item, { ok: a.result.ok, clean: a.result.clean, hinted: cur.hints > 0 });
            setCurrent({ ...cur, scored: true });
        }
        const even = a.result.ok ? describeEvenness(evenness(a.result.onsets), p) : '';
        setFeedback({ result: a.result, prompt: p, change, even });
        if (a.result.ok) {
            setLast({ title: p.cue.title, even });
            clearTimeout(timer.current);
            timer.current = setTimeout(askNext, 1600);
        }
    }), [stream, askNext, onAnswer]);

    const result = feedback?.result, showing = feedback?.prompt ?? prompt;
    useEffect(() => {
        if (!showing) { onCue({}); return; }
        const marks = result ? scaleMarks(result) : {};
        if (result?.ok) { onCue({ marks, chordRoot: showing.item.tonic, tonic: showing.item.tonic }); return; }
        const cue = liveCue(showing, result ? null : attempt); // after a miss the run starts again from the top
        onCue({ ...cue, marks: result ? marks : attempt?.played.length ? { [attempt.played[attempt.played.length - 1]]: 'right' } : {} }); // mid-run only the last key, so the next one stays visible
    }, [showing, result, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

    const hint = () => { if (!current || !prompt || prompt.tier === 0) return; setCurrent({ ...current, hints: current.hints + 1 }); setFeedback(null); setAttempt(null); };
    const record = current ? views[current.item.id] : null;
    const done = attempt && !attempt.result ? progress(attempt).step : 0;
    const patterns = Object.keys(PATTERNS).filter((p) => settings.patterns.includes(p));

    return (
        <div className={`pr-card scales${result ? (result.ok ? ' ok' : ' miss') : ''}`}>
            {!showing && <div className="pr-empty"><div className="pr-prompt long">Pick a pattern</div></div>}
            {showing && <>
                <div className="pr-tier">
                    <span>{SC_TIERS[showing.tier].label} · {showing.cue.how.label.toLowerCase()}</span>
                    {current?.hints > 0 && <em>hint · this answer does not count toward the streak</em>}
                </div>
                <div className={`pr-prompt${showing.cue.title.length > 22 ? ' long' : ''}`}>{showing.cue.title}</div>
                <div className="pr-sub">{showing.cue.text}</div>
                {!result?.ok && <div className="pr-how"><b>{showing.cue.how.label}</b><span>{showing.cue.how.text}</span></div>}
                {settings.fingers !== false && <Fingering prompt={showing} at={result ? -1 : done} />}
                {!result && <div className="pr-help">{attempt ? `${done} of ${showing.steps.length}` : showing.cue.help}</div>}
                {result && <div className="pr-result">
                    <strong>{result.ok ? 'Right' : 'Not quite'}</strong>
                    {result.ok ? <span className="pr-detail">{feedback.even || 'clean run'}</span> :
                        <span className="pr-detail">{describeScaleMiss(result, showing)} · start again from the top</span>}
                    {feedback.change === 'up' && <span className="pr-change up">Up a tier: next time {SC_TIERS[Math.min(SC_MAX, record.tier)].label.toLowerCase()}</span>}
                    {feedback.change === 'down' && <span className="pr-change down">Down a tier: next time {SC_TIERS[record.tier].label.toLowerCase()}</span>}
                </div>}
                {!result && last && <div className="pr-help">Last run, {last.title}: {last.even || 'clean'}</div>}
                <div className="pr-actions">
                    <button onClick={hint} disabled={!prompt || prompt.tier === 0 || !!result?.ok}>Hint (easier cue)</button>
                    <button onClick={() => { setFeedback(null); setAttempt(null); }} disabled={!attempt}>Restart</button>
                    <button onClick={askNext}>Skip</button>
                </div>
            </>}
            {items.length > 0 && <div className="pr-ivgrid">
                {tonics.map((t) => (
                    <div className="pr-row" key={t}>
                        <span className="pr-rowkey wide">{keyName(t, scaleId).split(' ')[0]}</span>
                        {patterns.map((pattern) => {
                            const item = items.find((i) => i.tonic === t && i.pattern === pattern), r = views[item.id];
                            return (
                                <button key={item.id} className={`pr-cell${item.id === current?.item.id ? ' now' : ''}${r.seen ? '' : ' new'}`}
                                    title={`${keyName(t, scaleId)}, ${PATTERNS[pattern].label.toLowerCase()}: ${SC_TIERS[r.tier].label}${r.seen ? `, ${r.clean} clean of ${r.seen}` : ', not asked yet'}`}
                                    onClick={() => { setCurrent({ item, hints: 0, scored: false }); setFeedback(null); setAttempt(null); }}>
                                    <span>{PATTERNS[pattern].label}</span>
                                    <span className="pr-dots">{SC_TIERS.map((x, k) => <i key={x.id} className={k <= r.tier && r.seen ? 'on' : ''} />)}</span>
                                </button>
                            );
                        })}
                    </div>
                ))}
            </div>}
        </div>
    );
}
