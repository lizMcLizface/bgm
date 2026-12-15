// How hard a song is, on a 1-9 scale like the Henle levels the research uses (CIPI, Ramoneda et al. 2024).
// A guide, not a verdict: even trained models agree with Henle only about 40% of the time (balanced accuracy).
// The estimate adds up what makes a piece hard to play, per hand, and says which of those it found.

import { secondsPerQuarter, songSteps, handNotes } from './model';

// the major scale's pitch classes for a key signature (fifths), to count notes outside it
const keyScale = (fifths) => new Set([0, 2, 4, 5, 7, 9, 11].map((s) => (((s + 7 * fifths) % 12) + 12) % 12));

/**
 * @param {object} song
 * @param {'right'|'left'|'both'} [hands]
 * @returns {{ level: number, score: number, features: object, reasons: string[] }}
 */
export function estimateDifficulty(song, hands = 'both') {
    const notes = handNotes(song, hands);
    if (!notes.length) return { level: 1, score: 1, features: {}, reasons: ['no notes'] };
    const spq = secondsPerQuarter(song);
    const end = Math.max(...notes.map((n) => n.start + n.dur)), start = Math.min(...notes.map((n) => n.start));
    const seconds = Math.max(1, (end - start) * spq);
    const perHand = ['right', 'left'].filter((h) => hands === 'both' || hands === h).map((h) => {
        const steps = songSteps(song, h);
        if (!steps.length) return null;
        const chords = steps.filter((s) => s.midis.length > 1);
        const span = Math.max(0, ...steps.map((s) => s.midis[s.midis.length - 1] - s.midis[0]));
        // leaps: from one step to the next, the nearest notes more than a fifth apart
        let leaps = 0;
        for (let i = 1; i < steps.length; i++) {
            const d = Math.min(...steps[i].midis.flatMap((m) => steps[i - 1].midis.map((p) => Math.abs(m - p))));
            if (d > 7) leaps++;
        }
        return { hand: h, steps: steps.length, chordShare: chords.length / steps.length, maxChord: Math.max(...steps.map((s) => s.midis.length)), span, leapShare: steps.length > 1 ? leaps / (steps.length - 1) : 0 };
    }).filter(Boolean);
    const onsets = new Set(notes.map((n) => n.start)).size;
    const scale = keyScale(song.keyFifths ?? 0);
    const outside = notes.filter((n) => !scale.has(n.midi % 12)).length / notes.length;
    const durs = new Set(notes.map((n) => n.dur));
    const fast = notes.filter((n) => n.dur < 0.5 - 1e-6 || Math.abs((n.start * 2) % 1) > 1e-6).length / notes.length;
    const triplets = notes.some((n) => Math.abs(n.start * 3 - Math.round(n.start * 3)) < 1e-6 && Math.abs(n.start * 4 - Math.round(n.start * 4)) > 1e-6);
    const both = perHand.length === 2;
    // the hands together: the share of onsets where both play, and how often they move at different moments
    const rightStarts = new Set(notes.filter((n) => n.hand === 'right').map((n) => n.start)), leftStarts = new Set(notes.filter((n) => n.hand === 'left').map((n) => n.start));
    const apart = both ? [...rightStarts, ...leftStarts].filter((t) => rightStarts.has(t) !== leftStarts.has(t)).length / Math.max(1, onsets) : 0;
    const features = {
        notesPerSecond: onsets / seconds, range: Math.max(...notes.map((n) => n.midi)) - Math.min(...notes.map((n) => n.midi)),
        outside, durations: durs.size, fast, triplets, bothHands: both, apart, hands: perHand,
    };
    // each factor adds raw points; the sum is scaled onto the 1-9 levels (calibrated so the starter set lands near
    // the levels such pieces get: Twinkle 1, the Minuet in G 2, the opening of Für Elise 4)
    let raw = 0;
    const reasons = [];
    const add = (x, why) => { if (x > 0.05) { raw += x; if (why && x >= 0.4) reasons.push(why); } };
    add(Math.min(3, Math.max(0, (features.notesPerSecond - 1.5) / 1.5)), `about ${features.notesPerSecond.toFixed(1)} notes a second`);
    for (const h of perHand) {
        add(h.chordShare * 1.6 + (h.maxChord >= 3 ? 0.4 : 0), `chords in the ${h.hand} hand`);
        add(h.span > 9 ? (h.span - 9) * 0.25 : 0, `${h.hand}-hand stretches of ${h.span >= 12 ? 'an octave or more' : `${h.span} half steps`}`);
        add(h.leapShare * 2.5, `leaps in the ${h.hand} hand`);
    }
    add(outside * 4, 'notes outside the key');
    add(Math.max(0, durs.size - 3) * 0.2 + fast * 1.2 + (triplets ? 0.5 : 0), fast > 0.3 ? 'quick notes (16ths, off-beats)' : 'varied rhythm');
    add(both ? 0.4 + apart * 0.5 : 0, apart > 0.6 ? 'the hands move at different moments' : 'both hands');
    add(features.range > 24 ? (features.range - 24) * 0.04 : 0, 'a wide range');
    const score = 1 + raw * 0.45;
    const level = Math.max(1, Math.min(9, Math.round(score)));
    return { level, score, features, reasons: reasons.length ? reasons : ['a simple line at an easy pace'] };
}

export const LEVEL_WORDS = ['', 'first steps', 'easy', 'easy', 'moderate', 'moderate', 'intermediate', 'advanced', 'advanced', 'very advanced'];
