// A run on guitar or bass written the way a guitarist reads it (user, 2026-12-30: "very few people ever default to
// staff notation for guitar"): a line per string with the frets on it, coloured as on the neck, the note's name and the
// suggested finger under each. One line where it fits, else the way up on one and the way back on the next; a run through chords
// or a step pattern is boxed in its groups. Two lines show at a time, following the note due now.

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getIntervalColor } from '../labs/piano/intervals';
import { FINGER_NAMES } from './neckFingers';
import { stringLetters } from './frets';

const COL = 36, LEFT = 26, STRING_H = 14;

/** The run cut into lines of at most `cols` notes: at the turn, between groups, else wherever a line is full. */
export function runLines({ steps, groups, turn }, cols) {
    const n = steps.length, starts = new Set(groups.length ? groups.map((g, i) => (i && groups[i - 1].to >= g.from ? g.from + 1 : g.from)) : [...Array(n).keys()]);
    const halves = !groups.length && n > cols && turn != null && turn + 1 <= cols && n - turn - 1 <= cols ? turn + 1 : null;
    const lines = [];
    for (let from = 0; from < n;) {
        let to = Math.min(n, from + cols);
        if (halves && from < halves) to = Math.min(to, halves);
        if (to < n) { let cut = to; while (cut > from && !starts.has(cut)) cut--; if (cut > from) to = cut; }
        lines.push({ from, to: to - 1 });
        from = to;
    }
    return lines;
}

/**
 * @param {object} props
 * @param {object} props.prompt - frets.js makeFretPrompt
 * @param {number} props.at - the note due (its length once the run is done, -1 for none)
 * @param {{ at: number }[]} props.slips
 */
export default function NeckRun({ prompt, at, slips }) {
    const box = useRef(null), [width, setWidth] = useState(900);
    useLayoutEffect(() => {
        const el = box.current, read = () => el.clientWidth && setWidth(el.clientWidth);
        read();
        if (typeof ResizeObserver === 'undefined') return undefined;
        const watch = new ResizeObserver(read); watch.observe(el);
        return () => watch.disconnect();
    }, []);
    const { steps, places, names, groups, neck, item, showFingers } = prompt, reveal = prompt.tier <= 1;
    const lines = useMemo(() => runLines(prompt, Math.max(4, Math.floor((width - LEFT - 4) / COL))), [prompt, width]);
    const slipAt = new Set((slips ?? []).map((x) => x.at));
    const count = neck.strings.length, labels = groups.some((g) => g.label), top = labels ? 31 : 12;
    const bottom = top + STRING_H * (count - 1), height = bottom + (showFingers ? 44 : 30);
    const now = Math.max(0, lines.findIndex((l) => at >= l.from && at <= l.to)), end = at >= steps.length ? lines.length - 1 : now;
    const first = Math.max(0, Math.min(end, lines.length - 2)), shown = lines.slice(first, first + 2);
    const y = (string) => top + STRING_H * (count - 1 - string);
    return (
        <div className="pr-neckrun" ref={box}>
            {shown.map((line) => {
                const x = (i) => LEFT + (i - line.from + 0.5) * COL, right = x(line.to) + COL / 2;
                return (
                    <svg key={line.from} width={Math.min(width, right + 2)} height={height} role="img" aria-label={`Tab, notes ${line.from + 1} to ${line.to + 1} of ${steps.length}`}>
                        {groups.filter((g) => g.from <= line.to && g.to >= line.from).map((g, k) => {
                            const a = Math.max(g.from, line.from), b = Math.min(g.to, line.to), on = at >= g.from && at <= g.to;
                            return <g key={g.from} className={`nr-group${on ? ' on' : ''}${k % 2 ? ' odd' : ''}`}>
                                <rect x={x(a) - COL / 2 + 2} y={labels ? 1 : 0} width={(b - a + 1) * COL - 4} height={height - 2} rx="6" />
                                {g.label && <text x={x(a) - COL / 2 + 9} y="13">{g.label}</text>}
                            </g>;
                        })}
                        {neck.strings.map((_, s) => <g key={s}>
                            <text className="nr-string" x="7" y={y(s) + 3.5}>{stringLetters(item.instrument)[s]}</text>
                            <line className="nr-line" x1={LEFT - 6} x2={right} y1={y(s)} y2={y(s)} />
                        </g>)}
                        {steps.slice(line.from, line.to + 1).map(([m], k) => {
                            const i = line.from + k, p = places[i], seen = reveal || i < at, pc = ((m % 12) + 12) % 12;
                            if (!seen) return <circle key={i} className={`nr-hidden${i === at ? ' now' : ''}`} cx={x(i)} cy={(top + bottom) / 2} r={i === at ? 5 : 3} />;
                            return (
                                <g key={i} className={`nr-note${i < at ? ' done' : ''}${i === at ? ' now' : ''}${slipAt.has(i) ? ' slip' : ''}`}>
                                    <title>{`${names[pc]}, fret ${p.fret}${showFingers ? `, ${FINGER_NAMES[p.finger]}` : ''}`}</title>
                                    <circle cx={x(i)} cy={y(p.string)} r="9.5" fill={getIntervalColor(((m - item.tonic) % 12 + 12) % 12)} />
                                    <text className="nr-fret" x={x(i)} y={y(p.string) + 4}>{p.fret}</text>
                                    <text className="nr-name" x={x(i)} y={bottom + 23}>{names[pc]}</text>
                                    {showFingers && <text className="nr-finger" x={x(i)} y={bottom + 38}>{p.finger || '○'}</text>}
                                </g>
                            );
                        })}
                    </svg>
                );
            })}
            {lines.length > 2 && <small className="pr-muted">Line {end + 1} of {lines.length}</small>}
        </div>
    );
}
