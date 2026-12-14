// One stream of played notes, whatever played them (docs/SESSION_MODE_PLAN.md stage 1,
// docs/PIANO_PRACTICE_PLAN.md phase 0). Sources (MIDI, the computer keyboard, the on-screen keys, later
// audio detection) call press / release; listeners get { type: 'on' | 'off', midi, velocity, time, source }.
// `time` is performance.now() milliseconds: the source's own time when it has one (a MIDI message's timeStamp,
// taken when the message arrived, before the page got round to it), else now. Timed mode maps it to the
// AudioContext clock (metronome.js heardContextTime).

export function createNoteStream({ now = () => performance.now() } = {}) {
    const listeners = new Set();
    // a key can be held by two sources at once (the MIDI key and a click); it is released when both let go.
    // A repeated press from the same source (a keyboard sending note-on twice) does not need two releases.
    const holders = new Map(); // midi -> Set of sources
    const emit = (event) => { for (const fn of [...listeners]) fn(event); };
    return {
        press(midi, velocity = 0.7, source = 'unknown', time = now()) {
            const by = holders.get(midi);
            if (by) { by.add(source); return; }
            holders.set(midi, new Set([source]));
            emit({ type: 'on', midi, velocity, time, source });
        },
        release(midi, source = 'unknown', time = now()) {
            const by = holders.get(midi);
            if (!by || !by.delete(source)) return;
            if (by.size) return;
            holders.delete(midi);
            emit({ type: 'off', midi, velocity: 0, time, source });
        },
        /** Lets go of every key (MIDI panic, the page losing focus). */
        releaseAll(source = 'panic') {
            for (const midi of [...holders.keys()]) { holders.set(midi, new Set([source])); this.release(midi, source); }
        },
        held: () => [...holders.keys()].sort((a, b) => a - b),
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    };
}
