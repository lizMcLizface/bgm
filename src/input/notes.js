// Pitch frames → note events. An onset is a quick rise in level; a note starts once the pitch after an
// onset holds steady for a couple of frames, and is dated back to the onset so the time is the pluck, not
// the moment the estimate settled. A note ends when the level falls under the gate or far under its peak,
// on a new onset (a re-pluck), or when the pitch moves to another note and stays there (legato).
// The input's own noise (hum, the interface's hiss) is followed as a floor: sound counts only once it is
// `floorMarginDb` over that floor as well as over the gate, so an idle input with hum shows nothing.

import { hzToMidi, toDb } from './pitch';

export const DEFAULT_NOTE_OPTIONS = {
    gateDb: -54, // level under which nothing is a note
    floorMarginDb: 12, // how far over the measured noise floor a note or onset must be
    floorRiseDb: 1.5, // dB per second the floor creeps up while nothing plays (it falls at once)
    floorMinDb: -100, // the floor goes no lower: digital silence would leave it far under any real noise
    muteDropDb: 12, // a fall this big inside muteWindow is a mute or a lifted finger: the note ends there
    muteWindow: 0.1, // seconds
    muteAfter: 0.15, // a note this young is still in its attack, whose spike may fall away that fast
    correctWithin: 0.15, // a pitch change this soon after a plucked note is detected corrects it (the attack read wrong)
    ghostWithin: 0.2, // a quiet note followed this soon by a much louder pluck was a touch before it, not a note
    ghostRiseDb: 10,
    thumpWindow: 0.12, // a hand landing on a string: its level falls thumpDropDb inside this from its start...
    thumpDropDb: 10,
    thumpLength: 0.3, // ...and another pluck follows within this: the hand landed, then played. (Muted that fast
    // with nothing after it, it was a short note.)
    tuningFollow: 0.2, // how fast the instrument's tuning offset follows the notes held long enough to measure
    tuningHold: 0.3, // seconds a note must last to measure the tuning by
    ringOn: 4, // seconds a plucked string may ring on under later notes: a legato change into it is that string showing through
    clarity: 0.8, // YIN clarity a frame needs to count as pitched
    onsetRiseDb: 7, // rise over the recent minimum that counts as an onset
    onsetLookback: 4, // frames the minimum is taken over
    refractory: 0.06, // seconds after an onset before another
    releaseDb: 32, // a note ends this far under its peak
    stableFrames: 2, // agreeing pitched frames needed to start a note
    changeFrames: 4, // frames on another pitch to end a note legato
    octaveChangeFrames: Infinity, // a jump of exactly an octave without a pluck is the estimate flipping (a fading fundamental), not the player
    pendingTimeout: 0.3, // an onset without a steady pitch inside this is reported unpitched
};

const median = (values) => { const s = [...values].sort((a, b) => a - b); return s[s.length >> 1]; };

/**
 * `push({ t, hz, clarity, rms })` with `t` in seconds; returns events:
 * `{type:'onset', t, db}`, `{type:'noteOn', t, midi, cents, hz, detectedAt, legato?, corrected?}`, `{type:'noteOff', t, midi, corrected?}`
 * (a corrected pair relabels a note whose attack was misread: the old note is gone, the new one starts at the pluck;
 * a `ghost` noteOff, dated at the note's own start, withdraws a quiet touch that a much louder pluck followed,
 * or a thump: a hand landing on a string, whose level collapses at once),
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
        this.played = []; // recent plucked notes { midi, t }: strings that may still ring
        this.tuning = 0; // cents the instrument sits off concert pitch, from its held notes: notes round around it
        this.floorDb = null; // the input's noise level
        this.lastT = null;
    }

    setOptions(options) { this.options = { ...this.options, ...options }; }

    /** The note ringing past its attack (MIDI), or null: what the pitch tracker holds the octave of
     * (PitchTracker.setRinging). Not during the attack, where a misread octave must still be corrected. */
    ringingMidi() {
        const a = this.active;
        return a && (!a.plucked || this.lastT - a.detectedAt >= this.options.correctWithin) ? a.midi : null;
    }

    /** Ends the active note at `t`. A note that was only a touch before a louder pluck (`touch`), or a thump
     * (its level collapsed at once and it was soon over), is withdrawn instead: its noteOff is dated at its
     * start and marked `ghost`. */
    end(events, t, touch = false, byOnset = false) {
        const a = this.active, o = this.options;
        const thump = byOnset && a.plucked && t - a.t < o.thumpLength && (a.earlyDrop ?? 0) >= o.thumpDropDb;
        if (!touch && !thump && t - a.t >= o.tuningHold) this.tuning = Math.max(-40, Math.min(40, this.tuning + o.tuningFollow * (a.cents - this.tuning)));
        if (touch || thump) {
            events.push({ type: 'noteOff', t: a.t, midi: a.midi, ghost: true });
            this.played = this.played.filter((p) => !(p.t === a.t && p.midi === a.midi));
        } else events.push({ type: 'noteOff', t, midi: a.midi });
        this.active = null;
    }

    /** The note a fractional MIDI pitch belongs to, rounded around the instrument's tuning. */
    nearest(midi) { return Math.round(midi - this.tuning / 100); }

    push({ t, hz, clarity, rms }) {
        const o = this.options, events = [], db = toDb(rms);
        const dt = this.lastT == null ? 0 : Math.max(0, t - this.lastT);
        this.lastT = t;
        if (this.floorDb == null || db < this.floorDb) this.floorDb = Math.max(db, o.floorMinDb);
        else if (!this.active && !this.pending) this.floorDb = Math.min(db, this.floorDb + o.floorRiseDb * dt);
        const gate = this.gate = Math.max(o.gateDb, this.floorDb + o.floorMarginDb);
        const recent = this.levels.slice(-o.onsetLookback);
        const floor = recent.length ? Math.min(...recent) : db;
        const span = this.levels.slice(-Math.max(1, Math.round(o.muteWindow / Math.max(dt, 1e-3))));
        const drop = span.length ? Math.max(...span) - db : 0; // how far the level fell over the mute window
        this.levels.push(db);
        if (this.levels.length > 32) this.levels.shift();

        if (db > gate && db - floor >= o.onsetRiseDb && t - this.lastOnset >= o.refractory) {
            this.lastOnset = t;
            this.released = false;
            events.push({ type: 'onset', t, db });
            if (this.active) {
                const a = this.active, touch = a.plucked && t - a.t < o.ghostWithin && db >= a.peakDb + o.ghostRiseDb;
                this.end(events, t, touch, true);
            }
            if (this.pending) events.push({ type: 'unpitched', t: this.pending.t });
            this.pending = { t, peak: db, drop: 0 };
            this.pitched = [];
            this.change = [];
        }

        if (db < gate) this.released = false;
        const pend = this.pending;
        if (pend) { pend.peak = Math.max(pend.peak, db); if (t - pend.t <= o.thumpWindow) pend.drop = Math.max(pend.drop, pend.peak - db); }
        const isPitched = clarity >= o.clarity && db > gate && hz > 0;
        const midi = isPitched ? hzToMidi(hz) : null;
        if (isPitched) this.pitched.push({ t, midi }); else this.pitched = [];
        if (this.pitched.length > 12) this.pitched.shift();

        if (this.active) {
            const a = this.active;
            a.peakDb = Math.max(a.peakDb, db);
            if (t - a.t <= o.thumpWindow) a.earlyDrop = Math.max(a.earlyDrop ?? 0, a.peakDb - db);
            const muted = drop >= o.muteDropDb && t - a.t >= o.muteAfter;
            if (db < gate || db < a.peakDb - o.releaseDb || muted) {
                this.end(events, t);
                this.released = true;
                this.change = [];
            } else if (drop >= o.muteDropDb / 2) {
                this.change = []; // falling fast: a hand coming down on the string bends the pitch, nothing new is played
            } else if (isPitched) {
                const off = midi - a.midi;
                // in the attack, any settling on another note name counts (a hard pluck starts sharp, and the
                // first estimate can round to the note above); later, only a clear move does
                const inAttack = a.plucked && t - a.detectedAt < o.correctWithin && this.nearest(midi) !== a.midi;
                if (Math.abs(off) < 0.6 && !inAttack) { a.cents = a.cents * 0.7 + off * 100 * 0.3; this.change = []; }
                else {
                    this.change.push({ t, midi });
                    const values = this.change.map((c) => c.midi), spread = Math.max(...values) - Math.min(...values);
                    const target = this.nearest(median(values)), octave = Math.abs(target - a.midi) === 12;
                    const early = a.plucked && this.change[0].t - a.detectedAt < o.correctWithin;
                    const ringing = this.played.some((p) => p.midi === target && t - p.t < o.ringOn);
                    if (spread > 0.8) this.change = [this.change.at(-1)];
                    else if (target === a.midi) { if (this.change.length >= o.changeFrames) this.change = []; }
                    else if (!early && ringing) this.change = []; // an earlier string still ringing, heard as this one fades
                    else if (early && this.change.length >= o.changeFrames) {
                        // the attack was read wrong: the note becomes the pitch it settled on, from the pluck
                        events.push({ type: 'noteOff', t: a.t, midi: a.midi, corrected: true });
                        this.active = { midi: target, t: a.t, peakDb: a.peakDb, cents: (median(values) - target) * 100, plucked: true, earlyDrop: a.earlyDrop, detectedAt: a.detectedAt };
                        const mine = this.played.find((p) => p.t === a.t && p.midi === a.midi);
                        if (mine) mine.midi = target;
                        events.push({ type: 'noteOn', t: a.t, midi: target, cents: this.active.cents, hz, detectedAt: t, corrected: true });
                        this.change = [];
                    } else if (!early && this.change.length >= (octave ? o.octaveChangeFrames : o.changeFrames)) {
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
                const m = median(last), target = this.nearest(m);
                const start = this.pending?.t ?? this.pitched.at(-o.stableFrames).t;
                // without an onset, only a clearly sounding pitch starts a note (a soft fade-in, a hammer-on from silence)
                if (this.pending || (!this.released && db > gate + 10)) {
                    // levels since the onset count: the thump check and the release measure from the pluck's peak
                    this.active = { midi: target, t: start, peakDb: Math.max(db, pend?.peak ?? db), earlyDrop: pend?.drop ?? 0, cents: (m - target) * 100, plucked: !!pend, detectedAt: t };
                    if (this.pending) this.played = [...this.played.filter((p) => t - p.t < o.ringOn), { midi: target, t: start }];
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
