// In the settings menu: a sleep timer (ends the music and stops after a
// while; its countdown shows in the header) and "Save audio" (renders the
// piece to a WAV file - engine/render.js).

import React, { useEffect, useRef, useState } from 'react';
import { readPref, writePref } from './prefs';
import { renderWav, wavBytes } from './engine/render';

const SLEEP_KEY = 'bgm-sleep-minutes';
const SLEEP_MINUTES = [0, 10, 15, 20, 30, 45, 60, 90, 120];
// The ending (music) and fade (ambience) take the timer's last minute
// (less on short timers).
const SLEEP_FADE = 60;

const clock = (seconds) => {
    const s = Math.max(0, Math.ceil(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const pad = (n) => String(n).padStart(2, '0');
    return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
};

/**
 * Stops `minutes` after Play (or after choosing a time while playing): in
 * the last minute the music comes to an end on its home chord and the
 * ambience fades out. Remembered per browser.
 */
export const SleepTimer = ({ generator, running, onLeft = () => {} }) => {
    const [minutes, setMinutes] = useState(() => readPref(SLEEP_KEY, 0));
    const [endsAt, setEndsAt] = useState(null);
    const [now, setNow] = useState(Date.now());
    useEffect(() => writePref(SLEEP_KEY, minutes), [minutes]);
    useEffect(() => {
        setEndsAt(running && minutes ? Date.now() + minutes * 60000 : null);
    }, [running, minutes]);
    const left = endsAt ? clock((endsAt - now) / 1000) : null;
    useEffect(() => onLeft(left), [left]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        if (!endsAt) return undefined;
        const check = () => {
            const left = (endsAt - Date.now()) / 1000;
            if (left <= Math.min(SLEEP_FADE, minutes * 15) && !generator.fadingOut) generator.fadeOut(Math.max(1, left));
            setNow(Date.now());
        };
        check();
        const id = setInterval(check, 1000);
        return () => {
            clearInterval(id);
            // a new time (or Off) while fading: back to full level
            generator.cancelFadeOut();
        };
    }, [endsAt, generator, minutes]);
    return (
        <section className="gen-menu-section">
            <h3>Sleep timer</h3>
            <label className="gen-field">
                <span>Stop after{left ? ` (${left} left)` : ''}</span>
                <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="Sleep timer">
                    {SLEEP_MINUTES.map((m) => <option key={m} value={m}>{m ? `${m} min` : 'Off'}</option>)}
                </select>
                <small>In the last minute the music comes to an end on its home chord and the ambience fades out. Counts from Play.</small>
            </label>
        </section>
    );
};

const RECORD_KEY = 'bgm-record-minutes';
const RECORD_ENDING_KEY = 'bgm-record-ending';
const MIDI_EXACT_KEY = 'bgm-midi-exact';
const RECORD_MINUTES = [1, 2, 5, 10, 15, 30, 60];

function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/**
 * "Save audio" (a section of the settings menu): a length, then a WAV of
 * the piece from its start - the current settings, sounds, mix and
 * ambience.
 * @param {function} fileName - (minutes) => file name
 * @param {function} [onProgress] - 0..1 while saving, null when not
 */
export const Recorder = ({ generator, fileName, onProgress = () => {} }) => {
    const [minutes, setMinutes] = useState(() => readPref(RECORD_KEY, 5));
    const [ending, setEnding] = useState(() => readPref(RECORD_ENDING_KEY, true));
    const [progress, setProgress] = useState(null);
    const [message, setMessage] = useState('');
    const [started, setStarted] = useState(0);
    const abort = useRef(null);
    const [exact, setExact] = useState(() => readPref(MIDI_EXACT_KEY, false));
    const [midiMessage, setMidiMessage] = useState('');
    useEffect(() => writePref(MIDI_EXACT_KEY, exact), [exact]);
    const saveMidi = async () => {
        if (generator.settings.playMusic === false) { setMidiMessage('Only the ambience is on, and it has no notes to save.'); return; }
        try {
            const { pieceMidi } = await import('./engine/pieceMidi');
            const { bytes, notes, bars } = pieceMidi(generator, minutes * 60, { ending, exact });
            if (!notes) { setMidiMessage('No voice is playing any notes: they are muted or turned down.'); return; }
            download(new Blob([bytes], { type: 'audio/midi' }), fileName(minutes).replace(/\.wav$/, '.mid'));
            setMidiMessage(`Saved ${bars} bars, ${notes} notes.`);
        } catch (e) {
            setMidiMessage(`Sorry, saving failed: ${e.message}`);
        }
    };
    useEffect(() => writePref(RECORD_KEY, minutes), [minutes]);
    useEffect(() => writePref(RECORD_ENDING_KEY, ending), [ending]);
    useEffect(() => onProgress(progress), [progress]); // eslint-disable-line react-hooks/exhaustive-deps
    const megabytes = Math.round(wavBytes(minutes * 60, generator.AC.sampleRate) / 1e6);
    // time left, from the pace so far (once there is a pace to go by)
    const elapsed = (Date.now() - started) / 1000;
    const left = progress > 0.03 ? elapsed * (1 - progress) / progress : null;
    const render = async () => {
        const controller = new AbortController();
        abort.current = controller;
        setMessage('');
        setProgress(0);
        const begin = Date.now();
        setStarted(begin);
        try {
            const blob = await renderWav(generator, minutes * 60, { ending, onProgress: setProgress, signal: controller.signal });
            download(blob, fileName(minutes));
            setMessage(`Saved. That took ${clock((Date.now() - begin) / 1000)}.`);
        } catch (e) {
            setMessage(e.name === 'AbortError' ? 'Cancelled.' : `Sorry, saving failed: ${e.message}`);
        } finally {
            abort.current = null;
            setProgress(null);
        }
    };
    return (
        <section className="gen-menu-section gen-record">
            <h3>Save audio</h3>
                <label className="gen-field">
                    <span>Length</span>
                    <select value={minutes} disabled={progress !== null} onChange={(e) => setMinutes(Number(e.target.value))}>
                        {RECORD_MINUTES.map((m) => <option key={m} value={m}>{m} min</option>)}
                    </select>
                    <small>
                        Saves the piece from its beginning as a WAV file (about {megabytes} MB), with the sounds,
                        mix and ambience you have now. It is usually quicker than listening, and the music keeps
                        playing while it saves.
                    </small>
                </label>
                <label className="gen-check">
                    <input type="checkbox" checked={ending} disabled={progress !== null} onChange={(e) => setEnding(e.target.checked)} />
                    End on the home chord (instead of fading out)
                </label>
                {progress === null ? (
                    <button type="button" onClick={render}>Save</button>
                ) : (
                    <>
                        <div className="gen-record-progress">
                            <progress value={progress} max="1" />
                            <button type="button" onClick={() => abort.current && abort.current.abort()}>Cancel</button>
                        </div>
                        <small role="status">
                            {Math.round(progress * 100)}%{left === null ? '' : ` · about ${clock(left)} left`}
                        </small>
                    </>
                )}
                {message && <small role="status">{message}</small>}
                <div className="gen-field">
                    <span>The notes, as MIDI</span>
                    <small>
                        The same piece and length for a music program: a track for each voice you hear, with the tempo, the
                        chords and the sections marked. Not the sounds or the ambience.
                    </small>
                </div>
                <label className="gen-check">
                    <input type="checkbox" checked={exact} onChange={(e) => setExact(e.target.checked)} />
                    Exactly on the beat (better for sheet music)
                </label>
                <button type="button" onClick={saveMidi}>Save MIDI</button>
                {midiMessage && <small role="status">{midiMessage}</small>}
        </section>
    );
};
