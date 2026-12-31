import { unitsPerMinute } from '../meter';

// A melody note held a semitone (or a semitone and an octave) over a note of the chord sounds sour even when it belongs to the chord: the
// root over a major seventh's seventh, a minor third over the ninth. The melody keeps its note and the chord's colour note gives way:
// a seventh or ninth that has been sounding for a while ends where the melody note comes in, one struck with it is left out. A part that
// would be left with a single line instead plays its nearest other chord note, so a figure keeps its beat.
const HELD = .6, OVERLAP = .3, SETTLED = .5; // seconds: a melody note that counts, a rub that is heard, a colour note worth starting
const ROLES = ['pad', 'rhythm'], EPS = .01;
const mod = (n) => ((n % 12) + 12) % 12;

/** `lead`: the melody's notes from this bar on, in beats of this bar. Returns the bar's events with the chord parts made to fit. */
export function yieldToMelody(events, { lead, chord, meter, bpm }) {
    const second = unitsPerMinute(meter, bpm) / 60, colours = chord.pitchClasses.slice(3), held = lead.filter((n) => n.length >= HELD * second);
    if (!colours.length || !held.length) return events;
    const rub = (midi, beat, length) => held.find((n) => (n.midi - midi === 1 || n.midi - midi === 13)
        && Math.min(n.beat + n.length, beat + length) - Math.max(n.beat, beat) >= OVERLAP * second);
    const out = [];
    for (const e of events) {
        const over = ROLES.includes(e.role) && colours.includes(mod(e.midi)) ? rub(e.midi, e.beat, e.length) : null;
        if (!over) { out.push(e); continue; }
        if (over.beat - e.beat >= SETTLED * second) { out.push({ ...e, length: over.beat - e.beat }); continue; }
        const struck = events.filter((x) => x !== e && x.role === e.role && Math.abs(x.beat - e.beat) < EPS);
        if (struck.length >= 2) continue;
        const other = [-1, 1, -2, 2, -3, 3, -4, 4, -5, 5].map((by) => e.midi + by).find((midi) => chord.pitchClasses.includes(mod(midi))
            && !struck.some((x) => x.midi === midi) && !rub(midi, e.beat, e.length));
        out.push(other === undefined ? e : { ...e, midi: other });
    }
    return out;
}
