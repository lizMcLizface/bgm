// A progression in every key: how the last change moved the hand, and one button per key with how smoothly it has
// been played through (voiceLeading.js). A key picked starts the progression there.

import React from 'react';
import { keyName, PROGRESSIONS, progressionShort } from './chords';
import { Choice } from './Choice.jsx';
import { describeMove, KEY_ORDERS, keyRound, progressionRecordId, SMOOTH } from './voiceLeading';

const pct = (x) => `${Math.round(100 * x)}%`;

/**
 * @param {object} props
 * @param {object} props.drill - tonic, scaleId, size, progression, keyOrder
 * @param {number[]} props.tonics
 * @param {object|null} props.state - voiceLeading.js playedChord
 * @param {number|null} props.now - the key being asked
 * @param {(tonic: number) => void} [props.onKey]
 */
export default function ProgressionBoard({ drill, tonics, records, state, now, names, onKey, onOrder }) {
    const id = drill.progression ?? 'I-IV-V-I', keys = keyRound(tonics, drill.keyOrder), round = state?.round;
    const rec = (tonic) => records[progressionRecordId({ ...drill, progression: id, tonic })];
    const done = keys.filter((t) => (rec(t)?.best ?? 0) >= SMOOTH).length;
    return (
        <div className="pr-group pr-board">
            <h3>{progressionShort(PROGRESSIONS[id])}{keys.length > 1 ? ` · smooth in ${done} of ${keys.length} keys` : ''}</h3>
            {onOrder && keys.length > 1 && <Choice wrap label="Keys go" value={drill.keyOrder ?? 'fifths'} onChange={onOrder} options={Object.entries(KEY_ORDERS).map(([k, o]) => [k, o.label, o.text])} />}
            <p className="pr-help" aria-live="polite">{round ? `${keyName(round.tonic, drill.scaleId)} played through: ${pct(round.smooth)} smooth, ${round.moved} half steps where ${round.least} would do${round.clean ? ', every chord clean' : ''}.`
                : state?.last ? `Last change: ${describeMove(state.last, names)}.`
                : 'Keep each change small: hold the notes two chords share, and move the others to the nearest one.'}</p>
            <div className="pr-row wrap">
                {keys.map((t) => {
                    const r = rec(t);
                    return (
                        <button key={t} className={`pr-cell${t === now ? ' now' : ''}${r ? '' : ' new'}${(r?.best ?? 0) >= SMOOTH ? ' smooth' : ''}`} disabled={!onKey} onClick={() => onKey(t)}
                            title={r ? `${keyName(t, drill.scaleId)}: played through ${r.seen} time${r.seen > 1 ? 's' : ''}, ${r.clean} clean; smoothest ${pct(r.best)}, last ${pct(r.latest)}` : `${keyName(t, drill.scaleId)}: not played through yet`}>
                            <span>{keyName(t, drill.scaleId).split(' ')[0]}</span><small>{r ? pct(r.best) : '–'}</small>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
