// A chord box, as in a songbook: six strings, the nut or the fret it starts at, dots with the fingers.

import React from 'react';

const W = 13, H = 15, LEFT = 18, TOP = 16;

/** @param {{ grip: { string: number, fret: number, finger?: number }[], strings?: number, label?: string }} props */
export default function ChordBox({ grip, strings = 6, label = '' }) {
    const frets = grip.map((g) => g.fret).filter(Boolean), high = Math.max(...frets, 1), low = high <= 4 ? 1 : Math.min(...frets), rows = Math.max(4, high - low + 1);
    const x = (s) => LEFT + s * W, y = (f) => TOP + (f - low + 0.5) * H, width = LEFT + (strings - 1) * W + 10, height = TOP + rows * H + 4;
    return (
        <svg className="pr-box" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={label}>
            {Array.from({ length: rows + 1 }, (_, r) => <line key={r} className={r === 0 && low === 1 ? 'nut' : ''} x1={x(0)} x2={x(strings - 1)} y1={TOP + r * H} y2={TOP + r * H} />)}
            {Array.from({ length: strings }, (_, s) => <line key={s} x1={x(s)} x2={x(s)} y1={TOP} y2={TOP + rows * H} />)}
            {low > 1 && <text className="fret" x={LEFT - 8} y={y(low) + 3.5}>{low}</text>}
            {Array.from({ length: strings }, (_, s) => {
                const g = grip.find((p) => p.string === s);
                if (!g || !g.fret) return <text key={s} className="open" x={x(s)} y={TOP - 5}>{g ? '○' : '×'}</text>;
                return <g key={s}><circle cx={x(s)} cy={y(g.fret)} r="6" />{g.finger ? <text x={x(s)} y={y(g.fret) + 3.2}>{g.finger}</text> : null}</g>;
            })}
        </svg>
    );
}
