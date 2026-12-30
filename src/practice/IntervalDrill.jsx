// The interval drill in the card area (intervals.js). Wait-for-me only: each prompt waits for the player. With
// "Stay in the key" every note asked for is in the key; with "Carry on" the next interval starts where the last
// ended (planStart). The card shows what comes next, and a staff with this interval and the next. The
// keyboard's cue and marks go up to the page through onCue. An interval not taught yet is not asked; the card
// offers its lesson instead (lessons.js intervalPages, run by the page's lesson view).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { walksOf, ivTiers, onNeck, howOf, IV_MAX, HOWS, intervalItems, startNotes, makeIntervalPrompt, startIntervalAttempt, intervalStep, describeMiss, intervalMarks, aName, planStart, keyPcs } from './intervals';
import Score from './songs/Score.jsx';
import HelpLevels from './HelpLevels.jsx';
import Slot, { SetupGroup } from './Slots.jsx';
import { SessionBlock } from './SessionPanel.jsx';
import { Choice, Chips } from './Choice.jsx';
import { keyFifthsFor } from './scales';
import { INTERVALS } from './lessons';
import { intervalNeck, stringName } from './frets';
import { isBlip } from './useInstrumentInput';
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
 * @param {React.ReactNode} [props.inputBar] - connecting a guitar or bass
 * @param {object|null} [props.session] - a practice session's part (PracticePage drillSession): it picks each interval
 */
export default function IntervalDrill({ settings, onSettings, onTier, tonic, scaleId, order, startTier, records, taught, lessonsFirst = true, onAnswer, onLesson, stream, names, onCue, inputBar = null, session = null }) {
    const items = useMemo(() => intervalItems(settings), [settings]);
    const known = (n) => !!taught[`interval|${n}`] || items.some((i) => i.n === n && records[i.id]);
    const ready = useMemo(() => (lessonsFirst ? items.filter((i) => known(i.n)) : items), [items, taught, records, lessonsFirst]); // eslint-disable-line react-hooks/exhaustive-deps
    const waiting = useMemo(() => (onNeck(settings) ? [] : [...new Set(items.map((i) => i.n))].filter((n) => !known(n))), [items, taught, records]); // eslint-disable-line react-hooks/exhaustive-deps
    const views = useMemo(() => Object.fromEntries(items.map((i) => [i.id, records[i.id] ?? newRecord(Math.min(startTier, IV_MAX))])), [items, records, startTier]);
    const starts = useMemo(() => startNotes(tonic === 'all' ? 0 : tonic, scaleId, tonic === 'all' ? 'all' : settings.from), [tonic, scaleId, settings.from]);
    const key = useMemo(() => (tonic === 'all' ? null : keyPcs(tonic, scaleId)), [tonic, scaleId]);
    const inKey = settings.inKey !== false && !!key, walk = settings.walk !== false;

    const [current, setCurrent] = useState(null); // { item, place: { start, count }, hints, scored }
    const [upcoming, setUpcoming] = useState(null); // the next one, as it would start: { item, place }
    const [feedback, setFeedback] = useState(null); // { result, prompt, change }
    const [heard, setHeard] = useState({ at: 0, slip: null }); // on the neck: notes of the run got so far, the last wrong one
    const attempt = useRef(null), timer = useRef(0);
    const live = useRef({});
    const make = (c, tier) => makeIntervalPrompt(c.item, tier, c.place.start % 12, names, c.place);
    const prompt = useMemo(() => (current ? make(current, shownTier(views[current.item.id], current.hints)) : null), [current, views, names]); // eslint-disable-line react-hooks/exhaustive-deps
    const nextPrompt = useMemo(() => (upcoming ? make(upcoming, shownTier(views[upcoming.item.id], 0)) : null), [upcoming, views, names]); // eslint-disable-line react-hooks/exhaustive-deps
    const range = (walksOf(settings)[settings.range] ?? walksOf(settings).home).range;
    const neck = onNeck(settings) ? settings.instrument : null, TIERS = ivTiers(settings);
    live.current = { neck, current, upcoming, feedback, prompt, ready, views, starts, order, key, inKey, walk, range, session };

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
        setFeedback(null); setHeard({ at: 0, slip: null }); attempt.current = null;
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
        if (fb?.result.ok) { if (!live.current.neck && e.type === 'off' && stream.held().length === 0) askNext(); return; }
        let a = attempt.current;
        if (!a || a.result) { if (e.type !== 'on') return; a = startIntervalAttempt(p.target, { forgiving: !!live.current.neck }); setFeedback(null); }
        // a wrong note gone at once was the hand muting the string: taken back
        const before = a.slips.length;
        a = intervalStep(a, isBlip(e) && a.slips.at(-1)?.played.at(-1) === e.midi && a.lastOn === e.midi ? { ...e, type: 'cancel' } : e);
        attempt.current = a;
        if (live.current.neck) { const got = a.pressed.length; setHeard((h) => ({ at: got, slip: a.slips.length > before ? a.slips.at(-1) : a.slips.length < before || got !== h.at ? null : h.slip })); }
        if (!a.result) return;
        let change = null;
        if (!cur.scored) {
            change = onAnswer(cur.item, { ok: a.result.ok && !(a.result.slips > 1), clean: a.result.clean, hinted: cur.hints > 0 });
            setCurrent({ ...cur, scored: true });
        }
        setFeedback({ result: a.result, prompt: p, change });
        // a melodic answer ends on a key down: if everything is already up, move on after a moment
        // a string rings on: the neck does not wait for it to stop
        if (a.result.ok && (live.current.neck || stream.held().length === 0)) { clearTimeout(timer.current); timer.current = setTimeout(askNext, live.current.neck ? 1100 : 700); }
    }), [stream, askNext, onAnswer]);
    useEffect(() => () => clearTimeout(timer.current), []);

    const result = feedback?.result, showing = feedback?.prompt ?? prompt;
    useEffect(() => {
        if (!showing) { onCue({}); return; }
        const marks = result ? intervalMarks(showing, result) : {};
        const fret = neck ? { fret: intervalNeck(showing, neck, names, { show: !!result, at: heard.at }) } : {}; // an answer, right or wrong, is followed by where it was
        onCue({ ...(result?.ok ? { chordRoot: showing.from } : showing.cue), marks, ...fret });
    }, [showing, result, neck, heard.at]); // eslint-disable-line react-hooks/exhaustive-deps

    // the player's own level (or the offer waved away): this interval is asked again at it
    const pick = (tier) => { if (!current) return; onTier(current.item, tier); setFeedback(null); setHeard({ at: 0, slip: null }); attempt.current = null; };
    const record = current ? views[current.item.id] : null;
    const rows = settings.dir === 'both' ? ['up', 'down'] : [settings.dir];

    return (
        <div className={`pr-card intervals${result ? (result.ok ? ' ok' : ' miss') : ''}`}>
            {session ? <SessionBlock session={session} /> : <Slot name="setup"><IntervalBar settings={settings} onSettings={onSettings} anyKey={tonic === 'all'} /></Slot>}
            {!showing && !session && <div className="pr-empty">
                <div className="pr-prompt long">{items.length ? 'New intervals start with a lesson' : 'Pick some intervals'}</div>
                {items.length > 0 && <>
                    <p className="pr-lesson-text">Each interval is introduced first: how many half steps it is, how it looks and sounds, and playing it once.</p>
                    <div className="pr-actions"><button className="primary" onClick={() => onLesson(waiting.slice(0, 3))}>Start: {waiting.slice(0, 3).map((n) => INTERVALS[n].name).join(', ')}</button></div>
                </>}
            </div>}
            {showing && <>
                <div className="pr-cardhead"><HelpLevels tiers={TIERS} value={showing.tier} offer={record?.offer} disabled={session?.block === 'recall'} onPick={pick} onDismiss={() => pick(null)} />{inputBar}</div>
                <div className={`pr-prompt${showing.cue.title.length > 22 ? ' long' : ''}`}>{showing.cue.title}</div>
                {showing.cue.text && <div className="pr-sub">{showing.cue.text}</div>}
                <div className="pr-how"><b>{showing.cue.how.label}</b><span>{showing.cue.how.text}</span></div>
                {!neck && settings.sheet !== false && showing.tier < IV_MAX && <IntervalStaff now={showing} next={nextPrompt} played={result ? null : attempt.current?.pressed?.length ?? 0} tonic={tonic === 'all' ? 0 : tonic} scaleId={scaleId} />}
                {nextPrompt && <div className="pr-next-up"><em>Up next</em> {nextPrompt.cue.title}</div>}
                {/* one slot of fixed height: the help before an answer, the verdict after, so nothing below moves */}
                <div className="pr-bottom"><div className="pr-slot">
                    {!result ? (neck && (heard.at || heard.slip) ? <NeckProgress prompt={showing} heard={heard} names={names} instrument={neck} /> : <div className="pr-help">{showing.cue.help}</div>) : <div className="pr-result">
                        <div><strong>{result.ok ? (result.clean ? 'Right' : 'Right, after a correction') : 'Not quite'}</strong>
                            <span className="pr-answer"> · {showing.notes.join(' → ')}{showing.target.offsets ? '' : `, ${aName(showing.item.n)} ${showing.item.dir}`}</span>
</div>
                        <span className="pr-detail">{result.ok ? (showing.target.how === 'together' ? 'let go of the keys for the next one' : 'next one coming') : `${describeMiss(result, showing.target, names)} · play it again`}</span>
                    </div>}
                </div>
                <div className="pr-actions">
                    <button onClick={askNext}>Skip</button>
                    {waiting.length > 0 && !session && <button className="small pr-more" onClick={() => onLesson(waiting.slice(0, 3))}>{waiting.length} new interval{waiting.length > 1 ? 's' : ''} waiting: lesson</button>}
                </div></div>
            </>}
            {items.length > 0 && !session && <Slot name="progress"><SetupGroup title="This drill"><div className="pr-ivgrid">
                {rows.map((dir) => (
                    <div className="pr-row" key={dir}>
                        <span className="pr-rowkey">{dir === 'up' ? '↑' : '↓'}</span>
                        {items.filter((i) => i.dir === dir).map((item) => {
                            const r = views[item.id], locked = lessonsFirst && !known(item.n);
                            return (
                                <button key={item.id} className={`pr-cell${item.id === current?.item.id ? ' now' : ''}${r.seen ? '' : ' new'}${locked ? ' locked' : ''}`}
                                    title={locked ? `${INTERVALS[item.n].name}: not introduced yet. Click for its lesson` : `${INTERVALS[item.n].name} ${dir}: ${TIERS[r.tier].label}${r.seen ? `, ${r.clean} clean of ${r.seen}` : ', not asked yet'}`}
                                    onClick={() => (locked ? onLesson([item.n]) : (setCurrent({ item, place: place(item, endOf(current), current?.place.start ?? null), hints: 0, scored: false }), setFeedback(null), setHeard({ at: 0, slip: null }), (attempt.current = null)))}>
                                    <span>{INTERVALS[item.n].label}</span>
                                    <span className="pr-dots">{TIERS.map((t, k) => <i key={t.id} className={k <= r.tier && r.seen ? 'on' : ''} />)}</span>
                                </button>
                            );
                        })}
                    </div>
                ))}
            </div></SetupGroup></Slot>}
        </div>
    );
}

/** On the neck, note by note: the ones got, the one due (where the level shows it), and a wrong one without starting over. */
function NeckProgress({ prompt, heard, names, instrument }) {
    const { at, slip } = heard, count = prompt.target.count, shown = prompt.tier === 0 && at < count;
    const place = shown ? intervalNeck(prompt, instrument, names, { at }).target : null;
    return <div>
        <div className="pr-nextnote">{prompt.notes.slice(0, at).map((n, i) => <span key={i} className="pr-got">{n} ✓</span>)}
            {place ? `${prompt.notes[at]}: ${stringName(instrument, place.string)}, ${place.fret ? `fret ${place.fret}` : 'open'}` : at ? `now ${aName(prompt.target.offsets ? Math.abs(prompt.target.offsets[at] - prompt.target.offsets[at - 1]) : prompt.target.n)} ${prompt.item.dir}` : `start on ${prompt.notes[0]}`}</div>
        <div className={slip ? 'pr-detail pr-slipped' : 'pr-help'}>{slip ? `That was ${names[((slip.played.at(-1) % 12) + 12) % 12]}. Carry on from here.` : `${at} of ${count}`}</div>
    </div>;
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

/** What to practise, below the card: which intervals, which way, how, and which notes. */
function IntervalBar({ settings, onSettings, anyKey }) {
    const inKey = !anyKey && settings.from !== 'all' && settings.inKey !== false;
    return (
        <SetupGroup title="Exercise">
            <Chips label="Intervals" values={settings.intervals} onChange={(v) => onSettings({ intervals: v })}
                options={Object.entries(INTERVALS).map(([n, iv]) => [+n, iv.label, `${iv.name}, ${n} half step${n > 1 ? 's' : ''}`])} />
                <Choice label="Direction" value={settings.dir} options={[['up', 'Up'], ['down', 'Down'], ['both', 'Both']]} onChange={(v) => onSettings({ dir: v })} />
                <Choice label="How" value={howOf(settings)} options={Object.entries(HOWS).filter(([id]) => id !== 'together' || !onNeck(settings)).map(([id, h]) => [id, h.label, h.text])} onChange={(v) => onSettings({ how: v })} />
                <Choice label="Notes" value={inKey ? 'key' : 'all'} disabled={anyKey}
                    options={[['key', 'In the key', 'Every note asked for belongs to the key and mode: no G♯ in C major. A run climbs by the key\'s own intervals'], ['all', 'All twelve', 'Any start note, and the other note wherever the interval lands']]}
                    onChange={(v) => onSettings(v === 'key' ? { from: 'key', inKey: true } : { from: 'all', inKey: false })}
                    title={anyKey ? 'With all keys, any note' : undefined} />
        </SetupGroup>
    );
}
