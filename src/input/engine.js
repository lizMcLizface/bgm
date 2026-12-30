// The live side of /input: opens the chosen device with all voice processing off, takes both channels
// from the capture worklet, meters them, and runs the chosen channel through the pitch and note trackers
// and the chord check. Keeps the last few seconds of frames for the trace and the last 30 s of raw stereo
// for saving a take. The page reads `engine.state` every animation frame; events also go to listeners.

import workletUrl from './capture.worklet.js?worker&url';
import { PitchTracker, INSTRUMENT_RANGES, hzToMidi, toDb } from './pitch';
import { NoteTracker } from './notes';
import { Spectrum, SPECTRUM_SIZE, checkChord, chroma } from './spectrum';
import { encodeWav } from './wavFile';
import { createInputClock } from './clock';

const TRACE_SECONDS = 8;
const RECORD_SECONDS = 30;
const SPECTRUM_EVERY = 2048; // samples between live spectra
const CHORD_WINDOW = [0.22, 0.6]; // seconds after an onset the chord check looks for its best spectrum

export const NECK_RANGE = { guitar: { lo: 40, hi: 88 }, bass: { lo: 28, hi: 67 } };

export async function listInputs() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Input ${i + 1}` }));
}

export class InputEngine {
    constructor() {
        this.listeners = new Set();
        this.instrument = 'guitar';
        this.channel = 'left';
        this.noteOptions = {};
        this.expectedChord = null; // MIDI notes the chord check compares with
        this.reset();
    }

    reset() {
        this.state = {
            running: false, rate: 48000, channels: 0, settings: null,
            meters: { left: { peak: 0, rms: 0, hold: 0 }, right: { peak: 0, rms: 0, hold: 0 } },
            frame: null, note: null, trace: [], events: [], chroma: new Array(12).fill(0), chord: null, lastChordCheck: null,
            cpu: 0,
        };
    }

    on(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
    emit(event) {
        this.state.events = [...this.state.events.slice(-199), event];
        for (const l of this.listeners) l(event);
    }

    async start(deviceId) {
        await this.stop();
        const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
                deviceId: deviceId ? { exact: deviceId } : undefined,
                channelCount: { ideal: 2 },
                echoCancellation: false, noiseSuppression: false, autoGainControl: false,
            },
        });
        const context = new AudioContext({ latencyHint: 'interactive' });
        const source = context.createMediaStreamSource(stream);
        await this.connect(context, source, { stream });
        this.state.settings = stream.getAudioTracks()[0]?.getSettings?.() ?? null;
        return this.state.settings;
    }

    /** Plays a recorded take (a WAV saved here, or any audio file) through the same path as a live input. */
    async startFile(file, { monitor = false } = {}) {
        await this.stop();
        const context = new AudioContext({ latencyHint: 'interactive' });
        const buffer = await context.decodeAudioData(await file.arrayBuffer());
        const source = context.createBufferSource();
        source.buffer = buffer;
        await this.connect(context, source, { file: file.name });
        if (monitor) source.connect(context.destination);
        source.onended = () => { if (this.source === source) this.emit({ type: 'fileEnded', t: this.samples / this.state.rate }); };
        source.start();
        this.state.settings = { file: file.name, channelCount: buffer.numberOfChannels, sampleRate: buffer.sampleRate, duration: buffer.duration };
        return this.state.settings;
    }

    async connect(context, source, extra) {
        await context.audioWorklet.addModule(workletUrl);
        const node = new AudioWorkletNode(context, 'input-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'discrete' });
        const mute = context.createGain();
        mute.gain.value = 0;
        source.connect(node).connect(mute).connect(context.destination); // nodes pulled from the destination keep running
        // a context that puts out nothing but zeros is taken off the sound card after half a minute and run by a timer,
        // which can fall behind and lose input: a constant at -120 dB, not audible, keeps it on
        const awake = context.createConstantSource();
        awake.offset.value = 1e-6;
        awake.connect(context.destination);
        awake.start();
        node.port.onmessage = ({ data }) => this.onBlock(data);
        // not awaited: without a recent click (a file picker can outlast it) resume waits for the next one,
        // which the page forwards through resume()
        context.resume().catch(() => {});
        Object.assign(this, { stream: null, ...extra, context, source, node, mute });
        this.prepare(context.sampleRate);
        this.state.latency = { base: context.baseLatency ?? null, output: context.outputLatency ?? null };
    }

    /** Fresh analysis state at a sample rate (also what tests call before feeding onBlock directly). */
    prepare(rate) {
        this.reset();
        this.state.running = true;
        this.state.rate = rate;
        this.record = { left: new Float32Array(RECORD_SECONDS * rate), right: new Float32Array(RECORD_SECONDS * rate), write: 0, filled: 0 };
        this.analysis = new Float32Array(SPECTRUM_SIZE);
        this.spectrum = new Spectrum();
        this.sinceSpectrum = 0;
        this.samples = 0;
        this.clock = createInputClock();
        this.pendingChord = null;
        this.retrack();
    }

    /** Call from a user gesture: starts a context the browser held back. */
    resume() { if (this.context?.state === 'suspended') this.context.resume().catch(() => {}); }

    async stop() {
        if (!this.context) return;
        this.node.port.postMessage('stop');
        const source = this.source;
        this.source = null;
        try { source.stop?.(); } catch { /* a buffer source that never started */ }
        source.disconnect();
        this.stream?.getTracks().forEach((t) => t.stop());
        await this.context.close().catch(() => {});
        this.context = null;
        this.state.running = false;
    }

    /** New trackers for the current instrument (also clears their history). */
    retrack() {
        const rate = this.state.rate;
        this.pitch = new PitchTracker(rate, INSTRUMENT_RANGES[this.instrument]);
        this.notes = new NoteTracker(this.noteOptions);
        this.trackBase = this.samples ?? 0;
        this.state.note = null;
    }

    setInstrument(instrument) { this.instrument = instrument; if (this.state.running) this.retrack(); }
    setChannel(channel) { this.channel = channel; }
    setNoteOptions(options) { this.noteOptions = { ...this.noteOptions, ...options }; this.notes?.setOptions(this.noteOptions); }
    setExpectedChord(notes) {
        this.expectedChord = notes?.length ? notes : null;
        this.pendingChord = null;
        this.state.chord = null;
        this.state.lastChordCheck = null;
    }

    onBlock({ left, right, channels }) {
        const began = performance.now(), s = this.state, rate = s.rate;
        this.clock.observe((this.samples + left.length) / rate, began);
        s.channels = channels;
        for (const [name, data] of [['left', left], ['right', right]]) {
            let peak = 0, sum = 0;
            for (let i = 0; i < data.length; i++) { const a = Math.abs(data[i]); if (a > peak) peak = a; sum += data[i] * data[i]; }
            const m = s.meters[name];
            m.peak = peak; m.rms = Math.sqrt(sum / data.length); m.hold = Math.max(peak, m.hold * 0.97);
        }
        const mono = this.channel === 'right' ? right : this.channel === 'sum' ? left.map((v, i) => 0.5 * (v + right[i])) : left;

        // raw take
        const rec = this.record, n = left.length;
        for (let i = 0; i < n; i++) { rec.left[rec.write] = left[i]; rec.right[rec.write] = right[i]; rec.write = (rec.write + 1) % rec.left.length; }
        rec.filled = Math.min(rec.left.length, rec.filled + n);

        // pitch and notes
        for (const f of this.pitch.push(mono)) {
            const t = (this.trackBase + f.index) / rate, db = toDb(f.rms);
            const frame = { t, hz: f.hz, clarity: f.clarity, rms: f.rms, db, midi: f.hz > 0 ? hzToMidi(f.hz) : null };
            s.frame = frame;
            s.trace.push(frame);
            const events = this.notes.push(frame);
            frame.gate = this.notes.gate;
            frame.floor = this.notes.floorDb;
            // the ringing note keeps its octave as its fundamental fades; a pluck or silence lets go of it
            const ringing = this.notes.ringingMidi();
            this.pitch.setRinging(ringing != null ? 440 * 2 ** ((ringing - 69) / 12) : 0);
            for (const e of events) {
                if (e.type === 'noteOn') s.note = { ...e };
                if (e.type === 'noteOff' && s.note?.midi === e.midi) s.note = null;
                if (e.type === 'onset' && this.expectedChord) this.pendingChord = { t: e.t, best: null };
                this.emit(e);
            }
            if (s.note && this.notes.active) s.note.cents = this.notes.active.cents;
        }
        const cut = (this.trackBase + this.pitch.index) / rate - TRACE_SECONDS;
        while (s.trace.length && s.trace[0].t < cut) s.trace.shift();

        // spectrum: live chroma and the chord check
        this.analysis.copyWithin(0, n);
        this.analysis.set(mono, this.analysis.length - n);
        this.samples += n;
        this.sinceSpectrum += n;
        if (this.sinceSpectrum >= SPECTRUM_EVERY) {
            this.sinceSpectrum = 0;
            const now = this.samples / rate, mag = this.spectrum.analyse(this.analysis), range = NECK_RANGE[this.instrument];
            if (this.expectedChord) {
                const check = checkChord(mag, rate, this.expectedChord, range);
                s.chroma = check.chroma;
                s.chord = check;
                const p = this.pendingChord;
                if (p) {
                    const since = now - p.t;
                    if (since >= CHORD_WINDOW[0] && (!p.best || check.match - check.outside > p.best.match - p.best.outside)) p.best = check;
                    if (since >= CHORD_WINDOW[1]) {
                        this.pendingChord = null;
                        if (p.best) { 
                            // the level before the touch and once it has settled: a strum adds sound, a hand muting the strings takes it away
                            const level = (from, to) => { const db = s.trace.filter((f) => f.t >= p.t + from && f.t <= p.t + to).map((f) => f.db).sort((a, b) => a - b); return db.length ? db[db.length >> 1] : null; };
                            s.lastChordCheck = { t: p.t, ...p.best, before: level(-0.2, -0.05), after: level(0.25, 0.5) };
                            this.emit({ type: 'chordCheck', ...s.lastChordCheck });
                        }
                    }
                }
            } else {
                s.chroma = chroma(mag, rate, range.lo, range.hi + 24);
                s.chord = null;
            }
        }
        // share of the block's real time spent here
        s.cpu = s.cpu * 0.9 + 0.1 * ((performance.now() - began) / (1000 * n / rate));
    }

    /** The last `seconds` of raw stereo as a WAV file. */
    takeWav(seconds = RECORD_SECONDS) {
        const rec = this.record;
        if (!rec || !rec.filled) return null;
        const count = Math.min(rec.filled, Math.round(seconds * this.state.rate)), size = rec.left.length;
        const left = new Float32Array(count), right = new Float32Array(count);
        for (let i = 0; i < count; i++) { const at = (rec.write - count + i + size) % size; left[i] = rec.left[at]; right[i] = rec.right[at]; }
        return encodeWav([left, right], this.state.rate);
    }
}
