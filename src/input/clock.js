// Puts the input's own time (seconds of audio taken in) on the page's clock (performance.now() milliseconds), so a
// plucked note can be judged against a click from another AudioContext. A block of audio reaches the page at best
// right after its last sample and often later, never earlier: the smallest gap seen lately is the true one. The
// interface's own delay stays in; Key delay measures that with the player's hands.

// long enough to hold a block that came through promptly; short, because an audio hiccup loses samples and moves the
// true gap for good: notes dated by the old one would all come out early
const KEEP_MS = 1200;

export function createInputClock() {
    let gaps = []; // { at, gap } smallest last kept in rising order: the first is the minimum of the window
    return {
        /** A block ending at input time `t` (s) arrived at `perf` (ms). */
        observe(t, perf) {
            const gap = perf - t * 1000;
            while (gaps.length && gaps[gaps.length - 1].gap >= gap) gaps.pop();
            gaps.push({ at: perf, gap });
            while (gaps[0].at < perf - KEEP_MS) gaps.shift();
        },
        /** The performance.now() time of input time `t`; null before any audio. */
        toPerf: (t) => (gaps.length ? t * 1000 + gaps[0].gap : null),
    };
}
