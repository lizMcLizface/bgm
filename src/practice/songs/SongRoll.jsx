// The falling-notes view over the practice keyboard: each note a bar above its key, as long as it lasts, the
// chord asked for now at the bottom edge and what comes next rising above it. Right hand blue, left hand amber;
// the hand not being practised is faint. Lined up with PracticeKeys (same range, same key widths).

import React, { useEffect, useRef } from 'react';

const isBlack = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);

/** Left edge and width of a key, as fractions of the keyboard's width (PracticeKeys' geometry). */
export function keySpan(m, low = 36, high = 96) {
    const whites = [];
    for (let k = low; k <= high; k++) if (!isBlack(k)) whites.push(k);
    const x = isBlack(m) ? whites.indexOf(m - 1) + 1 - 0.31 : whites.indexOf(m);
    return { left: x / whites.length, width: (isBlack(m) ? 0.62 : 1) / whites.length };
}

const COLORS = { right: '#5b9dff', left: '#f0a541' };

/**
 * @param {object} props
 * @param {object} props.song
 * @param {'right'|'left'|'both'} props.hands
 * @param {number} props.at - the start of the step asked for (quarter notes)
 * @param {number} [props.ahead] - quarter notes shown above the keys
 * @param {number} [props.low] / props.high - the keyboard's range
 * @param {() => { pos: number, state?: (note: object) => 'hit'|'miss'|null }} [props.clock] - in time: the song
 *   position now (quarter notes) and each note's outcome, read every frame; `at` is then ignored
 */
export default function SongRoll({ song, hands, at, ahead = 8, low = 36, high = 96, clock }) {
    const canvas = useRef(null), shown = useRef(at), raf = useRef(0);
    useEffect(() => {
        const c = canvas.current;
        if (!c || !song) return undefined;
        const draw = (pos, state) => {
            const w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1;
            if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
            const g = c.getContext('2d');
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            g.clearRect(0, 0, w, h);
            const per = h / ahead; // pixels per quarter note
            // beat lines and bar lines
            g.fillStyle = 'rgba(255,255,255,0.05)';
            for (let t = Math.ceil(pos); t < pos + ahead; t++) g.fillRect(0, h - (t - pos) * per, w, 1);
            for (const n of song.notes) {
                const y0 = h - (n.start - pos) * per, y1 = h - (n.start + n.dur - pos) * per;
                if (y0 < 0 || y1 > h + 40) continue;
                const { left, width } = keySpan(n.midi, low, high);
                if (left < 0) continue;
                const mine = hands === 'both' || n.hand === hands;
                const outcome = mine && state ? state(n) : null;
                const now = !state && Math.abs(n.start - at) < 1e-6 && mine;
                g.globalAlpha = mine ? (!state && n.start < at - 1e-6 ? 0.35 : 1) : 0.18;
                g.fillStyle = outcome === 'hit' ? '#5fd38d' : outcome === 'miss' ? '#e5484d' : now ? '#fff' : COLORS[n.hand];
                const x = left * w + 1, bw = Math.max(3, width * w - 2);
                g.beginPath();
                g.roundRect(x, Math.max(-4, y1 + 1), bw, Math.max(4, Math.min(h, y0) - Math.max(-4, y1 + 1) - 1), 4);
                g.fill();
                if (now) { g.strokeStyle = COLORS[n.hand]; g.lineWidth = 2; g.stroke(); }
            }
            g.globalAlpha = 1;
        };
        cancelAnimationFrame(raf.current);
        if (clock) {
            const loop = () => { const c = clock(); shown.current = c.pos; draw(c.pos, c.state); raf.current = requestAnimationFrame(loop); };
            raf.current = requestAnimationFrame(loop);
            return () => cancelAnimationFrame(raf.current);
        }
        // glide to the new step
        const from = shown.current, t0 = performance.now();
        const frame = (t) => {
            const k = Math.min(1, (t - t0) / 160), pos = from + (at - from) * (1 - (1 - k) ** 3);
            shown.current = pos;
            draw(pos);
            if (k < 1) raf.current = requestAnimationFrame(frame);
        };
        raf.current = requestAnimationFrame(frame);
        const ro = new ResizeObserver(() => draw(shown.current));
        ro.observe(c);
        return () => { cancelAnimationFrame(raf.current); ro.disconnect(); };
    }, [song, hands, at, ahead, low, high, clock]);
    return <canvas className="pr-roll" ref={canvas} />;
}
