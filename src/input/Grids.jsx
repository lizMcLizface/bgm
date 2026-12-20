// The pickers at the bottom of /input: a chord grid (chord types down, the twelve roots across from the key's
// tonic, the chords that fit the key lit with their numerals), a scale grid (scales down, roots across, the
// scales with the same notes as the current one marked), and the progression list.

import React from 'react';
import { CHORDS, SCALES, NOTE_NAMES, chordName } from './positions';
import { chordInKey, numeralIn, PROGRESSIONS } from './drills';

const mod = (n, m) => ((n % m) + m) % m;
const pcsOf = (tonic, steps) => steps.map((s) => mod(tonic + s, 12)).sort((a, b) => a - b).join();

export function ChordGrid({ tonic, steps, keyLabel, root, quality, onPick }) {
    const roots = Array.from({ length: 12 }, (_, i) => mod(tonic + i, 12));
    return (
        <section className="grid-card">
            <h3>Chords <small>lit: in {keyLabel} (pick the key in the scale grid)</small></h3>
            <div className="pick-grid" style={{ '--cols': 12 }}>
                <span />
                {roots.map((r) => <b key={r} className="pick-head">{NOTE_NAMES[r]}</b>)}
                {Object.entries(CHORDS).map(([q, c]) => (
                    <React.Fragment key={q}>
                        <b className="pick-row">{c.name}</b>
                        {roots.map((r) => {
                            const inKey = chordInKey(r, q, tonic, steps), numeral = numeralIn(r, q, tonic, steps), now = r === root && q === quality;
                            return (
                                <button key={r} className={`pick-cell${inKey ? ' in-key' : ''}${now ? ' now' : ''}`} onClick={() => onPick(r, q)}
                                    title={`${chordName(r, q)}${inKey ? `: in ${keyLabel}${numeral ? `, ${numeral}` : ''}` : `: outside ${keyLabel}`}`}>
                                    <span>{chordName(r, q)}</span>{numeral && <small>{numeral}</small>}
                                </button>
                            );
                        })}
                    </React.Fragment>
                ))}
            </div>
        </section>
    );
}

export function ScaleGrid({ tonic, scale, onPick }) {
    const same = pcsOf(tonic, SCALES[scale].steps);
    return (
        <section className="grid-card">
            <h3>Scales <small>marked: the same notes as {NOTE_NAMES[tonic]} {SCALES[scale].name}</small></h3>
            <div className="pick-grid" style={{ '--cols': 12 }}>
                <span />
                {NOTE_NAMES.map((n) => <b key={n} className="pick-head">{n}</b>)}
                {Object.entries(SCALES).map(([id, sc]) => (
                    <React.Fragment key={id}>
                        <b className="pick-row">{sc.name}</b>
                        {NOTE_NAMES.map((n, t) => {
                            const now = t === tonic && id === scale, twin = !now && pcsOf(t, sc.steps) === same;
                            return <button key={n} className={`pick-cell${now ? ' now' : ''}${twin ? ' in-key' : ''}`} onClick={() => onPick(t, id)}
                                title={`${n} ${sc.name}${twin ? ': the same notes as the current scale' : ''}`}><span>{n}</span></button>;
                        })}
                    </React.Fragment>
                ))}
            </div>
        </section>
    );
}

export function ProgressionList({ value, onPick }) {
    return (
        <section className="grid-card">
            <h3>Progressions <small>in the key from the scale grid's root</small></h3>
            <div className="prog-list">
                {['major', 'minor'].map((key) => (
                    <div key={key}>
                        <small>In a {key} key</small>
                        {PROGRESSIONS.filter((p) => p.key === key).map((p) => <button key={p.id} className={p.id === value ? 'now' : ''} onClick={() => onPick(p.id)}>{p.name}</button>)}
                    </div>
                ))}
            </div>
        </section>
    );
}
