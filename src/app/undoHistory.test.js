import { describe, it, expect } from 'vitest';
import { createUndoHistory, MAX_STEPS } from './undoHistory';

/** A page that is one number, with a clock and a "later" run by hand. */
const setup = () => {
    let page = 0, time = 0, queue = [];
    const h = createUndoHistory({ now: () => time, later: (f) => queue.push(f) });
    const settle = () => { queue.forEach((f) => f()); queue = []; };
    const take = () => page, same = (a, b) => a === b;
    return { h, settle, wait: (ms) => { time += ms; }, get page() { return page; },
        act(label, to, key) { h.remember(label, take, key); page = to; settle(); },
        raw: (label, to) => { h.remember(label, take); page = to; },
        undo() { const s = h.undo(take, same); if (s) page = s.state; return s?.label ?? null; }, redo() { const s = h.redo(take, same); if (s) page = s.state; return s?.label ?? null; } };
};

describe('undo history', () => {
    it('goes back and on again, step by step', () => {
        const p = setup();
        p.act('a', 1); p.act('b', 2);
        expect(p.h.next).toEqual({ undo: 'b', redo: null });
        expect([p.undo(), p.page]).toEqual(['b', 1]);
        expect([p.undo(), p.page]).toEqual(['a', 0]);
        expect(p.undo()).toBe(null);
        expect([p.redo(), p.page]).toEqual(['a', 1]);
        expect([p.redo(), p.page]).toEqual(['b', 2]);
        expect(p.redo()).toBe(null);
    });
    it('a new action after an undo drops what was undone', () => {
        const p = setup();
        p.act('a', 1); p.undo(); p.act('b', 5);
        expect(p.h.next).toEqual({ undo: 'b', redo: null });
    });
    it('what an action does inside itself is one step', () => {
        const p = setup();
        p.raw('randomize', 1); p.raw('tempo', 2); p.settle();
        p.h.quietly(() => p.raw('late sound', 3));
        expect([p.undo(), p.page, p.undo()]).toEqual(['randomize', 0, null]);
    });
    it('a drag is one step, a later move of the same control another', () => {
        const p = setup();
        for (let i = 1; i <= 20; i++) { p.act('tempo', i, 'bpm'); p.wait(100); }
        p.wait(5000); p.act('tempo', 99, 'bpm');
        expect([p.undo(), p.page]).toEqual(['tempo', 20]);
        expect([p.undo(), p.page]).toEqual(['tempo', 0]);
    });
    it('passes over an action that changed nothing', () => {
        const p = setup();
        p.act('a', 1); p.act('opened the editor', 1);
        expect([p.undo(), p.page]).toEqual(['a', 0]);
    });
    it('cancels what has not arrived yet, and never goes back to a page still waiting', () => {
        const h = createUndoHistory({ later: (f) => f() });
        let page = { n: 1 };
        const take = () => page, same = (a, b) => a.n === b.n;
        h.remember('preset', take); page = { n: 1, waiting: true };
        h.remember('next preset', take);
        expect(h.undo(take, same)).toEqual({ label: 'preset', state: { n: 1 } });
        expect(h.next).toEqual({ undo: null, redo: null });
    });
    it('keeps a limited number of steps', () => {
        const p = setup();
        for (let i = 1; i <= MAX_STEPS + 10; i++) p.act('x', i);
        let n = 0; while (p.undo()) n++;
        expect([n, p.page]).toEqual([MAX_STEPS, 10]);
    });
});
