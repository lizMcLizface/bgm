// The interval drill in the card area (intervals.js). Wait-for-me only: each prompt waits for the player. With
// "Stay in the key" every note asked for is in the key; with "Carry on" the next interval starts where the last
// ended (planStart). The card shows what comes next, and a staff with this interval and the next. The
// keyboard's cue and marks go up to the page through onCue. An interval not taught yet is not asked; the card
// offers its lesson instead (lessons.js intervalPages, run by the page's lesson view).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WALKS, IV_TIERS, IV_MAX, HOWS, intervalItems, startNotes, makeIntervalPrompt, startIntervalAttempt, intervalStep, describeMiss, intervalMarks, aName, planStart, keyPcs } from './intervals';
import Score from './songs/Score.jsx';
import HelpLevels from './HelpLevels.jsx';
import { SessionBlock } from './SessionPanel.jsx';
import { Choice, Chips } from './Choice.jsx';
import { keyFifthsFor } from './scales';
import { INTERVALS } from './lessons';
import { nextItem, newRecord, shownTier } from './mastery';

/**
 * @param {object} props
 * @param {object} props.settings - { intervals, dir, how, from } (intervals.js DEFAULT_IV)
 * @param {(patch: object) => void} props.onSettings
 * @param {(item: object, tier: number|null) => void} props.onTier - the player picks a level (null: keep it, offer waved away)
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
 * @param {object|null} [props.session] - a practice session's part (PracticePage drillSession): it picks each interval
 */
export default function IntervalDrill({ settings, onSettings, onTier, tonic, scaleId, order, startTier, records, taught, lessonsFirst = true, onAnswer, onLesson, stream, names, onCue, session = null }) {
    const items = useMemo(() => intervalItems(settings), [settings]);
    const known = (n) => !!taught[`interval|${n}`] || items.some((i) => i.n === n && records[i.id]);
    const ready = useMemo(() => (lessonsFirst ? items.filter((i) => known(i.n)) : items), [items, taught, records, lessonsFirst]); // eslint-disable-line react-hooks/exhaustive-deps
    const waiting = useMemo(() => [...new Set(items.map((i) => i.n))].filter((n) => !known(n)), [items, taught, records]); // eslint-disable-line react-hooks/exhaustive-deps
    const views = useMemo(() => Object.fromEntries(items.map((i) => [i.id, records[i.id] ?? newRecord(Math.min(startTier, IV_MAX))])), [items, records, startTier]);
    const starts = useMemo(() => startNotes(tonic === 'all' ? 0 : tonic, scaleId, tonic === 'all' ? 'all' : settings.from), [tonic, scaleId, settings.from]);
    const key = useMemo(() => (tonic === 'all' ? null : keyPcs(tonic, scaleId)), [tonic, scaleId]);
    const inKey = settings.inKey !== false && !!key, walk = settings.walk !== false;

    const [current, setCurrent] = useState(null); // { item, place: { start, count }, hints, scored }
    const [upcoming, setUpcoming] = useState(null); // the next one, as it would start: { item, place }
    const [feedback, setFeedback] = useState(null); // { result, prompt, change }
    const attempt = useRef(null);
    const live = useRef({});
    const make = (c, tier) => makeIntervalPrompt(c.item, tier, c.place.start % 12, names, c.place);
    const prompt = useMemo(() => (current ? make(current, shownTier(views[current.item.id], current.hints)) : null), [current, views, names]); // eslint-disable-line react-hooks/exhaustive-deps
    const nextPrompt = useMemo(() => (upcoming ? make(upcoming, shownTier(views[upcoming.item.id], 0)) : null), [upcoming, views, names]); // eslint-disable-line react-hooks/exhaustive-deps
    const range = (WALKS[settings.range] ?? WALKS.home).range;
    live.current = { current, upcoming, feedback, prompt, ready, views, starts, order, key, inKey, walk, range, session };

    const place = (item, prevEnd, prevStart) => {
        const { starts: s, key: k, inKey: ik, walk: w } = live.current;
        return planStart(item, { allowed: s, key: k, inKey: ik, walk: w, prevEnd, prevStart, range: live.current.range });
    };
    const endOf = (c) => (!c ? null : c.place.midis ? c.place.midis[c.place.midis.length - 1] : c.place.start + (c.item.dir === 'up' ? 1 : -1) * c.item.n * (c.place.count - 1));
    // the next one: the one previewed (started from where the last answer really ended), and a new preview after it
    const ask = useCallback((lastId = null, lastEnd = null, lastStart = null) => {
        const { ready: list, views: v, order: o, upcoming: up, session: s } = live.current;
        // what "Up next" showed is what comes, exactly there
        const shown = up && list.some((i) => i.id === up.item.id);
        const item = s ? s.next(lastId) : shown ? up.item : nextItem(list, v, lastId, o);
        const cur = item ? { item, place: shown && !s ? up.place : place(item, lastEnd, lastStart), hints: 0, scored: false } : null;
        // written through at once, so a second ask in the same moment (start-up) sees them and keeps the preview
        setCurrent(cur); live.current.current = cur;
        const after = cur && !s ? nextItem(list, v, cur.item.id, o) : null;
        const up2 = after ? { item: after, place: place(after, endOf(cur), cur.place.start) } : null;
        setUpcoming(up2); live.current.upcoming = up2;
        setFeedback(null); attempt.current = null;
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    const askNext = useCallback(() => {
        const c = live.current.current;
        ask(c?.item.id ?? null, endOf(c), c?.place.start ?? null);
    }, [ask]); // eslint-disable-line react-hooks/exhaustive-deps
    // a new setting starts again; the first interval taught starts the drill
    useEffect(() => { live.current.upcoming = null; setUpcoming(null); ask(); }, [items, starts, inKey, walk, settings.range, session?.key, ask]);
    useEffect(() => { if (!live.current.current && ready.length && !live.current.session) ask(); }, [ready.length, ask]);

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

    // the player's own level (or the offer waved away): this interval is asked again at it
    const pick = (tier) => { if (!current) return; onTier(current.item, tier); setFeedback(null); attempt.current = null; };
    const record = current ? views[current.item.id] : null;
    const rows = settings.dir === 'both' ? ['up', 'down'] : [settings.dir];

    return (
        <div className={`pr-card intervals${result ? (result.ok ? ' ok' : ' miss') : ''}`}>
            {session ? <SessionBlock session={session} /> : <IntervalBar settings={settings} onSettings={onSettings} anyKey={tonic === 'all'} />}
            {!showing && !session && <div className="pr-empty">
                <div className="pr-prompt long">{items.length ? 'New intervals start with a lesson' : 'Pick some intervals'}</div>
                {items.length > 0 && <>
                    <p className="pr-lesson-text">Each interval is introduced first: how many half steps it is, how it looks and sounds, and playing it once.</p>
                    <div className="pr-actions"><button className="primary" onClick={() => onLesson(waiting.slice(0, 3))}>Start: {waiting.slice(0, 3).map((n) => INTERVALS[n].name).join(', ')}</button></div>
                </>}
            </div>}
            {showing && <>
                <HelpLevels tiers={IV_TIERS} value={showing.tier} offer={record?.offer} disabled={session?.block === 'recall'} onPick={pick} onDismiss={() => pick(null)} />
                <div className={`pr-prompt${showing.cue.title.length > 22 ? ' long' : ''}`}>{showing.cue.title}</div>
                {showing.cue.text && <div className="pr-sub">{showing.cue.text}</div>}
                <div className="pr-how"><b>{showing.cue.how.label}</b><span>{showing.cue.how.text}</span></div>
                {settings.sheet !== false && showing.tier < IV_MAX && <IntervalStaff now={showing} next={nextPrompt} played={result ? null : attempt.current?.pressed?.length ?? 0} tonic={tonic === 'all' ? 0 : tonic} scaleId={scaleId} />}
                {nextPrompt && <div className="pr-next-up"><em>Up next</em> {nextPrompt.cue.title}</div>}
                {/* one slot of fixed height: the help before an answer, the verdict after, so nothing below moves */}
                <div className="pr-slot">
                    {!result ? <div className="pr-help">{showing.cue.help}</div> : <div className="pr-result">
                        <div><strong>{result.ok ? (result.clean ? 'Right' : 'Right, after a correction') : 'Not quite'}</strong>
                            <span className="pr-answer"> · {showing.notes.join(' → ')}, {aName(showing.item.n)} {showing.item.dir}</span>
</div>
                        <span className="pr-detail">{result.ok ? (showing.target.how === 'together' ? 'let go of the keys for the next one' : 'next one coming') : `${describeMiss(result, showing.target, names)} · play it again`}</span>
                    </div>}
                </div>
                <div className="pr-actions">
                    <button onClick={askNext}>Skip</button>
                    {waiting.length > 0 && !session && <button className="small pr-more" onClick={() => onLesson(waiting.slice(0, 3))}>{waiting.length} new interval{waiting.length > 1 ? 's' : ''} waiting: lesson</button>}
                </div>
            </>}
            {items.length > 0 && !session && <div className="pr-ivgrid">
                {rows.map((dir) => (
                    <div className="pr-row" key={dir}>
                        <span className="pr-rowkey">{dir === 'up' ? '↑' : '↓'}</span>
                        {items.filter((i) => i.dir === dir).map((item) => {
                            const r = views[item.id], locked = lessonsFirst && !known(item.n);
                            return (
                                <button key={item.id} className={`pr-cell${item.id === current?.item.id ? ' now' : ''}${r.seen ? '' : ' new'}${locked ? ' locked' : ''}`}
                                    title={locked ? `${INTERVALS[item.n].name}: not introduced yet. Click for its lesson` : `${INTERVALS[item.n].name} ${dir}: ${IV_TIERS[r.tier].label}${r.seen ? `, ${r.clean} clean of ${r.seen}` : ', not asked yet'}`}
                                    onClick={() => (locked ? onLesson([item.n]) : (setCurrent({ item, place: place(item, endOf(current), current?.place.start ?? null), hints: 0, scored: false }), setFeedback(null), (attempt.current = null)))}>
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

/**
 * This interval and the next on a staff: this one in the first bar, the next greyed in the second. Past the
 * counting tier only the start note is written (the rest is for you to find).
 */
function IntervalStaff({ now, next, played, tonic, scaleId }) {
    const song = useMemo(() => {
        const notes = [];
        const add = (p, at, hand) => {
            // one rule for both bars, from the level shown now: while the keys are lit or the half steps counted the
            // whole interval is written, at "from the lit key" only where each starts (names only has no staff)
            const shown = now.tier <= 1 ? p.midis : p.midis.slice(0, 1);
            // a bar each: held together a whole note, two notes a half each, a run in quarters
            const len = p.midis.length, dur = len <= 2 ? 2 : 1;
            if (p.target.how === 'together') shown.forEach((m) => notes.push({ midi: m, start: at, dur: 4, hand: hand(m) }));
            else shown.forEach((m, i) => notes.push({ midi: m, start: at + i * dur, dur: i === len - 1 && len < 4 && len > 2 ? 4 - dur * i : dur, hand: hand(m) }));
        };
        const all = [now, next].filter(Boolean).flatMap((p) => p.midis);
        const low = Math.min(...all) < 57;
        const hand = (m) => (low && m < 60 ? 'left' : 'right');
        add(now, 0, hand);
        // the next one from the bar after this one ends (a five-note run takes two bars)
        if (next) add(next, now.target.how !== 'together' && now.midis.length > 4 ? 8 : 4, hand);
        return { song: { id: 'iv', bpm: 80, beats: 4, unit: 4, pickup: 0, keyFifths: keyFifthsFor(tonic, scaleId), notes }, two: low };
    }, [now, next, tonic, scaleId]);
    const at = played == null ? null : now.target.how === 'together' ? 0 : Math.min(played, now.midis.length - 1) * (now.midis.length <= 2 ? 2 : 1);
    const nextStarts = useMemo(() => new Set(song.song.notes.filter((n) => n.start >= (now.target.how !== 'together' && now.midis.length > 4 ? 8 : 4)).map((n) => n.start)), [song, now]);
    return <div className="pr-iv-staff"><Score song={song.song} at={at} missed={null} other={nextStarts} hands="both" staves={song.two ? null : ['right']} /></div>;
}

/** What to practise, at the top of the card: which intervals, which way, how, and which notes. */
function IntervalBar({ settings, onSettings, anyKey }) {
    const inKey = !anyKey && settings.from !== 'all' && settings.inKey !== false;
    return (
        <div className="pr-whatbar">
            <Chips label="Intervals" values={settings.intervals} onChange={(v) => onSettings({ intervals: v })}
                options={Object.entries(INTERVALS).map(([n, iv]) => [+n, iv.label, `${iv.name}, ${n} half step${n > 1 ? 's' : ''}`])} />
            <div className="pr-choices">
                <Choice label="Direction" value={settings.dir} options={[['up', 'Up'], ['down', 'Down'], ['both', 'Both']]} onChange={(v) => onSettings({ dir: v })} />
                <Choice label="How" value={settings.how} options={Object.entries(HOWS).map(([id, h]) => [id, h.label, h.text])} onChange={(v) => onSettings({ how: v })} />
                <Choice label="Notes" value={inKey ? 'key' : 'all'} disabled={anyKey}
                    options={[['key', 'In the key', 'Every note asked for belongs to the key and mode: no G♯ in C major. A run climbs by the key\'s own intervals'], ['all', 'All twelve', 'Any start note, and the other note wherever the interval lands']]}
                    onChange={(v) => onSettings(v === 'key' ? { from: 'key', inKey: true } : { from: 'all', inKey: false })}
                    title={anyKey ? 'With all keys, any note' : undefined} />
            </div>
        </div>
    );
}
