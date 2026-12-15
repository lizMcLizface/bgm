// Scales and patterns (docs/PIANO_PRACTICE_PLAN.md phase 1). The player picks patterns (straight up and down,
// in thirds, groups of three or four, the tonic arpeggio), the range (one or two octaves) and the hands (right,
// left, both an octave apart, or contrary motion). Pure parts: the note sequence, items, prompts on the scale
// reading of the cue ladder, the judge, and an evenness measure of a clean run.
//
// An ITEM is one pattern in one key (`sc|Major-1|2|thirds|1|right`), with its own record.
// A STEP is what sounds at once: one note, or one per hand.

import { scaleById, scaleSemitones } from '../app/theory';
import { keyName, keyboardNames } from './chords';
import { fingerSteps, crossings } from './fingering';

// The scale reading of the ladder (section 2): lit keys, the scale in one octave, note names, the name only.
export const SC_TIERS = [
    { id: 'keys', label: 'Lit keys', help: 'The next key is bright, the rest of the run is outlined.' },
    { id: 'octave', label: 'Scale in one octave', help: 'The scale’s notes are lit in one octave and the start marked. Play the pattern over the range asked, in any octave.' },
    { id: 'names', label: 'Note names', help: 'The scale’s notes by name. Start on the key note in any octave.' },
    { id: 'name', label: 'Name only', help: 'Only the scale and the pattern: the notes come from memory.' },
];
export const SC_MAX = SC_TIERS.length - 1;

export const PATTERNS = {
    scale: { label: 'Up and down', text: 'The scale straight up and back down.' },
    thirds: { label: 'In thirds', text: 'Pairs a third apart, stepping up: C E, D F, E G … then the same coming down.' },
    groups3: { label: 'Groups of 3', text: 'Three notes up from each scale note: C D E, D E F … then the same coming down.' },
    groups4: { label: 'Groups of 4', text: 'Four notes up from each scale note: C D E F, D E F G … then the same coming down.' },
    arpeggio: { label: 'Arpeggio', text: 'The key chord broken: 1 3 5 up through the range and back down.' },
};
export const HANDS = {
    right: 'Right hand',
    left: 'Left hand',
    both: 'Hands together, an octave apart',
    contrary: 'Contrary motion: the hands move apart and back',
};
export const DEFAULT_SC = { patterns: ['scale'], octaves: 1, hands: 'right', startTier: 0, fingers: true };

/**
 * Scale degrees of a pattern over `octaves` octaves (0 is the key note, 7 the octave above), up and back down,
 * ending on the key note. A note is never repeated straight after itself where the way up turns.
 */
export function patternDegrees(pattern, octaves) {
    const n = 7 * octaves;
    const groups = (size) => {
        const up = [], down = [];
        for (let d = 0; d <= n - size + 1; d++) for (let k = 0; k < size; k++) up.push(d + k);
        for (let d = n; d >= size - 1; d--) for (let k = 0; k < size; k++) down.push(d - k);
        return [...up, ...(down[0] === up[up.length - 1] ? down.slice(1) : down)];
    };
    switch (pattern) {
        case 'thirds': {
            const up = [], down = [];
            for (let d = 0; d <= n - 2; d++) up.push(d, d + 2);
            for (let d = n; d >= 2; d--) down.push(d, d - 2);
            return [...up, ...down.slice(1)];
        }
        case 'groups3': return groups(3);
        case 'groups4': return groups(4);
        case 'arpeggio': {
            const up = [];
            for (let o = 0; o < octaves; o++) up.push(7 * o, 7 * o + 2, 7 * o + 4);
            up.push(n);
            return [...up, ...up.slice(0, -1).reverse()];
        }
        default: return [...Array(n + 1).keys(), ...[...Array(n).keys()].reverse()];
    }
}

/** Semitones above the key note of a scale degree (degrees past 6 go up an octave, negative ones down). */
export const degreeSemis = (semis, d) => 12 * Math.floor(d / 7) + semis[((d % 7) + 7) % 7];

/** Contrary motion stays in one octave so both hands keep to the keyboard. */
export const octavesFor = (s) => (s.hands === 'contrary' ? 1 : s.octaves);

/** Where each hand starts: the right hand on the key note from middle C up, the left an octave below. */
export const startKeys = (tonic) => ({ right: 60 + tonic, left: 48 + tonic });

/**
 * The steps of an item: each an array of keys sounding together (left hand first when both play).
 * @returns {number[][]}
 */
export function scaleSteps({ tonic, scaleId, pattern, octaves, hands }) {
    const semis = scaleSemitones(scaleById(scaleId).intervals), start = startKeys(tonic);
    return patternDegrees(pattern, hands === 'contrary' ? 1 : octaves).map((d) => {
        const r = start.right + degreeSemis(semis, d);
        if (hands === 'right') return [r];
        if (hands === 'left') return [start.left + degreeSemis(semis, d)];
        if (hands === 'both') return [r - 12, r];
        return [start.left + degreeSemis(semis, -d), r]; // contrary: the left hand mirrors by scale degree
    });
}

export const scaleItemId = ({ scaleId, tonic, pattern, octaves, hands }) => `sc|${scaleId}|${tonic}|${pattern}|${octaves}|${hands}`;

/** The items a setting asks for: each picked pattern in each key (one key, or all twelve round the fifths). */
export function scaleItems(settings, { tonics, scaleId }) {
    const octaves = octavesFor(settings);
    return tonics.flatMap((tonic) => Object.keys(PATTERNS).filter((p) => settings.patterns.includes(p)).map((pattern) => {
        const item = { kind: 'scale', tonic, scaleId, pattern, octaves, hands: settings.hands };
        return { ...item, id: scaleItemId(item) };
    }));
}

/** "C major, in thirds" */
export function scaleTitle(item) {
    const p = item.pattern === 'scale' ? '' : `, ${PATTERNS[item.pattern].label.toLowerCase()}`;
    return `${keyName(item.tonic, item.scaleId)}${p}`;
}

/**
 * One item at one tier.
 * @returns {{ item, tier, steps: number[][], names: string[], scaleNotes: string[], cue: object, target: object }}
 */
export function makeScalePrompt(item, tier, { fingers: showFingers = true } = {}) {
    const t = SC_TIERS[Math.max(0, Math.min(SC_MAX, tier))];
    const steps = scaleSteps(item), names = keyboardNames(item.tonic, item.scaleId);
    // worked out for this key, mode, pattern and hand (fingering.js); patterns keep to the plain scale's fingers
    const fingering = fingerSteps(steps, item.hands, item.hands === 'contrary' ? 1 : item.octaves, item.pattern === 'scale' ? null : scaleSteps({ ...item, pattern: 'scale' }));
    const semis = scaleSemitones(scaleById(item.scaleId).intervals), start = startKeys(item.tonic);
    const scaleNotes = semis.map((s) => names[(item.tonic + s) % 12]);
    const range = `${item.octaves} octave${item.octaves > 1 ? 's' : ''} up and down`;
    const cue = { exact: [], outline: [], dim: [], root: [], fingers: {}, chordRoot: item.tonic, tonic: item.tonic,
        title: scaleTitle(item), text: `${range} · ${HANDS[item.hands].toLowerCase()} · ${steps.length} ${item.hands === 'right' || item.hands === 'left' ? 'notes' : 'steps'}`,
        help: t.help, how: PATTERNS[item.pattern] };
    if (t.id === 'octave') {
        const from = item.hands === 'left' ? start.left : start.right;
        cue.outline = semis.map((s) => from + s);
        cue.root = steps[0];
        // each lit key's finger, as the run first reaches it
        if (showFingers) for (const [m, f] of keyFingers(steps, fingering)) if (cue.outline.includes(m) || cue.root.includes(m)) cue.fingers[m] ??= String(f);
    } else if (t.id === 'names') cue.text = `${scaleNotes.join(' ')} · ${cue.text}`;
    return { item, tier: SC_TIERS.indexOf(t), steps, names, scaleNotes, fingering, showFingers, cue, target: { steps, anyOctave: t.id !== 'keys' } };
}

/** [key, finger] for each key of the run, the finger it first gets (both hands). */
function keyFingers(steps, fingering) {
    const out = new Map();
    steps.forEach((st, i) => {
        const hands = st.length > 1 ? ['left', 'right'] : [fingering.right ? 'right' : 'left'];
        st.forEach((m, k) => { if (!out.has(m)) out.set(m, fingering[hands[k]][i]); });
    });
    return out;
}

/** The fingers of step i: { key: finger } for each hand that plays it. */
export function stepFingers(prompt, i) {
    const st = prompt.steps[i], out = {};
    if (!st) return out;
    const hands = st.length > 1 ? ['left', 'right'] : [prompt.fingering.right ? 'right' : 'left'];
    st.forEach((m, k) => { out[m] = String(prompt.fingering[hands[k]][i]); });
    return out;
}

/**
 * The fingering written out, per hand: each finger with where the hand crosses marked. For a run that comes back
 * the same way only the way there is listed (the way back mirrors it).
 * @returns {{ hand: string, fingers: { f: number, cross: boolean, i: number }[], mirrored: boolean }[]}
 */
export function fingeringLine(prompt, { whole = false } = {}) {
    const n = prompt.steps.length;
    const mirrored = !whole && prompt.steps.every((st, i) => st.join() === prompt.steps[n - 1 - i].join()) && ['scale', 'arpeggio'].includes(prompt.item.pattern);
    const len = mirrored ? (n + 1) / 2 : n;
    return Object.entries(prompt.fingering).map(([hand, f]) => {
        const k = hand === 'left' && prompt.steps[0].length > 1 ? 0 : prompt.steps[0].length - 1;
        const midis = prompt.steps.map((st) => st[hand === 'left' ? 0 : k]);
        const cross = new Set(crossings(f, midis, hand));
        return { hand, mirrored, fingers: f.slice(0, len).map((x, i) => ({ f: x, cross: cross.has(i), i })) };
    });
}

/** The keys the lit-keys tier shows mid-run: the next step bright, the rest of the run outlined. */
export function liveCue(prompt, attempt) {
    if (prompt.tier !== 0) return prompt.cue;
    const at = attempt?.result ? prompt.steps.length : attempt ? progress(attempt).step : 0;
    const next = prompt.steps[at] ?? [];
    const rest = [...new Set(prompt.steps.slice(at + 1).flat())].filter((m) => !next.includes(m));
    return { ...prompt.cue, exact: next, outline: rest, root: at === 0 ? next : [], fingers: prompt.showFingers ? stepFingers(prompt, at) : {} };
}

// ---- judge -----------------------------------------------------------------------------------------------
// The run is followed under every octave it could be in (only as written at the lit-keys tier): each candidate
// is a shift in octaves with its own progress. A key that fits no candidate ends the attempt.

const SHIFTS = [-36, -24, -12, 0, 12, 24, 36];

/** A fresh attempt. */
export const startScaleAttempt = (target) => ({
    target,
    cands: (target.anyOctave ? SHIFTS : [0]).map((shift) => ({ shift, step: 0, hit: [] })),
    played: [], onsets: [], result: null,
});

/** The candidate furthest along: the one feedback describes. */
export const progress = (a) => a.cands.reduce((best, c) => (!best || c.step > best.step || (c.step === best.step && c.hit.length > best.hit.length) ? c : best), null) ?? { shift: 0, step: 0, hit: [] };

/**
 * Feeds one note event. result: { ok, clean, at, want, played, onsets, shift }
 * at: the step a wrong key came at; want: the keys that step wanted; onsets: [time] the first key of each step.
 */
export function scaleStep(attempt, event) {
    if (attempt.result || event.type !== 'on') return attempt;
    const { steps } = attempt.target;
    const played = [...attempt.played, event.midi];
    const before = progress(attempt);
    const cands = [];
    for (const c of attempt.cands) {
        const want = steps[c.step].map((m) => m + c.shift);
        if (!want.includes(event.midi) || c.hit.includes(event.midi)) continue;
        const hit = [...c.hit, event.midi], first = c.hit.length === 0;
        cands.push(hit.length === want.length ? { ...c, step: c.step + 1, hit: [], first } : { ...c, hit, first });
    }
    // a step's time is its first key (for the candidate furthest along)
    const onsets = cands.length && progress({ cands }).first ? [...attempt.onsets, event.time ?? 0] : attempt.onsets;
    if (!cands.length) {
        return { ...attempt, played, result: { ok: false, clean: false, at: before.step, want: steps[before.step].map((m) => m + before.shift), wrong: event.midi, played, onsets, shift: before.shift } };
    }
    const done = cands.find((c) => c.step === steps.length);
    if (done) return { ...attempt, cands, played, onsets, result: { ok: true, clean: true, played, onsets, shift: done.shift } };
    return { ...attempt, cands, played, onsets };
}

/** "the 5th note: E, not F" */
export function describeScaleMiss(r, prompt) {
    const name = (m) => prompt.names[((m % 12) + 12) % 12];
    const unit = prompt.steps[0].length > 1 ? 'step' : 'note';
    const want = r.want.map(name).join(' and ');
    return `${ordinal(r.at + 1)} ${unit} of ${prompt.steps.length} should be ${want}, not ${name(r.wrong)}`;
}
const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** Marks after an attempt: the keys played right, the wrong one, and where the right one was. */
export function scaleMarks(r) {
    const marks = {};
    for (const k of r.played) marks[k] = 'right';
    if (!r.ok) { marks[r.wrong] = 'wrong'; for (const w of r.want) if (marks[w] !== 'right') marks[w] = 'missing'; }
    return marks;
}

// ---- evenness --------------------------------------------------------------------------------------------

const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * How even a clean run was, from the step onsets (ms).
 * @returns {{ perMinute: number, spread: number, worst: number, worstRatio: number }|null}
 *   perMinute: steps per minute at the median gap; spread: the median distance of a gap from the median, as a
 *   fraction of it; worst: the step after the gap furthest from the median; worstRatio: that gap over the median.
 *   null for fewer than 4 steps.
 */
export function evenness(onsets) {
    if (onsets.length < 4) return null;
    const gaps = onsets.slice(1).map((t, i) => t - onsets[i]);
    const mid = median(gaps);
    if (!(mid > 0)) return null;
    let worst = 0;
    gaps.forEach((g, i) => { if (Math.abs(g - mid) > Math.abs(gaps[worst] - mid)) worst = i; });
    return { perMinute: Math.round(60000 / mid), spread: median(gaps.map((g) => Math.abs(g - mid))) / mid, worst: worst + 1, worstRatio: gaps[worst] / mid };
}

/** ", where the thumb passes under" when a hand crosses at step i, else '' */
function crossingAt(prompt, i) {
    if (!prompt.fingering) return '';
    for (const line of fingeringLine(prompt, { whole: true })) {
        if (!line.fingers[i]?.cross) continue;
        const f = line.fingers[i].f, before = line.fingers[i - 1].f;
        const hand = `${line.hand}-hand`;
        return f === 1 ? `, where the ${hand} thumb passes under finger ${before}` : `, where finger ${f} of the ${hand} crosses over the thumb`;
    }
    return '';
}

/** "Even within ±6% at about 140 notes a minute; the longest gap was before the 8th note (F)" */
export function describeEvenness(e, prompt) {
    if (!e) return '';
    const unit = prompt.steps[0].length > 1 ? 'steps' : 'notes';
    const name = prompt.names[((prompt.steps[e.worst][prompt.steps[e.worst].length - 1] % 12) + 12) % 12];
    const pct = Math.round(e.spread * 100);
    const word = pct <= 5 ? 'Very even' : pct <= 12 ? 'Even' : pct <= 25 ? 'A little uneven' : 'Uneven';
    const odd = Math.abs(e.worstRatio - 1) >= 0.35 ? `; the ${e.worstRatio > 1 ? 'longest' : 'shortest'} gap came before the ${ordinal(e.worst + 1)} ${unit.slice(0, -1)} (${name})${crossingAt(prompt, e.worst)}` : '';
    return `${word}: gaps within ±${pct}% at about ${e.perMinute} ${unit} a minute${odd}`;
}
