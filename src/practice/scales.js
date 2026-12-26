// Scales and patterns (docs/PIANO_PRACTICE_PLAN.md phase 1). The player picks patterns (straight up and down,
// in thirds, groups of three or four, arpeggios), the direction (motions.js), the range (one or two octaves) and the hands (right,
// left, both an octave apart, or contrary motion). Pure parts: the note sequence, items, prompts on the scale
// reading of the cue ladder, the judge, and an evenness measure of a clean run.
//
// An ITEM is one pattern in one key (`sc|Major-1|2|thirds|1|right`), with its own record.
// A STEP is what sounds at once: one note, or one per hand.
// Guitar and bass items and prompts come from frets.js and go through the same judge, words and staff.

import { scaleById, scaleSemitones } from '../app/theory';
import { keyName, keyboardNames, describeChord, INVERSIONS } from './chords';
import { fingerSteps, crossings } from './fingering';
import { fingerHandSteps } from './songs/songFingering';
import { DIRECTIONS, rise, fall, inDirection } from './motions';
import { DEFAULT_FRET, FRET_TIERS, INPUT_LAG, fretItems, makeFretPrompt, fretCue, fretMove, pathText } from './frets';

// The scale reading of the ladder (section 2): lit keys, the scale in one octave, note names, the name only.
export const SC_TIERS = [
    { id: 'keys', label: 'Lit keys', help: 'The next key is bright, the rest of the run is outlined.' },
    { id: 'octave', label: 'Scale in one octave', help: 'The scale’s notes are lit in one octave and the start marked. Play the pattern over the range asked, in any octave.' },
    { id: 'names', label: 'Note names', help: 'The scale’s notes by name. Start on the key note in any octave.' },
    { id: 'name', label: 'Name only', help: 'Only the scale and the pattern: the notes come from memory.' },
];
export const SC_MAX = SC_TIERS.length - 1;

export const PATTERNS = {
    scale: { label: 'Straight', text: 'The scale note by note.' },
    thirds: { label: 'In thirds', text: 'Pairs a third apart, stepping up: C E, D F, E G …' },
    groups3: { label: 'Groups of 3', text: 'Three notes up from each scale note: C D E, D E F …' },
    groups4: { label: 'Groups of 4', text: 'Four notes up from each scale note: C D E F, D E F G …' },
    arpeggio: { label: 'Arpeggios', text: 'A chord of the key broken into single notes.' },
};

// Arpeggios (user, 2026-12-15: "only the tonic chord up and down?"): which chords of the key, triads or
// sevenths, from the root or an inversion, and the shape the notes are played in.
export const ARP_DEGREES = { I: { label: 'I', list: [0] }, primary: { label: 'I IV V', list: [0, 3, 4] }, all: { label: 'Every degree', list: [0, 1, 2, 3, 4, 5, 6] } };
export const ARP_SHAPES = {
    straight: { label: 'Straight', text: 'through the range' },
    broken: { label: 'Broken', text: 'in threes, one chord note further each time (C E G, E G C …)' },
    alberti: { label: 'Alberti', text: 'low, high, middle, high (C G E G, E C G C …), the classical accompaniment' },
};
export const DEFAULT_ARP = { degrees: 'I', chord: 3, inv: 0, shape: 'straight' };

/** Degrees (from the key note) of one arpeggio: chord on `degree` (0-based), 3 or 4 notes, from inversion inv. */
export function arpeggioDegrees({ degree = 0, chord = 3, inv = 0, shape = 'straight' } = {}, octaves = 1, dir = 'updown') {
    const base = [0, 2, 4, 6].slice(0, chord).map((t) => t + degree);
    const tones = [...base.slice(inv), ...base.slice(0, inv).map((t) => t + 7)];
    const up = [];
    for (let o = 0; o < octaves; o++) up.push(...tones.map((t) => t + 7 * o));
    up.push(tones[0] + 7 * octaves);
    const n = up.length;
    if (shape === 'broken' || shape === 'alberti') {
        const there = [], back = [];
        for (let j = 0; j + 2 < n; j++) there.push(...(shape === 'broken' ? [up[j], up[j + 1], up[j + 2]] : [up[j], up[j + 2], up[j + 1], up[j + 2]]));
        for (let j = n - 1; j - 2 >= 0; j--) back.push(...(shape === 'broken' ? [up[j], up[j - 1], up[j - 2]] : [up[j], up[j - 2], up[j - 1], up[j - 2]]));
        return inDirection(there, back, dir);
    }
    return inDirection(up, [...up].reverse(), dir);
}

/** How the notes of a pattern group: the run's natural chunks, for writing it out. */
export function groupSize(item) {
    if (item.pattern === 'groups3') return 3;
    if (item.pattern === 'groups4') return 4;
    if (item.pattern === 'thirds') return 2;
    if (item.pattern === 'arpeggio') return item.arp?.shape === 'broken' ? 3 : item.arp?.shape === 'alberti' ? 4 : (item.arp?.chord ?? 3);
    return 7;
}

const arpCode = (a) => {
    if (!a) return '';
    const code = `${a.degree ? `@${a.degree + 1}` : ''}${a.chord === 4 ? '7' : ''}${a.inv ? `i${a.inv}` : ''}${a.shape && a.shape !== 'straight' ? `-${a.shape}` : ''}`;
    return code;
};
export const HANDS = {
    right: 'Right hand',
    left: 'Left hand',
    both: 'Hands together, an octave apart',
    contrary: 'Contrary motion: the hands move apart and back',
};
export const DEFAULT_SC = { patterns: ['scale'], octaves: 1, hands: 'right', dir: 'updown', startTier: 0, fingers: true, arp: DEFAULT_ARP, instrument: 'piano', fret: DEFAULT_FRET,
    play: 'wait', timed: { notesPerBeat: 2, start: 60, target: 100, click: true, gaps: false, climb: true, repeat: true } };

/**
 * Scale degrees of a pattern over `octaves` octaves (0 is the key note, 7 the octave above), in a direction
 * (motions.js). A note is never repeated straight after itself where the run turns.
 */
export function patternDegrees(pattern, octaves, arp = null, dir = 'updown') {
    if (pattern === 'arpeggio') return arpeggioDegrees(arp ?? {}, octaves, dir);
    const degrees = [...Array(7 * octaves + 1).keys()], sequence = pattern === 'scale' ? 'straight' : pattern;
    return inDirection(rise(degrees, sequence), fall(degrees, sequence), dir);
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
export function scaleSteps({ tonic, scaleId, pattern, octaves, hands, arp = null, dir = 'updown' }) {
    const semis = scaleSemitones(scaleById(scaleId).intervals), start = startKeys(tonic);
    return patternDegrees(pattern, hands === 'contrary' ? 1 : octaves, arp, dir).map((d) => {
        const r = start.right + degreeSemis(semis, d);
        if (hands === 'right') return [r];
        if (hands === 'left') return [start.left + degreeSemis(semis, d)];
        if (hands === 'both') return [r - 12, r];
        return [start.left + degreeSemis(semis, -d), r]; // contrary: the left hand mirrors by scale degree
    });
}

// the plain tonic arpeggio, and every run up and down, keep the ids they always had, so their records carry on
export const scaleItemId = ({ scaleId, tonic, pattern, octaves, hands, arp, dir }) => `sc|${scaleId}|${tonic}|${pattern}${pattern === 'arpeggio' ? arpCode(arp) : ''}|${octaves}|${hands}${dir && dir !== 'updown' ? `|${dir}` : ''}`;

/** Whether an item, or the drill's settings, are for guitar or bass. */
export const isFret = (x) => x.instrument === 'guitar' || x.instrument === 'bass';
/** The help levels as they read on the instrument. */
export const tiersFor = (x) => (isFret(x) ? FRET_TIERS : SC_TIERS);
/** Seconds a source's notes may come late or be corrected. */
export const inputLag = (x) => INPUT_LAG[x.instrument] ?? 0;

/** The items a setting asks for: each picked pattern in each key (one key, or all twelve round the fifths); arpeggios once per chord asked for. */
export function scaleItems(settings, { tonics, scaleId }) {
    const octaves = octavesFor(settings), a = { ...DEFAULT_ARP, ...settings.arp };
    if (isFret(settings)) return fretItems({ ...settings, arp: a }, { tonics, scaleId, patterns: Object.keys(PATTERNS).filter((p) => settings.patterns.includes(p)), degrees: ARP_DEGREES[a.degrees].list });
    const dir = settings.dir && settings.dir !== 'updown' ? { dir: settings.dir } : {};
    return tonics.flatMap((tonic) => Object.keys(PATTERNS).filter((p) => settings.patterns.includes(p)).flatMap((pattern) => {
        const arps = pattern === 'arpeggio' ? ARP_DEGREES[a.degrees].list.map((degree) => ({ degree, chord: a.chord, inv: Math.min(a.inv, a.chord - 1), shape: a.shape })) : [null];
        return arps.map((arp) => {
            const item = { kind: 'scale', tonic, scaleId, pattern, octaves, hands: settings.hands, ...(arp ? { arp } : {}), ...dir };
            return { ...item, id: scaleItemId(item) };
        });
    }));
}

/** The chord an arpeggio item breaks: { numeral, symbol, names } */
export const arpChord = (item) => describeChord({ tonic: item.tonic, scaleId: item.scaleId, degree: (item.arp?.degree ?? item.degree ?? 0) + 1, size: item.arp?.chord ?? item.size ?? 3 });

/** The pattern's short name for this item: "Groups of 3", "ii⁷ broken" */
export function patternLabel(item) {
    if (isFret(item)) return `${item.pattern === 'arpeggio' ? `${arpChord(item).numeral} arpeggio` : PATTERNS[item.pattern].label}, ${pathText(item)}`;
    const way = item.dir ? `, ${DIRECTIONS[item.dir].label.toLowerCase()}` : '';
    if (item.pattern !== 'arpeggio') return `${PATTERNS[item.pattern].label}${way}`;
    const a = item.arp ?? DEFAULT_ARP, c = arpChord(item);
    return [`${c.numeral} arpeggio`, a.inv ? `${INVERSIONS[a.inv].replace(' inversion', ' inv.')}` : '', a.shape !== 'straight' ? ARP_SHAPES[a.shape].label.toLowerCase() : ''].filter(Boolean).join(', ') + way;
}

/** "C major, in thirds"; "C major: arpeggio on ii (Dm), 1st inversion, broken" */
export function scaleTitle(item) {
    if (isFret(item)) return `${keyName(item.tonic, item.scaleId)}: ${patternLabel(item)}`;
    if (item.pattern === 'arpeggio') {
        const a = item.arp ?? DEFAULT_ARP, c = arpChord(item);
        const extra = [a.inv ? INVERSIONS[a.inv] : '', a.shape !== 'straight' ? ARP_SHAPES[a.shape].label.toLowerCase() : ''].filter(Boolean).join(', ');
        return `${keyName(item.tonic, item.scaleId)}: ${c.symbol} arpeggio${extra ? `, ${extra}` : ''}`;
    }
    const p = item.pattern === 'scale' ? '' : `, ${PATTERNS[item.pattern].label.toLowerCase()}`;
    return `${keyName(item.tonic, item.scaleId)}${p}`;
}

/** What to play, in words, for the card. */
function howText(item) {
    if (item.pattern !== 'arpeggio') return PATTERNS[item.pattern];
    if (isFret(item)) { const c = arpChord(item); return { label: 'Arpeggio', text: `The notes of the ${c.numeral} chord (${c.symbol}: ${c.names.join(' ')}) one at a time, wherever they fall in the shape.` }; }
    const a = item.arp ?? DEFAULT_ARP, c = arpChord(item), names = [...c.names.slice(a.inv), ...c.names.slice(0, a.inv)];
    return { label: 'Arpeggio', text: `The ${c.numeral} chord (${c.symbol}: ${c.names.join(' ')}) one note at a time${a.inv ? `, starting from its ${['', '3rd', '5th', '7th'][a.inv]} (${names[0]})` : ''}, ${ARP_SHAPES[a.shape].text}.` };
}

/**
 * One item at one tier.
 * @returns {{ item, tier, steps: number[][], names: string[], scaleNotes: string[], cue: object, target: object }}
 */
export function makeScalePrompt(item, tier, { fingers: showFingers = true } = {}) {
    if (isFret(item)) return makeFretPrompt(item, tier, { label: item.pattern === 'arpeggio' ? `${arpChord(item).symbol} arpeggio` : PATTERNS[item.pattern].label.toLowerCase(), how: howText(item) });
    const t = SC_TIERS[Math.max(0, Math.min(SC_MAX, tier))], dir = item.dir ?? 'updown';
    const steps = scaleSteps(item), names = keyboardNames(item.tonic, item.scaleId);
    // worked out for this key, mode, pattern and hand (fingering.js); patterns keep to the plain scale's fingers
    const fingering = item.pattern === 'arpeggio' && item.arp?.shape && item.arp.shape !== 'straight'
        ? leapFingering(steps, item.hands) // broken chords leap: the song fingering's hand-position model suits them
        : fingerSteps(steps, item.hands, item.hands === 'contrary' ? 1 : item.octaves, item.pattern === 'scale' && !item.dir ? null : scaleSteps({ ...item, pattern: 'scale', dir: 'updown' }));
    const semis = scaleSemitones(scaleById(item.scaleId).intervals), start = startKeys(item.tonic);
    const scaleNotes = semis.map((s) => names[(item.tonic + s) % 12]);
    const range = `${item.octaves} octave${item.octaves > 1 ? 's' : ''} ${DIRECTIONS[dir].text}`;
    const cue = { exact: [], outline: [], dim: [], root: [], fingers: {}, chordRoot: item.tonic, tonic: item.tonic,
        title: scaleTitle(item), text: `${range} · ${HANDS[item.hands].toLowerCase()} · ${steps.length} ${item.hands === 'right' || item.hands === 'left' ? 'notes' : 'steps'}`,
        help: t.help, how: howText(item) };
    if (t.id === 'octave') {
        const from = item.hands === 'left' ? start.left : start.right;
        cue.outline = semis.map((s) => from + s);
        cue.root = steps[0];
        // each lit key's finger, as the run first reaches it
        if (showFingers) for (const [m, f] of keyFingers(steps, fingering)) if (cue.outline.includes(m) || cue.root.includes(m)) cue.fingers[m] ??= String(f);
    } else if (t.id === 'names') cue.text = `${scaleNotes.join(' ')} · ${cue.text}`;
    return { item, tier: SC_TIERS.indexOf(t), steps, names, scaleNotes, fingering, showFingers, cue, target: { steps, anyOctave: t.id !== 'keys' } };
}

/** A finger per step for each hand, from the song fingering (songFingering.js). */
function leapFingering(steps, hands) {
    const out = {};
    const one = (k, hand) => fingerHandSteps(steps.map((st, i) => ({ start: i, midis: [st[k]], notes: [{ midi: st[k], start: i, dur: 1 }] })), hand).map((f) => f?.[0] ?? 1);
    if (hands === 'right' || hands === 'left') out[hands] = one(0, hands);
    else { out.left = one(0, 'left'); out.right = one(1, 'right'); }
    return out;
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
    return cueAt(prompt, attempt?.result ? prompt.steps.length : attempt ? progress(attempt).step : 0);
}

/** The same, for a run that has got to step `at` (against the metronome the clock says where that is). */
export function cueAt(prompt, at) {
    if (prompt.places) return { ...prompt.cue, fret: fretCue(prompt, at) };
    if (prompt.tier !== 0) return prompt.cue;
    const next = prompt.steps[at] ?? [];
    const rest = [...new Set(prompt.steps.slice(at + 1).flat())].filter((m) => !next.includes(m));
    return { ...prompt.cue, exact: next, outline: rest, root: at === 0 ? next : [], fingers: prompt.showFingers ? stepFingers(prompt, at) : {} };
}

// ---- judge -----------------------------------------------------------------------------------------------
// The run is followed under every octave it could be in (only as written at the lit-keys tier): each candidate
// is a shift in octaves with its own progress. A key that fits no candidate is a slip: it is marked and counted,
// and the run waits at the same note for the right key, so one slip does not throw the run away (user,
// 2026-12-15: starting over from the top after every slip was punishing and broke the flow). With `strict` a
// slip ends the attempt instead. A finished run is clean with no slips, still counts as played with a few, and
// as missed with more than ROUGH of its steps slipped (and at least three).

const SHIFTS = [-36, -24, -12, 0, 12, 24, 36];

export const ROUGH = 0.15;

/** A fresh attempt. */
export const startScaleAttempt = (target, { strict = false } = {}) => ({
    target, strict,
    cands: (target.anyOctave ? SHIFTS : [0]).map((shift) => ({ shift, step: 0, hit: [] })),
    played: [], onsets: [], vels: [], slips: [], result: null,
});

/** Too many slips for the run to count as played. */
export const roughRun = (slips, steps) => slips >= 3 && slips > steps * ROUGH;

/** The candidate furthest along: the one feedback describes. */
export const progress = (a) => a.cands.reduce((best, c) => (!best || c.step > best.step || (c.step === best.step && c.hit.length > best.hit.length) ? c : best), null) ?? { shift: 0, step: 0, hit: [] };

/**
 * Feeds one note event. result: { ok, clean, slips, at, want, played, onsets, shift }
 * slips: [{ at, want, wrong }] the wrong keys and the step each came at; at / want / wrong: a strict miss (the
 * step it came at, the keys that step wanted); onsets: [time] the first key of each step.
 */
export function scaleStep(attempt, event) {
    if (attempt.result) return attempt;
    // the note just reported never was one (noteStream.js cancel): back to before it
    if (event.type === 'cancel') return attempt.before && attempt.played[attempt.played.length - 1] === event.midi ? attempt.before : attempt;
    if (event.type !== 'on') return attempt;
    const before = { ...attempt, before: null };
    const next = stepOn(attempt, event);
    return { ...next, before };
}

function stepOn(attempt, event) {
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
    const starts = cands.length && progress({ cands }).first;
    const onsets = starts ? [...attempt.onsets, event.time ?? 0] : attempt.onsets;
    const vels = starts ? [...(attempt.vels ?? []), event.velocity ?? null] : attempt.vels ?? [];
    const slips = attempt.slips ?? [];
    if (!cands.length) {
        const want = steps[before.step].map((m) => m + before.shift);
        if (attempt.strict) return { ...attempt, played, result: { ok: false, clean: false, slips, at: before.step, want, wrong: event.midi, played, onsets, vels, shift: before.shift } };
        return { ...attempt, played, slips: [...slips, { at: before.step, want, wrong: event.midi }] };
    }
    const done = cands.find((c) => c.step === steps.length);
    if (done) return { ...attempt, cands, played, onsets, vels, result: { ok: !roughRun(slips.length, steps.length), clean: !slips.length, slips, played, onsets, vels, shift: done.shift } };
    return { ...attempt, cands, played, onsets, vels };
}

/** "the 5th note: E, not F" */
export function describeScaleMiss(r, prompt) {
    const name = (m) => prompt.names[((m % 12) + 12) % 12];
    const unit = prompt.steps[0].length > 1 ? 'step' : 'note';
    const want = r.want.map(name).join(' and ');
    return `${ordinal(r.at + 1)} ${unit} of ${prompt.steps.length} should be ${want}, not ${name(r.wrong)}`;
}

/** "2 slips: the 26th note (F, not E), the 30th (D, not C♯)"; one entry per step, the first wrong key there */
export function describeSlips(slips, prompt) {
    const name = (m) => prompt.names[((m % 12) + 12) % 12];
    const unit = prompt.steps[0].length > 1 ? 'step' : 'note';
    const seen = new Map();
    for (const s of slips) if (!seen.has(s.at)) seen.set(s.at, s);
    const list = [...seen.values()].slice(0, 4).map((s, i) => `the ${ordinal(s.at + 1)}${i ? '' : ` ${unit}`} (${s.want.map(name).join(' and ')}, not ${name(s.wrong)})`);
    return `${slips.length} slip${slips.length > 1 ? 's' : ''}: ${list.join(', ')}${seen.size > 4 ? '…' : ''}`;
}
const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** Marks after an attempt: the keys played right, the wrong ones, and (after a strict miss) where the right one was. */
export function scaleMarks(r) {
    const marks = {}, wrong = new Set((r.slips ?? []).map((s) => s.wrong));
    if (r.wrong != null) wrong.add(r.wrong);
    for (const k of r.played) marks[k] = wrong.has(k) ? 'wrong' : 'right';
    if (r.wrong != null) for (const w of r.want) if (marks[w] !== 'right') marks[w] = 'missing';
    return marks;
}

// ---- evenness --------------------------------------------------------------------------------------------

const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * How steady a clean run was, from the step onsets (ms). The beat is the median gap between notes; each note is
 * measured against where a steady beat would put it after the note before (so one pause does not make every
 * later note "late").
 * @returns {{ perMinute: number, beat: number, devs: number[], typical: number, spread: number, worst: number, worstRatio: number }|null}
 *   devs: per note from the 2nd, how early (< 0) or late (> 0) it came, in beats; typical: the median size of
 *   those (spread is the same, kept for older callers); worst: the note after the gap furthest from the beat;
 *   worstRatio: that gap over the beat. null for fewer than 4 steps.
 */
export function evenness(onsets) {
    if (onsets.length < 4) return null;
    const gaps = onsets.slice(1).map((t, i) => t - onsets[i]);
    const mid = median(gaps);
    if (!(mid > 0)) return null;
    const devs = gaps.map((g) => g / mid - 1);
    let worst = 0;
    devs.forEach((d, i) => { if (Math.abs(d) > Math.abs(devs[worst])) worst = i; });
    const typical = median(devs.map(Math.abs));
    return { perMinute: Math.round(60000 / mid), beat: mid, devs, typical, spread: typical, worst: worst + 1, worstRatio: gaps[worst] / mid };
}

/** "a fifth of a beat" */
export function beatFraction(x) {
    if (x <= 0.05) return 'a twentieth of a beat';
    if (x <= 0.1) return 'a tenth of a beat';
    if (x <= 0.2) return 'a fifth of a beat';
    if (x <= 0.25) return 'a quarter of a beat';
    if (x <= 0.34) return 'a third of a beat';
    if (x <= 0.5) return 'half a beat';
    return 'more than half a beat';
}

/** ", where the thumb passes under" when a hand crosses at step i, else '' */
function crossingAt(prompt, i) {
    if (prompt.places) return fretMove(prompt, i);
    if (!prompt.fingering) return '';
    for (const line of fingeringLine(prompt, { whole: true })) {
        if (!line.fingers[i]?.cross) continue;
        const f = line.fingers[i].f, before = line.fingers[i - 1].f;
        const hand = `${line.hand}-hand`;
        return f === 1 ? `, where the ${hand} thumb passes under finger ${before}` : `, where finger ${f} of the ${hand} crosses over the thumb`;
    }
    return '';
}

/** How much off the beat counts as a stumble (a pause or a rush) worth naming. */
export const STUMBLE = 0.45;

/**
 * "Steady at about 100 notes a minute: most notes came within a fifth of a beat of a steady pulse. One pause,
 * before the 4th note (F), where the right-hand thumb passes under finger 3."
 */
export function describeEvenness(e, prompt, vels = null) {
    if (!e) return '';
    const v = (vels ?? []).filter((x) => x != null);
    let loud = '';
    if (v.length === prompt.steps.length && Math.max(...v) - Math.min(...v) > 0.02) {
        const mid = median(v), spread = median(v.map((x) => Math.abs(x - mid)));
        const i = v.reduce((k, x, j) => (Math.abs(x - mid) > Math.abs(v[k] - mid) ? j : k), 0);
        const nm = prompt.names[((prompt.steps[i][prompt.steps[i].length - 1] % 12) + 12) % 12];
        loud = ` ${spread <= 0.05 ? 'Even loudness' : spread <= 0.1 ? 'Fairly even loudness' : 'Uneven loudness'}${Math.abs(v[i] - mid) >= 0.15 ? `; the ${ordinal(i + 1)} note (${nm}) came out ${v[i] > mid ? 'louder' : 'softer'} than the rest` : ''}.`;
    }
    return describeTiming(e, prompt) + loud;
}

function describeTiming(e, prompt) {
    const unit = prompt.steps[0].length > 1 ? 'steps' : 'notes';
    const name = (i) => prompt.names[((prompt.steps[i][prompt.steps[i].length - 1] % 12) + 12) % 12];
    const word = e.typical <= 0.06 ? 'Very steady' : e.typical <= 0.12 ? 'Steady' : e.typical <= 0.25 ? 'A little uneven' : 'Uneven';
    const head = `${word} at about ${e.perMinute} ${unit} a minute: most ${unit} came within ${beatFraction(e.typical)} of a steady pulse.`;
    const stumbles = e.devs.map((d, i) => ({ d, i: i + 1 })).filter((x) => Math.abs(x.d) >= STUMBLE).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    if (!stumbles.length) return head;
    const what = (x) => `${x.d > 0 ? 'a pause' : 'a rush'} before the ${ordinal(x.i + 1)} ${unit.slice(0, -1)} (${name(x.i)})${crossingAt(prompt, x.i)}`;
    const list = stumbles.slice(0, 2).map(what);
    const more = stumbles.length > 2 ? `, and ${stumbles.length - 2} more` : '';
    return `${head} ${stumbles.length === 1 ? 'One stumble' : `${stumbles.length} stumbles`}: ${list.join('; ')}${more}.`;
}

// ---- against the metronome (app/session/timedLine.js) -------------------------------------------------------

/**
 * A pass in words: what kept it from being clean, and where. Lines up with timedLine.js summarizeLine.
 * "13 of 15 in time, 2 missed. Trouble around the 5th to 7th notes (G A B), where the right-hand thumb passes under finger 3."
 */
export function describePass(s, prompt) {
    const unit = prompt.steps[0].length > 1 ? 'steps' : 'notes', ms = Math.round((s.mean ?? 0) * 1000);
    if (!s.hit) return s.extra ? 'None of the notes played fitted the run: check the octave and the start, or slow down.' : 'Nothing played.';
    const parts = [`${s.inTime} of ${s.notes} in time`];
    if (s.missed) parts.push(`${s.missed} missed`);
    if (s.extra) parts.push(`${s.extra} extra`);
    if (Math.abs(ms) >= 25) parts.push(`${Math.abs(ms)} ms ${ms > 0 ? 'late' : 'early'} on average`);
    let where = '';
    if (s.spot) {
        const { from, to } = s.spot, name = (i) => prompt.names[((prompt.steps[i][prompt.steps[i].length - 1] % 12) + 12) % 12];
        const list = Array.from({ length: to - from + 1 }, (_, k) => name(from + k)).join(' ');
        const cross = Array.from({ length: to - from + 1 }, (_, k) => crossingAt(prompt, from + k)).find(Boolean) ?? '';
        where = ` Trouble ${from === to ? `at the ${ordinal(from + 1)} ${unit.slice(0, -1)}` : `around the ${ordinal(from + 1)} to ${ordinal(to + 1)} ${unit}`} (${list})${cross}.`;
    }
    const lean = s.lean && s.inTime < s.notes ? ` Even, but ${s.lean} all the way: if it felt on the beat, measure your setup under Key delay.` : '';
    return `${parts.join(', ')}.${lean}${where}`;
}

// ---- the run as a song, for the staff ---------------------------------------------------------------------

/** The key signature (fifths, -7..7) for a key and scale: the major key with the same notes, or the closest. */
export function keyFifthsFor(tonic, scaleId) {
    const pcs = new Set(scaleSemitones(scaleById(scaleId).intervals).map((x) => (tonic + x) % 12));
    let best = 0, score = -1;
    for (let f = -7; f <= 7; f++) {
        const t = (((7 * f) % 12) + 12) % 12, major = [0, 2, 4, 5, 7, 9, 11].map((x) => (t + x) % 12);
        const shared = major.filter((x) => pcs.has(x)).length * 10 - Math.abs(f);
        if (shared > score) { score = shared; best = f; }
    }
    return best;
}

/**
 * A prompt's run as a song (songs/model.js) for the score: one step per eighth note, the right hand on the
 * treble staff and the left on the bass; fingers keyed as songFingering's are.
 * @returns {{ song: object, fingers: Map<string, Record<number, number>>, startOf: (i: number) => number }}
 */
export function scaleSong(prompt) {
    const len = 0.5, notes = [], fingers = new Map(), fret = prompt.places ? prompt.item.instrument : null;
    // guitar and bass are written an octave above where they sound; the tab goes by the same start times
    const tab = fret ? { strings: prompt.neck.strings.length, places: new Map(prompt.places.map((p, i) => [i * len, p])) } : null;
    prompt.steps.forEach((st, i) => {
        const hands = fret ? [fret === 'bass' ? 'left' : 'right'] : st.length > 1 ? ['left', 'right'] : [prompt.fingering?.right ? 'right' : 'left'];
        const dur = i === prompt.steps.length - 1 && (i + 1) % 8 ? 1 : len; // the last note longer, unless it ends the bar
        st.forEach((m, k) => {
            notes.push({ midi: fret ? m + 12 : m, start: i * len, dur, hand: hands[k] });
            const f = prompt.fingering?.[hands[k]]?.[i];
            if (f) { const key = `${hands[k]}:${Math.round(i * len * 1e4) / 1e4}`; fingers.set(key, { ...(fingers.get(key) ?? {}), [m]: f }); }
        });
    });
    const song = { id: `run:${prompt.item.id}`, title: prompt.cue.title, bpm: 90, beats: 4, unit: 4, pickup: 0, keyFifths: keyFifthsFor(prompt.item.tonic, prompt.item.scaleId), notes };
    return { song, fingers, tab, startOf: (i) => i * len };
}
