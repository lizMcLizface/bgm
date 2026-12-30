// The neck, high string on top as the player looks down at it. Marks are the prompt's notes (coloured by
// interval from the root, the current target ringed), and the detected note at every place it can be
// fretted: filled where it falls inside the prompt's frets, outlined elsewhere. For a chord, `heard` gives
// each mark what the spectrum hears of it: `live` 0..1 lights the dot as the string sounds, and `verdict`
// ('yes' or 'no', from the last strum's check) puts a tick or a cross on it. A mark may carry its own `label`
// (the navigation's arrows) and `current` (where the player is); `upcoming` marks (the next chord) are faint.
// `wrong` draws the detected note red.
// `compact` draws the frets narrower, so that the whole neck comes out larger: it is always drawn from the nut to the last
// fret (user, 2026-12-30: zooming in on a position moved fret 0 about). `trail` is a line through the next places to play, a mark's `finger`
// a small number beside it.
// `scale` (pitch classes) puts a small faint dot on every place of the neck in the scale, the root's a little stronger.

import React from 'react';
import { getIntervalColor, getIntervalLabel } from '../labs/piano/intervals';
import { placesOf } from './positions';
import './fretboard.css';

const INLAYS = [3, 5, 7, 9, 15, 17, 19, 21];
const FRET_WIDE = 46, FRET_COMPACT = 36, STRING_H = 26, PAD_X = 34, PAD_Y = 18;

export default function Fretboard({ neck, marks = [], target = null, detected = null, root = 0, window: fretWindow = null, heard = null, upcoming = [], scale = null, wrong = false, compact = false, trail = [] }) {
    const FRET_W = compact ? FRET_COMPACT : FRET_WIDE, strings = neck.strings.length, width = PAD_X * 2 + FRET_W * (neck.frets + 0.5), height = PAD_Y * 2 + STRING_H * (strings - 1);
    const x = (fret) => (fret === 0 ? PAD_X - 14 : PAD_X + FRET_W * (fret - 0.5));
    const y = (string) => PAD_Y + STRING_H * (strings - 1 - string);
    const lineX = (fret) => PAD_X + FRET_W * fret;
    const detectedPlaces = detected != null ? placesOf(detected, neck) : [];
    const inWindow = (fret) => fretWindow && fret >= fretWindow[0] && fret <= fretWindow[1];
    const midY = PAD_Y + STRING_H * (strings - 1) / 2;
    return (
        <svg className="fretboard" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Fretboard">
            {fretWindow && <rect className="fb-window" x={lineX(Math.max(0, fretWindow[0] - 1))} y={PAD_Y - 12} width={FRET_W * (fretWindow[1] - Math.max(0, fretWindow[0] - 1))} height={height - 2 * PAD_Y + 24} rx="6" />}
            {INLAYS.filter((f) => f <= neck.frets).map((f) => <circle key={f} className="fb-inlay" cx={x(f)} cy={midY} r="5" />)}
            {[12, 24].filter((f) => f <= neck.frets).map((f) => <g key={f}><circle className="fb-inlay" cx={x(f)} cy={midY - STRING_H} r="5" /><circle className="fb-inlay" cx={x(f)} cy={midY + STRING_H} r="5" /></g>)}
            {Array.from({ length: neck.frets + 1 }, (_, f) => <line key={f} className={f === 0 ? 'fb-nut' : 'fb-fret'} x1={lineX(f)} x2={lineX(f)} y1={PAD_Y - 6} y2={height - PAD_Y + 6} />)}
            {Array.from({ length: neck.frets }, (_, f) => (f + 1) % 2 === 1 || f + 1 === 12 ? <text key={f} className="fb-num" x={x(f + 1)} y={height - 2}>{f + 1}</text> : null)}
            {neck.strings.map((_, s) => <line key={s} className="fb-string" x1={PAD_X} x2={width - 6} y1={y(s)} y2={y(s)} strokeWidth={1 + (strings - 1 - s) * 0.35 + (strings === 4 ? 1 : 0)} />)}
            {scale && neck.strings.flatMap((open, s) => Array.from({ length: neck.frets + 1 }, (_, f) => {
                const pc = ((open + f) % 12 + 12) % 12;
                if (!scale.includes(pc)) return null;
                const interval = ((pc - root) % 12 + 12) % 12;
                return <circle key={`s${s}:${f}`} className={`fb-scale${interval === 0 ? ' root' : ''}`} cx={x(f)} cy={y(s)} r={interval === 0 ? 6 : 4.5} fill={getIntervalColor(interval)} />;
            }))}
            {upcoming.filter((m) => !marks.some((o) => o.string === m.string && o.fret === m.fret)).map((m, i) => (
                <g key={`u${m.string}:${m.fret}:${i}`} className="fb-mark upcoming" transform={`translate(${x(m.fret)} ${y(m.string)})`}>
                    <circle r="9" stroke={getIntervalColor(((m.midi - (m.root ?? root)) % 12 + 12) % 12)} />
                    {m.finger ? <text dy="3.6">{m.finger}</text> : null}
                </g>
            ))}
            {trail.length > 1 && <polyline className="fb-trail" points={trail.map((p) => `${x(p.fret)},${y(p.string)}`).join(' ')} />}
            {marks.map((m, i) => {
                const isTarget = target && m.string === target.string && m.fret === target.fret, interval = ((m.midi - root) % 12 + 12) % 12;
                const h = heard?.[i];
                return (
                    <g key={`${m.string}:${m.fret}:${i}`} className={`fb-mark${isTarget ? ' target' : ''}${m.done ? ' done' : ''}${m.current ? ' current' : ''}${m.kind ? ` ${m.kind}` : ''}`} transform={`translate(${x(m.fret)} ${y(m.string)})`}>
                        {isTarget && <circle className="fb-ring" r="15" />}
                        {h && <circle className="fb-heard" r="15" style={{ opacity: h.live }} />}
                        <circle r="10.5" fill={getIntervalColor(interval)} />
                        {m.current && <circle className="fb-here" r="14" />}
                        <text dy="3.6">{m.label ?? getIntervalLabel(interval)}</text>
                        {m.finger != null && !h?.verdict && <g className="fb-finger" transform="translate(10 -9)"><circle r="6" /><text dy="3">{m.finger || '○'}</text></g>}
                        {h?.verdict && <g className={`fb-verdict ${h.verdict}`} transform="translate(10 -10)"><circle r="6.5" /><text dy="3">{h.verdict === 'yes' ? '✓' : '✗'}</text></g>}
                    </g>
                );
            })}
            {detectedPlaces.map((p) => <circle key={`d${p.string}:${p.fret}`} className={`fb-detected${inWindow(p.fret) || !fretWindow ? ' near' : ''}${wrong ? ' wrong' : ''}`} cx={x(p.fret)} cy={y(p.string)} r="13" />)}
        </svg>
    );
}
