// The scale and pattern drill in the card area (scales.js). Wait-for-me: each run waits for the player, and is
// judged note by note; a wrong key is a slip, marked red, and the run waits at that note for the right one (with
// "Start over after a wrong key" on, a slip ends the run as before). A clean run reports how even it was and
// moves on; a run with slips stays on the card to go again, or Skip. The keyboard's cue and marks go up to the page through onCue.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SC_TIERS, SC_MAX, PATTERNS, scaleItems, makeScalePrompt, startScaleAttempt, scaleStep, progress, liveCue, describeScaleMiss, describeSlips, scaleMarks, evenness, describeEvenness, fingeringLine, STUMBLE } from './scales';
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
            <small className="pr-muted">Fingers: 1 thumb, 2 index, 3 middle, 4 ring, 5 little finger, the same on both hands; ⤻ marks where the hand crosses (the thumb passing under, or a finger over it)</small>
        </div>
    );
}

/**
 * The run's timing as a picture: per note a grey tick where a steady pulse would put it (one beat after the note
 * before) and a dot where it was played, green when close, amber when off, red for a stumble.
 */
export function RhythmStrip({ e, prompt }) {
    if (!e) return null;
    const n = e.devs.length + 1, step = 26, w = n * step;
    const name = (i) => prompt.names[((prompt.steps[i][prompt.steps[i].length - 1] % 12) + 12) % 12];
    const colour = (d) => (Math.abs(d) < 0.15 ? '#5fbf7a' : Math.abs(d) < STUMBLE ? '#e8b04a' : '#e2574c');
    const say = (d) => (Math.abs(d) < 0.05 ? 'on the beat' : `${Math.abs(d).toFixed(2).replace(/^0/, '')} of a beat ${d > 0 ? 'late' : 'early'}`);
    return (
        <div className="pr-rhythm">
            <svg viewBox={`0 0 ${w} 44`} preserveAspectRatio="xMinYMid meet" style={{ maxWidth: w * 1.4 }}>
                <line x1={0} x2={w} y1={16} y2={16} stroke="currentColor" opacity={0.25} />
                {Array.from({ length: n }, (_, i) => {
                    const x = step / 2 + i * step, d = i ? e.devs[i - 1] : 0, dx = Math.max(-0.95, Math.min(0.95, d)) * step;
                    return (
                        <g key={i}>
                            <title>{`${ordinalName(i + 1)} note, ${name(i)}: ${i ? say(d) : 'the start'}`}</title>
                            <line x1={x} x2={x} y1={7} y2={25} stroke="currentColor" opacity={0.35} />
                            {Math.abs(dx) > 1.5 && <line x1={x} x2={x + dx} y1={16} y2={16} stroke={colour(d)} strokeWidth={2} />}
                            <circle cx={x + dx} cy={16} r={4.5} fill={colour(d)} />
                            <text x={x} y={40} textAnchor="middle" fontSize={10} fill="currentColor" opacity={0.7}>{name(i)}</text>
                        </g>
                    );
                })}
            </svg>
            <small className="pr-muted">Grey ticks: a steady pulse, one beat after each note before. Dots: when you played. Green is close, amber a bit off, red a stumble.</small>
        </div>
    );
}
const ordinalName = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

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
    live.current = { current, attempt, feedback, prompt, items, views, order, strict: settings.strict };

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
        if (!cur || !p || e.type !== 'on' || fb?.result.clean) return;
        let a = live.current.attempt;
        if (!a || a.result) { a = startScaleAttempt(p.target, { strict: !!live.current.strict }); setFeedback(null); }
        a = scaleStep(a, e);
        live.current.attempt = a;
        setAttempt(a);
        if (!a.result) return;
        let change = null;
        if (!cur.scored) {
            change = onAnswer(cur.item, { ok: a.result.ok, clean: a.result.clean, hinted: cur.hints > 0 });
            setCurrent({ ...cur, scored: true });
        }
        const timing = a.result.clean ? evenness(a.result.onsets) : null;
        const even = timing ? describeEvenness(timing, p) : '';
        setFeedback({ result: a.result, prompt: p, change, even, timing });
        if (a.result.clean) {
            setLast({ title: p.cue.title, even, timing, prompt: p });
            clearTimeout(timer.current);
            timer.current = setTimeout(askNext, 1600);
        }
    }), [stream, askNext, onAnswer]);

    const result = feedback?.result, showing = feedback?.prompt ?? prompt;
    useEffect(() => {
        if (!showing) { onCue({}); return; }
        const marks = result ? scaleMarks(result) : {};
        if (result?.clean) { onCue({ marks, chordRoot: showing.item.tonic, tonic: showing.item.tonic }); return; }
        const cue = liveCue(showing, result ? null : attempt); // after a run ends, the next key starts it again from the top
        // mid-run only the last key, so the next one stays visible: red when it was a slip
        const lastKey = attempt?.played[attempt.played.length - 1], slipped = attempt?.slips?.length && attempt.slips[attempt.slips.length - 1].wrong === lastKey;
        onCue({ ...cue, marks: result ? marks : lastKey != null ? { [lastKey]: slipped ? 'wrong' : 'right' } : {} });
    }, [showing, result, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

    const hint = () => { if (!current || !prompt || prompt.tier === 0) return; setCurrent({ ...current, hints: current.hints + 1 }); setFeedback(null); setAttempt(null); };
    const record = current ? views[current.item.id] : null;
    const done = attempt && !attempt.result ? progress(attempt).step : 0;
    const patterns = Object.keys(PATTERNS).filter((p) => settings.patterns.includes(p));

    return (
        <div className={`pr-card scales${result ? (result.clean ? ' ok' : result.ok ? '' : ' miss') : ''}`}>
            {!showing && <div className="pr-empty"><div className="pr-prompt long">Pick a pattern</div></div>}
            {showing && <>
                <div className="pr-tier">
                    <span>{SC_TIERS[showing.tier].label} · {showing.cue.how.label.toLowerCase()}</span>
                    {current?.hints > 0 && <em>hint · this answer does not count toward the streak</em>}
                </div>
                <div className={`pr-prompt${showing.cue.title.length > 22 ? ' long' : ''}`}>{showing.cue.title}</div>
                <div className="pr-sub">{showing.cue.text}</div>
                {!result?.clean && <div className="pr-how"><b>{showing.cue.how.label}</b><span>{showing.cue.how.text}</span></div>}
                {settings.fingers !== false && <Fingering prompt={showing} at={result ? -1 : done} />}
                {!result && <div className="pr-help">{attempt ? `${done} of ${showing.steps.length}${attempt.slips?.length ? ` · ${attempt.slips.length} slip${attempt.slips.length > 1 ? 's' : ''}, keep going` : ''}` : showing.cue.help}</div>}
                {result && <div className="pr-result">
                    <strong>{result.clean ? 'Right' : result.ok ? `Through, with ${result.slips.length} slip${result.slips.length > 1 ? 's' : ''}` : result.slips?.length && result.wrong == null ? 'Through, but rough' : 'Not quite'}</strong>
                    {result.clean ? <span className="pr-detail">{feedback.even || 'clean run'}</span>
                        : result.wrong == null ? <span className="pr-detail">{describeSlips(result.slips, showing)} · play it again for a clean run, or Skip</span>
                        : <span className="pr-detail">{describeScaleMiss(result, showing)} · start again from the top</span>}
                    {feedback.change === 'up' && <span className="pr-change up">Up a tier: next time {SC_TIERS[Math.min(SC_MAX, record.tier)].label.toLowerCase()}</span>}
                    {feedback.change === 'down' && <span className="pr-change down">Down a tier: next time {SC_TIERS[record.tier].label.toLowerCase()}</span>}
                </div>}
                {result?.clean && <RhythmStrip e={feedback.timing} prompt={showing} />}
                {!result && last && <div className="pr-help">Last run, {last.title}: {last.even || 'clean'}<RhythmStrip e={last.timing} prompt={last.prompt} /></div>}
                <div className="pr-actions">
                    <button onClick={hint} disabled={!prompt || prompt.tier === 0 || !!result?.clean}>Hint (easier cue)</button>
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
