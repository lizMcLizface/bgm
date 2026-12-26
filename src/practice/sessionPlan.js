// Practice sessions (docs/PIANO_PRACTICE_PLAN.md, "Sessions"): pick a length, and the session runs the same
// shape every time, whenever it happens: recall what was learned before (cold, no hints), learn (a few new
// chords mixed in with those still being learned, no time pressure), tempo (metronome runs of learned chords),
// then a short close with a summary and an optional note for next time. Nothing is tied to days: recall asks
// for the chords seen longest ago, however long that is. Pure functions; the page keeps the clock and the log,
// in this browser only.

import { MAX_TIER } from './chords';
import { SHAPE_TOP, nextItem } from './mastery';

export const SESSION_LENGTHS = [5, 10, 15, 30];

/** Minutes per block for each length; close is untimed. */
const SPLITS = {
    5: { recall: 1, learn: 4, tempo: 0 },
    10: { recall: 2, learn: 5, tempo: 3 },
    15: { recall: 3, learn: 7, tempo: 5 },
    30: { recall: 5, learn: 14, tempo: 11 },
};
/** New chords a session may bring in: the limit is new material, not rounds. */
export const NEW_PER_SESSION = { 5: 2, 10: 3, 15: 3, 30: 4 };

export const BLOCKS = {
    recall: { label: 'Recall', text: (what) => `${what[0].toUpperCase()}${what.slice(1)}s from earlier, longest ago first. No hints: this shows what stuck.` },
    learn: { label: 'Learn', text: (what) => `No time pressure. A few new ${what}s mixed in with the ones still being learned.` },
    tempo: { label: 'Tempo', text: (what) => `${what === 'pattern' ? 'Patterns you have played' : `Learned ${what}s`} with the metronome. Start a run when ready.` },
    close: { label: 'Close', text: () => 'How it went, and a note for next time if you like.' },
};

/** What a session asks for, by drill: one of them in words. */
export const SESSION_ITEM = { chords: 'chord', strums: 'chord', intervals: 'interval', scales: 'pattern' };

/**
 * The blocks of a session. A block with nothing to do gives its time to learn: no recall before any chord has been
 * seen, no tempo before `enough` (two chords past lit keys, one scale pattern played). With nothing left to learn either, learn becomes mixed review.
 * @param {number} minutes - one of SESSION_LENGTHS
 * @param {{ seen: number, ready: number }} state - chords of the drill asked before (as a shape or in this key), and past lit keys
 * @returns {Array<{ id: string, sec: number }>}
 */
export function planSession(minutes, { seen, ready, enough = 2 }) {
    const s = { ...(SPLITS[minutes] ?? SPLITS[15]) };
    if (!seen) { s.learn += s.recall; s.recall = 0; }
    if (ready < enough) { s.learn += s.tempo; s.tempo = 0; }
    return [
        ...['recall', 'learn', 'tempo'].filter((id) => s[id] > 0).map((id) => ({ id, sec: s[id] * 60 })),
        { id: 'close', sec: 0 },
    ];
}

/** Recall order: chords asked before, the one seen longest ago first. */
export function recallQueue(items, records) {
    return items.filter((i) => records[i.id]?.seen).sort((a, b) => records[a.id].last - records[b.id].last).map((i) => i.id);
}

/**
 * The chords the learn block draws from: those seen and not yet at the top tier, plus new ones in the drill's order
 * up to the session's limit (those already brought in this session count). With nothing in either, every chord.
 * @returns {{ pool: Array<object>, fresh: Array<object> }} - fresh: new chords this call would bring in
 */
export function learnPool(items, records, { newCap, introduced, maxTier = MAX_TIER }) {
    const learning = items.filter((i) => records[i.id]?.seen && records[i.id].tier < maxTier);
    const room = Math.max(0, newCap - introduced.size);
    const fresh = items.filter((i) => !records[i.id]?.seen && !introduced.has(i.id)).slice(0, room);
    const met = items.filter((i) => introduced.has(i.id) && !learning.includes(i));
    const pool = [...learning, ...met, ...fresh];
    return { pool: pool.length ? pool : items, fresh };
}

/**
 * The next item of a block, for any drill.
 * @param {object} s - the session: { recall: ids left, newCap, introduced }; recall and introduced are used up here
 * @param {'recall'|'learn'|'tempo'} block
 * @param {{ items: object[], views: Record<string, object>, maxTier: number, ready: (item: object) => boolean }} deck - the drill's items, a record for each, and which are ready for the metronome
 * @returns {object|null} null: the block has nothing left to ask
 */
export function sessionItem(s, block, deck, lastId = null, random = Math.random) {
    const { items, views, maxTier } = deck;
    if (block === 'recall') {
        while (s.recall.length) { const id = s.recall.shift(), item = items.find((i) => i.id === id); if (item) return item; }
        return null;
    }
    if (block === 'tempo') return nextItem(items.filter(deck.ready), views, lastId, 'mixed', random);
    const item = nextItem(learnPool(items, views, { newCap: s.newCap, introduced: s.introduced, maxTier }).pool, views, lastId, 'mixed', random);
    if (item && !views[item.id]?.seen) s.introduced.add(item.id);
    return item;
}

/** Progress over every drill: chord shapes met and learned (mastery.js SHAPE_TOP), chords in a key at the top of the ladder. */
export function overallProgress(records) {
    const all = Object.entries(records), shapes = all.filter(([id]) => id.startsWith('shape|')).map(([, r]) => r);
    return {
        shapes: shapes.length,
        learned: shapes.filter((r) => r.tier >= SHAPE_TOP).length,
        top: all.filter(([id, r]) => id.startsWith('chord|') && r.tier >= MAX_TIER).length,
    };
}

/** "today", "yesterday", "3 days ago", "2 weeks ago" ... */
export function ago(then, now = Date.now()) {
    const d = (x) => new Date(x).setHours(0, 0, 0, 0);
    const days = Math.round((d(now) - d(then)) / 86400000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 14) return `${days} days ago`;
    if (days < 60) return `${Math.round(days / 7)} weeks ago`;
    return `${Math.round(days / 30)} months ago`;
}

/** Keeps the session log short enough for localStorage: the last LOG_MAX sessions, totals kept separately. */
export const LOG_MAX = 100;
export function addToLog(log, entry) {
    const totals = log.totals ?? { sessions: 0, minutes: 0 };
    return {
        // minutes actually played (the clock stops when idle), not the length picked
        totals: { sessions: totals.sessions + 1, minutes: totals.minutes + (entry.active ?? entry.minutes) },
        sessions: [entry, ...(log.sessions ?? [])].slice(0, LOG_MAX),
    };
}

/**
 * Reads a backup file's text; throws with a readable message if it is not one.
 * @returns {{ drill?: object, records: object, log?: object, lessons?: object }}
 */
export function parseBackup(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('That file is not a practice backup (not JSON).'); }
    if (!data || typeof data !== 'object' || data.app !== 'calmbgm.practice' || !data.records || typeof data.records !== 'object' || Array.isArray(data.records)) throw new Error('That file is not a practice backup.');
    return { drill: data.drill, records: data.records, log: data.log, ...(data.lessons ? { lessons: data.lessons } : {}) };
}
export const makeBackup = (state, now = Date.now()) => JSON.stringify({ app: 'calmbgm.practice', version: 1, saved: new Date(now).toISOString(), ...state }, null, 1);
