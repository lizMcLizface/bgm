// The practice keyboard. It speaks the app's colour language (labs/piano/intervals.js, as on the main
// page's pianos and fretboards): a note's colour says its interval.
// - `exact`:   the keys to press, filled in their interval colour from the chord's root, labelled (R, M3, P5 ...).
// - `outline`: the chord's notes in one octave, tinted in their interval colour and labelled.
// - `dim`:     the scale, a bar along the key's front edge in its interval colour from the key's tonic,
//              as the main page's scale piano marks it.
// - `root`:    the chord's root, marked "root".
// - `fingers`: a finger number per key (1 thumb ... 5 little finger), shown in a circle on the key.
// - `counts`: other numbers on keys, drawn unlike fingers (a square tag) so they are never read as fingering:
//   half steps counted from a lit key ('+1' '+2' ...), or the order to play a run in ('1st' '2nd' ...).
// - `left`:    keys for the left hand, edged in the left hand's colour and tagged "L" (the rest are the right's).
// Held keys show plain blue while the player plays (no right/wrong while playing, so the cue is what guides);
// once an answer is judged, `marks` fill keys right (green ✓), wrong (red ✕) or missing (green, striped),
// over any cue. Under the keys, a line says what the marks showing now mean (KeyLegend).

import React from 'react';
import { getIntervalColor, getIntervalLabel } from '../labs/piano/intervals';
import { spelledOctave } from './chords';

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const isBlack = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
// the double sharp and flat signs are too small to read at key size in most fonts: written as two signs there
const GLYPH = { right: '✓', wrong: '✕', missing: '?' };
const FINGER_NAMES = { 1: 'thumb', 2: 'index finger', 3: 'middle finger', 4: 'ring finger', 5: 'little finger' };

/**
 * @param {object} props
 * @param {number} props.low / props.high - MIDI range (both white keys)
 * @param {number[]} props.exact / outline / dim / root / left / held - MIDI keys
 * @param {number} props.chordRoot - pitch class the exact / outline colours are counted from
 * @param {number} props.tonic - pitch class the scale colours are counted from
 * @param {Record<number, string>} props.fingers - finger numbers by key
 * @param {Record<number, string>} [props.counts] - half-step counts ('+1') or playing order ('1st') by key
 * @param {Record<number, 'right'|'wrong'|'missing'>} props.marks
 * @param {number[]} props.next - keys of the chord after this one (timed mode), marked with a dot near the top
 * @param {string[]|null} props.names - a name per pitch class (chords.js keyboardNames) to write on every key; null: only the Cs
 * @param {(midi: number, velocity: number) => void} props.onDown
 * @param {(midi: number) => void} props.onUp
 */
export default function PracticeKeys({ low = 36, high = 96, exact = [], outline = [], dim = [], root = [], left = [], fingers = {}, counts = {}, held = [], chordRoot = 0, tonic = 0, marks = {}, names = null, next = [], onDown, onUp }) {
    const nextSet = new Set(next);
    const sets = { exact: new Set(exact), outline: new Set(outline), dim: new Set(dim), root: new Set(root), left: new Set(left), held: new Set(held) };
    const whites = [];
    for (let m = low; m <= high; m++) if (!isBlack(m)) whites.push(m);
    const pointers = React.useRef(new Map());
    const down = (e, midi) => {
        if (e.button > 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const r = e.currentTarget.getBoundingClientRect();
        pointers.current.set(e.pointerId, midi);
        onDown?.(midi, 0.35 + 0.6 * Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
    };
    const up = (e) => {
        const midi = pointers.current.get(e.pointerId);
        if (midi === undefined) return;
        pointers.current.delete(e.pointerId);
        onUp?.(midi);
    };
    const keys = [];
    for (let m = low; m <= high; m++) {
        const black = isBlack(m), pc = m % 12;
        const x = black ? whites.indexOf(m - 1) + 1 - 0.31 : whites.indexOf(m);
        const fromRoot = (pc - chordRoot + 12) % 12, fromTonic = (pc - tonic + 12) % 12;
        const cls = ['pk', black ? 'black' : 'white'];
        for (const name of ['dim', 'outline', 'exact', 'root', 'left', 'held']) if (sets[name].has(m)) cls.push(name);
        const mark = marks[m];
        if (mark) cls.push('mark', mark);
        const labelled = !mark && (sets.exact.has(m) || sets.outline.has(m));
        keys.push(
            <button key={m} type="button" tabIndex={-1} className={cls.join(' ')} data-midi={m}
                aria-label={`${NAMES[pc]}${Math.floor(m / 12) - 1}${mark ? ` ${mark}` : ''}`}
                style={{
                    left: `${(100 * x) / whites.length}%`, width: `${(100 * (black ? 0.62 : 1)) / whites.length}%`,
                    '--iv': getIntervalColor(fromRoot), '--scale': getIntervalColor(fromTonic),
                }}
                onPointerDown={(e) => down(e, m)} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
                {labelled && <b className="pk-iv">{getIntervalLabel(fromRoot)}</b>}
                {mark && <b className="pk-glyph">{GLYPH[mark]}</b>}
                {nextSet.has(m) && <i className="pk-next" />}
                {sets.root.has(m) && !mark && <i className="pk-root">root</i>}
                {sets.left.has(m) && !mark && <i className="pk-hand">L</i>}
                {counts[m] && !mark && <i className="pk-count" title={/^[+−]/.test(counts[m]) ? `${counts[m].slice(1)} half step${counts[m].slice(1) === '1' ? '' : 's'} from the lit key` : `played ${counts[m]}`}>{counts[m]}</i>}
                {fingers[m] && !mark && <i className="pk-finger" title={`Finger ${fingers[m]}: ${FINGER_NAMES[fingers[m]]}`}>{fingers[m]}</i>}
                {names
                    ? <small className="pk-name">{names[pc][0]}{names[pc].length > 1 && <span className="pk-acc">{names[pc].slice(1).replace('𝄪', '♯♯').replace('𝄫', '♭♭')}</span>}{pc === 0 && <sub>{spelledOctave(m, names[pc])}</sub>}</small>
                    : pc === 0 && <small>C{Math.floor(m / 12) - 1}</small>}
            </button>,
        );
    }
    const countValues = Object.values(counts);
    const shown = { steps: countValues.some((c) => /^[+−]/.test(c)), order: countValues.some((c) => !/^[+−]/.test(c)), fingers: Object.keys(fingers).length > 0, intervals: sets.exact.size + sets.outline.size > 0, root: sets.root.size > 0, left: sets.left.size > 0, marks: Object.keys(marks).length > 0 };
    return <>
        <div className="pk-board" role="group" aria-label="Keyboard">{keys}</div>
        <KeyLegend {...shown} />
    </>;
}

/** What the marks on the keys mean, for the ones showing. */
export function KeyLegend({ steps, order, fingers, intervals, root, left, marks }) {
    const parts = [];
    if (steps) parts.push(<span key="s"><i className="pk-count inline">+1</i> <i className="pk-count inline">+2</i>… half steps counted from the lit key, every key black and white: not keys to press, only the count</span>);
    if (order) parts.push(<span key="o"><i className="pk-count inline">1st</i> <i className="pk-count inline">2nd</i>… the order to play the lit keys in</span>);
    if (fingers) parts.push(<span key="f"><i className="pk-finger inline">1</i>–<i className="pk-finger inline">5</i> which finger: 1 thumb, 2 index, 3 middle, 4 ring, 5 little finger (numbered the same way on both hands)</span>);
    if (intervals) parts.push(<span key="i"><b>R, M3, P5…</b> each lit key's interval from the root (R): M3 a major third, m3 a minor third, P5 a perfect fifth</span>);
    if (root) parts.push(<span key="r"><b>root</b> where the chord or run starts</span>);
    if (left) parts.push(<span key="l"><b>L</b> the left hand's keys</span>);
    if (marks) parts.push(<span key="m"><b>✓</b> right · <b>✕</b> wrong · <b>?</b> the key that was wanted</span>);
    return parts.length ? <p className="pk-legend">{parts}</p> : null;
}
