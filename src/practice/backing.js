// A backing band for practice: the generator's drum patterns and kit (app/percussion.js, app/engine/drumKit.js)
// and a plucked bass that follows the chords. It is booked beat by beat from the metronome (metronome.js onBeat),
// on the same clock as the click, so what is played over it is judged exactly as before.
//
// Which notes fall on a beat is worked out here without any sound (bandBeat), and is the same every time.

import { drumBar, DEFAULT_DRUMS } from '../app/percussion';
import { METERS } from '../app/meter';
import { stringBuffer } from '../app/engine/pluckedString';

const BAR = 4;
/** The band's styles: the generator's drum style, and how its bass moves. */
export const BANDS = {
    off: { label: 'Off' },
    soft: { label: 'Soft', drums: 'heartbeat', bass: 'held', text: 'A slow pulse and long bass notes' },
    brushes: { label: 'Brushes', drums: 'brushes', bass: 'walk', text: 'Brushes and a walking bass' },
    lofi: { label: 'Lo-fi', drums: 'lofi', bass: 'groove', text: 'A laid-back beat' },
    downtempo: { label: 'Downtempo', drums: 'downtempo', bass: 'groove', text: 'Slower and heavier' },
    drive: { label: 'Driving', drums: 'drive', bass: 'eighths', text: 'A steady rock-like beat, the bass in eighths' },
};
export const BAND_LEVELS = { quiet: 0.35, medium: 0.65, loud: 1 };
export const DEFAULT_BAND = { style: 'off', bass: true, level: 'medium' };
export const bandOn = (band) => !!BANDS[band?.style]?.drums;

const LOW_E = 28;
/** The bass's key for a pitch class: its lowest octave, from the low E up. */
export const bassKey = (pc) => LOW_E + ((((pc - LOW_E) % 12) + 12) % 12);
const above = (root, pc) => root + ((((pc - root) % 12) + 12) % 12);

/**
 * The bass on one beat.
 * @param {string} how - 'held' | 'walk' | 'groove' | 'eighths'
 * @param {{ pcs: number[], start: number, length: number }} chord - the chord sounding, and the beat it began on
 * @param {{ pcs: number[] }|null} next - the chord after it
 * @returns {{ midi: number, at: number, beats: number, velocity: number }[]} at: beats after this one
 */
export function bassBeat(how, beat, chord, next = null) {
    const root = bassKey(chord.pcs[0]), third = above(root, chord.pcs[1]), fifth = above(root, chord.pcs[2]);
    const into = beat - chord.start, left = chord.length - into, k = into % BAR;
    const note = (midi, at, beats, velocity) => ({ midi, at, beats: Math.min(beats, left - at), velocity });
    if (how === 'eighths') return [note(root, 0, 0.45, k === 0 ? 0.85 : 0.7), note(root, 0.5, 0.45, 0.6)];
    if (how === 'walk') {
        // the last beat before a new chord steps to its root from a half step away, on the nearer side
        if (left === 1 && into > 0 && next && next.pcs[0] !== chord.pcs[0]) {
            const to = bassKey(next.pcs[0]);
            return [note(to > LOW_E && to >= root ? to - 1 : to + 1, 0, 0.95, 0.65)];
        }
        return [note([root, third, fifth, third][k], 0, 0.95, k === 0 ? 0.8 : 0.65)];
    }
    if (how === 'groove') return k === 0 ? [note(root, 0, 1.4, 0.85)] : k === 1 ? [note(root, 0.5, 0.45, 0.55)] : k === 2 ? [note(fifth, 0, 1.8, 0.7)] : [];
    return k === 0 ? [note(root, 0, 2, 0.75)] : k === 2 ? [note(fifth, 0, 2, 0.55)] : [];
}

/** The drums' bar: the generator's own pattern in four, without its crashes and bells. */
export const drumsBar = (style, bar, seed = 7) => drumBar({ bar, meter: METERS['4/4'], drums: { ...DEFAULT_DRUMS, style: BANDS[style].drums, activity: 0.45, variation: 0.35, sprinkle: 0 },
    section: null, sectionsMode: 'off', phraseStart: Math.floor(bar / 4) * 4, seed });

/**
 * Everything the band plays from beat `n` up to the next one.
 * @param {number} n - the metronome's beat; the band comes in after `countIn`
 * @param {{ band: object, countIn?: number, chordAt?: (beat: number) => object|null }} args - chordAt: the chord at a metronome beat, { pcs, start, length }
 */
export function bandBeat(n, { band, countIn = BAR, chordAt = () => null }) {
    const b = n - countIn, style = BANDS[band?.style];
    if (b < 0 || !style?.drums) return { drums: [], bass: [] };
    const k = b % BAR, drums = drumsBar(band.style, Math.floor(b / BAR)).filter((e) => e.beat >= k && e.beat < k + 1).map((e) => ({ ...e, at: e.beat - k }));
    const chord = band.bass === false ? null : chordAt(n);
    return { drums, bass: chord ? bassBeat(style.bass, n, chord, chordAt(chord.start + chord.length)) : [] };
}

/**
 * The chords of a progression laid along the beats, for chordAt.
 * @param {object[]} chords - describeChord results, round and round
 * @param {number} beats - each chord's length
 */
export const chordsAlong = (chords, beats, countIn = BAR) => (n) => {
    const k = Math.floor((n - countIn) / beats);
    return k < 0 || !chords.length ? null : { ...chords[k % chords.length], start: countIn + k * beats, length: beats };
};

// ---- sound ---------------------------------------------------------------------------------------------------

const BASS = { decay: 2.4, damping: 0.55, position: 0.28, body: 0.3, softness: 0.55, seed: 5 };
const kits = new WeakMap(); // one kit per audio context
// loaded when a band is first wanted: the page has no other use for the generator's engine
const loadKit = (ctx) => {
    if (!kits.has(ctx)) kits.set(ctx, import('../app/engine/drumKit').then(({ default: DrumKit }) => new DrumKit({ context: ctx, externalEffects: true })));
    return kits.get(ctx);
};

/**
 * Plays the band along a metronome.
 * @param {AudioContext} ctx
 * @param {{ beatSec: number, countIn?: number, settings: () => object, chordAt?: (beat: number) => object|null, silent?: (beat: number) => boolean }} args - settings is asked at each beat, so the style can change while it plays
 * @returns {{ beat: (n: number, at: number) => void, stop: () => void }}
 */
export function createBand(ctx, { beatSec, countIn = BAR, settings, chordAt, silent = () => false }) {
    const out = ctx.createGain(), sources = new Set();
    out.connect(ctx.destination);
    let stopped = false, kit = null, asked = false;
    const wantKit = () => {
        if (asked) return;
        asked = true;
        loadKit(ctx).then((k) => { if (stopped) return; k.disconnect(); k.connect(out); kit = k; }).catch(() => kits.delete(ctx)); // without its kit the band is bass alone
    };
    if (bandOn(settings())) wantKit(); // the count-in gives it time
    const pluck = ({ midi, at, beats, velocity }, t0) => {
        const src = ctx.createBufferSource(), gain = ctx.createGain(), at0 = t0 + at * beatSec, end = at0 + beats * beatSec;
        src.buffer = stringBuffer(ctx, 440 * 2 ** ((midi - 69) / 12), BASS);
        gain.gain.setValueAtTime(velocity * 0.75, at0);
        gain.gain.setValueAtTime(velocity * 0.75, Math.max(at0, end - 0.03));
        gain.gain.linearRampToValueAtTime(0, end + 0.03);
        src.connect(gain); gain.connect(out);
        src.start(at0); src.stop(end + 0.05);
        sources.add(src);
        src.onended = () => { sources.delete(src); gain.disconnect(); };
    };
    return {
        beat(n, at) {
            const band = settings();
            if (stopped || silent(n) || !bandOn(band)) return;
            wantKit();
            out.gain.setValueAtTime(BAND_LEVELS[band.level] ?? BAND_LEVELS.medium, at);
            const { drums, bass } = bandBeat(n, { band, countIn, chordAt });
            if (kit) for (const e of drums) kit.scheduleNote(e.midi, at + e.at * beatSec, e.length * beatSec, e.velocity, e.detune);
            for (const e of bass) pluck(e, at);
        },
        stop() {
            if (stopped) return;
            stopped = true;
            out.gain.cancelScheduledValues(ctx.currentTime);
            out.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
            kit?.silence();
            sources.forEach((s) => { try { s.stop(ctx.currentTime + 0.15); } catch { /* ended */ } });
            setTimeout(() => out.disconnect(), 300);
        },
    };
}
