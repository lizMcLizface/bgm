// Chords on a staff (user, 2026-12-15: "no way to visualize what to play on sheet notation"): the chord asked
// for now in the first bar, the next one faint in the second, each a whole note; the grand staff when a left
// hand or a low note is in it, else the treble staff alone. Drawn by songs/Score.jsx.

import React, { useMemo } from 'react';
import Score from './songs/Score.jsx';
import { keyFifthsFor } from './scales';

/**
 * @param {object} props
 * @param {{ right: number[], left: number[] }} props.now
 * @param {{ right: number[], left: number[] }|null} [props.next]
 * @param {number} props.tonic
 * @param {string} props.scaleId
 */
export default function ChordStaff({ now, next = null, tonic, scaleId }) {
    const { song, two, ahead } = useMemo(() => {
        const notes = [];
        const all = [now, next].filter(Boolean);
        const low = all.some((c) => c.left.length || Math.min(...c.right) < 57);
        all.forEach((c, k) => {
            for (const m of c.right) notes.push({ midi: m, start: 4 * k, dur: 4, hand: low && m < 60 && !c.left.length ? 'left' : 'right' });
            for (const m of c.left) notes.push({ midi: m, start: 4 * k, dur: 4, hand: 'left' });
        });
        return { song: { id: 'chords', bpm: 60, beats: 4, unit: 4, pickup: 0, keyFifths: keyFifthsFor(tonic, scaleId), notes }, two: low, ahead: new Set(next ? [4] : []) };
    }, [now, next, tonic, scaleId]);
    return <div className="pr-iv-staff"><Score song={song} at={0} missed={null} other={ahead} hands="both" staves={two ? null : ['right']} /></div>;
}
