import { notesInRange } from '../arranger';
import { groupStarts } from '../meter';

// The band joins a styled song (melodicStyle.js, settings.melodyParts): the bass plays the theme's rhythm and shape on
// chord tones, and a rhythmic chord part keeps its own pulse and takes on the attacks and accents of its opening bars. Both come from the theme itself, so they
// follow it when it changes. A walking bass and held chords keep their own idiom.
export const SONG_RHYTHM_STYLES = ['pulse', 'arpeggio', 'sequence'];
const BASS_NOTES = { whole: 2, half: 3 };
const EPS = 0.01;

/** Whether a preset has a part the switch can change: a bass that is not only walking; rhythmic chords, unless programmed sequencer lanes play them. */
export function songPartCan(settings, part) {
    const sum = (weights, keys) => keys.reduce((total, key) => total + (weights?.[key] ?? 0), 0);
    if (part === 'bass') return sum(settings.bassWeights, ['whole', 'half', 'drive']) > 0;
    if (settings.sequencer?.on && settings.sequencer.arrangement && settings.sequencer.lanes) return false;
    return ['rhythm', 'split'].includes(settings.layers) || sum(settings.padWeights, SONG_RHYTHM_STYLES) > 0;
}

const nearest = (notes, target) => notes.reduce((best, n) => (Math.abs(n - target) < Math.abs(best - target) ? n : best), notes[0]);

/** Which notes of a theme bar the bass takes: the downbeat, then the accented and long ones, not too close together. */
export function bassOnsets(notes, { meter, cap = 4 }) {
    const gap = meter.unitsPerBeat * 0.5, chosen = [0];
    const ranked = [...notes].filter((n) => n.beat > EPS).sort((a, z) => (z.accent ? 1 : 0) - (a.accent ? 1 : 0) || z.length - a.length || a.beat - z.beat);
    for (const note of ranked) {
        if (chosen.length >= cap) break;
        if (chosen.every((at) => Math.abs(at - note.beat) >= gap)) chosen.push(note.beat);
    }
    chosen.sort((a, z) => a - z);
    if (meter.unitsPerBeat !== 1) return chosen;
    // A long wait and then two close notes makes the bass trip into the beat; it takes the beat before, and the tune keeps the push.
    return chosen.map((at, i) => (i > 0 && at % 1 > EPS && at - chosen[i - 1] >= 1.5 - EPS && chosen[i + 1] - at <= 0.5 + EPS ? Math.floor(at) : at));
}

/** The chord tone for a place in the tune: its height above or below where the bar began, in scale degrees. */
function bassTone(rise, { root, chord, range }) {
    const [, third, fifth] = chord.pitchClasses;
    // The way the tune goes if that is at most a fifth away, else the nearer one: a bass line should not fall a sixth for a third.
    const near = (pc) => {
        const notes = notesInRange([pc], range[0], range[1]);
        if (!notes.length) return root;
        const way = notes.filter((n) => Math.sign(n - root) === Math.sign(rise) && Math.abs(n - root) <= 7);
        return nearest(way.length ? way : notes, root);
    };
    if (rise === 0) return root;
    if (rise >= 4 && root + 12 <= range[1]) return root + 12;
    if (Math.abs(rise) === 1 && third !== undefined) return near(third);
    return fifth === undefined ? root : near(fifth);
}

/** The bass of one bar in the song. `drive` keeps its pulse and only colours the notes that fall with the tune's. */
export function songBass(events, { notes, style, chord, range, meter }) {
    if (!events.length || !notes?.length || !chord?.pitchClasses?.length) return events;
    const pc = chord.pitchClasses[0], inRange = notesInRange([pc], range[0], range[1]);
    const root = inRange.length ? nearest(inRange, events[0].midi) : events[0].midi;
    const heightAt = (beat) => ((notes.find((n) => Math.abs(n.beat - beat) < EPS) ?? notes.find((n) => n.beat > beat && n.beat - beat <= meter.unitsPerBeat / 2 + EPS))?.degree ?? notes[0].degree) - notes[0].degree;
    const tone = (beat) => bassTone(heightAt(beat), { root, chord, range });
    if (style === 'drive') return events.map((e) => (e.beat > EPS && notes.some((n) => Math.abs(n.beat - e.beat) < EPS) ? { ...e, midi: tone(e.beat) } : e));
    const velocity = events[0].velocity, onsets = bassOnsets(notes, { meter, cap: BASS_NOTES[style] ?? 4 });
    return onsets.map((beat, i) => ({ ...events[0], beat, midi: i ? tone(beat) : root, velocity: i ? velocity * 0.85 : velocity,
        length: ((onsets[i + 1] ?? meter.units) - beat) * 0.92 }));
}

const attacksOf = (events) => [...new Set(events.map((e) => Math.round(e.beat * 1000) / 1000))].sort((a, z) => a - z);

/** The step of a part that runs evenly at two or more a beat, or null. One step let go (padVariation.js) is still a run: that steady motion is its character, whatever the tune does. */
export function runningStep(events, meter) {
    const beats = attacksOf(events);
    if (beats.length < 3) return null;
    const step = Math.min(...beats.slice(1).map((at, i) => at - beats[i])), slots = Math.round(meter.units / step);
    if (slots < 2 * meter.units / meter.unitsPerBeat || beats.length < slots - 1) return null;
    return beats.every((at) => Math.abs(at / step - Math.round(at / step)) < EPS) ? step : null;
}
export const isRunning = (events, meter) => runningStep(events, meter) !== null;

const EXTRA = 2; // attacks the tune may add to a chord part's own in a bar

/** The tune's attacks a part does not have yet, the long ones first, and none closer than half the part's own spacing: a quick note beside a slow pulse is a stumble. */
function addedAttacks(own, notes, meter) {
    const grid = meter.unitsPerBeat === 1 ? 0.5 : 1, added = [];
    const spacing = Math.min(...own.map((at, i) => (own[i + 1] ?? meter.units) - at)), room = Math.max(grid, Math.min(meter.unitsPerBeat, spacing / 2));
    const ranked = notes.map((n) => ({ ...n, beat: Math.round(n.beat / grid) * grid })).filter((n) => n.beat < meter.units - EPS)
        .sort((a, z) => z.length - a.length || a.beat % meter.unitsPerBeat - z.beat % meter.unitsPerBeat || a.beat - z.beat);
    for (const note of ranked) {
        if (added.length >= EXTRA) break;
        if ([...own, ...added].every((at) => Math.abs(at - note.beat) >= room - EPS)) added.push(note.beat);
    }
    return added;
}

/** A pulse of chords: the whole chord (or the low note alone, if that is its figure) on the beat groups with its low note held, and only the upper notes, lighter, in between. */
function songPulse(events, { own, attacks, tones, sung, velocity, meter }) {
    const starts = groupStarts(meter), at = (beat) => events.filter((e) => Math.abs(e.beat - beat) < EPS);
    const lowAlone = tones.length > 2 && new Set(at(own[0]).map((e) => e.midi)).size === 1; // "low note, then chord"
    // a pushed chord comes half a beat before its group and is the group's chord all the same
    const anchors = attacks.filter((beat) => own.includes(beat) && starts.some((s) => s - beat > -EPS && s - beat <= meter.unitsPerBeat / 2 + EPS));
    const upper = tones.length > 2 ? tones.slice(1) : tones;
    return attacks.flatMap((beat, i) => {
        const own = at(beat), anchor = anchors.includes(beat), level = own.length ? Math.max(...own.map((e) => e.velocity)) : velocity * 0.85;
        const next = attacks[i + 1] ?? meter.units, held = anchors.find((a) => a > beat + EPS) ?? meter.units;
        const midis = !anchor ? upper : lowAlone ? tones.slice(0, 1) : tones;
        return midis.map((midi) => ({ ...events[0], beat, midi, length: ((anchor && midi === tones[0] ? held : next) - beat) * 0.95,
            velocity: level * (anchor ? 1 : 0.85) * (sung(beat) ? 1 : 0.88) }));
    });
}

/**
 * A rhythmic chord part in the song. It keeps every attack of its own, so its speed never changes with the tune's: the tune shows as
 * accents, as the shape of single notes, and, unless the part is running already, as an attack or two more. (The tune's rhythm
 * repeated at two or four times its speed to fill the bar made pairs of quick notes with a wait between them.)
 */
export function songRhythm(events, { notes, style, meter }) {
    if (!events.length || !notes?.length) return events;
    const tones = [...new Set(events.map((e) => e.midi))].sort((a, z) => a - z), own = attacksOf(events);
    const degrees = notes.map((n) => n.degree), low = Math.min(...degrees), span = Math.max(...degrees) - low;
    const toneFor = (note) => tones[Math.round((note.degree - low) / span * (tones.length - 1))];
    const step = runningStep(events, meter), reach = (step ?? (meter.unitsPerBeat === 1 ? 0.5 : 1)) / 2;
    const landing = (beat) => notes.find((n) => n.beat - beat <= reach + EPS && n.beat - beat > -reach - EPS);
    if (step !== null) return events.map((e) => {
        const note = landing(e.beat);
        if (!note) return { ...e, velocity: e.velocity * 0.78 };
        return { ...e, ...(style === 'pulse' || !span ? {} : { midi: toneFor(note) }) };
    });
    const added = addedAttacks(own, notes, meter), attacks = [...own, ...added].sort((a, z) => a - z);
    const velocity = events.reduce((sum, e) => sum + e.velocity, 0) / events.length;
    if (style === 'pulse') return songPulse(events, { own, attacks, tones, sung: landing, velocity, meter });
    const usual = events.map((e) => e.length).sort((a, z) => a - z)[events.length >> 1];
    const out = [];
    for (const beat of attacks) {
        const mine = events.find((e) => Math.abs(e.beat - beat) < EPS), note = landing(beat), before = out.at(-1)?.midi;
        let midi = note && span ? toneFor(note) : mine?.midi ?? tones[0];
        // the same note twice running is a stutter in an arpeggio: its own note, or the next one of the chord
        if (midi === before && tones.length > 1) midi = mine && mine.midi !== before ? mine.midi : tones[(tones.indexOf(midi) + 1) % tones.length];
        out.push({ ...(mine ?? events[0]), beat, midi, length: Math.min(mine?.length ?? usual, meter.units - beat + usual), velocity: (mine?.velocity ?? velocity * 0.85) * (note ? 1 : 0.88) });
    }
    // a note rings on over the others, but not into its own next strike
    return out.map((e, i) => { const again = out.slice(i + 1).find((n) => n.midi === e.midi); return again ? { ...e, length: Math.min(e.length, (again.beat - e.beat) * 0.98) } : e; });
}
