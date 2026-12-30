// The chords of a progression (or of the key) side by side: a chord box each, and the same grips as tab below,
// one strum a column. The grips are the ones the drill will ask for (strums.js gripBook).

import React from 'react';
import ChordBox from './ChordBox.jsx';
import { stringLetters } from './frets';

const COL = 104, ROW = 13, PAD = 9, HEIGHT = PAD * 2 + ROW * 5;
const yOf = (string) => PAD + (5 - string) * ROW;
const Lines = ({ width, children }) => (
    <svg className="pr-strumtab" width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} aria-hidden="true">
        {Array.from({ length: 6 }, (_, s) => <line key={s} x1={0} x2={width} y1={yOf(s)} y2={yOf(s)} />)}
        {children}
    </svg>
);

/** @param {{ title: string, chords: { key: string, symbol: string, numeral: string, where: string, text: string, grip: object[] }[], now: number, next: number, picked: number[]|null, open: boolean, names: boolean, controls, onPick: ((i: number) => void)|null }} props
 * `picked`: the only chords being practised (null: all). `open`: with boxes and tab, else just the chords in a row; `names` false gives numerals alone. */
export default function ChordSheet({ title, chords, now = -1, next = -1, picked = null, open = true, names = true, controls = null, onPick = null }) {
    return (
        <section className="pr-sheet pr-group" aria-label={title}>
            <h3>{title}</h3>
            {controls}
            <div className="pr-sheetcols">
                {chords.map((c, i) => (
                    <button key={c.key} type="button" className={`pr-sheetcol${i === now ? ' now' : i === next ? ' next' : ''}${picked && !picked.includes(i) ? ' out' : ''}`} disabled={!onPick} onClick={() => onPick?.(i)} title={open ? `${c.symbol}: ${c.text}` : undefined}>
                        <b>{names ? c.symbol : c.numeral}</b>{names && <em>{c.numeral}{open ? ` · ${c.where}` : ''}</em>}
                        {open && <><span className="pr-sheetbox"><ChordBox grip={c.grip} label={`${c.symbol}: ${c.text}`} /></span>
                        <Lines width={COL}>
                            {c.grip.map((g) => <g key={g.string}><rect x={COL / 2 - 9} y={yOf(g.string) - 6} width="18" height="12" /><text x={COL / 2} y={yOf(g.string) + 4}>{g.fret}</text></g>)}
                            {i === 0 && stringLetters('guitar').map((l, s) => <g key={`l${s}`}><rect x="0" y={yOf(s) - 6} width="13" height="12" /><text className="letter" x="6" y={yOf(s) + 3.5}>{l}</text></g>)}
                            <line className="bar" x1={COL - 0.5} x2={COL - 0.5} y1={yOf(5)} y2={yOf(0)} />
                        </Lines></>}
                    </button>
                ))}
            </div>
        </section>
    );
}
