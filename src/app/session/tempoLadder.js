// The tempo ladder (docs/PIANO_PRACTICE_PLAN.md phase 2): a line's own tempo climbs towards a target, a step after
// each clean pass, and eases back a step after two rough passes in a row. It never parks slow: once passes are clean
// again it climbs again. Every change is returned so the page can say it. Pure; the page stores it with the item.

export const TEMPO_MIN = 30, TEMPO_MAX = 240, TEMPO_STEP = 5, EASE_AFTER = 2;

export const clampTempo = (bpm) => Math.max(TEMPO_MIN, Math.min(TEMPO_MAX, Math.round(bpm)));

/** bpm: the next pass's tempo; best: the fastest clean one (0: none yet); rough: rough passes in a row. */
export const newTempo = (bpm) => ({ bpm, best: 0, rough: 0 });

/**
 * @param {{ bpm: number, best: number, rough: number }} tempo
 * @param {'clean'|'fair'|'rough'} outcome - timedLine.js summarizeLine
 * @param {{ target: number, auto?: boolean, played?: number }} options - auto off: only the best is kept; played: the tempo the pass ran at
 * @returns {{ tempo: object, change: 'up'|'down'|'target'|null }} 'target': clean at the target or beyond
 */
export function climb(tempo, outcome, { target, auto = true, played = tempo.bpm }) {
    const t = { ...tempo, rough: outcome === 'rough' ? tempo.rough + 1 : 0 };
    if (outcome === 'clean') {
        t.best = Math.max(t.best, played);
        if (played >= target) return { tempo: t, change: 'target' };
        if (!auto) return { tempo: t, change: null };
        return { tempo: { ...t, bpm: Math.min(target, played + TEMPO_STEP) }, change: 'up' };
    }
    if (auto && t.rough >= EASE_AFTER && played > TEMPO_MIN) return { tempo: { ...t, bpm: clampTempo(played - TEMPO_STEP), rough: 0 }, change: 'down' };
    return { tempo: t, change: null };
}
