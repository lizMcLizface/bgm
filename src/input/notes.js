// Pitch frames → note events. An onset is a quick rise in level; a note starts once the pitch after an
// onset holds steady for a couple of frames, and is dated back to the onset so the time is the pluck, not
// the moment the estimate settled. A note ends when the level falls under the gate or far under its peak,
// on a new onset (a re-pluck), or when the pitch moves to another note and stays there (legato).

import { hzToMidi, toDb } from './pitch';

export const DEFAULT_NOTE_OPTIONS = {
    gateDb: -54, // level under which nothing is a note
    clarity: 0.8, // YIN clarity a frame needs to count as pitched
    onsetRiseDb: 7, // rise over the recent minimum that counts as an onset
    onsetLookback: 4, // frames the minimum is taken over
    refractory: 0.06, // seconds after an onset before another
    releaseDb: 32, // a note ends this far under its peak
    stableFrames: 2, // agreeing pitched frames needed to start a note
    changeFrames: 4, // frames on another pitch to end a note legato
    octaveChangeFrames: 10, // a jump of exactly an octave is usually the estimate flipping, not the player
    pendingTimeout: 0.3, // an onset without a steady pitch inside this is reported unpitched
};

const median = (values) => { const s = [...values].sort((a, b) => a - b); return s[s.length >> 1]; };

/**
 * `push({ t, hz, clarity, rms })` with `t` in seconds; returns events:
 * `{type:'onset', t, db}`, `{type:'noteOn', t, midi, cents, hz, detectedAt, legato?}`, `{type:'noteOff', t, midi}`,
 * `{type:'unpitched', t}` (an onset that never settled: a chord, a mute, a scratch).
 */
export class NoteTracker {
    constructor(options = {}) {
        this.options = { ...DEFAULT_NOTE_OPTIONS, ...options };
        this.reset();
    }

    reset() {
        this.levels = [];
        this.lastOnset = -Infinity;
        this.pending = null; // { t } awaiting a steady pitch
        this.pitched = []; // recent consecutive pitched frames { t, midi }
        this.active = null; // { midi, t, peakDb, cents }
        this.change = []; // frames disagreeing with the active note
        this.released = false; // a note just died away: the next needs an onset, or silence first
    }

    setOptions(options) { this.options = { ...this.options, ...options }; }

    push({ t, hz, clarity, rms }) {
        const o = this.options, events = [], db = toDb(rms);
        const recent = this.levels.slice(-o.onsetLookback);
        const floor = recent.length ? Math.min(...recent) : db;
        this.levels.push(db);
        if (this.levels.length > 32) this.levels.shift();

        if (db > o.gateDb && db - floor >= o.onsetRiseDb && t - this.lastOnset >= o.refractory) {
            this.lastOnset = t;
            this.released = false;
            events.push({ type: 'onset', t, db });
            if (this.active) { events.push({ type: 'noteOff', t, midi: this.active.midi }); this.active = null; }
            if (this.pending) events.push({ type: 'unpitched', t: this.pending.t });
            this.pending = { t };
            this.pitched = [];
            this.change = [];
        }

        if (db < o.gateDb) this.released = false;
        const isPitched = clarity >= o.clarity && db > o.gateDb && hz > 0;
        const midi = isPitched ? hzToMidi(hz) : null;
        if (isPitched) this.pitched.push({ t, midi }); else this.pitched = [];
        if (this.pitched.length > 12) this.pitched.shift();

        if (this.active) {
            const a = this.active;
            a.peakDb = Math.max(a.peakDb, db);
            if (db < o.gateDb || db < a.peakDb - o.releaseDb) {
                events.push({ type: 'noteOff', t, midi: a.midi });
                this.active = null;
                this.released = true;
                this.change = [];
            } else if (isPitched) {
                const off = midi - a.midi;
                if (Math.abs(off) < 0.6) { a.cents = a.cents * 0.7 + off * 100 * 0.3; this.change = []; }
                else {
                    this.change.push({ t, midi });
                    const values = this.change.map((c) => c.midi), spread = Math.max(...values) - Math.min(...values);
                    const target = Math.round(median(values)), octave = Math.abs(target - a.midi) === 12;
                    if (spread > 0.8) this.change = [this.change.at(-1)];
                    else if (this.change.length >= (octave ? o.octaveChangeFrames : o.changeFrames)) {
                        const start = this.change[0].t;
                        events.push({ type: 'noteOff', t: start, midi: a.midi });
                        this.active = { midi: target, t: start, peakDb: db, cents: (median(values) - target) * 100 };
                        events.push({ type: 'noteOn', t: start, midi: target, cents: this.active.cents, hz, detectedAt: t, legato: true });
                        this.change = [];
                    }
                }
            }
        } else if (this.pitched.length >= o.stableFrames) {
            const last = this.pitched.slice(-o.stableFrames).map((p) => p.midi);
            if (Math.max(...last) - Math.min(...last) < 0.5) {
                const m = median(last), target = Math.round(m);
                const start = this.pending?.t ?? this.pitched.at(-o.stableFrames).t;
                // without an onset, only a clearly sounding pitch starts a note (a soft fade-in, a hammer-on from silence)
                if (this.pending || (!this.released && db > o.gateDb + 10)) {
                    this.active = { midi: target, t: start, peakDb: db, cents: (m - target) * 100 };
                    events.push({ type: 'noteOn', t: start, midi: target, cents: this.active.cents, hz, detectedAt: t });
                    this.pending = null;
                }
            }
        }

        if (this.pending && t - this.pending.t > o.pendingTimeout) {
            events.push({ type: 'unpitched', t: this.pending.t });
            this.pending = null;
        }
        return events;
    }
}
