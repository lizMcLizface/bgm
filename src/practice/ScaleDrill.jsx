// The scale and pattern drill in the card area (scales.js). Wait-for-me: each run waits for the player, and is
// judged note by note; a wrong key is a slip, marked red, and the run waits at that note for the right one (with
// "Start over after a wrong key" on, a slip ends the run as before). A clean run reports how even it was and
// moves on; a run with slips stays on the card to go again, or Skip. The keyboard's cue and marks go up to the page through onCue.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Choice } from './Choice.jsx';
import HelpLevels from './HelpLevels.jsx';
import { SC_TIERS, SC_MAX, PATTERNS, HANDS, ARP_DEGREES, ARP_SHAPES, DEFAULT_ARP, groupSize, patternLabel, scaleSong, scaleTitle, scaleItems, makeScalePrompt, startScaleAttempt, scaleStep, progress, liveCue, describeScaleMiss, describeSlips, scaleMarks, evenness, describeEvenness, fingeringLine, STUMBLE } from './scales';
import { FIFTHS, keyName } from './chords';
import { nextItem, newRecord, shownTier } from './mastery';
import Score from './songs/Score.jsx';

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
/**
 * The run written out as notes, a row per hand: each note's name with its finger under it, in the pattern's
 * groups, the note due now highlighted, the ones played dimmed, a slip in red, ⤻ where the hand crosses. Past
 * the lit tiers the names stay hidden until played (the cue is to play from memory), the fingers still show.
 */
function RunLine({ prompt, at, slips, fingers }) {
    const n = prompt.steps.length, reveal = prompt.tier <= 1, size = groupSize(prompt.item);
    const slipAt = new Set((slips ?? []).map((x) => x.at));
    const lines = fingeringLine(prompt, { whole: true });
    const rows = lines.length ? lines : [{ hand: prompt.item.hands === 'left' ? 'left' : 'right', fingers: prompt.steps.map((_, i) => ({ f: null, cross: false, i })) }];
    // where the run turns round: a scale's top note, for a gap there
    const top = prompt.item.pattern === 'scale' ? (n - 1) / 2 : -1;
    return (
        <div className="pr-run" title="The notes in order, the finger for each under it (1 thumb … 5 little finger); ⤻ marks where the hand crosses">
            {rows.map((line) => {
                const k = line.hand === 'left' ? 0 : prompt.steps[0].length - 1;
                return (
                    <div key={line.hand} className="pr-run-row">
                        <span className="pr-hand">{line.hand === 'right' ? 'RH' : 'LH'}</span>
                        <span className="pr-run-notes">
                            {line.fingers.map((x) => {
                                const i = x.i, m = prompt.steps[i][line.hand === 'left' ? 0 : k];
                                const name = prompt.names[((m % 12) + 12) % 12];
                                const gap = prompt.item.pattern === 'scale' ? i === top + 1 : i > 0 && i % size === 0;
                                const cls = ['pr-note', i < at ? 'done' : '', i === at ? 'now' : '', slipAt.has(i) ? 'slip' : '', x.cross ? 'cross' : '', gap ? 'gap' : ''].filter(Boolean).join(' ');
                                return <span key={i} className={cls}><b>{reveal || i < at ? name : '·'}</b>{fingers && x.f && <i>{x.f}</i>}</span>;
                            })}
                        </span>
                    </div>
                );
            })}
        </div>
    );
}

/** What to practise, at the top of the card: the pattern, its arpeggio choices, the hands and the range. */
function PatternBar({ settings, onSettings }) {
    const arp = { ...DEFAULT_ARP, ...settings.arp };
    const setArp = (patch) => onSettings({ arp: { ...arp, ...patch } });
    const one = settings.patterns.length === 1;
    return (
        <div className="pr-patternbar">
            <div className="pr-tabs pr-pattern-tabs">
                {Object.entries(PATTERNS).map(([id, p]) => (
                    <button key={id} type="button" title={`${p.text}${one ? '' : ' (click to practise only this; shift-click to mix it in or out)'}`}
                        className={settings.patterns.includes(id) ? 'now' : ''}
                        onClick={(e) => {
                            const on = settings.patterns.includes(id);
                            if (e.shiftKey) { const next = on ? settings.patterns.filter((x) => x !== id) : [...settings.patterns, id]; if (next.length) onSettings({ patterns: next }); }
                            else onSettings({ patterns: [id] });
                        }}>{p.label}</button>
                ))}
            </div>
            {settings.patterns.includes('arpeggio') && <div className="pr-choices">
                <Choice label="Chords" value={arp.degrees} options={Object.entries(ARP_DEGREES).map(([id, d]) => [id, d.label])} onChange={(v) => setArp({ degrees: v })}
                    title="Which chords of the key: the key chord, the three main chords, or the chord on every scale degree (each its own run)" />
                <Choice value={arp.chord} options={[[3, 'Triads'], [4, 'Sevenths']]} onChange={(v) => setArp({ chord: v, inv: Math.min(arp.inv, v - 1) })} />
                <Choice label="From" value={arp.inv} options={[[0, 'Root'], [1, '3rd'], [2, '5th'], ...(arp.chord === 4 ? [[3, '7th']] : [])]} onChange={(v) => setArp({ inv: v })}
                    title="Root position, or an inversion: the arpeggio starts on the chord's 3rd, 5th or 7th" />
                <Choice label="Shape" value={arp.shape} options={Object.entries(ARP_SHAPES).map(([id, x]) => [id, x.label])} onChange={(v) => setArp({ shape: v })}
                    title={Object.values(ARP_SHAPES).map((x) => `${x.label}: ${x.text}`).join('. ')} />
            </div>}
            <div className="pr-choices">
                <Choice label="Hands" value={settings.hands} options={[['right', 'Right'], ['left', 'Left'], ['both', 'Together'], ['contrary', 'Contrary']]} onChange={(v) => onSettings({ hands: v })}
                    title={Object.values(HANDS).join('. ')} />
                <Choice label="Range" value={settings.hands === 'contrary' ? 1 : settings.octaves} options={[[1, '1 octave'], [2, '2 octaves']]} onChange={(v) => settings.hands !== 'contrary' && onSettings({ octaves: v })}
                    title="Contrary motion is kept to one octave so both hands stay on the keyboard" />
            </div>
        </div>
    );
}

/**
 * The run's timing and loudness as a picture, a column per note. Timing: a bar up when the note came late (a
 * pause before it), down when it came early (a rush), against the line of a steady beat counted from the note
 * before; green close, amber off, red a stumble. Loudness (when the keyboard sends it): a bar per note, the line
 * at the run's middle loudness.
 */
export function RhythmStrip({ e, prompt, vels }) {
    if (!e) return null;
    const n = e.devs.length + 1, step = 22, w = n * step + 70, H = 26;
    const name = (i) => prompt.names[((prompt.steps[i][prompt.steps[i].length - 1] % 12) + 12) % 12];
    const colour = (d) => (Math.abs(d) < 0.15 ? '#5fbf7a' : Math.abs(d) < STUMBLE ? '#e8b04a' : '#e2574c');
    const say = (d) => (Math.abs(d) < 0.05 ? 'on the beat' : `${Math.abs(d).toFixed(2).replace(/^0/, '')} of a beat ${d > 0 ? 'late' : 'early'}`);
    const v = (vels ?? []).filter((x) => x != null);
    const loud = v.length === n && Math.max(...v) - Math.min(...v) > 0.02; // computer keys and screen clicks all send the same
    const mid = loud ? [...v].sort((p, q) => p - q)[n >> 1] : 0;
    const x0 = 70, rows = loud ? 2 : 1, h = rows * (H * 2 + 10) + 16;
    const col = (i) => x0 + i * step + step / 2;
    return (
        <div className="pr-rhythm">
            <svg viewBox={`0 0 ${w} ${h}`} style={{ maxWidth: w * 1.3 }}>
                <text x={0} y={H + 4} fontSize={11} fill="currentColor" opacity={0.75}>timing</text>
                <text x={0} y={H - 12} fontSize={9} fill="currentColor" opacity={0.5}>late</text>
                <text x={0} y={H + 20} fontSize={9} fill="currentColor" opacity={0.5}>early</text>
                <line x1={x0} x2={w} y1={H} y2={H} stroke="currentColor" opacity={0.35} />
                {Array.from({ length: n }, (_, i) => {
                    const d = i ? e.devs[i - 1] : 0, len = Math.max(-1, Math.min(1, d)) * (H - 4);
                    return (
                        <g key={i}>
                            <title>{`${ordinalName(i + 1)} note, ${name(i)}: ${i ? say(d) : 'the start'}${loud ? `, loudness ${Math.round(v[i] * 127)} of 127` : ''}`}</title>
                            <rect x={col(i) - step / 2} y={0} width={step} height={h - 14} fill="transparent" />
                            {i > 0 && <rect x={col(i) - 5} y={len > 0 ? H - len : H} width={10} height={Math.max(2, Math.abs(len))} rx={2} fill={colour(d)} />}
                            {i === 0 && <circle cx={col(i)} cy={H} r={3} fill="currentColor" opacity={0.5} />}
                            <text x={col(i)} y={h - 2} textAnchor="middle" fontSize={10} fill="currentColor" opacity={0.75}>{name(i)}</text>
                        </g>
                    );
                })}
                {loud && <g transform={`translate(0 ${H * 2 + 10})`}>
                    <text x={0} y={H + 4} fontSize={11} fill="currentColor" opacity={0.75}>loudness</text>
                    <line x1={x0} x2={w} y1={2 * H - 2 * H * mid} y2={2 * H - 2 * H * mid} stroke="currentColor" opacity={0.3} strokeDasharray="3 3" />
                    {v.map((x, i) => <rect key={i} x={col(i) - 5} y={2 * H - 2 * H * x} width={10} height={Math.max(2, 2 * H * x)} rx={2} fill={Math.abs(x - mid) < 0.12 ? '#7aa7d9' : '#c58ad6'} opacity={0.85} />)}
                </g>}
            </svg>
            <small className="pr-muted">Each column is a note. A bar up: it came late (you paused before it); down: early (you rushed it). Green is close to a steady beat, amber a bit off, red a stumble.{loud ? ' Loudness: how hard each key was struck; purple bars stand out from the rest.' : ''}</small>
        </div>
    );
}
const ordinalName = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

export default function ScaleDrill({ settings, onSettings, onTier, tonic, scaleId, order, records, onAnswer, stream, onCue }) {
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
        const even = timing ? describeEvenness(timing, p, a.result.vels) : '';
        setFeedback({ result: a.result, prompt: p, change, even, timing });
        if (a.result.clean) {
            setLast({ title: p.cue.title, even, timing, prompt: p, vels: a.result.vels });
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

    const pick = (tier) => { if (!current) return; onTier(current.item, tier); setFeedback(null); setAttempt(null); };
    const record = current ? views[current.item.id] : null;
    const done = attempt && !attempt.result ? progress(attempt).step : 0;
    const run = useMemo(() => (showing && settings.sheet !== false ? scaleSong(showing) : null), [showing, settings.sheet]);
    const slipStarts = useMemo(() => new Set(((result ?? attempt)?.slips ?? []).map((x) => run?.startOf(x.at))), [result, attempt, run]);
    const staffHands = showing ? (showing.steps[0].length > 1 ? null : [showing.item.hands === 'left' ? 'left' : 'right']) : null;

    return (
        <div className={`pr-card scales${result ? (result.clean ? ' ok' : result.ok ? '' : ' miss') : ''}`}>
            <PatternBar settings={settings} onSettings={onSettings} />
            {!showing && <div className="pr-empty"><div className="pr-prompt long">Pick a pattern</div></div>}
            {showing && <>
                <HelpLevels tiers={SC_TIERS} value={showing.tier} offer={record?.offer} onPick={pick} onDismiss={() => pick(null)} />
                <div className={`pr-prompt${showing.cue.title.length > 22 ? ' long' : ''}`}>{showing.cue.title}</div>
                <div className="pr-sub">{showing.cue.text}</div>
                {<div className="pr-how"><b>{showing.cue.how.label}</b><span>{showing.cue.how.text}</span></div>}
                <RunLine prompt={showing} at={result ? (result.clean ? showing.steps.length : -1) : done} slips={(result ?? attempt)?.slips} fingers={settings.fingers !== false} />
                {run && showing.tier <= 1 && <Score song={run.song} at={result ? null : run.startOf(done)} missed={slipStarts} hands="both" fingers={settings.fingers !== false ? run.fingers : null} staves={staffHands} />}
                <div className="pr-slot">
                {!result && <div className="pr-help">{attempt ? `${done} of ${showing.steps.length}${attempt.slips?.length ? ` · ${attempt.slips.length} slip${attempt.slips.length > 1 ? 's' : ''}, keep going` : ''}` : showing.cue.help}</div>}
                {result && <div className="pr-result">
                    <strong>{result.clean ? 'Right' : result.ok ? `Through, with ${result.slips.length} slip${result.slips.length > 1 ? 's' : ''}` : result.slips?.length && result.wrong == null ? 'Through, but rough' : 'Not quite'}</strong>
                    {result.clean ? <span className="pr-detail">{feedback.even || 'clean run'}</span>
                        : result.wrong == null ? <span className="pr-detail">{describeSlips(result.slips, showing)} · play it again for a clean run, or Skip</span>
                        : <span className="pr-detail">{describeScaleMiss(result, showing)} · start again from the top</span>}
                </div>}
                </div>
                {result?.clean && <RhythmStrip e={feedback.timing} prompt={showing} vels={result.vels} />}
                {!result && last && <div className="pr-help">Last run, {last.title}: {last.even || 'clean'}<RhythmStrip e={last.timing} prompt={last.prompt} vels={last.vels} /></div>}
                <div className="pr-actions">
                    <button onClick={() => { setFeedback(null); setAttempt(null); }} disabled={!attempt}>Restart</button>
                    <button onClick={askNext}>Skip</button>
                </div>
            </>}
            {items.length > 0 && <div className="pr-ivgrid">
                {tonics.map((t) => (
                    <div className="pr-row" key={t}>
                        <span className="pr-rowkey wide">{keyName(t, scaleId).split(' ')[0]}</span>
                        {items.filter((i) => i.tonic === t).map((item) => {
                            const r = views[item.id];
                            return (
                                <button key={item.id} className={`pr-cell${item.id === current?.item.id ? ' now' : ''}${r.seen ? '' : ' new'}`}
                                    title={`${scaleTitle(item)}: ${SC_TIERS[r.tier].label}${r.seen ? `, ${r.clean} clean of ${r.seen}` : ', not asked yet'}`}
                                    onClick={() => { setCurrent({ item, hints: 0, scored: false }); setFeedback(null); setAttempt(null); }}>
                                    <span>{patternLabel(item)}</span>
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
