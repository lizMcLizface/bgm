import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, afterEach, vi } from 'vitest';
import PracticePage from './PracticePage.jsx';
import { DEFAULT_SC, scaleItems } from './scales';
import { DEFAULT_IV } from './intervals';
import { newRecord } from './mastery';
import { INTERVALS } from './lessons';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
let root = null, box = null;
afterEach(() => { act(() => root?.unmount()); root = null; localStorage.clear(); vi.useRealTimers(); });

const open = (drill, records = {}) => {
    localStorage.setItem('calmbgm.practice', JSON.stringify({ drill, records, log: {}, lessons: {} }));
    box = document.createElement('div'); root = createRoot(box);
    act(() => root.render(<PracticePage />));
};
const button = (text) => [...box.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const click = async (text) => { const b = button(text); if (!b) throw new Error(`no button "${text}" in: ${[...box.querySelectorAll('button')].map((x) => x.textContent).join(' | ')}`); await act(async () => { b.click(); }); };
const title = () => box.querySelector('.pr-prompt')?.textContent;
const part = () => box.querySelector('.pr-card .pr-block b')?.textContent;
const played = (items, tier = 1) => Object.fromEntries(items.map((i, k) => [i.id, { ...newRecord(tier), seen: 3, clean: 2, last: 1000 + k }]));

describe('a practice session', () => {
    it('runs the scale drill through recall, learn, tempo and close', async () => {
        const sc = { ...DEFAULT_SC, sheet: false, patterns: ['scale', 'thirds', 'three'] };
        const items = scaleItems(sc, { tonics: [0], scaleId: 'Major-1' });
        open({ kind: 'scales', sc }, played(items.slice(0, 2)));
        await click('10 min');
        expect(part()).toBe('Recall');
        const first = title();
        await click('Skip');
        expect(part()).toBe('Recall');
        expect(title()).not.toBe(first);
        await click('Skip'); // the queue is empty: on to learn by itself
        expect(part()).toBe('Learn');
        expect(title()).toBeTruthy();
        await click('On to tempo');
        expect(part()).toBe('Tempo');
        expect(button('Next pattern')).toBeTruthy();
        await click('On to the close');
        expect(box.textContent).toMatch(/Close · 10 minute session · C Ionian patterns/);
        await click('Done');
        expect(part()).toBeUndefined();
        expect(button('Wait for me').className).toBe('on'); // as it was set before
    });
    it('runs on the guitar, with its neck in view', async () => {
        const sc = { ...DEFAULT_SC, instrument: 'guitar', fret: { notation: 'none', path: 'position', position: 'all', notes: 'full', string: 5, octave: 0 } };
        open({ kind: 'scales', sc });
        await click('5 min');
        expect(part()).toBe('Learn');
        expect(box.querySelector('.pr-neck .fretboard')).toBeTruthy();
        expect(box.textContent).toMatch(/Connect guitar/);
    });
    it('teaches a new interval inside the session, then asks it', async () => {
        const iv = { ...DEFAULT_IV, sheet: false };
        open({ kind: 'intervals', iv, lessonsFirst: true });
        await click('5 min');
        const lesson = title();
        expect(box.querySelector('.pr-steps')).toBeTruthy(); // its lesson: what it is, then playing it
        await click('Next');
        await click('Skip playing it').catch(() => click('Done: practise them'));
        expect(part()).toBe('Learn');
        const taught = Object.values(INTERVALS).find((i) => i.name.toLowerCase() === lesson.toLowerCase());
        expect(title().endsWith(` ${taught.label}`)).toBe(true);
        await act(async () => root.unmount());
        localStorage.clear();
        open({ kind: 'intervals', iv, lessonsFirst: false });
        await click('5 min');
        expect(part()).toBe('Learn');
        await click('Skip');
        expect(title()).toBeTruthy();
    });
    it('is offered for chords, not for songs', () => {
        open({ kind: 'chords' });
        expect(button('5 min').disabled).toBe(false);
        act(() => button('Songs').click());
        expect(button('5 min').disabled).toBe(true);
    });
});

describe('the scale drill', () => {
    it('stays on its pattern when only how it is played changes', async () => {
        open({ kind: 'scales', sc: { ...DEFAULT_SC, sheet: false, play: 'timed', patterns: ['scale', 'thirds'] } });
        await click('Next pattern');
        const at = title();
        expect(at).toMatch(/thirds/);
        await click('Click');
        expect(title()).toBe(at);
    });
});

describe('play along', () => {
    it('shows the first chord and the next, and the neck for the guitar', async () => {
        open({ kind: 'scales', sc: { ...DEFAULT_SC, instrument: 'guitar', sheet: false } });
        await click('Play along');
        expect(title()).toBe('C');
        expect(box.querySelector('.pr-next').textContent).toMatch(/next G/);
        expect(box.querySelector('.pr-neck .fretboard')).toBeTruthy();
        await click('Brushes');
        await click('Drill');
        expect(box.querySelector('.jam')).toBeNull();
    });
});

describe('strummed chords', () => {
    it('shows the grip on the neck, and gives less at each level', async () => {
        open({ kind: 'chords' });
        await click('Guitar');
        expect(title()).toBe('C');
        expect(box.querySelector('.pr-frets').textContent).toBe('x 3 2 0 1 0');
        expect(box.querySelectorAll('.pr-neck .fb-mark')).toHaveLength(5);
        await click('Chord symbol');
        expect(box.querySelectorAll('.pr-neck .fb-mark')).toHaveLength(0);
        await click('Skip');
        expect(title()).toBe('Dm');
        await click('Piano');
        expect(box.querySelector('.pr-neck')).toBeNull();
    });
    it('goes round a progression, and through a session', async () => {
        open({ kind: 'chords', order: 'progression', progression: 'ii-V-I', gt: { on: true } });
        const seen = [title()];
        for (let i = 0; i < 3; i++) { await click('Skip'); seen.push(title()); }
        expect(seen).toEqual(['Dm', 'G', 'C', 'Dm']);
        await click('5 min');
        expect(part()).toBe('Learn');
        await click('On to the close');
        expect(box.textContent).toMatch(/triads on guitar/);
    });
});

describe('a progression', () => {
    const KEY = { 60: 'KeyA', 62: 'KeyS', 64: 'KeyD', 65: 'KeyF', 67: 'KeyG', 69: 'KeyH', 71: 'KeyJ', 72: 'KeyK' };
    const press = (keys) => { for (const type of ['keydown', 'keyup']) act(() => keys.forEach((k) => window.dispatchEvent(new KeyboardEvent(type, { code: KEY[k], key: KEY[k].slice(3).toLowerCase(), bubbles: true })))); };
    it('is scored on how far the hand moves, key by key', async () => {
        open({ kind: 'chords', order: 'progression', progression: 'I-IV-V-I', lessonsFirst: false, sheet: false, inversions: 'any', startTier: 4 });
        document.body.appendChild(box);
        press([60, 64, 67]); press([60, 65, 69]); // C, F/C
        expect(box.querySelector('.pr-board').textContent).toMatch(/moved 3 half steps, as little as this change allows/);
        press([67, 71, 62]); // G as D G B: 2 + 2 + 2
        press([64, 67, 72]); // C from its third: 2 + 0 + 1
        expect(box.querySelector('.pr-board').textContent).toMatch(/C Ionian played through: 100% smooth.*every chord clean/);
        expect(box.querySelector('.pr-board .pr-cell').textContent).toBe('C100%');
        box.remove();
    });
    it('starts in the key picked, and goes round the keys in the order chosen', async () => {
        open({ kind: 'chords', order: 'progression', progression: 'ii-V-I', tonic: 'all', lessonsFirst: false, sheet: false, startTier: 4 });
        await click('Up in fourths');
        const seen = [];
        for (let i = 0; i < 6; i++) { seen.push(title()); await click('Skip'); }
        expect(seen).toEqual(['Dm', 'G', 'C', 'Gm', 'C', 'F']);
        await act(async () => { [...box.querySelectorAll('.pr-board .pr-cell')].find((c) => c.textContent.startsWith('E♭')).click(); });
        expect(title()).toBe('Fm');
    });
});
