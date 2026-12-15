// A prompt run: a list of targets asked for one at a time. A note target is met when a detected note has
// its pitch (or its pitch class, when octaves are free); a chord target when every expected note is present
// enough and little lands outside. Pure state, so the page and the tests drive it the same way.

// Set on synthetic strums (src/input/detect.test.js); to be retuned on recorded takes.
export const CHORD_PASS = { presence: 0.08, match: 0.85, outside: 0.15 };

export function startRun(targets, { octaveFree = false, loop = true } = {}) {
    return { targets, index: 0, octaveFree, loop, hits: 0, misses: 0, laps: 0, promptedAt: null, log: [] };
}

export const currentTarget = (run) => run.targets[run.index] ?? null;

const advance = (run, t, entry) => {
    const next = run.index + 1, wrapped = next >= run.targets.length;
    return {
        ...run,
        index: wrapped ? (run.loop ? 0 : run.targets.length) : next,
        laps: run.laps + (wrapped ? 1 : 0),
        hits: run.hits + 1,
        promptedAt: t,
        log: [...run.log.slice(-99), entry],
    };
};

/** A detected note against a note target. @returns {{run, result:'hit'|'miss'|'ignored'}} */
export function judgeNote(run, { midi, t }) {
    const target = currentTarget(run);
    if (!target || target.midi == null) return { run, result: 'ignored' };
    const hit = run.octaveFree ? ((midi - target.midi) % 12 + 12) % 12 === 0 : midi === target.midi;
    if (hit) return { run: advance(run, t, { t, midi, target: target.midi, hit: true, took: run.promptedAt != null ? t - run.promptedAt : null }), result: 'hit' };
    return { run: { ...run, misses: run.misses + 1, log: [...run.log.slice(-99), { t, midi, target: target.midi, hit: false }] }, result: 'miss' };
}

/** A chord check (from spectrum.checkChord) against a chord target. */
export function judgeChord(run, check, t, pass = CHORD_PASS) {
    const target = currentTarget(run);
    if (!target || !target.notes) return { run, result: 'ignored' };
    const ok = check.presence.every((p) => p >= pass.presence) && check.match >= pass.match && check.outside <= pass.outside;
    const entry = { t, chord: target.name, hit: ok, match: check.match, outside: check.outside, presence: check.presence };
    if (ok) return { run: advance(run, t, entry), result: 'hit' };
    return { run: { ...run, misses: run.misses + 1, log: [...run.log.slice(-99), entry] }, result: 'miss' };
}
