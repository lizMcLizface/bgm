import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, afterEach, vi } from 'vitest';
import StrumDrill from './StrumDrill.jsx';
import { DEFAULT_GT } from './strums';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root = null;
afterEach(() => { act(() => root?.unmount()); root = null; vi.useRealTimers(); });

/** The detector, played by hand. */
function fakeEngine() {
    const subs = new Set();
    return { state: {}, expected: null, setExpectedChord(n) { this.expected = n; }, on(f) { subs.add(f); return () => subs.delete(f); },
        strum(good) { const n = this.expected.length; act(() => subs.forEach((f) => f({ type: 'chordCheck', t: 0, presence: Array(n).fill(good ? 1 : 0), match: good ? 0.95 : 0.3, outside: good ? 0 : 0.5 }))); } };
}
const mount = () => {
    const engine = fakeEngine(), answers = [], box = document.createElement('div');
    root = createRoot(box);
    const drill = { tonic: 0, scaleId: 'Major-1', size: 3, order: 'order', gt: { ...DEFAULT_GT, on: true }, timed: {} };
    act(() => root.render(<StrumDrill drill={drill} records={{}} onAnswer={(i, a) => { answers.push([i.degree, a.ok, a.clean]); return null; }} onTier={() => {}} onCue={() => {}} input={{ status: 'on', engine: { current: engine } }} />));
    return { engine, answers, box, title: () => box.querySelector('.pr-prompt').textContent };
};

describe('StrumDrill', () => {
    it('listens for the grip asked, and goes on after a right strum', () => {
        vi.useFakeTimers();
        const { engine, answers, title } = mount();
        expect(engine.expected).toEqual([48, 52, 55, 60, 64]);
        engine.strum(true);
        engine.strum(true); // still ringing: not a second answer
        expect(answers).toEqual([[1, true, true]]);
        act(() => vi.advanceTimersByTime(1200));
        expect(title()).toBe('Dm');
        expect(engine.expected).toEqual([50, 57, 62, 65]);
    });
    it('counts a miss only at the second strum that does not pass, and once', () => {
        const { engine, answers, box, title } = mount();
        engine.strum(false);
        expect(answers).toEqual([]);
        expect(box.textContent).toMatch(/not heard: string 5/);
        engine.strum(false); engine.strum(false);
        expect(answers).toEqual([[1, false, false]]);
        engine.strum(true);
        expect(answers).toHaveLength(1);
        expect(title()).toBe('C');
    });
});
