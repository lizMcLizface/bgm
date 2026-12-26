// The backing band's settings (backing.js): one row, the same wherever a metronome runs.

import React from 'react';
import { Choice, Toggle } from './Choice.jsx';
import { BANDS, BAND_LEVELS, bandOn } from './backing';

/**
 * @param {object} props
 * @param {object} props.band - { style, bass, level }
 * @param {(patch: object) => void} props.onBand
 * @param {boolean} [props.always] - without "Off" (Play along is nothing without it)
 */
export default function BandBar({ band, onBand, always = false }) {
    return (
        <div className="pr-tempobar pr-band">
            <Choice label="Band" value={band.style} onChange={(v) => onBand({ style: v })} options={Object.entries(BANDS).filter(([id]) => !always || id !== 'off').map(([id, b]) => [id, b.label, b.text])}
                title="Drums, and a bass that follows the chords, in time with the metronome" />
            {bandOn(band) && <Toggle on={band.bass !== false} onChange={(v) => onBand({ bass: v })} title="The bass plays the root of each chord, so it can give an answer away: off for drums alone">Bass</Toggle>}
            {bandOn(band) && <Choice label="Band level" value={band.level} onChange={(v) => onBand({ level: v })} options={Object.keys(BAND_LEVELS).map((id) => [id, id[0].toUpperCase() + id.slice(1)])} />}
        </div>
    );
}
