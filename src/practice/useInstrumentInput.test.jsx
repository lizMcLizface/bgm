import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const starts = [];
let fail = null;
vi.mock('../input/engine', () => ({
    listInputs: async () => [],
    InputEngine: class { setInstrument() {} setChannel() {} setNoteOptions() {} resume() {} on() { return () => {}; } async stop() {} async start(id) { starts.push(id); if (fail) throw fail; this.stream = { getTracks: () => [] }; } },
}));
const { useInstrumentInput } = await import('./useInstrumentInput');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root = null, input = null, permission = 'granted';
const media = new EventTarget(), stream = { press() {}, release() {}, cancel() {} };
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
