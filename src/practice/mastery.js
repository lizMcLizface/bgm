// Progress per item (docs/PIANO_PRACTICE_PLAN.md section 2): each item keeps its own tier on the cue ladder.
// It steps up after STEP_UP clean answers in a row and down after STEP_DOWN misses in its last RECENT answers.
// An answer given with a hint (the player dropped a tier for that prompt) neither builds the streak nor counts
// as a miss. Pure functions; the page stores the records.
//
// Two layers (user, 2026-12-09): the lower tiers (lit keys, chord in one octave) train a hand shape, the same
// wherever the chord is met, so they are kept per shape (chords.js shapeId); the upper tiers (build from the
// root, names, symbol, numeral) depend on the key and mode, so they are kept per chord in its context (itemId).
// A chord met in a new key starts at the level its shape has reached. itemView merges the two for one item.

import { shapeId, parseItemId, MAX_TIER } from './chords';

/** The first context tier: below it, progress belongs to the shape. */
export const SHAPE_TOP = 2;

export const STEP_UP = 3, STEP_DOWN = 2, RECENT = 4;

export const newRecord = (tier = 0) => ({ tier, streak: 0, recent: [], seen: 0, clean: 0, last: 0 });

// The level is the player's (user, 2026-12-15: "it felt very arbitrary how suddenly the hint mode changed out of
// nowhere", "you can go to easier but cant go harder"): a streak or a run of misses no longer moves it on its own,
// it puts an OFFER on the record ('up' or 'down') that the card shows with a button; the player takes it, waves it
// away, or picks any level at any time (setTier). `auto: true` keeps the old silent steps (tests, old callers).

/**
 * @param {object} record - from newRecord
 * @param {{ ok: boolean, clean: boolean, hinted?: boolean }} answer
 * @param {{ maxTier: number, minTier?: number, now?: number, auto?: boolean }} options
 * @returns {{ record: object, change: 'up'|'down'|'offer-up'|'offer-down'|null }}
 */
export function recordAnswer(record, { ok, clean, hinted = false }, { maxTier, minTier = 0, now = Date.now(), auto = false }) {
    const r = { ...record, recent: [...record.recent], seen: record.seen + 1, last: now };
    if (hinted) { r.streak = 0; return { record: r, change: null }; }
    r.recent = [...r.recent, ok].slice(-RECENT);
    if (ok && clean) {
        r.clean += 1;
        r.streak += 1;
        if (r.offer === 'down') r.offer = null; // going well again: the offer of more help lapses
        if (r.streak >= STEP_UP && r.tier < maxTier) {
            if (auto) return { record: { ...r, tier: r.tier + 1, streak: 0, recent: [] }, change: 'up' };
            return { record: { ...r, offer: 'up' }, change: r.offer === 'up' ? null : 'offer-up' };
        }
        return { record: r, change: null };
    }
    r.streak = 0;
    if (r.offer === 'up') r.offer = null; // a miss: the offer of less help lapses
    if (!ok && r.tier > minTier && r.recent.filter((x) => !x).length >= STEP_DOWN) {
        if (auto) return { record: { ...r, tier: r.tier - 1, recent: [] }, change: 'down' };
        return { record: { ...r, offer: 'down', recent: [] }, change: 'offer-down' };
    }
    return { record: r, change: null };
}

/** The player picks a level: it starts fresh there, any offer answered. */
export const setTier = (record, tier) => ({ ...record, tier, streak: 0, recent: [], offer: null });
/** An offer waved away: the level stays, and the streak counts again from here. */
export const dismissOffer = (record) => ({ ...record, offer: null, streak: 0, recent: [] });

/**
 * The next item to ask.
 * 'order': the one after `lastId` in the drill's order, round and round.
 * 'mixed': a weighted draw that favours items with recent misses and short streaks, never the same one twice running.
 * @param {Array<{id: string}>} items
 * @param {Record<string, object>} records
 * @param {string|null} lastId
 * @param {'order'|'mixed'} order
 * @param {() => number} [random]
 */
export function nextItem(items, records, lastId, order, random = Math.random) {
    if (!items.length) return null;
    if (order === 'order') {
        const at = items.findIndex((i) => i.id === lastId);
        return items[(at + 1) % items.length];
    }
    const pool = items.length > 1 ? items.filter((i) => i.id !== lastId) : items;
    const weight = (item) => {
        const r = records[item.id];
        if (!r?.seen) return 2; // not seen yet
        const misses = r.recent.filter((x) => !x).length;
        return (1 + 2 * misses) / (1 + r.streak);
    };
    const weights = pool.map(weight), total = weights.reduce((a, b) => a + b, 0);
    let pick = random() * total;
    for (let i = 0; i < pool.length; i++) { pick -= weights[i]; if (pick < 0) return pool[i]; }
    return pool[pool.length - 1];
}

/**
 * Metronome mode asks only for chords already learned without time pressure: past the first tier (lit keys),
 * or starting above it because the player said so (the "new chords start at" setting).
 */
export const readyForTempo = (record, startTier = 0) => (record?.tier ?? startTier) >= 1;

/**
 * One item's progress, merged from its shape and its context: the shape's record while the shape is below
 * SHAPE_TOP, the context's after. seen is 0 for an item never asked in that layer.
 * @returns {object} a record (newRecord shape) plus layer: 'shape'|'context'
 */
export function itemView(records, item, startTier = 0) {
    const s = records[shapeId(item)];
    const sTier = s ? s.tier : Math.min(startTier, SHAPE_TOP);
    if (sTier < SHAPE_TOP) return { ...(s ?? newRecord(sTier)), tier: sTier, layer: 'shape' };
    return { ...(records[item.id] ?? newRecord(Math.max(startTier, SHAPE_TOP))), layer: 'context' };
}
/** itemView for every item, by id: what nextItem, recallQueue, learnPool and the grid read. */
export const itemViews = (items, records, startTier = 0) => Object.fromEntries(items.map((i) => [i.id, itemView(records, i, startTier)]));

/**
 * Scores one answer into the layer the item is in.
 * @returns {{ records: object, change: 'up'|'down'|null }}
 */
export function applyAnswer(records, item, answer, { startTier = 0, now = Date.now(), auto = false } = {}) {
    const view = itemView(records, item, startTier);
    if (view.layer === 'shape') {
        const id = shapeId(item), rec = records[id] ?? newRecord(view.tier);
        const out = recordAnswer(rec, answer, { maxTier: SHAPE_TOP, now, auto });
        return { records: { ...records, [id]: out.record }, change: out.change };
    }
    const rec = records[item.id] ?? newRecord(view.tier);
    const out = recordAnswer(rec, answer, { maxTier: MAX_TIER, minTier: SHAPE_TOP, now, auto });
    return { records: { ...records, [item.id]: out.record }, change: out.change };
}

/**
 * A chord's level set by the player, in the layer that level belongs to: below SHAPE_TOP the shape's, above it
 * the chord-in-its-key's (with the shape counted as learned). `tier` null waves the offer away instead.
 */
export function pickItemTier(records, item, tier, startTier = 0) {
    const view = itemView(records, item, startTier), sid = shapeId(item);
    const shape = records[sid] ?? newRecord(Math.min(view.tier, SHAPE_TOP)), ctx = records[item.id] ?? newRecord(Math.max(view.tier, SHAPE_TOP));
    if (tier == null) return view.layer === 'shape' ? { ...records, [sid]: dismissOffer(shape) } : { ...records, [item.id]: dismissOffer(ctx) };
    if (tier < SHAPE_TOP) return { ...records, [sid]: setTier(shape, tier), [item.id]: { ...ctx, offer: null } };
    return { ...records, [sid]: shape.tier >= SHAPE_TOP ? { ...shape, offer: null } : setTier(shape, SHAPE_TOP), [item.id]: setTier(ctx, tier) };
}

/**
 * Records from before the split: a chord's progress below SHAPE_TOP moves to its shape (the best one kept), a chord
 * above it marks its shape as learned. Safe to run on records already split.
 */
export function migrateRecords(records) {
    const out = { ...records };
    for (const [id, r] of Object.entries(records)) {
        const item = parseItemId(id);
        if (!item) continue;
        const sid = shapeId(item), s = out[sid];
        const tier = Math.min(r.tier, SHAPE_TOP);
        if (!s || s.tier < tier) out[sid] = { ...newRecord(tier), seen: (s?.seen ?? 0) + r.seen, clean: (s?.clean ?? 0) + r.clean, last: Math.max(s?.last ?? 0, r.last) };
        if (r.tier < SHAPE_TOP) delete out[id];
    }
    return out;
}

/** The tier a prompt is shown at: the item's own, minus any hint levels asked for on this prompt. */
export const shownTier = (record, hints = 0) => Math.max(0, (record?.tier ?? 0) - hints);
