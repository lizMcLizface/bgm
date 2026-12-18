// A harmonic context (see auditionPhrases.js) made from a key, a scale and a progression
// of the bank, the way the generator spells them: for the /synths pages, which pick their
// own key to audition in.

import PROGRESSIONS from './progressions';
import { scaleById, scaleSemitones, spellScale, romanDegree, diatonicChord, chordSymbol, displayNumeral } from './theory';

/** Natural minor, on A, over i VI III VII. */
export const DEFAULT_HARMONY = { tonic: 9, mode: 'Major-6', progression: 6 };

export function buildContext({ tonic, mode, progression } = DEFAULT_HARMONY, { limit = 4 } = {}) {
    return contextFromScale({ tonic, steps: scaleSemitones(scaleById(mode).intervals), name: scaleById(mode).name, progression }, { limit });
}

/** The same from any seven-note scale given as semitones from the tonic (the keys deck's scale, say), with every chord of the
 *  progression when `limit` is Infinity. `scalePcs` may name the notes actually in use (a pentatonic over its seven-note family). */
export function contextFromScale({ tonic, steps, name, progression, scalePcs }, { limit = 4 } = {}) {
    const scale = steps;
    const names = spellScale(tonic, scale);
    const numerals = PROGRESSIONS[progression] ?? PROGRESSIONS[DEFAULT_HARMONY.progression];
    const chords = numerals.slice(0, limit).map((numeral) => {
        const degree = romanDegree(numeral);
        const offsets = diatonicChord(scale, degree, 3);
        return {
            name: names[(degree - 1) % scale.length] + chordSymbol(offsets),
            numeral: displayNumeral(numeral, offsets),
            pitchClasses: offsets.map((o) => (tonic + o) % 12),
        };
    });
    return { key: `${names[0]} ${name}`, scalePcs: scalePcs ?? scale.map((st) => (tonic + st) % 12), chords };
}
