// Runs a line against the metronome (app/session/timedLine.js): count-in, clicks, judging, and going round again.
// It knows nothing of the instrument: steps are pitches on beats and presses come from the note stream, so a drill
// for another instrument brings its own steps, stream and picture. Presses and clicks share the clock of what is
// heard (metronome.js), less the measured key delay of the press's source.

import { isBlip } from './useInstrumentInput';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createMetronome, heardContextTime } from '../app/session/metronome';
import { createBand } from './backing';
import { evenLine, createLineJudge, summarizeLine } from '../app/session/timedLine';

export const COUNT_IN = 4;
const REST_MS = 1800; // between passes: a moment to read the result

/** With quiet bars on, every second bar of the run goes without the click (never the count-in or the first bar). */
export const quietBeat = (beat) => { const bar = Math.floor(beat / COUNT_IN); return bar >= 2 && bar % 2 === 0; };

/**
 * @param {object} args - read afresh at each pass
 * @param {string} args.id - what is being run; a change ends the run
 * @param {(number[]|{ midis: number[] })[]} args.steps
 * @param {number} args.bpm
 * @param {number} args.notesPerBeat
 * @param {boolean} args.anyOctave
 * @param {boolean} args.click
 * @param {boolean} [args.gaps] - quiet bars: every second bar without click or lights
 * @param {() => Promise<AudioContext|null>} args.ensureAudio
 * @param {object} args.stream - noteStream
 * @param {Record<string, number>} args.delays - ms per source
 * @param {number} [args.lag] - seconds a source may report a note after it was played (audio detection): nothing is called missed sooner
 * @param {object} [args.band] - the backing band's settings (backing.js), and args.chordAt what its bass plays; quiet bars silence it too
 * @param {(summary: object) => boolean} args.onPass - the pass's summary; true to go round again
 * @returns {{ view: object|null, waiting: boolean, start: () => void, stop: () => void }} view, while a pass runs:
 *   { countIn: beats left or 0, beat, at: the step due, wrong: the last press when it fitted nothing, hit, extra, last: offset }
 */
export function useTimedLine(args) {
    const live = useRef(args);
    live.current = args;
    const run = useRef(null), again = useRef(0), starting = useRef(0);
    const [view, setView] = useState(null);
    const [waiting, setWaiting] = useState(false);

    const end = useCallback(() => {
        const r = run.current;
        run.current = null;
        if (r) { cancelAnimationFrame(r.raf); r.metronome.stop(); r.band.stop(); r.unsubscribe(); }
        setView(null);
    }, []);
    const stop = useCallback(() => {
        starting.current++; // a start still waiting for the sound gives up
        clearTimeout(again.current);
        setWaiting(false);
        end();
    }, [end]);

    const start = useCallback(async () => {
        stop();
        const token = starting.current;
        const ctx = await live.current.ensureAudio();
        if (!ctx || token !== starting.current) return;
        const { steps, bpm, notesPerBeat, anyOctave, stream, lag = 0 } = live.current;
        if (!steps.length) return;
        let band = null;
        const metronome = createMetronome(ctx, { bpm, beatsPerBar: COUNT_IN, onBeat: (n, at) => band.beat(n, at), audible: (n) => live.current.click && !(live.current.gaps && quietBeat(n)) });
        band = createBand(ctx, { beatSec: metronome.beatSec, countIn: COUNT_IN, settings: () => live.current.band, chordAt: (n) => live.current.chordAt?.(n) ?? null, silent: (n) => !!live.current.gaps && quietBeat(n) });
        metronome.start();
        const spacing = metronome.beatSec / notesPerBeat, delay = { ...live.current.delays };
        const line = evenLine(steps, notesPerBeat), timeOf = (beat) => metronome.timeOfBeat(COUNT_IN + beat);
        const judge = createLineJudge(line, { timeOf, spacing, anyOctave });
        const r = { metronome, band, raf: 0, last: null, wrong: null, times: new Map(), shown: '' };
        r.unsubscribe = stream.subscribe((e) => {
            if (e.type === 'cancel' || (isBlip(e) && r.wrong === e.midi)) { // taken back: under the time it was judged at, as the clocks' mapping moves a little
                if (!r.times.has(e.midi)) return;
                judge.withdraw(e.midi, r.times.get(e.midi));
                if (r.wrong === e.midi) r.wrong = null;
                return;
            }
            if (e.type !== 'on') return;
            r.times.delete(e.midi);
            const t = heardContextTime(ctx, e.time) - (delay[e.source] || 0) / 1000;
            if (t < timeOf(0) - judge.tol.window) return; // during the count-in
            r.times.set(e.midi, t);
            const said = judge.press(e.midi, t, e.velocity ?? null);
            r.wrong = said.extra ? e.midi : null;
            if (!said.extra) r.last = said.offset;
        });
        run.current = r;
        const finish = () => {
            const summary = { ...summarizeLine(judge), bpm, spacing };
            end();
            if (!live.current.onPass(summary)) return;
            setWaiting(true);
            again.current = setTimeout(start, REST_MS);
        };
        const frame = () => {
            if (run.current !== r) return;
            const now = heardContextTime(ctx), beat = metronome.beatAt(now);
            judge.close(now - lag);
            const { notes, hits, extras } = judge.best;
            if (judge.done && now > timeOf(line[line.length - 1].at) + judge.tol.window) { finish(); return; }
            // the step due: once played, or halfway past it, the next one
            const open = new Set(notes.filter((n) => !n.hit).map((n) => n.step));
            const due = line.findIndex((s, i) => open.has(i) && timeOf(s.at) > now - spacing / 2);
            const next = { countIn: beat < COUNT_IN ? COUNT_IN - Math.max(0, Math.floor(beat)) : 0, beat: Math.floor(beat), quiet: !!live.current.gaps && quietBeat(Math.floor(beat)), at: due < 0 ? line.length : due, wrong: r.wrong,
                hit: hits, extra: extras.length, last: r.last, missed: [...new Set(notes.filter((n) => n.missed).map((n) => n.step))] };
            const key = JSON.stringify(next);
            if (key !== r.shown) { r.shown = key; setView(next); } // not every frame: the card carries a staff
            r.raf = requestAnimationFrame(frame);
        };
        r.raf = requestAnimationFrame(frame);
    }, [stop, end]);

    useEffect(() => stop, [args.id, stop]);
    return { view, waiting, start, stop };
}
