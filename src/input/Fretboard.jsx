// The neck, high string on top as the player looks down at it. Marks are the prompt's notes (coloured by
// interval from the root, the current target ringed), and the detected note at every place it can be
// fretted: filled where it falls inside the prompt's frets, outlined elsewhere.

import React from 'react';
import { getIntervalColor, getIntervalLabel } from '../labs/piano/intervals';
import { placesOf } from './positions';

const INLAYS = [3, 5, 7, 9, 15, 17, 19, 21];
const FRET_W = 46, STRING_H = 26, PAD_X = 34, PAD_Y = 18;

export default function Fretboard({ neck, marks = [], target = null, detected = null, root = 0, window: fretWindow = null }) {
    const strings = neck.strings.length, width = PAD_X * 2 + FRET_W * (neck.frets + 0.5), height = PAD_Y * 2 + STRING_H * (strings - 1);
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
            {marks.map((m, i) => {
                const isTarget = target && m.string === target.string && m.fret === target.fret, interval = ((m.midi - root) % 12 + 12) % 12;
                return (
                    <g key={`${m.string}:${m.fret}:${i}`} className={`fb-mark${isTarget ? ' target' : ''}${m.done ? ' done' : ''}`} transform={`translate(${x(m.fret)} ${y(m.string)})`}>
                        {isTarget && <circle className="fb-ring" r="15" />}
                        <circle r="10.5" fill={getIntervalColor(interval)} />
                        <text dy="3.6">{getIntervalLabel(interval)}</text>
                    </g>
                );
            })}
            {detectedPlaces.map((p) => <circle key={`d${p.string}:${p.fret}`} className={`fb-detected${inWindow(p.fret) || !fretWindow ? ' near' : ''}`} cx={x(p.fret)} cy={y(p.string)} r="13" />)}
        </svg>
    );
}
