// The piece as a MIDI file: the notes Save audio would render (the same plan, from the start, with the voices that are
// heard), a track per voice, laid on the bars rather than on the clock, so it opens on the grid in a music program.
// Tempo changes and rubato are in the tempo track; sections and chords are its markers. The sounds themselves cannot
// go along: each track names its nearest General MIDI instrument.

import { planNotes } from './render';
import { DRUMS } from '../percussion';
import { METERS, unitsPerMinute } from '../meter';
import { PPQ, midiEvent as ev, writeMidi } from './midiFileWriter';

const CHANNELS = { lead: 0, counter: 1, pad: 2, rhythm: 3, bass: 4, perc: 9 };
const NAMES = { lead: 'Lead', counter: 'Second lead', pad: 'Pad', rhythm: 'Rhythm', bass: 'Bass', perc: 'Percussion' };
// General MIDI drum notes
const GM_DRUMS = { kick: 36, punch: 35, brush: 40, snare: 38, shaker: 70, rim: 37, hat: 42, swish: 82, tom: 45, clap: 39, ride: 51, crash: 49, bell: 53, sizzle: 59 };
// ... and programs (counted from 0), by how the voice makes its sound
const PIANO = 0, NYLON_GUITAR = 24, FALLBACK = { lead: 80, counter: 82, pad: 89, rhythm: 4, bass: 38 };
const programFor = (role, preset) => (preset?.stringModel === 'piano' ? PIANO : preset?.stringModel === 'plucked' ? (role === 'bass' ? 32 : NYLON_GUITAR) : FALLBACK[role]);

/** The key signature nearest a scale: { fifths, minor }. */
export function signatureFor(pitchClasses, tonic = pitchClasses[0]) {
    const has = new Set(pitchClasses.map((p) => ((p % 12) + 12) % 12));
    let best = { fifths: 0, score: -1 };
    for (const fifths of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]) {
        const major = [0, 2, 4, 5, 7, 9, 11].map((s) => (((s + 7 * fifths) % 12) + 12) % 12);
        const score = major.filter((p) => has.has(p)).length;
        if (score > best.score) best = { fifths, score };
    }
    return { fifths: best.fifths, minor: has.has((tonic + 3) % 12) && !has.has((tonic + 4) % 12) };
}

/** The denominator written under a meter: 8 for 6/8. */
const denominator = (meter) => Number((meter.label ?? '4/4').match(/\/(\d+)/)[1]);

/**
 * @param {Generator} gen
 * @param {number} seconds
 * @param {object} [options]
 * @param {boolean} [options.ending] - end on the home chord
 * @param {boolean} [options.exact] - leave out the loosened timing and the slowing at cadences, for writing it down
 * @returns {{ bytes: Uint8Array, notes: number, bars: number }}
 */
export function pieceMidi(gen, seconds, { ending = false, exact = false } = {}) {
    const anySolo = Object.values(gen.roles).some((r) => r.solo);
    const heard = Object.keys(CHANNELS).filter((role) => gen.roles[role] && (anySolo ? gen.roles[role].solo : !gen.roles[role].mute) && gen.roles[role].volume > 0);
    const bars = [];
    planNotes(gen, {}, seconds, ending, bars, (planner) => {
        if (!exact) return;
        planner.settings.humanize = { ...planner.settings.humanize, timing: 0 };
        planner.settings.rubato = 0;
        planner.instrumentGroove = false;
        planner.phrasePerformance = false;
    });
    const conductor = [{ tick: 0, bytes: ev.name('calmbgm') }];
    const played = Object.fromEntries(heard.map((role) => [role, []]));
    let tick = 0, tempo = null, time = null, key = null, section = null, chord = null;
    for (const bar of bars) {
        const meter = bar.meter ?? METERS['4/4'], unit = denominator(meter), unitTicks = (PPQ * 4) / unit, start = tick;
        const say = (at, bytes) => conductor.push({ tick: Math.round(at), bytes });
        if (time !== meter.label) { say(start, ev.time(meter.units, unit)); time = meter.label; }
        if (bar.scalePcs?.length) {
            const { fifths, minor } = signatureFor(bar.scalePcs);
            if (key !== `${fifths}${minor}`) { say(start, ev.key(fifths, minor)); key = `${fifths}${minor}`; }
        }
        const quarterBpm = unitsPerMinute(meter, bar.bpm) * (4 / unit);
        for (let u = 0; u < meter.units; u++) {
            const now = quarterBpm * (bar.rubato?.[u] ?? 1);
            if (tempo === null || Math.abs(now - tempo) > 0.005) { say(start + u * unitTicks, ev.tempo(now)); tempo = now; }
        }
        if (bar.section && bar.section.start !== section) { say(start, ev.marker(bar.section.type[0].toUpperCase() + bar.section.type.slice(1))); section = bar.section.start; }
        if (bar.chordStart || chord !== bar.chord.name) { say(start, ev.marker(bar.chord.name)); chord = bar.chord.name; }
        for (const e of bar.events) {
            if (!played[e.role]) continue;
            const midi = e.role === 'perc' ? GM_DRUMS[DRUMS[e.midi]] : Math.round(e.midi);
            if (!(midi >= 0 && midi <= 127)) continue;
            const from = Math.max(0, Math.round(start + e.beat * unitTicks));
            played[e.role].push({ midi, from, to: Math.max(from + 1, Math.round(start + (e.beat + e.length) * unitTicks)), velocity: Math.max(1, Math.min(127, Math.round((e.velocity ?? 0.7) * 127))) });
        }
        tick += Math.round(meter.units * unitTicks);
    }
    let count = 0;
    const tracks = heard.filter((role) => played[role].length).map((role) => {
        const channel = CHANNELS[role], r = gen.roles[role];
        const out = [{ tick: 0, bytes: ev.name(NAMES[role]) }];
        if (role !== 'perc') out.push({ tick: 0, bytes: ev.program(channel, programFor(role, r.instrument?.preset)) });
        out.push({ tick: 0, bytes: ev.control(channel, 7, Math.max(1, Math.min(127, Math.round(r.volume * 127)))) });
        // a note struck again while it still sounds ends there: a key is either down or up
        const last = new Map(), notes = [];
        for (const n of played[role].sort((a, b) => a.from - b.from || b.velocity - a.velocity)) {
            const before = last.get(n.midi);
            if (before?.from === n.from) { before.to = Math.max(before.to, n.to); continue; }
            if (before && before.to > n.from) before.to = n.from;
            last.set(n.midi, n);
            notes.push(n);
        }
        count += notes.length;
        // (offs first, so that at one tick a key comes up before it goes down again)
        return [...out, ...notes.map((n) => ({ tick: n.to, bytes: ev.off(channel, n.midi) })), ...notes.map((n) => ({ tick: n.from, bytes: ev.on(channel, n.midi, n.velocity) }))];
    });
    return { bytes: writeMidi([conductor, ...tracks]), notes: count, bars: bars.length };
}
