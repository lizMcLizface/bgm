// The interval drill (user, 2026-12-10): intervals are the radicals chords are built from, so they get a drill of
// their own. The player picks what to practise: which intervals, up / down / both, how (two notes together, one
// after the other, or a run climbing the keys in that interval, C E G♯ C), and which start notes (the key's, or
// all twelve). Pure parts: items, prompts on the interval cue ladder, and the judge.
//
// An ITEM is one skill: an interval, a direction and a way of playing it (`iv|together|up|4`). Its progress is
// kept per item, whatever note it starts from; each prompt picks a start note.

import { scaleById, scaleSemitones } from '../app/theory';
import { INTERVALS } from './lessons';

export const IV_TIERS = [
    { id: 'keys', label: 'Lit keys', help: 'Exactly these keys.' },
    { id: 'count', label: 'Count the half steps', help: 'The start key is lit and the half steps from it are numbered. Count every key, black and white.' },
    { id: 'start', label: 'From the lit key', help: 'Only the start key is lit. Find the interval from it.' },
    { id: 'names', label: 'Names only', help: 'Find the start note in any octave, then the interval from it.' },
];
export const IV_MAX = IV_TIERS.length - 1;

export const HOWS = {
    together: { label: 'Together', text: 'Both notes at once, the start note and the one the interval away.' },
    apart: { label: 'One after the other', text: 'The start note first, then the other one.' },
    run: { label: 'A run', text: 'From the start note, keep going by the same interval: each note the interval away from the last.' },
};
export const DEFAULT_IV = { intervals: [3, 4, 7], dir: 'up', how: 'together', from: 'key' };

/** The skills a setting asks for, smallest interval first; with 'both', up and down. */
export function intervalItems({ intervals, dir, how }) {
    const dirs = dir === 'both' ? ['up', 'down'] : [dir];
    return dirs.flatMap((d) => [...intervals].sort((a, b) => a - b).map((n) => ({ kind: 'interval', n, dir: d, how, id: `iv|${how}|${d}|${n}` })));
}

/** The pitch classes a prompt may start from: the key's notes, or all twelve. */
export function startNotes(tonic, scaleId, from) {
    if (from !== 'key') return [...Array(12).keys()];
    return scaleSemitones(scaleById(scaleId).intervals).map((s) => (tonic + s) % 12);
}

/** Notes in a run: up to about an octave and a bit, three to five notes. */
export const runLength = (n) => Math.min(5, Math.max(3, Math.ceil(12 / n) + 1));

/** "a major third", "an octave" */
export const aName = (n) => `${/^[aeiou]/.test(INTERVALS[n].name) ? 'an' : 'a'} ${INTERVALS[n].name}`;

/**
 * One skill at one tier, from one start note.
 * @param {object} item - from intervalItems
 * @param {number} tier
 * @param {number} from - start pitch class
 * @param {string[]} names - a name per pitch class (chords.js keyboardNames)
 * @returns {{ item, tier, from, midis: number[], cue, target }} midis: the keys the lit-keys tier asks for
 */
export function makeIntervalPrompt(item, tier, from, names) {
    const t = IV_TIERS[Math.max(0, Math.min(IV_MAX, tier))], iv = INTERVALS[item.n], up = item.dir === 'up', sign = up ? 1 : -1;
    const count = item.how === 'run' ? runLength(item.n) : 2;
    const start = (up ? 60 : 72) + from;
    const midis = Array.from({ length: count }, (_, i) => start + sign * item.n * i);
    const notes = spellRun(names[((from % 12) + 12) % 12], midis, INTERVALS[item.n].span * sign, names);
    const cue = { exact: [], outline: [], dim: [], root: [], fingers: {}, chordRoot: from, title: '', text: '', help: t.help, how: HOWS[item.how] };
    const what = item.how === 'run' ? `${up ? 'Climb' : 'Step down'} in ${iv.name}s` : `${iv.name[0].toUpperCase()}${iv.name.slice(1)} ${up ? 'up' : 'down'}`;
    switch (t.id) {
        case 'keys':
            cue.exact = midis;
            // a run's keys numbered in the order they are played
            if (item.how === 'run') midis.forEach((m, i) => { cue.fingers[m] = String(i + 1); });
            cue.title = what;
            cue.text = notes.join(' → ');
            break;
        case 'count':
            cue.exact = [start];
            // the half steps of the first leg, numbered on the keys
            for (let k = 1; k <= item.n; k++) cue.fingers[start + sign * k] = String(k);
            cue.title = what;
            cue.text = `from ${notes[0]}: ${item.n} half step${item.n > 1 ? 's' : ''} ${up ? 'up' : 'down'}${item.how === 'run' ? `, ${count} notes` : ''}`;
            break;
        case 'start':
            cue.exact = [start];
            cue.title = what;
            cue.text = `from ${notes[0]}${item.how === 'run' ? `, ${count} notes` : ''}`;
            break;
        default:
            cue.title = `${notes[0]} ${up ? '↑' : '↓'} ${iv.label}`;
            cue.text = `${iv.name} ${up ? 'up' : 'down'} from ${notes[0]}${item.how === 'run' ? `, a run of ${count} notes` : ''}`;
    }
    const target = { how: item.how === 'together' ? 'together' : 'apart', n: item.n, dir: item.dir, count, from, exact: t.id === 'keys' ? midis : null };
    return { item, tier: IV_TIERS.indexOf(t), tierId: t.id, from, midis, notes, cue, target };
}

const pc = (m) => ((m % 12) + 12) % 12;

const LETTERS = 'CDEFGAB', NATURAL = [0, 2, 4, 5, 7, 9, 11];
/**
 * Names for the notes of an interval or run, spelled by letter: a minor third up from G is B♭, not A♯ (an interval
 * spans a set number of letters). A note that would need a double sharp or flat takes the key's name instead.
 */
export function spellRun(first, midis, letterStep, names) {
    const out = [first];
    let letter = LETTERS.indexOf(first[0]);
    for (let i = 1; i < midis.length; i++) {
        letter = (((letter + letterStep) % 7) + 7) % 7;
        const diff = ((pc(midis[i]) - NATURAL[letter] + 18) % 12) - 6;
        let name = Math.abs(diff) <= 1 ? LETTERS[letter] + (diff > 0 ? '♯' : diff < 0 ? '♭' : '') : names[pc(midis[i])];
        // further along a run, the start note comes back under its own name, and B♯ E♯ C♭ F♭ give way to the key's
        if (i >= 2 && pc(midis[i]) === pc(midis[0])) name = first;
        else if (i >= 2 && ['B♯', 'E♯', 'C♭', 'F♭'].includes(name)) name = names[pc(midis[i])];
        out.push(name);
        letter = LETTERS.indexOf(name[0]);
    }
    return out;
}

/** Two notes held together, judged: the right start note at the right end, the interval between them. */
function judgeTogether(t, notes) {
    const keys = [...new Set(notes)].sort((a, b) => a - b);
    if (keys.length !== 2) return { ok: false, count: keys.length };
    const [low, high] = keys, start = t.dir === 'up' ? low : high, size = high - low;
    const exactOk = !t.exact || (t.exact.includes(low) && t.exact.includes(high));
    return { ok: pc(start) === pc(t.from) && size === t.n && exactOk, count: 2, wrongStart: pc(start) !== pc(t.from) ? pc(start) : null, size, start };
}

/** A fresh attempt. */
export const startIntervalAttempt = (target) => ({ target, held: [], pressed: [], peak: [], result: null });

/**
 * Feeds one note event; returns the new attempt. result: { ok, clean, played, size?, wrongStart?, count?, at?, want? }
 * - together: passes the moment the two right keys are held; fails when every key is up without that.
 * - apart / run: each key down must be the next note; the first wrong one ends the attempt (want: the key it should have been).
 */
export function intervalStep(attempt, event) {
    if (attempt.result) return attempt;
    const t = attempt.target;
    let { held, pressed } = attempt;
    if (event.type === 'on') { if (!held.includes(event.midi)) held = [...held, event.midi]; pressed = [...pressed, event.midi]; }
    else if (event.type === 'off') held = held.filter((m) => m !== event.midi);
    else return attempt;
    const next = { ...attempt, held, pressed, peak: held.length >= attempt.peak.length ? held : attempt.peak };
    if (t.how === 'together') {
        if (held.length >= 2) {
            const r = judgeTogether(t, held);
            if (r.ok) next.result = { ok: true, clean: new Set(pressed).size === 2, played: pressed, size: r.size };
        } else if (!held.length && pressed.length) {
            next.result = { ok: false, clean: false, played: pressed, ...judgeTogether(t, next.peak) };
        }
        return next;
    }
    if (event.type !== 'on') return next;
    const i = pressed.length - 1, m = event.midi, sign = t.dir === 'up' ? 1 : -1;
    const want = t.exact ? t.exact[i] : i === 0 ? null : pressed[i - 1] + sign * t.n;
    const ok = i === 0 ? (t.exact ? m === want : pc(m) === pc(t.from)) : m === want;
    if (!ok) next.result = { ok: false, clean: false, played: pressed, at: i, want, wrongStart: i === 0 ? pc(m) : null, size: i ? m - pressed[i - 1] : null };
    else if (i === t.count - 1) next.result = { ok: true, clean: true, played: pressed };
    return next;
}

/** Words for a miss: what was played against what was asked. */
export function describeMiss(r, t, names) {
    const iv = INTERVALS[t.n];
    if (r.wrongStart != null) return `start on ${names[pc(t.from)]}, ${t.how === 'together' ? (t.dir === 'up' ? 'the lower note' : 'the upper note') : 'the first note'} (that was ${names[r.wrongStart]})`;
    if (t.how === 'together' && r.count !== 2) return r.count < 2 ? 'hold both notes down together' : 'exactly two notes, held together';
    const size = r.size;
    if (size === null || size === undefined) return '';
    const dirOk = t.how === 'together' || Math.sign(size) === (t.dir === 'up' ? 1 : -1);
    const got = Math.abs(size);
    const gotName = got === 0 ? 'the same note' : INTERVALS[got] ? aName(got) : `${got} half steps`;
    if (!dirOk) return `that went ${size > 0 ? 'up' : 'down'}: this one goes ${t.dir}`;
    return `that was ${gotName}${got && got <= 12 ? ` (${got} half step${got > 1 ? 's' : ''})` : ''}; ${aName(t.n)} is ${t.n}${r.at > 1 ? `, counted from the note before` : ''}`;
}

/** The keys a miss marks: played right or wrong, and where the right next note was. */
export function intervalMarks(prompt, r) {
    const marks = {}, t = prompt.target;
    if (t.how === 'together') {
        const keys = [...new Set(r.played)].sort((a, b) => a - b);
        if (r.ok) { for (const k of keys) marks[k] = 'right'; return marks; }
        for (const k of keys) marks[k] = 'wrong';
        // anchor on the start note if it was played, else on the lit one
        const start = keys.find((k) => pc(k) === pc(t.from)) ?? prompt.midis[0];
        if (keys.includes(start)) marks[start] = 'right';
        const other = start + (t.dir === 'up' ? t.n : -t.n);
        if (!marks[other]) marks[other] = 'missing';
        return marks;
    }
    r.played.forEach((k, i) => { marks[k] = !r.ok && i === r.at ? 'wrong' : 'right'; });
    if (!r.ok && r.want != null && !marks[r.want]) marks[r.want] = 'missing';
    if (!r.ok && r.at === 0) marks[prompt.midis[0]] = marks[prompt.midis[0]] ?? 'missing';
    return marks;
}

/** A start note for the next prompt: from the allowed ones, not the same as last time when there is a choice. */
export function pickStart(allowed, last, random = Math.random) {
    const pool = allowed.length > 1 ? allowed.filter((p) => p !== last) : allowed;
    return pool[Math.floor(random() * pool.length)];
}
