// Undo and redo for the main page. Before an action changes anything, the page is captured whole (GenerativeApp
// capturePage) and kept under the action's name; undo puts that capture back. Of a capture it knows one thing: `waiting`,
// that something asked for had not arrived yet (a preset waits for the next chord). Such a page is half one thing and
// half another, so it is never gone back to: undo cancels what is waiting and goes to the page from before it.
//
// One action is one step, however many settings it touches: calls made inside it (in the same moment, or within
// `quietly`) add nothing, and a control dragged or stepped quickly is one step from where it started.

export const MAX_STEPS = 60;
const DRAG_MS = 1500;

export function createUndoHistory({ now = () => performance.now(), later = queueMicrotask } = {}) {
    let past = [], future = [], held = 0, lastKey = null, lastAt = 0;
    const travel = (from, to) => (take, same) => {
        const current = take();
        lastKey = null;
        while (from.length) {
            const step = from.pop();
            if (step.state.waiting && from.length) continue;
            if (!current.waiting && same(step.state, current)) continue; // nothing came of that action
            if (!current.waiting) to.push({ label: step.label, state: current });
            return step;
        }
        return null;
    };
    return {
        /**
         * Call before a change.
         * @param {string} label - what is about to happen, as its button reads: "Randomize everything"
         * @param {() => object} take - captures the page as it is
         * @param {string|null} [key] - the control being moved: more of the same shortly after is the same step
         */
        remember(label, take, key = null) {
            if (held) return;
            const same = key !== null && key === lastKey && now() - lastAt < DRAG_MS;
            lastKey = key; lastAt = now();
            if (!same) { past = [...past.slice(1 - MAX_STEPS), { label, state: take() }]; future = []; }
            held++;
            later(() => { held--; });
        },
        /** Runs a change that belongs to an action already remembered. */
        quietly(fn) { held++; try { return fn(); } finally { held--; } },
        undo: (take, same) => travel(past, future)(take, same),
        redo: (take, same) => travel(future, past)(take, same),
        get next() { return { undo: past[past.length - 1]?.label ?? null, redo: future[future.length - 1]?.label ?? null }; },
    };
}
