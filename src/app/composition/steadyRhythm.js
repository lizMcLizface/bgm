import { beatStarts } from '../meter';

const EPS = 0.01;

/**
 * How far a bar's attacks have come loose from the beat: one for a bar with none on a beat, and one for every pair of
 * neighbours that are both off the beat with a beat or more between them. A single note off the beat is a syncopation, and the
 * next one on the beat resolves it; two in a row, and the ear moves the beat to them or loses it.
 */
export function looseness(notes, meter) {
    if (!notes.length) return 0;
    const beats = beatStarts(meter), onBeat = (at) => beats.some((b) => Math.abs(b - at) < EPS);
    const attacks = notes.map((n) => n.beat).sort((a, z) => a - z);
    const hanging = attacks.filter((at, i) => i > 0 && !onBeat(at) && !onBeat(attacks[i - 1]) && at - attacks[i - 1] >= meter.unitsPerBeat - EPS).length;
    return hanging + (attacks.some(onBeat) ? 0 : 1);
}

/** The varied bar, or the one before it when the variation cost it its pulse. */
export const keepPulse = (before, after, meter) => (looseness(after, meter) > looseness(before, meter) ? before : after);
