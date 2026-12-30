// A guitar or bass played into the practice page: the detector of /input (input/engine.js), loaded only when it is
// asked for, feeding the note stream as source 'guitar' or 'bass'. The device, channel and detector settings are the
// ones set on /input. Nothing is played back: the instrument makes its own sound.

import { useCallback, useEffect, useRef, useState } from 'react';

const PREFS_KEY = 'calmbgm.input'; // InputPage's
const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') ?? {}; } catch { return {}; } };
const writePrefs = (patch) => { try { localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch })); } catch { /* private window */ } };

/** Set once an instrument was connected here, cleared by Disconnect: the next visit connects it again by itself. */
const AGAIN_KEY = 'calmbgm.practice.input';
const wantsAgain = () => { try { return localStorage.getItem(AGAIN_KEY) === 'on'; } catch { return false; } };
const setAgain = (on) => { try { if (on) localStorage.setItem(AGAIN_KEY, 'on'); else localStorage.removeItem(AGAIN_KEY); } catch { /* private window */ } };
/** Whether the input may be opened without the browser asking. */
const allowed = async () => { try { return (await navigator.permissions.query({ name: 'microphone' })).state === 'granted'; } catch { return false; } };

/** A note on a string shorter than this (ms) that was not asked for is a mute or a brushed string, not a wrong note. */
const BLIP_MS = 150;
export const isBlip = (e) => e.type === 'off' && (e.source === 'guitar' || e.source === 'bass') && e.held < BLIP_MS;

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
 *   connect: () => void, disconnect: () => void, pick: (patch: { deviceId?: string, channel?: string, notes?: object, strum?: object, view?: boolean }) => void, engine: object,
 *   tuning: boolean, setTuning: (on: boolean) => void, quiet: object }} engine, quiet (tuning now): refs; view: the input view is open; notes, strum: the detector's
 *   settings and how a strum is judged, where they were changed
 */
export function useInstrumentInput({ instrument, stream }) {
    const engine = useRef(null), token = useRef(0), wanted = useRef(false);
    const [status, setStatus] = useState('off');
    const [error, setError] = useState('');
    const [devices, setDevices] = useState([]);
    const [prefs, setPrefs] = useState(() => { const p = readPrefs(); return { deviceId: p.deviceId ?? '', channel: p.channel ?? 'left', notes: p.notes, strum: p.strum, view: !!p.view }; });
    // while the strings are being tuned nothing played counts
    const [tuning, setTuning] = useState(false);
    const quiet = useRef(false);
    quiet.current = tuning;
    useEffect(() => { if (status !== 'on' || !prefs.view) setTuning(false); }, [status, prefs.view]);

    const disconnect = useCallback(() => { token.current++; wanted.current = false; engine.current?.stop(); setStatus('off'); }, []);
    const open = useCallback(async (deviceId, { quiet = false } = {}) => {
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
            setStatus('on'); setAgain(true);
            // unplugged: off, until it is back (the devicechange below)
            e.stream?.getTracks().forEach((t) => { t.onended = () => { if (mine === token.current) disconnect(); }; });
            listInputs().then(setDevices).catch(() => {}); // named only once the input is allowed; not worth waiting for
        } catch (err) {
            if (mine !== token.current) return;
            wanted.current = false;
            setStatus('off');
            if (!quiet) setError(err?.name === 'NotAllowedError' ? 'The browser did not allow the input. Allow it from the address bar and try again.' : `The input could not be opened: ${err?.message ?? err}`);
        }
    }, [instrument, disconnect]);

    const pick = (patch) => {
        writePrefs(patch); setPrefs((p) => ({ ...p, ...patch }));
        if (patch.notes) engine.current?.setNoteOptions(patch.notes);
        if (patch.channel) engine.current?.setChannel(patch.channel);
        if (patch.deviceId !== undefined && status === 'on') open(patch.deviceId);
    };

    useEffect(() => {
        if (instrument === 'piano') { disconnect(); return; }
        engine.current?.setInstrument(instrument);
    }, [instrument, disconnect]);
    // connected on an earlier visit, and still allowed: connected again on its own, also when it is plugged in later.
    // A browser that would ask, or an instrument that is not there, leaves the button as it is.
    const now = useRef(null);
    now.current = { status, open };
    useEffect(() => {
        if (instrument === 'piano' || !navigator.mediaDevices) return undefined;
        let gone = false;
        const again = async () => {
            if (!wantsAgain() || now.current.status !== 'off' || !(await allowed())) return;
            if (!gone && now.current.status === 'off' && !wanted.current) await now.current.open(readPrefs().deviceId ?? '', { quiet: true });
        };
        again();
        navigator.mediaDevices.addEventListener?.('devicechange', again);
        return () => { gone = true; navigator.mediaDevices.removeEventListener?.('devicechange', again); };
    }, [instrument]);
    // opened without a click, the browser holds the sound back until the first one on the page
    useEffect(() => {
        const wake = () => engine.current?.resume?.();
        window.addEventListener('pointerdown', wake); window.addEventListener('keydown', wake);
        return () => { window.removeEventListener('pointerdown', wake); window.removeEventListener('keydown', wake); };
    }, []);
    useEffect(() => (status === 'on' && !tuning && instrument !== 'piano' ? feedStream(engine.current, stream, instrument) : undefined), [status, tuning, instrument, stream]);
    useEffect(() => disconnect, [disconnect]);

    return { status, error, devices, ...prefs, connect: () => open(prefs.deviceId), disconnect: () => { setAgain(false); disconnect(); }, pick, engine, tuning, setTuning, quiet };
}
