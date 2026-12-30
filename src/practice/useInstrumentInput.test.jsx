import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const starts = [], subs = new Set(), options = [];
let fail = null;
vi.mock('../input/engine', () => ({
    listInputs: async () => [],
    InputEngine: class { setInstrument() {} setChannel() {} setNoteOptions(o) { options.push(o); } resume() {} on(f) { subs.add(f); return () => subs.delete(f); } async stop() {} async start(id) { starts.push(id); if (fail) throw fail; this.stream = { getTracks: () => [] }; } },
}));
const { useInstrumentInput } = await import('./useInstrumentInput');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root = null, input = null, permission = 'granted';
const media = new EventTarget(), pressed = [], stream = { press(m) { pressed.push(m); }, release() {}, cancel() {} };
function Probe({ instrument }) { input = useInstrumentInput({ instrument, stream }); return null; }
const show = async (instrument) => { root ??= createRoot(document.createElement('div')); await act(async () => { root.render(<Probe instrument={instrument} />); }); await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
const leave = () => { act(() => root?.unmount()); root = null; };
beforeEach(() => {
    starts.length = 0; fail = null; permission = 'granted'; localStorage.clear();
    Object.defineProperty(navigator, 'mediaDevices', { value: media, configurable: true });
    Object.defineProperty(navigator, 'permissions', { value: { query: async () => ({ state: permission }) }, configurable: true });
});
afterEach(leave);
const connectOnce = async () => { await show('guitar'); await act(async () => { await input.connect(); }); };

describe('connecting the instrument again', () => {
    it('waits for the button the first time, and needs none on the next visit', async () => {
        await show('guitar');
        expect([input.status, starts.length]).toEqual(['off', 0]);
        await act(async () => { await input.connect(); });
        leave();
        await show('guitar');
        expect([input.status, starts.length]).toEqual(['on', 2]);
    });
    it('does not after Disconnect, on the piano, or where the browser would ask', async () => {
        await connectOnce(); leave();
        permission = 'prompt'; await show('guitar');
        expect(input.status).toBe('off');
        leave();
        permission = 'granted'; await show('piano');
        expect(input.status).toBe('off');
        await show('guitar');
        expect(input.status).toBe('on'); // back from the piano
        act(() => input.disconnect()); leave();
        await show('guitar');
        expect(input.status).toBe('off');
    });
    it('says nothing when it is not plugged in, and connects once it is', async () => {
        await connectOnce(); leave();
        fail = Object.assign(new Error('gone'), { name: 'NotFoundError' });
        await show('guitar');
        expect([input.status, input.error]).toEqual(['off', '']);
        fail = null;
        await act(async () => { media.dispatchEvent(new Event('devicechange')); await new Promise((r) => setTimeout(r, 20)); });
        expect(input.status).toBe('on');
    });
});

describe('the input view', () => {
    const play = (midi) => act(() => { for (const f of [...subs]) { f({ type: 'noteOn', midi, t: 0 }); f({ type: 'noteOff', midi, t: 0.5 }); } });
    it('keeps the drill from hearing the strings being tuned, until it is closed', async () => {
        pressed.length = 0;
        await connectOnce();
        act(() => input.pick({ view: true }));
        play(40);
        act(() => input.setTuning(true));
        play(45);
        expect([pressed.join(), input.quiet.current]).toEqual(['40', true]);
        act(() => input.pick({ view: false }));
        expect(input.tuning).toBe(false);
        play(50);
        expect(pressed.join()).toBe('40,50');
    });
    it('changes the detector at once and keeps it for the next visit, beside what /input saved', async () => {
        localStorage.setItem('calmbgm.input', JSON.stringify({ mode: 'scale' }));
        await connectOnce();
        act(() => input.pick({ notes: { gateDb: -40 }, view: true }));
        expect(options.at(-1)).toEqual({ gateDb: -40 });
        leave();
        await show('guitar');
        expect([input.notes.gateDb, input.view, options.at(-1).gateDb]).toEqual([-40, true, -40]);
        expect(JSON.parse(localStorage.getItem('calmbgm.input')).mode).toBe('scale');
    });
});
