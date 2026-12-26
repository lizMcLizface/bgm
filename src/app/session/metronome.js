// A metronome on the AudioContext clock, and the mapping from key-press times to that clock
// (docs/PIANO_PRACTICE_PLAN.md phase 2: timed mode).
//
// Beat n sounds at start + n * 60 / bpm in AudioContext time. Clicks are scheduled a little ahead
// (a timer every 25 ms schedules everything due in the next 120 ms), so they stay exact however busy the page is.
//
// Judging compares a key press with what the player HEARD at that moment, not with what the context was
// computing: getOutputTimestamp() pairs the context time now reaching the speakers with a performance.now()
// time, so a press at performance time p maps to the context time that was sounding then. Without it,
// the output latency is subtracted instead.

/** Seconds per beat. */
export const beatSeconds = (bpm) => 60 / bpm;

/**
 * The context time that was sounding at performance.now() time `perfMs`.
 * @param {{ currentTime: number, outputLatency?: number, baseLatency?: number, getOutputTimestamp?: () => { contextTime: number, performanceTime: number } }} ctx
 */
export function heardContextTime(ctx, perfMs = performance.now()) {
    const ts = ctx.getOutputTimestamp?.();
    if (ts && ts.performanceTime > 0) return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
    const nowPerf = performance.now();
    return ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) - (nowPerf - perfMs) / 1000;
}

function click(ctx, at, accent, level) {
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = accent ? 1760 : 1175;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level * (accent ? 1 : 0.7), at + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(at); osc.stop(at + 0.08);
    osc.onended = () => gain.disconnect();
}

/**
 * @param {AudioContext} ctx
 * @param {{ bpm: number, beatsPerBar?: number, audible?: (beat: number) => boolean, level?: number, onBeat?: (beat: number, at: number) => void }} options - audible is asked per click (with its beat), so the click can be muted mid-run; onBeat is told each beat a moment ahead, with its time, for whatever plays along (practice/backing.js)
 */
export function createMetronome(ctx, { bpm, beatsPerBar = 4, audible = () => true, level = 0.35, onBeat = null }) {
    const spb = beatSeconds(bpm);
    let start = null, next = 0, timer = null;
    const schedule = () => {
        const horizon = ctx.currentTime + 0.12;
        while (start + next * spb < horizon) {
            const at = start + next * spb;
            if (at >= ctx.currentTime) {
                if (audible(next)) click(ctx, at, next % beatsPerBar === 0, level);
                onBeat?.(next, at);
            }
            next++;
        }
    };
    return {
        bpm, beatsPerBar, beatSec: spb,
        /** Starts beat 0 at `at` (context time), by default a moment from now. */
        start(at = ctx.currentTime + 0.15) { start = at; next = 0; clearInterval(timer); timer = setInterval(schedule, 25); schedule(); return at; },
        stop() { clearInterval(timer); timer = null; },
        get startTime() { return start; },
        timeOfBeat: (n) => start + n * spb,
        /** Beats since beat 0 (fractional) at context time t. */
        beatAt: (t) => (t - start) / spb,
    };
}
