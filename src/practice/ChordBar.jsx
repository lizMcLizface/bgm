// What to practise in the chord drill, at the top of its card (wait for me and on the beat alike): triads or
// sevenths, voicings, the left hand, the order or a progression, and how it is played. Buttons, not dropdowns.

import React from 'react';
import { Choice } from './Choice.jsx';
import { PROGRESSIONS, progressionShort } from './chords';
import { PLACES } from './strums';

/**
 * @param {object} props
 * @param {object} props.drill - the page's drill settings
 * @param {(patch: object) => void} props.onChange
 * @param {(patch: object) => void} props.onGuitar - drill.gt: whether the chords are strummed on a guitar, where on the neck, and how
 * @param {boolean} [props.disabled] - fixed while a session runs
 */
export default function ChordBar({ drill, onChange, onGuitar, disabled = false }) {
    const named = drill.inversions === 'named', guitar = drill.gt.on;
    return (
        <div className="pr-whatbar">
            <div className="pr-choices">
                <Choice label="Played on" value={guitar} options={[[false, 'Piano'], [true, 'Guitar', 'Strummed on a guitar plugged into this computer, or heard by its microphone']]} onChange={(v) => onGuitar({ on: v })} disabled={disabled} />
                <Choice label="Chords" value={drill.size} options={[[3, 'Triads'], [4, 'Sevenths']]} onChange={(v) => onChange({ size: v })} disabled={disabled} />
                {!guitar && <Choice label="Voicing" value={drill.inversions} disabled={disabled}
                    options={[['any', 'Any', 'Every voicing and inversion counts'], ['named', 'Named inversions', 'Each chord in root position and each inversion, close, with the named note lowest']]}
                    onChange={(v) => onChange({ inversions: v })} />}
                {!guitar && <Choice label="Left hand" value={drill.leftHand === 'bass' && !named ? 'root' : drill.leftHand} disabled={disabled}
                    options={[['none', 'None'], ['root', 'Root below', 'The left hand plays the root, the right hand the chord above'], ...(named ? [['bass', 'Slash bass', 'The left hand plays the inversion\'s lowest note: C/E has E in the left hand']] : [])]}
                    onChange={(v) => onChange({ leftHand: v })} />}
                {guitar && <Choice wrap label="Grips" value={drill.gt.place} disabled={disabled} options={Object.entries(PLACES).map(([id, p]) => [id, p.label, p.text])} onChange={(v) => onGuitar({ place: v })} />}
            </div>
            <div className="pr-choices">
                <Choice label="Order" value={drill.order} disabled={disabled}
                    options={[['order', 'Up the scale'], ['mixed', 'Mixed', 'The ones you miss come round more often'], ['progression', 'A progression', 'The chords of a progression in turn, round and round, each in the inversion nearest the chord before']]}
                    onChange={(v) => onChange({ order: v })} />
                <Choice label="Play" value={guitar ? drill.gt.play : drill.play} disabled={disabled}
                    options={[['wait', 'Wait for me', 'Each chord waits for you'], ['timed', 'On the beat', 'Chords come with a metronome and are judged on timing too']]}
                    onChange={(v) => (guitar ? onGuitar : onChange)({ play: v })} />
            </div>
            {drill.order === 'progression' && <Choice wrap label="Progression" value={drill.progression ?? 'I-IV-V-I'} disabled={disabled}
                options={Object.entries(PROGRESSIONS).map(([id, p]) => [id, progressionShort(p), p.label])} onChange={(v) => onChange({ progression: v })} />}
        </div>
    );
}
