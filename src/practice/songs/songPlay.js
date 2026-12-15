// Playing a song in wait mode (pure). The song is a list of steps (model.js songSteps); the step asked for waits
// until each of its keys has been pressed since it came up, in any order. A key that is not in the step counts as
// a wrong note against its bar but does not block (the player carries on, as in a lesson). At the end of the
// range: how many bars were clean, and the bars that went worst.

/** A fresh run over `steps`. */
export const startRun = (steps) => ({ steps, index: 0, pressed: [], wrong: [], bars: {}, done: steps.length === 0 });

/**
 * Feeds one note event. Returns the new run and what happened: 'step' (the step was completed), 'wrong', or null.
 */
export function runStep(run, event) {
    if (run.done || event.type !== 'on') return { run, what: null };
    const step = run.steps[run.index];
    const bar = run.bars[step.bar] ?? { wrong: 0, steps: 0 };
    if (!step.midis.includes(event.midi)) {
        return { run: { ...run, wrong: [...run.wrong, { midi: event.midi, at: run.index }], bars: { ...run.bars, [step.bar]: { ...bar, wrong: bar.wrong + 1 } } }, what: 'wrong' };
    }
    if (run.pressed.includes(event.midi)) return { run, what: null };
    const pressed = [...run.pressed, event.midi];
    if (pressed.length < step.midis.length) return { run: { ...run, pressed }, what: null };
    const index = run.index + 1;
    return { run: { ...run, index, pressed: [], bars: { ...run.bars, [step.bar]: { ...bar, steps: bar.steps + 1 } }, done: index >= run.steps.length }, what: 'step' };
}

/**
 * The run's summary.
 * @returns {{ bars: number, clean: number, wrong: number, trouble: { bar: number, wrong: number }[] }}
 *   trouble: the bars with wrong notes, worst first (at most 3); bar numbers are 1-based as printed
 */
export function summarizeRun(run) {
    const entries = Object.entries(run.bars).map(([bar, b]) => ({ bar: Number(bar) + 1, ...b }));
    return {
        bars: entries.length, clean: entries.filter((b) => b.wrong === 0).length, wrong: run.wrong.length,
        trouble: entries.filter((b) => b.wrong > 0).sort((a, b) => b.wrong - a.wrong || a.bar - b.bar).slice(0, 3).map(({ bar, wrong }) => ({ bar, wrong })),
    };
}

/**
 * The other hand's notes to sound when step i has been played: those starting from this step up to the next.
 * @param {object[]} others - the notes of the hand not being practised
 */
export function accompaniment(steps, i, others) {
    const from = steps[i]?.start ?? Infinity, to = steps[i + 1]?.start ?? Infinity;
    return others.filter((n) => n.start >= from - 1e-6 && n.start < to - 1e-6);
}
