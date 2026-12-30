// The scale explorer: the drill's key and mode laid out (user, 2026-12-10). Its notes on the keyboard in their
// interval colours, the step pattern, each degree against the major scale, the chord on each degree, and for a
// mode the parent scale it shares its notes with. A degree picked lights its chord; Play sounds the scale or
// the chord (only when asked).

import React, { useEffect, useMemo, useState } from 'react';
import { describeScale } from './lessons';
import { homeVoicing } from './chords';
import { NECKS } from '../input/positions';

/** The scale, or a chord's notes with the scale faint behind, over the first twelve frets. */
function neckNotes(instrument, root, pcs, names, scale = null) {
    const neck = NECKS[instrument];
    const marks = neck.strings.flatMap((open, string) => Array.from({ length: 13 }, (_, fret) => ({ string, fret, midi: open + fret })))
        .filter((p) => pcs.has(p.midi % 12)).map((p) => ({ ...p, label: names.get(p.midi % 12) }));
    return { neck, root, marks, scale };
}

/**
 * @param {object} props
 * @param {string|null} [props.instrument] - 'guitar' | 'bass': the neck in place of the keys
 * @param {number} props.tonic
 * @param {string} props.scaleId
 * @param {number} props.size - 3 or 4: which chords to list
 * @param {(cue: object) => void} props.onCue - what the keyboard shows
 * @param {(notes: number[], arpeggio: boolean) => void} props.onSound
 */
export default function ScaleView({ instrument = null, tonic, scaleId, size, onCue, onSound }) {
    const s = useMemo(() => describeScale(tonic, scaleId), [tonic, scaleId]);
    const [pick, setPick] = useState(null);
    const scaleKeys = useMemo(() => [...s.degrees.map((d) => 60 + tonic + d.semis), 72 + tonic], [s, tonic]);
    const noteNames = new Map(s.degrees.map((d, i) => [(tonic + d.semis) % 12, s.names[i]])), scalePcs = new Set(noteNames.keys());
    const onNeck = (root, pcs, scale) => (instrument ? { fret: neckNotes(instrument, root, pcs, noteNames, scale) } : {});
    const chordOf = (d) => (size >= 4 ? d.seventh : d.triad);

    useEffect(() => { setPick(null); }, [tonic, scaleId]);
    useEffect(() => {
        if (pick === null) { onCue({ outline: scaleKeys, root: [scaleKeys[0]], chordRoot: tonic, ...onNeck(tonic, scalePcs) }); return; }
        const c = chordOf(s.degrees[pick]);
        onCue({ exact: c.offsets.map((o) => 60 + tonic + o), dim: scaleKeys, chordRoot: c.root, ...onNeck(c.root, new Set(c.offsets.map((o) => (tonic + o) % 12)), [...scalePcs]) });
    }, [pick, s, size, instrument]); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <div className="pr-card scale">
            <div className="pr-lesson-top"><span className="pr-eyebrow">The scale</span></div>
            <div className="pr-prompt">{s.key}</div>
            <div className="pr-sub">{s.names.join('  ')}</div>
            <p className="pr-lesson-text">
                Steps between its notes: <b className="pr-steps-text">{s.stepNames.join(' ')}</b> (W a whole step, two {instrument ? 'frets' : 'keys'}; H a half step, the next {instrument ? 'fret' : 'key'}).
                {s.altered.length ? <> Against the major scale on the same note it has {s.altered.join(', ')}.</> : <> It is the major scale itself.</>}
                {s.parent && <> It uses the same notes as {s.parent.key}, starting from its {['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th'][s.parent.mode]} note.</>}
            </p>
            <div className="pr-degrees">
                {s.degrees.map((d) => {
                    const c = chordOf(d);
                    return (
                        <button key={d.k} className={`pr-degree${pick === d.k ? ' now' : ''}${d.altered ? ' altered' : ''}`} onClick={() => setPick(pick === d.k ? null : d.k)}
                            title={`${c.symbol}: ${c.names.join(' ')}`}>
                            <span className="pr-deg">{d.degree}</span>
                            <span className="pr-degname">{d.name}</span>
                            <span className="pr-degnum">{c.numeral}</span>
                            <span className="pr-degsym">{c.symbol}</span>
                        </button>
                    );
                })}
            </div>
            <p className="pr-help">{pick === null
                ? 'Pick a degree to see the chord built on it: every other note of the scale from there.'
                : (() => { const d = s.degrees[pick], c = chordOf(d); return `${c.numeral} · ${c.symbol}: ${c.names.join(' ')}, built on the ${d.degree} of ${s.key}${d.quality ? `, ${d.quality}` : ''}.`; })()}</p>
            <div className="pr-actions">
                <button onClick={() => onSound(scaleKeys, true)}>Play the scale</button>
                {pick !== null && <button onClick={() => { const c = chordOf(s.degrees[pick]); onSound(homeVoicing(c), false); }}>Play the chord</button>}
                {pick !== null && <button onClick={() => setPick(null)}>Show the whole scale</button>}
            </div>
        </div>
    );
}
