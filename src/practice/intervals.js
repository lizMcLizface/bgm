// The interval drill (user, 2026-12-10): intervals are the radicals chords are built from, so they get a drill of
// their own. The player picks what to practise: which intervals, up / down / both, how (two notes together, one
// after the other, or a run climbing the keys in that interval, C E G♯ C), and which start notes (the key's, or
// all twelve). Pure parts: items, prompts on the interval cue ladder, and the judge.
//
// An ITEM is one skill: an interval, a direction and a way of playing it (`iv|together|up|4`). Its progress is
// kept per item, whatever note it starts from; each prompt picks a start note.

import { scaleById, scaleSemitones } from '../app/theory';
import { INTERVALS } from './lessons';
import { spelledOctave } from './chords';

export const IV_TIERS = [
    { id: 'keys', label: 'Lit keys', help: 'Exactly these keys.' },
    { id: 'count', label: 'Count the half steps', help: 'The start key is lit and the half steps from it are numbered. Count every key, black and white.' },
    { id: 'start', label: 'From the lit key', help: 'Only the start key is lit, and the staff shows only where it starts. Any octave of the start note counts. Find the interval from it.' },
    { id: 'names', label: 'Names only', help: 'Nothing lit and no staff: find the start note in any octave, then the interval from it.' },
];
export const IV_MAX = IV_TIERS.length - 1;
/** The same levels on a guitar or bass. */
export const IV_NECK_TIERS = [
    { ...IV_TIERS[0], label: 'Exact frets', help: 'These notes, one after the other. Anywhere else they sound the same counts too.' },
    { ...IV_TIERS[1], label: 'Count the frets', help: 'The start is ringed and the frets from it are numbered along the string: a fret is a half step.' },
    { ...IV_TIERS[2], label: 'From the first note', help: 'Only the start is on the neck. Any octave of it counts. Find the interval from it.' },
    { ...IV_TIERS[3], help: 'Nothing on the neck: find the start note anywhere, then the interval from it.' },
];
export const onNeck = (x) => x.instrument === 'guitar' || x.instrument === 'bass';
export const ivTiers = (x) => (onNeck(x) ? IV_NECK_TIERS : IV_TIERS);
/** How the notes are played: single strings are what the input hears, so on the neck never both at once. */
export const howOf = (x) => (onNeck(x) && x.how === 'together' ? 'apart' : x.how);

export const HOWS = {
    together: { label: 'Together', text: 'Both notes at once, the start note and the one the interval away.' },
    apart: { label: 'One after the other', text: 'The start note first, then the other one.' },
    run: { label: 'A run', text: 'From the start note, keep going by the same interval: each note the interval away from the last.' },
};
export const DEFAULT_IV = { intervals: [3, 4, 7], dir: 'up', how: 'together', from: 'key', inKey: true, walk: true, range: 'home' };

/** The skills a setting asks for, smallest interval first; with 'both', up and down. */
export function intervalItems(settings) {
    const { intervals, dir } = settings, how = howOf(settings), neck = onNeck(settings) ? settings.instrument : null;
    const dirs = dir === 'both' ? ['up', 'down'] : [dir];
    return dirs.flatMap((d) => [...intervals].sort((a, b) => a - b).map((n) => ({ kind: 'interval', n, dir: d, how, ...(neck ? { instrument: neck } : {}), id: `iv|${neck ? `${neck}|` : ''}${how}|${d}|${n}` })));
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
export function makeIntervalPrompt(item, tier, from, names, place = {}) {
    const tiers = ivTiers(item), neck = onNeck(item), t = tiers[Math.max(0, Math.min(IV_MAX, tier))], iv = INTERVALS[item.n], up = item.dir === 'up', sign = up ? 1 : -1;
    const count = item.how === 'run' ? place.count ?? runLength(item.n) : 2;
    const start = place.start ?? (up ? 60 : 72) + from;
    from = pc(start);
    const midis = place.midis ?? Array.from({ length: count }, (_, i) => start + sign * item.n * i);
    const inKeyRun = !!place.midis;
    const notes = spellRun(names[((from % 12) + 12) % 12], midis, INTERVALS[item.n].span * sign, names);
    const cue = { exact: [], outline: [], dim: [], root: [], fingers: {}, counts: {}, chordRoot: from, title: '', text: '', help: t.help, how: HOWS[item.how] };
    // One way of writing it at every level (user, 2026-12-15: "the wording is very inconsistent"): the title is
    // always the start note with its octave, an arrow and the interval's short name (E4 ↑ m3); the line under it
    // says it in words, with what this level adds. The start note's octave is named because the staff and the
    // lit key mean that one; from the lit-key level on any octave of it counts, and the card says so.
    const at = (i) => `${notes[i]}${spelledOctave(midis[i], notes[i])}`, arrow = up ? '↑' : '↓', dir = up ? 'up' : 'down';
    const kind = iv.name.split(' ').pop(), first = Math.abs(midis[1] - midis[0]);
    cue.title = inKeyRun ? `${at(0)} ${arrow} ${kind}s in the key` : item.how === 'run' ? `${at(0)} ${arrow} ${iv.label} run` : `${at(0)} ${arrow} ${iv.label}`;
    const words = inKeyRun ? `${kind}s ${dir} the key from ${at(0)}, ${midis.length} notes` : item.how === 'run' ? `${iv.name}s ${dir} from ${at(0)}, ${midis.length} notes` : `${iv.name} ${dir} from ${at(0)}`;
    const anyOctave = `any ${notes[0]} will do`;
    switch (t.id) {
        case 'keys':
            cue.exact = midis;
            // a run's keys numbered in the order they are played
            if (item.how === 'run') midis.forEach((m, i) => { cue.counts[m] = ORDINALS[i] ?? `${i + 1}th`; });
            cue.text = `${words}: ${midis.map((_, i) => at(i)).join(item.how === 'together' ? ' + ' : ' → ')}`;
            break;
        case 'count':
            cue.exact = [start];
            // the half steps of the first leg, numbered on the keys
            for (let k = 1; k <= first; k++) cue.counts[start + sign * k] = `${up ? '+' : '−'}${k}`;
            cue.text = neck ? `${words}: count ${first} fret${first > 1 ? 's' : ''} ${dir} the string` : `${words}: count ${first} half step${first > 1 ? 's' : ''} ${dir} from the lit key`;
            break;
        case 'start':
            cue.exact = [start];
            cue.text = `${words} · ${anyOctave}`;
            break;
        default:
            cue.text = `${words} · ${anyOctave}`;
    }
    if (inKeyRun) {
        // which sizes come up in this run: "minor and major by turn"
        const sizes = midis.slice(1).map((m, i) => Math.abs(m - midis[i]));
        cue.inKey = `each note the next ${iv.name.split(' ').pop()} in the key: ${sizes.map((n) => INTERVALS[n]?.label ?? n).join(' ')}`;
        cue.how = { label: HOWS.run.label, text: `From the start note, keep going ${up ? 'up' : 'down'} the key in ${iv.name.split(' ').pop()}s: each note the next ${iv.name.split(' ').pop()} in the key, so the size changes with the key (here ${sizes.map((n) => INTERVALS[n]?.label ?? n).join(', ')}).` };
        if (t.id !== 'keys') cue.text = `${cue.text}${cue.text ? ' · ' : ''}${cue.inKey}`;
    }
    // offsets: a run in the key is judged note by note against its own steps, not one fixed size
    const target = { how: item.how === 'together' ? 'together' : 'apart', n: item.n, dir: item.dir, count: midis.length, from, exact: t.id === 'keys' ? midis : null, offsets: inKeyRun ? midis.map((m) => m - midis[0]) : null };
    return { item, tier: tiers.indexOf(t), tierId: t.id, from, midis, notes, cue, target };
}

const pc = (m) => ((m % 12) + 12) % 12;
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th'];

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
// `forgiving` (guitar and bass): a wrong note is a slip and the run waits where it was, since a string can sound by
// accident; the detector may also take a note back ('cancel'). result.slips says how many there were.
export const startIntervalAttempt = (target, { forgiving = false } = {}) => ({ target, forgiving, slips: [], held: [], pressed: [], peak: [], result: null });

/**
 * Feeds one note event; returns the new attempt. result: { ok, clean, played, size?, wrongStart?, count?, at?, want? }
 * - together: passes the moment the two right keys are held; fails when every key is up without that.
 * - apart / run: each key down must be the next note; the first wrong one ends the attempt (want: the key it should have been).
 */
export function intervalStep(attempt, event) {
    if (attempt.result) return attempt;
    if (event.type === 'cancel') return attempt.before && attempt.lastOn === event.midi ? attempt.before : { ...attempt, held: attempt.held.filter((m) => m !== event.midi) };
    if (attempt.forgiving && event.type === 'on') return { ...forgivingOn(attempt, event.midi), before: { ...attempt, before: null }, lastOn: event.midi };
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
            // one right key pressed and let go (feeling for the other one) is not a miss: start the attempt afresh
            const right = (m) => (t.exact ? t.exact.includes(m) : pc(m) === pc(t.from) || pc(m) === pc(t.from + (t.dir === 'up' ? t.n : -t.n)));
            if (next.peak.length < 2 && pressed.every(right)) return { ...next, pressed: [], peak: [] };
            next.result = { ok: false, clean: false, played: pressed, ...judgeTogether(t, next.peak) };
        }
        return next;
    }
    if (event.type !== 'on') return next;
    const i = pressed.length - 1, m = event.midi, { want, ok } = checkNote(t, pressed);
    if (!ok) next.result = { ok: false, clean: false, played: pressed, at: i, want, wrongStart: i === 0 ? pc(m) : null, size: i ? m - pressed[i - 1] : null };
    else if (i === t.count - 1) next.result = { ok: true, clean: true, played: pressed };
    return next;
}

/** Whether the last of `pressed` is the note due there, and which one is (null: any octave of the start). */
function checkNote(t, pressed) {
    const i = pressed.length - 1, m = pressed[i], sign = t.dir === 'up' ? 1 : -1;
    const want = t.exact ? t.exact[i] : i === 0 ? null : t.offsets ? pressed[0] + t.offsets[i] : pressed[i - 1] + sign * t.n;
    return { want, ok: i === 0 ? (t.exact ? m === want : pc(m) === pc(t.from)) : m === want };
}

function forgivingOn(attempt, m) {
    const { target: t, pressed: had, slips } = attempt, pressed = [...had, m], i = had.length, { want, ok } = checkNote(t, pressed);
    if (ok) return { ...attempt, pressed, result: i === t.count - 1 ? { ok: true, clean: !slips.length, slips: slips.length, played: pressed } : null };
    if (i && m === had[i - 1]) return attempt; // the same string again: neither on nor back
    if (i > 1 && m === had[0]) return { ...attempt, pressed: [m] }; // from the top
    return { ...attempt, slips: [...slips, { ok: false, played: pressed, at: i, want, wrongStart: i === 0 ? pc(m) : null, size: i ? m - had[i - 1] : null }] };
}

/** Words for a miss: what was played against what was asked. */
export function describeMiss(r, t, names) {
    const iv = INTERVALS[t.n];
    if (t.offsets && r.at > 0 && r.want != null && r.wrongStart == null) {
        const kind = iv.name.split(' ').pop(), size = Math.abs(r.want - r.played[r.at - 1]);
        return `that was ${names[pc(r.played[r.at])]}; the next ${kind} in the key is ${names[pc(r.want)]} (${aName(size)}, ${size} half steps from the note before)`;
    }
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

// ---- where the next prompt starts (user, 2026-12-15) --------------------------------------------------------
// "Stay in the key": every note asked for belongs to the key, so no G♯ in C major. "Carry on": the next interval
// starts where the last one ended (or on the nearest key note that works from there), so the drill moves along
// the keyboard instead of jumping somewhere new each time.

export const RANGE = [48, 84];
export const WINDOW = [60, 77];
/** How far a chain of intervals may wander before it goes back an octave (user, 2026-12-15: "some way to keep
 * things close to home"): near middle C, C4 to D5, or wider, G3 to A5. */
export const WALKS = { home: { label: 'Close to home', range: [60, 74], text: 'C4 to D5, around middle C' }, wide: { label: 'Wider', range: [55, 81], text: 'G3 to A5' } };
export const WALK = WALKS.wide.range;
/** The same on the neck: low down, or the first twelve frets; `all` is as far as an interval may reach. */
export const NECK_WALKS = {
    guitar: { home: { label: 'Close to home', range: [45, 64], text: 'The open A string up to the open high E' }, wide: { label: 'Wider', range: [40, 76], text: 'The first twelve frets' }, all: [40, 76] },
    bass: { home: { label: 'Close to home', range: [28, 45], text: 'The low strings' }, wide: { label: 'Wider', range: [28, 55], text: 'The first twelve frets' }, all: [28, 55] },
};
export const walksOf = (x) => { const { home, wide } = onNeck(x) ? NECK_WALKS[x.instrument] : WALKS; return { home, wide }; };

/** The key's pitch classes. */
export const keyPcs = (tonic, scaleId) => new Set(scaleSemitones(scaleById(scaleId).intervals).map((s) => (tonic + s) % 12));

/**
 * The start key (and, for a run, the length) of the next prompt.
 * @param {object} item
 * @param {object} opts - { allowed: pitch classes to start on, key: Set of the key's pitch classes or null, inKey, walk, prevEnd: the last key of the previous answer or null, prevStart, random }
 * @returns {{ start: number, count: number }}
 */
export function planStart(item, { allowed, key = null, inKey = true, walk = true, prevEnd = null, prevStart = null, random = Math.random, range = WALK }) {
    const sign = item.dir === 'up' ? 1 : -1, full = item.how === 'run' ? runLength(item.n) : 2, limits = onNeck(item) ? NECK_WALKS[item.instrument].all : RANGE;
    // in the key a run climbs by the key's own interval of that size (thirds: C E G B D, minor and major by turn),
    // the way a scale moves; one fixed size would leave the key at once (C E G♯)
    if (item.how === 'run' && inKey && key && key.size >= 5 && INTERVALS[item.n]?.span) return diatonicRun(item, { allowed, key, walk, prevEnd, prevStart, random, full, range, limits });
    const fits = (start, count) => Array.from({ length: count }, (_, i) => start + sign * item.n * i).every((m) => m >= limits[0] && m <= limits[1] && (!inKey || !key || key.has(pc(m))));
    const cands = [];
    for (let m = limits[0]; m <= limits[1]; m++) {
        if (!allowed.includes(pc(m))) continue;
        // a run as long as it stays in the key (C E G♯ is not in C major: that run is C E)
        let count = full;
        while (count > 2 && !fits(m, count)) count--;
        if (fits(m, count)) cands.push({ start: m, count });
    }
    // no allowed start works (F up a minor third is G♯): any start in the key
    const keyList = key ? [...key] : [];
    if (!cands.length && inKey && key && keyList.some((p) => !allowed.includes(p))) return planStart(item, { allowed: keyList, key, inKey, walk, prevEnd, prevStart, random, range });
    if (!cands.length) return { start: (item.dir === 'up' ? 60 : 72) + pickStart(allowed, null, random), count: full };
    const top = (c) => c.start + sign * item.n * (c.count - 1);
    return chooseStart(cands.map((c) => ({ ...c, lo: Math.min(c.start, top(c)), hi: Math.max(c.start, top(c)) })), { sign, walk, prevEnd, prevStart, random, range });
}

/**
 * Picks among the starts that work. Carrying on: the note the last one ended on, else the nearest within a whole
 * step; past the edge of the walk (G3 to A5) the same note an octave back, so the chain goes on from a note you
 * know instead of a new place. Otherwise somewhere in the middle (C4 to F5, the computer keys), not the last start.
 */
function chooseStart(cands, { sign, walk, prevEnd, prevStart, random, range = WALK }) {
    const pickOf = (pool) => pool[Math.floor(random() * pool.length)];
    const fit = (lohi) => cands.filter((c) => c.lo >= lohi[0] && c.hi <= lohi[1]);
    if (walk && prevEnd != null) {
        const within = fit(range).length ? fit(range) : cands;
        for (let k = 0; k <= 3; k++) {
            const target = prevEnd - sign * 12 * k;
            const d = Math.min(...within.map((c) => Math.abs(c.start - target)));
            if (d <= 2) return pickOf(within.filter((c) => Math.abs(c.start - target) === d));
        }
    }
    // a fresh start: inside both the range and the computer keys' C4 to F5 where it fits
    const both = [Math.max(range[0], WINDOW[0]), Math.min(range[1], WINDOW[1])];
    const middle = fit(both).length ? fit(both) : fit(range).length ? fit(range) : cands;
    const fresh = middle.filter((c) => c.start !== prevStart);
    return pickOf(fresh.length ? fresh : middle);
}

function diatonicRun(item, { allowed, key, walk, prevEnd, prevStart, random, full, range, limits }) {
    const sign = item.dir === 'up' ? 1 : -1, span = INTERVALS[item.n].span;
    const keys = [];
    for (let m = limits[0]; m <= limits[1]; m++) if (key.has(pc(m))) keys.push(m);
    const cands = [];
    keys.forEach((m, i) => {
        if (!allowed.includes(pc(m)) && allowed.length < 12) return;
        const midis = Array.from({ length: full }, (_, k) => keys[i + sign * span * k]);
        if (midis.every((x) => x != null)) cands.push({ start: m, count: full, midis });
    });
    return chooseStart(cands.map((c) => ({ ...c, lo: Math.min(...c.midis), hi: Math.max(...c.midis) })), { sign, walk, prevEnd, prevStart, random, range });
}

/** A start note for the next prompt: from the allowed ones, not the same as last time when there is a choice. */
export function pickStart(allowed, last, random = Math.random) {
    const pool = allowed.length > 1 ? allowed.filter((p) => p !== last) : allowed;
    return pool[Math.floor(random() * pool.length)];
}
