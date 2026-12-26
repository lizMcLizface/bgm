import { describe, it, expect } from 'vitest';
import { planSession, recallQueue, learnPool, sessionItem, overallProgress, ago, addToLog, parseBackup, makeBackup, LOG_MAX } from './sessionPlan';
import { newRecord } from './mastery';
import { MAX_TIER } from './chords';

const items = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
const rec = (tier, last = 0) => ({ ...newRecord(tier), seen: 1, last });
const unseen = (tier) => newRecord(tier);

describe('session plan', () => {
    it('splits the time into recall, learn, tempo, close', () => {
        expect(planSession(15, { seen: 5, ready: 3 })).toEqual([{ id: 'recall', sec: 180 }, { id: 'learn', sec: 420 }, { id: 'tempo', sec: 300 }, { id: 'close', sec: 0 }]);
    });
    it('a first session has no recall, and no tempo until two chords are learned', () => {
        expect(planSession(10, { seen: 0, ready: 0 })).toEqual([{ id: 'learn', sec: 600 }, { id: 'close', sec: 0 }]);
        expect(planSession(10, { seen: 4, ready: 1 }).map((b) => b.id)).toEqual(['recall', 'learn', 'close']);
        expect(planSession(10, { seen: 4, ready: 1, enough: 1 }).map((b) => b.id)).toEqual(['recall', 'learn', 'tempo', 'close']);
    });
    it('five minutes has no tempo block', () => {
        expect(planSession(5, { seen: 5, ready: 5 }).map((b) => b.id)).toEqual(['recall', 'learn', 'close']);
    });
});

describe('recall and learn pools', () => {
    it('recall asks the chord seen longest ago first', () => {
        expect(recallQueue(items, { a: rec(1, 30), c: rec(2, 10), e: rec(0, 20) })).toEqual(['c', 'e', 'a']);
    });
    it('learn mixes chords being learned with new ones up to the limit', () => {
        const records = { a: rec(2), b: rec(MAX_TIER) };
        const { pool, fresh } = learnPool(items, records, { newCap: 2, introduced: new Set() });
        expect(pool.map((i) => i.id)).toEqual(['a', 'c', 'd']);
        expect(fresh.map((i) => i.id)).toEqual(['c', 'd']);
    });
    it('new chords already brought in count toward the limit and stay in the pool', () => {
        const records = { a: rec(2), c: rec(0) };
        const { pool, fresh } = learnPool(items, records, { newCap: 2, introduced: new Set(['c']) });
        expect(pool.map((i) => i.id)).toEqual(['a', 'c', 'b']);
        expect(fresh.map((i) => i.id)).toEqual(['b']);
    });
    it('an item never asked (seen 0) counts as new', () => {
        const { fresh } = learnPool(items, { a: unseen(2), b: rec(2) }, { newCap: 1, introduced: new Set() });
        expect(fresh.map((i) => i.id)).toEqual(['a']);
    });
    it('with everything at the top tier, learn becomes review of every chord', () => {
        const records = Object.fromEntries(items.map((i) => [i.id, rec(MAX_TIER)]));
        expect(learnPool(items, records, { newCap: 3, introduced: new Set() }).pool).toHaveLength(5);
    });
});

describe('the next item of a block', () => {
    const deck = (records, extra = {}) => ({ items, views: Object.fromEntries(items.map((i) => [i.id, records[i.id] ?? newRecord()])), maxTier: 3, ready: (i) => (records[i.id]?.seen ?? 0) > 0, ...extra });
    it('recall runs through its queue once, passing over items the drill no longer has', () => {
        const s = { recall: ['b', 'gone', 'a'], introduced: new Set(), newCap: 2 }, d = deck({});
        expect([1, 2, 3].map(() => sessionItem(s, 'recall', d)?.id ?? null)).toEqual(['b', 'a', null]);
    });
    it('learn brings in no more new items than the session allows, on a ladder of any height', () => {
        const s = { recall: [], introduced: new Set(), newCap: 2 }, d = deck({ a: rec(3), b: rec(1) });
        const asked = new Set();
        for (let i = 0, last = null; i < 60; i++) { last = sessionItem(s, 'learn', d, last).id; asked.add(last); }
        expect([...asked].sort()).toEqual(['b', 'c', 'd']); // a is at the top; e would be a third new one
        expect([...s.introduced].sort()).toEqual(['c', 'd']);
    });
    it('tempo asks only what is ready for it', () => {
        const s = { recall: [], introduced: new Set(), newCap: 2 };
        expect(sessionItem(s, 'tempo', deck({ c: rec(0) })).id).toBe('c');
        expect(sessionItem(s, 'tempo', deck({}))).toBe(null);
    });
});

describe('progress and log', () => {
    it('counts shapes met and learned, and chords in a key at the top', () => {
        expect(overallProgress({ 'shape|0.4.7': rec(2), 'shape|2.5.9': rec(1), 'chord|Major-1|0|3|1': rec(MAX_TIER), 'chord|Major-1|7|3|4': rec(3) })).toEqual({ shapes: 2, learned: 1, top: 1 });
    });
    it('says when, in plain words', () => {
        const now = new Date(2026, 11, 9, 20).getTime();
        expect(ago(new Date(2026, 11, 9, 8).getTime(), now)).toBe('today');
        expect(ago(new Date(2026, 11, 8, 23).getTime(), now)).toBe('yesterday');
        expect(ago(new Date(2026, 11, 4).getTime(), now)).toBe('5 days ago');
        expect(ago(new Date(2026, 10, 11).getTime(), now)).toBe('4 weeks ago');
    });
    it('keeps totals beyond the stored sessions', () => {
        let log = {};
        for (let i = 0; i < LOG_MAX + 5; i++) log = addToLog(log, { minutes: 10, at: i });
        expect(log.sessions).toHaveLength(LOG_MAX);
        expect(log.sessions[0].at).toBe(LOG_MAX + 4);
        expect(log.totals).toEqual({ sessions: LOG_MAX + 5, minutes: 10 * (LOG_MAX + 5) });
        expect(addToLog({}, { minutes: 15, active: 4, at: 0 }).totals.minutes).toBe(4); // minutes played, not picked
    });
    it('backs up and restores, and refuses other files', () => {
        const state = { drill: { tonic: 2 }, records: { a: rec(1) }, log: { totals: { sessions: 1, minutes: 5 }, sessions: [] } };
        expect(parseBackup(makeBackup(state))).toEqual(state);
        expect(() => parseBackup('nope')).toThrow(/not JSON/);
        expect(() => parseBackup('{"records":{}}')).toThrow(/not a practice backup/);
        expect(() => parseBackup('{"app":"calmbgm.practice","records":null}')).toThrow(/not a practice backup/);
    });
});
