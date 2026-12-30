import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, afterEach, vi } from 'vitest';

/** The detector while it listens: it hears whatever chord it is told to expect. */
vi.mock('./engine', async (original) => {
    const meter = { peak: 0.1, rms: 0.1, hold: 0.1 };
    return {
        ...(await original()),
        listInputs: async () => [],
        InputEngine: class {
            state = { running: false, rate: 48000, channels: 2, settings: null, meters: { left: meter, right: meter }, frame: null, note: null, trace: [], events: [], chroma: new Array(12).fill(0), chord: null, lastChordCheck: null, cpu: 0 };
            setInstrument() {} setChannel() {} setNoteOptions() {} resume() {} stop() {} on() { return () => {}; }
            setExpectedChord(notes) { this.expected = notes; if (this.state.running) this.hear(); }
            hear() { this.state.chord = this.expected ? { template: new Array(12).fill(0), presence: this.expected.map(() => 0.5), match: 0.9, outside: 0.1 } : null; }
            async start() { this.state.running = true; this.hear(); }
        },
    };
});
HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => t[k] ?? (() => ({ width: 0, addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } }); // jsdom draws nothing
const { default: InputPage } = await import('./InputPage.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root = null;
afterEach(() => { act(() => root?.unmount()); root = null; localStorage.clear(); });

describe('listening on /input', () => {
    for (const instrument of ['guitar', 'bass']) for (const mode of ['free', 'scale', 'navigate', 'chord', 'progression']) {
        it(`${instrument}, ${mode}`, async () => {
            localStorage.setItem('calmbgm.input', JSON.stringify({ instrument, mode }));
            const box = document.createElement('div'); root = createRoot(box);
            act(() => root.render(<InputPage />));
            const start = [...box.querySelectorAll('button')].find((b) => /start listening/i.test(b.textContent));
            await act(async () => { start.click(); await new Promise((r) => setTimeout(r, 100)); }); // a few frames
            const strings = box.querySelectorAll('.presence > div').length;
            if (instrument === 'guitar' && (mode === 'chord' || mode === 'progression')) expect(strings).toBeGreaterThan(3); // each string of the chord asked for
            else expect(strings).toBe(0);
        });
    }
});
