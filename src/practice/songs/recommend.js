// What to play next, from what has been played (docs/PIANO_PRACTICE_PLAN.md section 5b). Pure: SongView passes
// the progress it keeps (one entry per song, hands and bar range, in wait mode or in time) and the songs and
// catalogue to choose from.
//
// - Your level: the hardest piece (for the hands played) you have played cleanly over most of its bars. Clean
//   means a run with at least 85% of its bars without a wrong note; most means 90% of the bars.
// - Keep going: the pieces you have started, latest first, each with the step that comes next: the bars that
//   still go wrong, the next bars, both hands, in time, a notch faster.
// - New pieces: around your level or half a level above, the short ones first, one per composer, from the
//   built-in set and the Mutopia catalogue; the right hand's own level when you mostly play the right hand alone.

import { barStarts } from './model';
import { estimateDifficulty } from './difficulty';
import { SPEEDS } from './timedSong';

export const CLEAN = 0.85, MOST = 0.9;

/** Progress keys are `${id}|${hands}|${from}-${to}` (0-based bars), with `|time` for runs in time. */
export function parseProgress(progress) {
    const out = [];
    for (const [key, value] of Object.entries(progress ?? {})) {
        const m = /^(.*)\|(right|left|both)\|(\d+)-(\d+)(\|time)?$/.exec(key);
        if (m) out.push({ id: m[1], hands: m[2], from: +m[3], to: +m[4], timed: !!m[5], ...value });
    }
    return out;
}

const join = (ranges) => {
    const sorted = [...ranges].sort((a, b) => a[0] - b[0]), out = [];
    for (const r of sorted) { const last = out[out.length - 1]; if (last && r[0] <= last[1] + 1) last[1] = Math.max(last[1], r[1]); else out.push([...r]); }
    return out;
};
const count = (ranges) => ranges.reduce((n, [a, b]) => n + b - a + 1, 0);

/**
 * Where each song stands, per hands played.
 * @param {object[]} entries - parseProgress
 * @param {Map<string, object>} songs - by id
 * @returns {object[]} { song, hands, level, bars, clean: [from, to][], coverage, solid, timedBest, fastestClean, wholeFastest, worst, last, runs, trouble }
 */
export function standings(entries, songs) {
    const groups = new Map();
    for (const e of entries) {
        const song = songs.get(e.id);
        if (!song) continue;
        const key = `${e.id}|${e.hands}`;
        if (!groups.has(key)) groups.set(key, { song, hands: e.hands, list: [] });
        groups.get(key).list.push(e);
    }
    return [...groups.values()].map(({ song, hands, list }) => {
        const bars = barStarts(song).length;
        const wait = list.filter((e) => !e.timed), timed = list.filter((e) => e.timed);
        const clean = join([...list].filter((e) => e.best >= CLEAN).map((e) => [e.from, e.to]));
        const coverage = bars ? Math.min(1, count(clean) / bars) : 0;
        const worst = list.filter((e) => e.best < CLEAN).sort((a, b) => a.best - b.best || b.last - a.last)[0] ?? null;
        const level = list.find((e) => e.level)?.level ?? estimateDifficulty(song, hands).level;
        return {
            song, hands, level, bars, clean, coverage, solid: coverage >= MOST,
            timedBest: Math.max(0, ...timed.map((e) => e.best)), fastestClean: Math.max(0, ...timed.map((e) => e.fastestClean ?? 0)),
            // the fastest clean pass in time over the whole piece
            wholeFastest: Math.max(0, ...timed.filter((e) => e.from === 0 && e.to >= bars - 1).map((e) => e.fastestClean ?? 0)),
            worst, last: Math.max(0, ...list.map((e) => e.last ?? 0)), runs: list.reduce((n, e) => n + (e.runs ?? 0), 0),
            trouble: [...new Set(wait.flatMap((e) => e.trouble ?? []))].sort((a, b) => a - b),
        };
    });
}

/** Your level: { level, right, mostlyRight }. With nothing solid yet, level 1. */
export function yourLevel(stand) {
    const solid = stand.filter((s) => s.solid);
    const both = Math.max(0, ...solid.filter((s) => s.hands === 'both').map((s) => s.level));
    const right = Math.max(0, ...solid.filter((s) => s.hands !== 'left').map((s) => s.level));
    const oneHand = stand.filter((s) => s.hands === 'right').length, twoHands = stand.filter((s) => s.hands === 'both').length;
    const mostlyRight = oneHand > twoHands;
    return { level: Math.max(1, mostlyRight ? right : both || right - 1), right: Math.max(1, right), mostlyRight, any: solid.length > 0 };
}

/**
 * The next step on a piece already started.
 * @returns {{ text: string, why: string, open: object }} open: settings for SongView (songId, hands, from, to, play, speed)
 */
export function nextStep(s) {
    const id = s.song.id, base = { songId: id, hands: s.hands };
    const hasLeft = s.song.notes.some((n) => n.hand === 'left');
    if (s.worst && s.worst.best < CLEAN) {
        const a = s.worst.from + 1, b = s.worst.to + 1;
        return { text: `Bars ${a}–${b}${s.hands === 'both' ? '' : `, ${s.hands} hand`}`, why: `best so far ${Math.round(s.worst.best * 100)}% clean bars${s.worst.timed ? ' in time' : ''}`, open: { ...base, from: a, to: b, play: s.worst.timed ? 'time' : 'wait' } };
    }
    if (!s.solid) {
        // the first bar not yet clean, and eight from there
        let at = 0;
        for (const [a, b] of s.clean) { if (a <= at) at = Math.max(at, b + 1); }
        const a = at + 1, b = Math.min(s.bars, at + 8);
        return { text: `Bars ${a}–${b}${s.hands === 'both' ? '' : `, ${s.hands} hand`}`, why: `${Math.round(s.coverage * 100)}% of the piece clean so far`, open: { ...base, from: a, to: b, play: 'wait' } };
    }
    if (s.hands !== 'both' && hasLeft) return { text: 'Both hands', why: `the ${s.hands} hand is clean throughout`, open: { ...base, hands: 'both', from: 1, to: Math.min(8, s.bars), play: 'wait' } };
    if (s.wholeFastest < 1) {
        const speed = s.wholeFastest ? SPEEDS.find((v) => v > s.wholeFastest + 1e-6) ?? 1 : 0.7;
        return { text: `In time at ${Math.round(speed * 100)}%`, why: s.wholeFastest ? `clean in time at ${Math.round(s.wholeFastest * 100)}% so far` : 'clean when the notes wait for you: now against the clock', open: { ...base, from: 1, to: 0, play: 'time', speed } };
    }
    return null;
}

/**
 * @param {object} args
 * @param {object} args.progress - SongView's progress
 * @param {object[]} args.songs - every song you have (built-in and added)
 * @param {object[]} [args.catalog] - Mutopia pieces (mutopia.json)
 * @param {number} [args.count] - how many new pieces
 * @returns {{ level: object, going: object[], fresh: object[] }}
 *   going: { song, hands, step } latest first; fresh: { song?, piece?, level, score, why }
 */
export function recommend({ progress, songs, catalog = [], count: want = 4 }) {
    const byId = new Map(songs.map((s) => [s.id, s]));
    const stand = standings(parseProgress(progress), byId);
    const level = yourLevel(stand);
    const going = stand.map((s) => ({ ...s, step: nextStep(s) })).filter((s) => s.step).sort((a, b) => b.last - a.last).slice(0, 3);
    const started = new Set(stand.map((s) => s.song.id));
    const composers = new Set(stand.map((s) => (s.song.composer ?? '').split(' (')[0]).filter(Boolean));
    // aim a little above what is solid: the next piece should stretch, not overwhelm
    const target = (level.mostlyRight ? level.right : level.level) + (level.any ? 0.5 : 0);
    const candidates = [
        ...songs.filter((s) => !started.has(s.id)).map((s) => {
            const d = estimateDifficulty(s, level.mostlyRight ? 'right' : 'both');
            return { song: s, composer: (s.composer ?? '').split(' (')[0], level: d.level, score: d.score, bars: barStarts(s).length };
        }),
        ...catalog.filter((p) => p.level != null && !byId.has(`mutopia:${p.id}`)).map((p) => ({
            piece: p, composer: p.composer, level: level.mostlyRight ? p.rightLevel : p.level, score: level.mostlyRight ? p.rightLevel : p.score, bars: p.bars,
        })),
    ].filter((c) => c.level >= Math.floor(target) && c.level <= Math.ceil(target) + (level.any ? 0 : 1));
    const rank = (c) => Math.abs(c.score - target) + (c.bars > 64 ? 0.4 : c.bars > 32 ? 0.15 : 0) - (composers.has(c.composer) ? 0.2 : 0) - (c.song ? 0.3 : 0);
    const fresh = [], seen = new Set();
    for (const c of candidates.sort((a, b) => rank(a) - rank(b))) {
        if (seen.has(c.composer)) continue;
        seen.add(c.composer);
        fresh.push({ ...c, why: `level ${c.level}${level.mostlyRight ? ' for the right hand' : ''}, ${c.bars} bars${composers.has(c.composer) ? ', a composer you have played' : ''}` });
        if (fresh.length >= want) break;
    }
    return { level, going, fresh };
}
