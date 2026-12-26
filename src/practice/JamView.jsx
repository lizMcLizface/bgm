// Play along: drums and bass go round a progression in the chosen key, and you play whatever you like over it.
// Nothing is asked or judged. The chord sounding is lit on the keys (its notes on the neck, for guitar and bass)
// with the rest of the scale faint, and the next chord is always in sight.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createMetronome, heardContextTime } from '../app/session/metronome';
import { PROGRESSIONS, progressionShort, describeChord, homeVoicing, keyName } from './chords';
import { NECKS } from '../input/positions';
import { BANDS, bandOn, chordsAlong, createBand } from './backing';
import BandBar from './BandBar.jsx';
import { Choice, Toggle } from './Choice.jsx';

const BAR = 4;
export const DEFAULT_JAM = { progression: 'I-V-vi-IV', bpm: 80, beats: 4, click: false };

/** Every chord played, in order: the progression in each key in turn. */
export const jamChords = (id, tonics, scaleId, size) => tonics.flatMap((tonic) => (PROGRESSIONS[id] ?? PROGRESSIONS['I-IV-V-I']).degrees.map((degree) => ({ tonic, ...describeChord({ tonic, scaleId, degree, size }) })));

/** What the neck shows: the scale faint, the chord's notes in the first twelve frets, its root in full. */
export function jamNeck(instrument, chord) {
    const neck = NECKS[instrument];
    const places = neck.strings.flatMap((open, string) => Array.from({ length: Math.min(12, neck.frets) + 1 }, (_, fret) => ({ string, fret, midi: open + fret })));
    const of = (pcs) => places.filter((p) => pcs.includes(p.midi % 12));
    return { neck, root: chord.root, scale: chord.scalePcs, marks: of([chord.root]), upcoming: of(chord.pcs.slice(1)) };
}

/**
 * @param {object} props
 * @param {number[]} props.tonics - one key, or several to go through
 * @param {object} props.jam - { progression, bpm, beats, click }
 * @param {string|null} props.instrument - 'guitar' | 'bass', or null for the piano
 * @param {(cue: object|null) => void} props.onCue
 */
export default function JamView({ tonics, scaleId, size, jam, onJam, band, onBand, instrument, ensureAudio, onCue, inputBar }) {
    const chords = useMemo(() => jamChords(jam.progression, tonics, scaleId, size), [jam.progression, tonics.join(), scaleId, size]); // eslint-disable-line react-hooks/exhaustive-deps
    const [at, setAt] = useState(null); // while it plays: { beat, k } (k counts chords from 0, -1 in the count-in)
    const run = useRef(null), starting = useRef(0), live = useRef({});
    // off elsewhere, the band still plays here
    const playing = bandOn(band) ? band : { ...band, style: 'soft' };
    live.current = { band: playing, click: jam.click };

    const stop = () => {
        starting.current++;
        const r = run.current;
        run.current = null;
        if (r) { cancelAnimationFrame(r.raf); r.metronome.stop(); r.band.stop(); }
        setAt(null);
    };
    // a new key, progression or tempo stops it: the next start takes them up
    useEffect(() => stop, [chords, jam.bpm, jam.beats]); // eslint-disable-line react-hooks/exhaustive-deps

    const start = async () => {
        stop();
        const token = starting.current, ctx = await ensureAudio();
        if (!ctx || token !== starting.current) return;
        let sound = null;
        const metronome = createMetronome(ctx, { bpm: jam.bpm, beatsPerBar: BAR, audible: (n) => n < BAR || live.current.click, onBeat: (n, t) => sound.beat(n, t) });
        sound = createBand(ctx, { beatSec: metronome.beatSec, countIn: BAR, settings: () => live.current.band, chordAt: chordsAlong(chords, jam.beats, BAR) });
        const r = { metronome, band: sound, raf: 0, beat: null };
        metronome.start();
        run.current = r;
        const frame = () => {
            if (run.current !== r) return;
            const beat = Math.max(0, Math.floor(metronome.beatAt(heardContextTime(ctx))));
            if (beat !== r.beat) { r.beat = beat; setAt({ beat, k: Math.floor((beat - BAR) / jam.beats) }); }
            r.raf = requestAnimationFrame(frame);
        };
        r.raf = requestAnimationFrame(frame);
    };

    const k = Math.max(0, at?.k ?? 0) % chords.length, now = chords[k], next = chords[(k + 1) % chords.length], countIn = at && at.beat < BAR;
    const len = PROGRESSIONS[jam.progression]?.degrees.length ?? 4, round = Math.floor(k / len) * len;
    useEffect(() => {
        const scaleKeys = now.scalePcs.map((_, i) => 60 + now.tonic + ((now.scalePcs[i] - now.tonic + 12) % 12));
        onCue({ exact: homeVoicing(now), dim: [...scaleKeys, 72 + now.tonic], chordRoot: now.root, tonic: now.tonic, ...(instrument ? { fret: jamNeck(instrument, now) } : {}) });
    }, [now, instrument]); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <div className="pr-card jam">
            <div className="pr-tier"><span>Play along · {keyName(now.tonic, scaleId)}</span></div>
            {inputBar}
            <Choice wrap label="Progression" value={jam.progression} onChange={(v) => onJam({ progression: v })} options={Object.entries(PROGRESSIONS).map(([id, p]) => [id, progressionShort(p), p.label])} />
            <div className="pr-beats" aria-label={at ? `beat ${(at.beat % BAR) + 1}` : undefined}>
                {Array.from({ length: BAR }, (_, i) => <i key={i} className={`${i === 0 ? 'down' : ''}${at && at.beat % BAR === i ? ' now' : ''}`} />)}
                {countIn && <span className="pr-countin">count-in {BAR - at.beat}</span>}
            </div>
            <div className="pr-prompt">{now.symbol}</div>
            <div className="pr-sub">{now.numeral} · {now.names.join(' ')}</div>
            <div className="pr-next">next <b>{next.symbol}</b> {next.names.join(' ')}</div>
            <div className="pr-jamrow">
                {chords.slice(round, round + len).map((c, i) => <span key={i} className={round + i === k ? 'now' : ''}><b>{c.symbol}</b>{c.numeral}</span>)}
            </div>
            <div className="pr-actions timed">
                {at ? <button onClick={stop}>Stop</button> : <button className="primary" onClick={start}>Start the band</button>}
                <span className="pr-bpm">
                    <button onClick={() => onJam({ bpm: Math.max(40, jam.bpm - 5) })} aria-label="Slower">−</button>
                    <b>{jam.bpm}</b> bpm
                    <button onClick={() => onJam({ bpm: Math.min(200, jam.bpm + 5) })} aria-label="Faster">+</button>
                </span>
                <Choice label="Chord every" value={jam.beats} options={[[2, '2 beats'], [4, 'Bar'], [8, '2 bars']]} onChange={(v) => onJam({ beats: v })} />
                <Toggle on={!!jam.click} onChange={(v) => onJam({ click: v })}>Click</Toggle>
            </div>
            <BandBar band={playing} onBand={onBand} always />
            <p className="pr-help">{BANDS[playing.style].text}. Play the lit chord, or a melody from the faint notes of the scale: land on one of the chord's notes as it changes. Nothing is judged here.{instrument ? ' With a microphone, use headphones: it would hear the band.' : ''}</p>
        </div>
    );
}
