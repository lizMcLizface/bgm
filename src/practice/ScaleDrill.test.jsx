import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, afterEach, vi } from 'vitest';
import ScaleDrill from './ScaleDrill.jsx';
import { DEFAULT_SC } from './scales';
import { DEFAULT_FRET } from './frets';
import { createNoteStream } from '../app/session/noteStream';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root = null, box = null;
afterEach(() => { act(() => root?.unmount()); root = null; });

/** The card with its settings in hand; no staff (jsdom draws none). */
const mount = (settings = {}) => {
    const stream = createNoteStream(), onCue = vi.fn(), onAnswer = vi.fn(() => null);
    const base = { ...DEFAULT_SC, sheet: false, fret: { ...DEFAULT_FRET, notation: 'none' } };
    const render = (sc, props = {}) => act(() => root.render(<ScaleDrill settings={{ ...base, ...sc }} onSettings={() => {}} onTier={() => {}} tonic={0} scaleId="Major-1" order="order" records={{}}
        onAnswer={onAnswer} onTempo={() => {}} stream={stream} onCue={onCue} ensureAudio={async () => null} delays={{}} {...props} />));
    box = document.createElement('div'); root = createRoot(box);
    render(settings);
    return { render, stream, onCue, onAnswer };
};
const title = () => box.querySelector('.pr-prompt').textContent;

describe('the scale card', () => {
    it('stays up while the key, pattern, instrument and way of playing change under it', () => {
        const { render } = mount({ play: 'timed' });
        expect(title()).toBe('C Ionian');
        render({ play: 'timed' }, { tonic: 7 });
        expect(title()).toMatch(/^G/);
        render({ play: 'timed', patterns: ['thirds'], dir: 'down' });
        expect(title()).toMatch(/thirds/);
        for (const instrument of ['guitar', 'bass', 'piano']) for (const play of ['wait', 'timed']) render({ instrument, play });
        render({ patterns: ['scale'], instrument: 'guitar', fret: { ...DEFAULT_FRET, notation: 'none', path: 'string', string: 5 } });
        expect(box.textContent).toMatch(/high E string/);
        render({ instrument: 'bass', fret: { ...DEFAULT_FRET, notation: 'none', path: 'string', string: 5 } }); // fewer strings
        expect(box.textContent).toMatch(/along the G string/);
    });
    it('follows a guitar run on the neck, and takes a misread note back', () => {
        const { stream, onCue, onAnswer } = mount({ instrument: 'guitar', dir: 'up' });
        const cue = () => onCue.mock.calls.at(-1)[0];
        const steps = [];
        act(() => { stream.press(90, 0.7, 'guitar'); });
        expect(cue().marks).toEqual({ 90: 'wrong' });
        act(() => { stream.cancel(90, 'guitar'); });
        expect(cue().marks).toEqual({});
        for (let i = 0; i < 18; i++) { const t = cue().fret.target; steps.push(t.midi); act(() => { stream.press(t.midi, 0.7, 'guitar'); stream.release(t.midi, 'guitar'); }); }
        expect(steps).toHaveLength(18);
        expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ instrument: 'guitar' }), expect.objectContaining({ ok: true, clean: true }));
    });
});
