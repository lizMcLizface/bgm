// The scale and pattern drill in the card area (scales.js). Wait-for-me: each run waits for the player, and is
// judged note by note; a wrong key is a slip, marked red, and the run waits at that note for the right one (with
// "Start over after a wrong key" on, a slip ends the run as before). A clean run reports how even it was and
// moves on; a run with slips stays on the card to go again, or Skip. On the beat: the run goes against the
// metronome (useTimedLine.js) at the item's own tempo, which climbs to the target (tempoLadder.js); the few notes a
// pass went wrong at can be looped on their own, slower, until they hold at full tempo. The keyboard's (or the
// fretboard's) cue and marks go up to the page through onCue. Guitar and bass (frets.js) share all of it.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Choice, Toggle } from './Choice.jsx';
import HelpLevels from './HelpLevels.jsx';
import Slot, { SetupGroup } from './Slots.jsx';
import BandBar from './BandBar.jsx';
import { chordsAlong } from './backing';
import { SessionBlock } from './SessionPanel.jsx';
import { arpChord, tiersFor, isFret, inputLag, SC_MAX, DEFAULT_SC, PATTERNS, HANDS, ARP_DEGREES, ARP_SHAPES, DEFAULT_ARP, groupSize, patternLabel, scaleSong, scaleTitle, scaleItems, makeScalePrompt, startScaleAttempt, scaleStep, progress, liveCue, cueAt, describePass, describeScaleMiss, describeSlips, scaleMarks, evenness, describeEvenness, fingeringLine, STUMBLE } from './scales';
import { FIFTHS, PROGRESSIONS, progressionShort, keyName, describeChord } from './chords';
import { nextItem, newRecord, shownTier } from './mastery';
import Score from './songs/Score.jsx';
import { DIRECTIONS } from './motions';
import { PATHS, DEFAULT_FRET, NECK_PATTERNS, CHANGES, HOMES, changeSets, stringLetters, neckPatterns, changesOf, pentatonicOf, positionCount, stringName } from './frets';
import { FINGER_NAMES } from './neckFingers';
import NeckRun from './NeckRun.jsx';
import { NECKS } from '../input/positions';
import { isBlip } from './useInstrumentInput';
import { useTimedLine, COUNT_IN } from './useTimedLine';
import { newTempo, climb, clampTempo, TEMPO_STEP } from '../app/session/tempoLadder';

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
 * @param {(item: object, key: string, tempo: object) => void} props.onTempo - keeps an item's tempo (tempoLadder.js) for `key` notes a beat
 * @param {() => Promise<AudioContext|null>} props.ensureAudio
 * @param {Record<string, number>} props.delays - measured key delay per source, ms
 * @param {React.ReactNode} [props.inputBar] - connecting a guitar or bass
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
    // where the run turns round: a scale's top (or bottom) note, for a gap there
    const oneWay = prompt.item.dir === 'up' || prompt.item.dir === 'down';
    const top = oneWay ? n : prompt.item.pattern === 'scale' ? (n - 1) / 2 : -1;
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

/** What to practise, below the card: the pattern and its arpeggio choices, and where on the neck or in which hands. */
function PatternBar({ settings, onSettings, scaleId, metronome }) {
    const arp = { ...DEFAULT_ARP, ...settings.arp };
    const setArp = (patch) => onSettings({ arp: { ...arp, ...patch } });
    const instrument = settings.instrument ?? 'piano', onNeck = isFret(settings);
    const fret = { ...DEFAULT_FRET, ...settings.fret }, setFret = (patch) => onSettings({ fret: { ...fret, ...patch } });
    const picked = onNeck ? neckPatterns(settings) : settings.patterns, one = picked.length === 1;
    const setPatterns = (patterns) => (onNeck ? setFret({ patterns }) : onSettings({ patterns }));
    // chord changes on their own, voice led, are placed by strings and fret: the scale's shapes play no part
    const changes = onNeck && picked.includes('changes'), voiced = changes && fret.chords === 'voiced', placed = voiced && one;
    const sets = changes ? changeSets(instrument, fret.chords, arp.chord) : [], setName = (set) => set.map((s) => stringLetters(instrument)[s]).join(' ');
    const patternRow = (label, list) => (
        <span className="pr-choice"><em>{label}</em><span className="pr-choice-buttons">
            {list.map(([id, p]) => {
                const on = picked.includes(id);
                return <button key={id} type="button" title={`${p.text}${one ? '' : ' (click to practise only this; shift-click to mix it in or out)'}`} className={on ? 'on' : ''} aria-pressed={on}
                    onClick={(e) => {
                        if (e.shiftKey) { const next = on ? picked.filter((x) => x !== id) : [...picked, id]; if (next.length) setPatterns(next); }
                        else setPatterns([id]);
                    }}>{p.label}</button>;
            })}
        </span></span>
    );
    const penta = pentatonicOf(scaleId), positions = positionCount(scaleId, fret.notes);
    const beat = settings.play === 'timed';
    return <>
        <SetupGroup title="Exercise">
            <Choice label="Timing" value={settings.play ?? 'wait'} onChange={(v) => onSettings({ play: v })}
                options={[['wait', 'Wait for me', 'The run waits for each note'], ['timed', 'On the beat', 'Against the metronome, at a tempo that climbs as you play it clean']]} />
            {onNeck ? <>
                {patternRow('Play', Object.entries(NECK_PATTERNS).filter(([, p]) => !p.steps))}
                {picked.includes('changes') && <Choice wrap label="Progression" value={fret.progression} options={Object.entries(PROGRESSIONS).map(([id, p]) => [id, progressionShort(p), p.label])} onChange={(v) => setFret({ progression: v })} />}
                {changes && <Choice label="Chords" value={fret.chords} options={Object.entries(CHANGES).map(([id, c]) => [id, c.label, c.text])} onChange={(v) => setFret({ chords: v })} />}
                {changes && <Choice label="Rounds" value={fret.rounds} options={[1, 2, 4].map((n) => [n, String(n)])} onChange={(v) => setFret({ rounds: v })} title="How often the progression goes round without a stop. The next run then carries on from where this one ended" />}
                {patternRow('Step patterns', Object.entries(NECK_PATTERNS).filter(([, p]) => p.steps))}
            </> : patternRow('Pattern', Object.entries(PATTERNS))}
            {(picked.includes('arpeggio') || (onNeck && picked.includes('changes'))) && <>
                {picked.includes('arpeggio') && <Choice label="Which chords" value={arp.degrees} options={Object.entries(ARP_DEGREES).map(([id, d]) => [id, d.label])} onChange={(v) => setArp({ degrees: v })}
                    title="Which chords of the key: the key chord, the three main chords, or the chord on every scale degree (each its own run)" />}
                <Choice label="Chord size" value={arp.chord} options={[[3, 'Triads'], [4, 'Sevenths']]} onChange={(v) => setArp({ chord: v, inv: Math.min(arp.inv, v - 1) })} />
                {!onNeck && <Choice label="From" value={arp.inv} options={[[0, 'Root'], [1, '3rd'], [2, '5th'], ...(arp.chord === 4 ? [[3, '7th']] : [])]} onChange={(v) => setArp({ inv: v })}
                    title="Root position, or an inversion: the arpeggio starts on the chord's 3rd, 5th or 7th" />}
                {!onNeck && <Choice label="Shape" value={arp.shape} options={Object.entries(ARP_SHAPES).map(([id, x]) => [id, x.label])} onChange={(v) => setArp({ shape: v })}
                    title={Object.values(ARP_SHAPES).map((x) => `${x.label}: ${x.text}`).join('. ')} />}
            </>}
            {!(onNeck && fret.path === 'shift' && !changes) && <Choice label="Direction" value={settings.dir ?? 'updown'} options={Object.entries(DIRECTIONS).map(([id, d]) => [id, d.label])} onChange={(v) => onSettings({ dir: v })} />}
        </SetupGroup>
        {onNeck ? <SetupGroup title="On the neck">
            {(voiced || (changes && fret.path !== 'string' && sets.length > 1)) && <Choice label="Strings" value={voiced ? Math.min(fret.voiceStrings, sets.length - 1) : fret.lineStrings} onChange={(v) => setFret(voiced ? { voiceStrings: v } : { lineStrings: v })}
                options={[...(voiced ? [] : [['all', 'All']]), ...sets.map((set, i) => [i, setName(set)])]} title="Which strings the chords are played on" />}
            {voiced && <Choice label="Around fret" value={fret.home} options={HOMES} onChange={(v) => setFret({ home: v })} title="The chords stay near this fret" />}
            {!placed && <><Choice label="Path" value={fret.path} options={Object.entries(PATHS).map(([id, p]) => [id, p.label, p.text])} onChange={(v) => setFret({ path: v })} />
            {fret.path === 'string'
                ? <Choice label="String" value={fret.string === 'all' ? 'all' : Math.min(fret.string, NECKS[instrument].strings.length - 1)} onChange={(v) => setFret({ string: v })}
                    options={[...NECKS[instrument].strings.map((_, s) => [s, stringName(instrument, s).replace(' string', '')]), ['all', 'All', 'Each string in turn']]} />
                : <Choice label="Position" value={fret.position === 'all' ? 'all' : Math.min(fret.position, positions - 1)} onChange={(v) => setFret({ position: v })}
                    options={[...Array.from({ length: positions }, (_, i) => [i, String(i + 1), `Starting on the scale's note ${i + 1} on the lowest string`]), ['all', 'All', 'Each position in turn']]} />}
            {fret.path !== 'string' && <Choice label="Frets" value={fret.octave} options={[[0, 'Low'], [1, 'High', 'Twelve frets up, where the neck has room']]} onChange={(v) => setFret({ octave: v })} />}
            {penta && picked.some((p) => p !== 'arpeggio' && p !== 'changes') && <Choice label="Notes" value={fret.notes === 'penta' ? 'penta' : 'full'} onChange={(v) => setFret({ notes: v })}
                options={[['full', 'Whole scale'], ['penta', 'Pentatonic', 'The five-note scale inside this one. Chords keep to the whole scale']]} />}</>}
        </SetupGroup> : <SetupGroup title="Hands">
            <Choice label="Hands" value={settings.hands} options={[['right', 'Right'], ['left', 'Left'], ['both', 'Together'], ['contrary', 'Contrary']]} onChange={(v) => onSettings({ hands: v })}
                title={Object.values(HANDS).join('. ')} />
            <Choice label="Range" value={settings.hands === 'contrary' ? 1 : settings.octaves} options={[[1, '1 octave'], [2, '2 octaves']]} onChange={(v) => settings.hands !== 'contrary' && onSettings({ octaves: v })}
                title="Contrary motion is kept to one octave so both hands stay on the keyboard" />
        </SetupGroup>}
        {beat && <SetupGroup title="Metronome and band">{metronome}</SetupGroup>}
    </>;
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

/**
 * A pass against the metronome as a picture, a column per note: how late (up) or early (down) it came against its
 * beat, a cross where it was missed, a dot under it for an extra press nearby.
 */
export function BeatStrip({ pass, prompt }) {
    const step = 22, x0 = 70, H = 26, w = x0 + pass.steps.length * step, h = H * 2 + 26;
    const colour = { on: '#5fbf7a', close: '#a9c25a', off: '#e8b04a' };
    const name = (i) => prompt.names[((prompt.steps[i][prompt.steps[i].length - 1] % 12) + 12) % 12];
    return (
        <div className="pr-rhythm">
            <svg viewBox={`0 0 ${w} ${h}`} style={{ maxWidth: w * 1.3 }}>
                <text x={0} y={H + 4} fontSize={11} fill="currentColor" opacity={0.75}>the beat</text>
                <text x={0} y={H - 12} fontSize={9} fill="currentColor" opacity={0.5}>late</text>
                <text x={0} y={H + 20} fontSize={9} fill="currentColor" opacity={0.5}>early</text>
                <line x1={x0} x2={w} y1={H} y2={H} stroke="currentColor" opacity={0.35} />
                {pass.steps.map((s, i) => {
                    const x = x0 + i * step + step / 2, ms = Math.round((s.offset ?? 0) * 1000);
                    const len = Math.max(-1, Math.min(1, (s.offset ?? 0) / (pass.spacing / 2))) * (H - 4);
                    const extra = pass.extras.filter((at) => at === i).length;
                    return (
                        <g key={i}>
                            <title>{`${ordinalName(i + 1)}, ${name(i)}: ${s.status === 'missed' ? 'missed' : s.status === 'on' ? 'on the beat' : `${Math.abs(ms)} ms ${ms > 0 ? 'late' : 'early'}`}${extra ? `, ${extra} extra` : ''}`}</title>
                            <rect x={x - step / 2} y={0} width={step} height={h - 14} fill="transparent" />
                            {s.status === 'missed'
                                ? <path d={`M${x - 5} ${H - 5}l10 10m0 -10l-10 10`} stroke="#e2574c" strokeWidth={2.5} />
                                : <rect x={x - 5} y={len > 0 ? H - len : H} width={10} height={Math.max(2, Math.abs(len))} rx={2} fill={colour[s.status]} />}
                            {extra > 0 && <circle cx={x} cy={H * 2 + 4} r={3} fill="#e2574c" />}
                            <text x={x} y={h - 2} textAnchor="middle" fontSize={10} fill="currentColor" opacity={0.75}>{name(i)}</text>
                        </g>
                    );
                })}
            </svg>
            <small className="pr-muted">Up: late, down: early, against the click. ✕ missed; a red dot: an extra note there.</small>
        </div>
    );
}

/** A round of the trouble spot in words. */
function loopText(pass) {
    const head = `The trouble spot: ${pass.hit ? `${pass.inTime} of ${pass.notes} in time${pass.missed ? `, ${pass.missed} missed` : ''}${pass.extra ? `, ${pass.extra} extra` : ''}` : 'nothing played'}.`;
    if (pass.change === 'target') return `${head} It holds at full tempo: now put it back into the whole run.`;
    return `${head}${pass.change === 'up' ? ` Next: ${pass.next} bpm, up to ${pass.loop.full}.` : pass.change === 'down' ? ` Back to ${pass.next} bpm.` : ''}`;
}

/** A tempo with a button either side. */
const TempoStep = ({ label, value, onChange, title, busy }) => (
    <span className="pr-bpm" title={title}>{label}
        <button type="button" disabled={busy} onClick={() => onChange(clampTempo(value - TEMPO_STEP))} aria-label={`${label} slower`}>−</button>
        <b>{value}</b>
        <button type="button" disabled={busy} onClick={() => onChange(clampTempo(value + TEMPO_STEP))} aria-label={`${label} faster`}>+</button>
    </span>
);

/** How the metronome runs, below the card: the tempo it climbs to, the notes to a beat, the click. */
function MetronomeSettings({ timed, busy, onTimed }) {
    return <>
        {timed.climb && <span className="pr-choice"><em>Target</em><TempoStep label="" value={timed.target} busy={busy} onChange={(v) => onTimed({ target: v })} title="The tempo it climbs to, for every pattern" /></span>}
        <Choice label="Notes a beat" value={timed.notesPerBeat} disabled={busy} options={[1, 2, 3, 4].map((n) => [n, String(n)])} onChange={(v) => onTimed({ notesPerBeat: v })} />
        <div className="pr-toggles">
            <Toggle on={timed.climb} onChange={(v) => onTimed({ climb: v })} title={`A clean pass goes up ${TEMPO_STEP} bpm until the target; two rough ones in a row go back ${TEMPO_STEP}`}>Climb to the target</Toggle>
            <Toggle on={timed.repeat} onChange={(v) => onTimed({ repeat: v })} title="After each pass, count in and go round again">Keep going</Toggle>
            <Toggle on={timed.click} onChange={(v) => onTimed({ click: v })} title="Off: the count and the beat lights stay, the click is silent">Click</Toggle>
            {timed.click && <Toggle on={!!timed.gaps} onChange={(v) => onTimed({ gaps: v })} title="Every second bar goes without click or lights: keep the time yourself, and hear at the next bar whether you did">Quiet bars</Toggle>}
        </div>
    </>;
}

/** Passes on one pattern in a session's tempo part before it moves on. */
const SESSION_PASSES = 3;

/** "Next: G, D string, fret 5, ring finger" */
function nextNote(prompt, at) {
    const p = prompt.places?.[at];
    if (!p || prompt.tier > 0) return null;
    return `${prompt.names[((prompt.steps[at][0] % 12) + 12) % 12]}: ${stringName(prompt.item.instrument, p.string)}, ${p.fret ? `fret ${p.fret}${prompt.showFingers ? `, ${FINGER_NAMES[p.finger]}` : ''}` : 'open'}`;
}

export default function ScaleDrill({ settings, onSettings, onTier, tonic, scaleId, order, records, onAnswer, onTempo, stream, onCue, ensureAudio, delays, inputBar, session = null, band, onBand }) {
    const tonics = useMemo(() => (tonic === 'all' ? FIFTHS : [tonic]), [tonic]);
    // the same list as long as it names the same patterns: a new tempo or click setting must not go back to the first one
    const list = scaleItems(settings, { tonics, scaleId }), listKey = list.map((i) => i.id).join();
    const items = useMemo(() => list, [listKey]); // eslint-disable-line react-hooks/exhaustive-deps
    const startTier = Math.min(settings.startTier ?? 0, SC_MAX);
    const views = useMemo(() => Object.fromEntries(items.map((i) => [i.id, records[i.id] ?? newRecord(startTier)])), [items, records, startTier]);

    const [current, setCurrent] = useState(null); // { item, hints, scored }
    const [attempt, setAttempt] = useState(null);
    const [feedback, setFeedback] = useState(null); // { result, prompt, change, even }
    const [last, setLast] = useState(null); // the previous clean run's report, shown on the next card
    const live = useRef({});
    const fretSet = { ...DEFAULT_FRET, ...settings.fret }, neckOn = isFret(settings), showFingers = neckOn ? fretSet.fingers : settings.fingers !== false;
    const prompt = useMemo(() => (current ? makeScalePrompt(current.item, shownTier(views[current.item.id], current.hints), { fingers: showFingers, dots: fretSet.dots, carry: current.carry }) : null), [current, views, showFingers, fretSet.dots]);
    const timedMode = settings.play === 'timed';
    live.current = { current, attempt, feedback, prompt, items, views, order, strict: settings.strict, timedMode, session };

    // ---- on the beat -----------------------------------------------------------------------------------
    const timed = { ...DEFAULT_SC.timed, ...settings.timed }, tempoKey = String(timed.notesPerBeat);
    const tempo = (current && views[current.item.id]?.tempo?.[tempoKey]) ?? newTempo(timed.start);
    const [pass, setPass] = useState(null); // the last pass: { ...summary, prompt, change, next }
    // the trouble spot on its own: { key, from, to, tempo, full }, only while the same card is up
    const cardKey = `${timedMode}|${current?.item.id}|${prompt?.tier}|${timed.notesPerBeat}`;
    const [loopState, setLoop] = useState(null);
    const loop = loopState?.key === cardKey ? loopState : null, from = loop?.from ?? 0;
    const lineSteps = useMemo(() => (loop ? prompt.steps.slice(loop.from, loop.to + 1) : prompt?.steps ?? []), [loop?.from, loop?.to, !loop, prompt]); // eslint-disable-line react-hooks/exhaustive-deps
    const runBpm = loop ? loop.tempo.bpm : tempo.bpm;
    const runId = `${cardKey}|${loop ? `${loop.from}-${loop.to}` : ''}`;
    // under a scale the bass goes I IV I V a bar each; under an arpeggio it stays on that chord
    const chordAt = useMemo(() => {
        const item = current?.item;
        if (!item) return null;
        if (item.pattern === 'changes') {
            const beats = (item.strings && item.chords === 'voiced' ? item.strings.length : 4) / timed.notesPerBeat;
            return Number.isInteger(beats) ? chordsAlong(changesOf(item), beats) : null; // the bass follows the run's own chords, where they start on a beat
        }
        return chordsAlong(item.pattern === 'arpeggio' ? [arpChord(item)] : [1, 4, 1, 5].map((degree) => describeChord({ tonic: item.tonic, scaleId: item.scaleId, degree, size: 3 })), 4);
    }, [current?.item, timed.notesPerBeat]);
    const line = useTimedLine({
        band, chordAt, id: runId, steps: lineSteps, anyOctave: !!prompt?.target.anyOctave, bpm: runBpm, notesPerBeat: timed.notesPerBeat, click: timed.click, gaps: timed.click && timed.gaps, ensureAudio, stream, delays, lag: inputLag(settings),
        onPass: (summary) => {
            if (loop) { // practice inside the pattern: it neither scores the pattern nor moves its tempo
                const shown = { ...summary, prompt: { ...prompt, steps: lineSteps }, loop };
                if (!summary.hit && !summary.extra) { setPass({ ...shown, change: null }); return false; }
                const out = climb(loop.tempo, summary.outcome, { target: loop.full, played: summary.bpm });
                setPass({ ...shown, change: out.change, next: out.tempo.bpm });
                if (out.change === 'target') { keepPass.current = true; setLoop(null); return false; }
                setLoop({ ...loop, tempo: out.tempo });
                return true;
            }
            if (!summary.hit && !summary.extra) { setPass({ ...summary, prompt, change: null, next: tempo.bpm }); return false; } // nobody there: no answer, and no more rounds
            onAnswer(current.item, { ok: summary.outcome !== 'rough', clean: summary.outcome === 'clean', hinted: false });
            const out = climb(tempo, summary.outcome, { target: timed.target, auto: timed.climb, played: summary.bpm });
            onTempo(current.item, tempoKey, out.tempo);
            setPass({ ...summary, prompt, change: out.change, next: out.tempo.bpm });
            if (session) { // a few passes on each pattern, and none started once the time is up
                session.onRun({ count: summary.notes, clean: summary.inTime, bpm: summary.bpm });
                passes.current++;
                if (session.over() || passes.current >= SESSION_PASSES) return false;
            }
            return timed.repeat && !(timed.climb && out.change === 'target');
        },
    });
    // a session's clock runs through a run and the rests inside it
    const passes = useRef(0), running = !!line.view || line.waiting;
    useEffect(() => { live.current.session?.onRunning(running); return () => live.current.session?.onRunning(false); }, [running]);
    // a new card clears the last pass, but the end of a loop leaves its result up; a loop just asked for starts itself
    const keepPass = useRef(false), autoStart = useRef(false);
    useEffect(() => {
        if (keepPass.current) keepPass.current = false; else setPass(null);
        if (autoStart.current) { autoStart.current = false; line.start(); }
    }, [runId]); // eslint-disable-line react-hooks/exhaustive-deps
    const startLoop = (spot) => {
        // a note of lead-in and one after, at least four
        const n = prompt.steps.length, a = Math.max(0, Math.min(spot.from - 1, n - 4)), b = Math.min(n - 1, Math.max(spot.to + 1, a + 3)), full = pass?.bpm ?? tempo.bpm;
        autoStart.current = true;
        setLoop({ key: cardKey, from: a, to: b, full, tempo: newTempo(clampTempo(full - 2 * TEMPO_STEP)) });
    };

    const ask = useCallback((lastId = null, end = null) => {
        const { items: list, views: v, order: o, session: s } = live.current;
        const item = s ? s.next(lastId) : nextItem(list, v, lastId, o);
        passes.current = 0;
        // the progression again: on from where the last round ended
        setCurrent(item ? { item, hints: 0, scored: false, carry: item.id === lastId ? end : null } : null);
        setFeedback(null); setAttempt(null);
    }, []);
    const askNext = useCallback(() => ask(live.current.current?.item.id ?? null), [ask]);
    useEffect(() => { ask(); }, [items, session?.key, ask]);

    const timer = useRef(0);
    useEffect(() => () => clearTimeout(timer.current), []);
    useEffect(() => stream.subscribe((e) => {
        const { current: cur, prompt: p, feedback: fb } = live.current;
        // a wrong note gone at once was the hand muting the string: taken back
        const slip = live.current.attempt?.slips?.at(-1);
        if (isBlip(e) && slip?.wrong === e.midi) e = { ...e, type: 'cancel' };
        if (!cur || !p || (e.type !== 'on' && e.type !== 'cancel') || fb?.result.clean || live.current.timedMode) return;
        let a = live.current.attempt;
        if (e.type === 'cancel') { if (a && !a.result) { a = scaleStep(a, e); live.current.attempt = a; setAttempt(a); } return; }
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
            timer.current = setTimeout(() => ask(cur.item.id, p.end), p.end ? 700 : 1600);
        }
    }), [stream, ask, onAnswer]);

    const result = feedback?.result, showing = feedback?.prompt ?? prompt;
    useEffect(() => {
        if (!showing) { onCue({}); return; }
        if (timedMode) { onCue({ ...cueAt(showing, from + (line.view?.at ?? 0)), marks: line.view?.wrong != null ? { [line.view.wrong]: 'wrong' } : {} }); return; }
        const marks = result ? scaleMarks(result) : {};
        if (result?.clean) { onCue({ ...(showing.places ? { fret: cueAt(showing, showing.steps.length).fret } : {}), marks, chordRoot: showing.item.tonic, tonic: showing.item.tonic }); return; }
        const cue = liveCue(showing, result ? null : attempt); // after a run ends, the next key starts it again from the top
        // mid-run only the last key, so the next one stays visible: red when it was a slip
        const lastKey = attempt?.played[attempt.played.length - 1], slipped = attempt?.slips?.length && attempt.slips[attempt.slips.length - 1].wrong === lastKey;
        onCue({ ...cue, marks: result ? marks : lastKey != null ? { [lastKey]: slipped ? 'wrong' : 'right' } : {} });
    }, [showing, result, attempt, timedMode, from, line.view?.at, line.view?.wrong]); // eslint-disable-line react-hooks/exhaustive-deps

    // changing how it is played starts the card afresh
    useEffect(() => { clearTimeout(timer.current); setFeedback(null); setAttempt(null); }, [timedMode]);

    const pick = (tier) => { if (!current) return; onTier(current.item, tier); setFeedback(null); setAttempt(null); };
    const record = current ? views[current.item.id] : null;
    const done = timedMode ? from + (line.view?.at ?? 0) : attempt && !attempt.result ? progress(attempt).step : 0;
    const run = useMemo(() => (showing && (showing.places ? fretSet.staff : settings.sheet !== false) ? scaleSong(showing) : null), [showing, settings.sheet, fretSet.staff]);
    const missedNow = line.view?.missed.map((i) => i + from) ?? (pass?.hit ? pass : null)?.steps.flatMap((s, i) => (s.status === 'missed' ? [i + (pass.loop?.from ?? 0)] : [])), missedKey = missedNow?.join() ?? '';
    const slips = useMemo(() => (timedMode ? (missedKey ? missedKey.split(',').map((at) => ({ at: Number(at) })) : []) : (result ?? attempt)?.slips ?? []), [timedMode, missedKey, result, attempt]);
    const slipStarts = useMemo(() => new Set(slips.map((x) => run?.startOf(x.at))), [slips, run]);
    const staffHands = showing ? (showing.steps[0].length > 1 ? null : [showing.item.hands === 'left' || showing.item.instrument === 'bass' ? 'left' : 'right']) : null;

    const metronome = <>
        <MetronomeSettings timed={timed} busy={!!line.view || line.waiting} onTimed={(patch) => onSettings({ timed: { ...timed, ...patch } })} />
        {onBand && <BandBar band={band} onBand={onBand} />}
    </>;
    return (
        <div className={`pr-card scales${isFret(settings) ? ' frets' : ''}${result ? (result.clean ? ' ok' : result.ok ? '' : ' miss') : ''}`}>
            {session && <SessionBlock session={session} />}
            <Slot name="setup">{session ? timedMode && <SetupGroup title="Metronome and band">{metronome}</SetupGroup> : <PatternBar settings={settings} onSettings={onSettings} scaleId={scaleId} metronome={metronome} />}</Slot>
            {!showing && <div className="pr-empty"><div className="pr-prompt long">Pick a pattern</div></div>}
            {showing && <>
                <div className="pr-cardhead"><HelpLevels tiers={tiersFor(showing.item)} value={showing.tier} offer={record?.offer} disabled={session?.block === 'recall'} onPick={pick} onDismiss={() => pick(null)} />{inputBar}</div>
                <div className="pr-title-row"><div className={`pr-prompt${showing.cue.title.length > 22 ? ' long' : ''}`}>{showing.cue.title}</div><div className="pr-sub">{showing.cue.text}</div></div>
                <div className="pr-how"><b>{showing.cue.how.label}</b><span>{showing.cue.how.text}</span></div>
                {!showing.places ? <RunLine prompt={showing} at={result ? (result.clean ? showing.steps.length : -1) : done} slips={slips} fingers={showFingers} />
                    : fretSet.tab && <NeckRun prompt={showing} at={result ? (result.clean ? showing.steps.length : -1) : done} slips={slips} />}
                {run && showing.tier <= 1 && <Score song={run.song} at={result ? null : run.startOf(done)} missed={slipStarts} hands="both" fingers={showFingers && !showing.places ? run.fingers : null} staves={staffHands} />}
                {timedMode ? <>
                    <div className="pr-bottom"><div className="pr-slot">
                        {line.view ? <>
                            <div className="pr-beats" aria-label={`beat ${(line.view.beat % COUNT_IN) + 1}`}>
                                {Array.from({ length: COUNT_IN }, (_, i) => <i key={i} className={`${i === 0 ? 'down' : ''}${line.view.beat >= 0 && !line.view.quiet && line.view.beat % COUNT_IN === i ? ' now' : ''}`} />)}
                                {line.view.quiet && <span className="pr-countin">quiet bar</span>}
                                {line.view.countIn > 0 && <span className="pr-countin">count-in {line.view.countIn}</span>}
                            </div>
                            <div className="pr-help">{loop ? 'Trouble spot · ' : ''}{runBpm} bpm · {line.view.hit} of {lineSteps.flat().length}{line.view.missed.length ? ` · ${line.view.missed.length} missed` : ''}{line.view.extra ? ` · ${line.view.extra} extra` : ''}</div>
                        </> : pass ? <div className="pr-result">
                            <strong>{!pass.hit && !pass.extra ? 'Stopped' : pass.outcome === 'clean' ? `Clean at ${pass.bpm} bpm` : pass.outcome === 'fair' ? `Through at ${pass.bpm} bpm` : `Rough at ${pass.bpm} bpm`}</strong>
                            <span className="pr-detail">{pass.loop ? loopText(pass) : describePass(pass, showing)}{pass.loop ? '' : pass.change === 'up' ? ` Next: ${pass.next} bpm.` : pass.change === 'down' ? ` Two rough passes: back to ${pass.next} bpm.` : pass.change === 'target' ? ' That is the target: raise it, or go on to the next pattern.' : ''}</span>
                        </div> : <div className="pr-help">After a count of {COUNT_IN}, play {timed.notesPerBeat === 1 ? 'a note' : `${timed.notesPerBeat} notes`} to each beat.{tempo.best ? ` Fastest clean pass so far: ${tempo.best} bpm.` : ''}</div>}
                    </div>
                    {pass?.hit > 0 && !line.view && <Slot name="report"><BeatStrip pass={pass} prompt={pass.prompt} /></Slot>}
                    <div className="pr-actions">
                        <TempoStep label="Tempo" value={tempo.bpm} busy={!!line.view || line.waiting} onChange={(bpm) => onTempo(current.item, tempoKey, { ...tempo, bpm, rough: 0 })} title="This pattern's own tempo in this key, in beats a minute" />
                        {line.view || line.waiting ? <button onClick={line.stop}>Stop</button> : <button className={session && passes.current >= SESSION_PASSES ? '' : 'primary'} onClick={line.start}>{pass?.loop && !loop ? 'Play the whole run' : pass ? 'Again' : 'Start'}</button>}
                        {!loop && !pass?.loop && pass?.hit > 0 && pass.spot && <button onClick={() => startLoop(pass.spot)} title={`Only the notes around it, ${2 * TEMPO_STEP} bpm slower, climbing back as they come out clean`}>Loop the trouble spot</button>}
                        {loop && <button onClick={() => setLoop(null)}>Back to the whole run</button>}
                        <button className={session && passes.current >= SESSION_PASSES ? 'primary' : ''} onClick={askNext}>Next pattern</button>
                    </div></div>
                </> : <>
                <div className="pr-bottom"><div className="pr-slot">
                {!result && nextNote(showing, done) && <div className="pr-nextnote">{nextNote(showing, done)}</div>}
                {!result && <div className="pr-help">{attempt ? `${done} of ${showing.steps.length}${attempt.slips?.length ? ` · ${attempt.slips.length} slip${attempt.slips.length > 1 ? 's' : ''}, keep going` : ''}` : showing.cue.help}</div>}
                {result && <div className="pr-result">
                    <strong>{result.clean ? 'Right' : result.ok ? `Through, with ${result.slips.length} slip${result.slips.length > 1 ? 's' : ''}` : result.slips?.length && result.wrong == null ? 'Through, but rough' : 'Not quite'}</strong>
                    {result.clean ? <span className="pr-detail">{feedback.even || 'clean run'}</span>
                        : result.wrong == null ? <span className="pr-detail">{describeSlips(result.slips, showing)} · play it again for a clean run, or Skip</span>
                        : <span className="pr-detail">{describeScaleMiss(result, showing)} · start again from the top</span>}
                </div>}
                </div>
                {last && <Slot name="report"><div className="pr-help">Last run, {last.title}: {last.even || 'clean'}<RhythmStrip e={last.timing} prompt={last.prompt} vels={last.vels} /></div></Slot>}
                <div className="pr-actions">
                    <button onClick={() => { setFeedback(null); setAttempt(null); }} disabled={!attempt}>Restart</button>
                    <button onClick={askNext}>Skip</button>
                </div></div>
                </>}
            </>}
            {items.length > 1 && !session && <Slot name="progress"><SetupGroup title="This drill"><div className="pr-ivgrid scales">
                {tonics.map((t) => (
                    <div className="pr-row" key={t}>
                        <span className="pr-rowkey wide">{keyName(t, scaleId).split(' ')[0]}</span>
                        {items.filter((i) => i.tonic === t).map((item) => {
                            const r = views[item.id];
                            return (
                                <button key={item.id} className={`pr-cell${item.id === current?.item.id ? ' now' : ''}${r.seen ? '' : ' new'}`}
                                    title={`${scaleTitle(item)}: ${tiersFor(item)[r.tier].label}${r.seen ? `, ${r.clean} clean of ${r.seen}` : ', not asked yet'}`}
                                    onClick={() => { setCurrent({ item, hints: 0, scored: false }); setFeedback(null); setAttempt(null); }}>
                                    <span>{patternLabel(item)}</span>
                                    <span className="pr-dots">{tiersFor(item).map((x, k) => <i key={x.id} className={k <= r.tier && r.seen ? 'on' : ''} />)}</span>
                                </button>
                            );
                        })}
                    </div>
                ))}
            </div></SetupGroup></Slot>}
        </div>
    );
}
