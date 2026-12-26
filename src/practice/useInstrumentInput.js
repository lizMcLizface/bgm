// A guitar or bass played into the practice page: the detector of /input (input/engine.js), loaded only when it is
// asked for, feeding the note stream as source 'guitar' or 'bass'. The device, channel and detector settings are the
// ones set on /input. Nothing is played back: the instrument makes its own sound.

import { useCallback, useEffect, useRef, useState } from 'react';

const PREFS_KEY = 'calmbgm.input'; // InputPage's
const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') ?? {}; } catch { return {}; } };
const writePrefs = (patch) => { try { localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch })); } catch { /* private window */ } };

/** Passes the detector's notes to the stream, dated on the page's clock. Returns what lets go of a held note. */
export function feedStream(engine, stream, source) {
    let held = null;
    const letGo = () => { if (held != null) stream.release(held, source); held = null; };
    const off = engine.on((e) => {
        if (e.type === 'noteOn') { letGo(); held = e.midi; stream.press(e.midi, 0.7, source, engine.clock?.toPerf(e.t) ?? undefined); }
        else if (e.type === 'noteOff' && e.midi === held) {
            held = null;
            if (e.ghost || e.corrected) stream.cancel(e.midi, source);
            else stream.release(e.midi, source, engine.clock?.toPerf(e.t) ?? undefined);
        }
    });
    return () => { off(); letGo(); };
}

/**
 * @param {{ instrument: 'piano'|'guitar'|'bass', stream: object }} args
 * @returns {{ status: 'off'|'starting'|'on', error: string, devices: { id: string, label: string }[], deviceId: string, channel: string,
 *   connect: () => void, disconnect: () => void, pick: (patch: { deviceId?: string, channel?: string }) => void, engine: object }} engine: a ref
 */
export function useInstrumentInput({ instrument, stream }) {
    const engine = useRef(null), token = useRef(0), wanted = useRef(false);
    const [status, setStatus] = useState('off');
    const [error, setError] = useState('');
    const [devices, setDevices] = useState([]);
    const [prefs, setPrefs] = useState(() => { const p = readPrefs(); return { deviceId: p.deviceId ?? '', channel: p.channel ?? 'left' }; });

    const disconnect = useCallback(() => { token.current++; wanted.current = false; engine.current?.stop(); setStatus('off'); }, []);
    const open = useCallback(async (deviceId) => {
        const mine = ++token.current;
        wanted.current = true;
        setError(''); setStatus('starting');
        try {
            const { InputEngine, listInputs } = await import('../input/engine');
            if (mine !== token.current) return;
            const e = engine.current ??= new InputEngine();
            const saved = readPrefs();
            e.setInstrument(instrument);
            e.setChannel(saved.channel ?? 'left');
            if (saved.notes) e.setNoteOptions(saved.notes);
            await e.start(deviceId);
            if (mine !== token.current) { if (!wanted.current) e.stop(); return; } // disconnected meanwhile (a newer open has already replaced this one)
            setStatus('on');
            listInputs().then(setDevices).catch(() => {}); // named only once the input is allowed; not worth waiting for
        } catch (err) {
            if (mine !== token.current) return;
            setStatus('off');
            setError(err?.name === 'NotAllowedError' ? 'The browser did not allow the input. Allow it from the address bar and try again.' : `The input could not be opened: ${err?.message ?? err}`);
        }
    }, [instrument]);

    const pick = (patch) => {
        writePrefs(patch); setPrefs((p) => ({ ...p, ...patch }));
        if (patch.channel) engine.current?.setChannel(patch.channel);
        if (patch.deviceId !== undefined && status === 'on') open(patch.deviceId);
    };

    useEffect(() => {
        if (instrument === 'piano') { disconnect(); return; }
        engine.current?.setInstrument(instrument);
    }, [instrument, disconnect]);
    useEffect(() => (status === 'on' && instrument !== 'piano' ? feedStream(engine.current, stream, instrument) : undefined), [status, instrument, stream]);
    useEffect(() => disconnect, [disconnect]);

    return { status, error, devices, ...prefs, connect: () => open(prefs.deviceId), disconnect, pick, engine };
}
