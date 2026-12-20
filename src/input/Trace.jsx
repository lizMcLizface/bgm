// The last seconds of detection on a canvas, redrawn every frame from engine.state: pitch dots (brighter
// with clarity, grey under the clarity setting), the level as a line along the bottom with the gate marked,
// onsets as ticks, notes as bars with their names, and the target pitch as a dashed line.

import React, { useEffect, useRef } from 'react';
import { noteName } from './positions';

const SECONDS = 8;

export default function Trace({ engine, range, target, gateDb, clarity }) {
    const canvas = useRef(null), props = useRef({});
    props.current = { range, target, gateDb, clarity };
    useEffect(() => {
        let raf = 0;
        const draw = () => {
            raf = requestAnimationFrame(draw);
            const c = canvas.current;
            if (!c) return;
            const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
            if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
            const ctx = c.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);
            const { range: r, target: tgt, gateDb: gate, clarity: minClarity } = props.current, s = engine.state;
            const levelH = 46, pitchH = h - levelH - 6, lo = r.lo - 2, hi = r.hi + 3;
            const now = s.trace.length ? s.trace.at(-1).t : 0;
            const X = (t) => w - (now - t) / SECONDS * w;
            const Y = (midi) => pitchH - (midi - lo) / (hi - lo) * pitchH;
            const L = (db) => h - 2 - Math.max(0, Math.min(1, (db + 90) / 90)) * (levelH - 4);
            // note grid: E and A lines labelled, C lines faint
            ctx.font = '10px system-ui';
            for (let m = Math.ceil(lo); m <= hi; m++) {
                const pc = m % 12;
                if (pc !== 4 && pc !== 9 && pc !== 0) continue;
                ctx.strokeStyle = pc === 0 ? '#2a2723' : '#34302a';
                ctx.beginPath(); ctx.moveTo(0, Y(m)); ctx.lineTo(w, Y(m)); ctx.stroke();
                ctx.fillStyle = '#6f685b'; ctx.fillText(noteName(m), 3, Y(m) - 2);
            }
            if (tgt != null) {
                ctx.setLineDash([6, 5]); ctx.strokeStyle = '#f1c46b'; ctx.beginPath(); ctx.moveTo(0, Y(tgt)); ctx.lineTo(w, Y(tgt)); ctx.stroke(); ctx.setLineDash([]);
            }
            // level band
            ctx.fillStyle = '#1a1917'; ctx.fillRect(0, h - levelH, w, levelH);
            ctx.strokeStyle = '#7a4a2c'; ctx.beginPath(); ctx.moveTo(0, L(gate)); ctx.lineTo(w, L(gate)); ctx.stroke();
            // the gate in use: the setting, or the measured noise floor plus a margin when that is higher
            ctx.setLineDash([3, 3]); ctx.strokeStyle = '#c0703c'; ctx.beginPath();
            s.trace.forEach((f, i) => { const px = X(f.t), py = L(f.gate ?? gate); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
            ctx.stroke(); ctx.setLineDash([]);
            ctx.strokeStyle = '#58b9ad'; ctx.beginPath();
            s.trace.forEach((f, i) => { const px = X(f.t), py = L(f.db); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
            ctx.stroke();
            // events
            const events = s.events.filter((e) => e.t > now - SECONDS);
            for (const e of events) {
                if (e.type === 'onset') { ctx.strokeStyle = '#e3a52a'; ctx.beginPath(); ctx.moveTo(X(e.t), 0); ctx.lineTo(X(e.t), h); ctx.stroke(); }
                if (e.type === 'unpitched') { ctx.fillStyle = '#d2492f'; ctx.fillRect(X(e.t) - 2, h - levelH - 8, 4, 8); }
            }
            const ons = events.filter((e) => e.type === 'noteOn');
            for (const on of ons) {
                const off = s.events.find((e) => e.type === 'noteOff' && e.t >= on.t && e.midi === on.midi && s.events.indexOf(e) > s.events.indexOf(on));
                if (off && (off.corrected || off.ghost)) continue; // withdrawn: relabelled, or a touch before a pluck
                const x0 = X(on.t), x1 = off ? X(off.t) : w;
                ctx.fillStyle = 'rgba(95,174,122,0.28)'; ctx.fillRect(x0, Y(on.midi) - 5, Math.max(2, x1 - x0), 10);
                ctx.fillStyle = '#cfe9d6'; ctx.fillText(noteName(on.midi), x0 + 3, Y(on.midi) - 7);
            }
            // pitch dots
            for (const f of s.trace) {
                if (f.midi == null || f.midi < lo || f.midi > hi || f.db < (f.gate ?? gate)) continue; // under the gate: noise, not drawn
                ctx.fillStyle = f.clarity >= minClarity ? `rgba(239,230,210,${0.35 + 0.65 * f.clarity})` : 'rgba(120,112,100,0.35)';
                ctx.fillRect(X(f.t) - 1.5, Y(f.midi) - 1.5, 3, 3);
            }
        };
        draw();
        return () => cancelAnimationFrame(raf);
    }, [engine]);
    return <canvas ref={canvas} className="trace" aria-label="Pitch and level over the last 8 seconds" />;
}
