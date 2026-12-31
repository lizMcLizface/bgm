import { unitsPerMinute } from '../meter';

// Whether the lead plays a phrase is drawn phrase by phrase, so a song could go minutes, or a whole high point, without its tune.
// In a song (melodicStyle.js) the draw still decides, but the tune is owed an entrance:
//   the first one once the piece has run this long, or where its first full section starts;
//   after that one in every full section, by its second phrase.
// A strong intro stays without it (that is what Strong means), and so does a speech background, whose lead hardly plays by design.
export const FIRST_TUNE_SECONDS = 25;
const SPEECH_ACTIVITY = .2; // as formStrategy (formStrategies.js)

/** Is the phrase of `bars` bars starting at `bar` one the tune must be in? `tune`: what tuneHeard kept so far. */
export function tuneIsDue({ tune, bar, bars, meter, settings, section }) {
    if (!((settings.leadActivity ?? 0) > SPEECH_ACTIVITY)) return false;
    if (section?.type === 'intro' && settings.sections?.mode === 'strong') return false;
    const full = section?.type === 'full';
    if (!tune?.heard) return full || bar * meter.units * 60 / unitsPerMinute(meter, settings.bpm) >= FIRST_TUNE_SECONDS;
    return full && tune.section !== section.start && (bar > section.start || bar + bars >= section.start + section.bars);
}

/** What is remembered of the tune: that it has been heard, and the start of the last section it was heard in. */
export function tuneHeard(tune, { playing, section }) {
    return playing ? { heard: true, section: section?.start ?? null } : tune ?? { heard: false, section: null };
}
