// What to practise in the chord drill, below its card (wait for me and on the beat alike): triads or
// sevenths, voicings, the left hand, the order or a progression, and how it is played. Buttons, not dropdowns.

import React from 'react';
import { Choice } from './Choice.jsx';
import Slot, { SetupGroup } from './Slots.jsx';
import { PROGRESSIONS, progressionShort } from './chords';
import { GRIPS, SHAPES, gripSets, setText } from './strums';
import { HOMES } from './frets';

/**
 * @param {object} props
 * @param {object} props.drill - the page's drill settings
 * @param {(patch: object) => void} props.onChange
 * @param {(patch: object) => void} props.onGuitar - drill.gt: where on the neck, and how (which instrument is the page's choice)
 * @param {boolean} [props.disabled] - fixed while a session runs
 */
export default function ChordBar({ drill, onChange, onGuitar, disabled = false }) {
    const named = drill.inversions === 'named', guitar = drill.gt.on;
    return (
        <Slot name="setup"><SetupGroup title="Exercise">
                <Choice label="Chords" value={drill.size} options={[[3, 'Triads'], [4, 'Sevenths']]} onChange={(v) => onChange({ size: v })} disabled={disabled} />
                {!guitar && <Choice label="Voicing" value={drill.inversions} disabled={disabled}
                    options={[['any', 'Any', 'Every voicing and inversion counts'], ['named', 'Named inversions', 'Each chord in root position and each inversion, close, with the named note lowest']]}
                    onChange={(v) => onChange({ inversions: v })} />}
                {!guitar && <Choice label="Left hand" value={drill.leftHand === 'bass' && !named ? 'root' : drill.leftHand} disabled={disabled}
                    options={[['none', 'None'], ['root', 'Root below', 'The left hand plays the root, the right hand the chord above'], ...(named ? [['bass', 'Slash bass', 'The left hand plays the inversion\'s lowest note: C/E has E in the left hand']] : [])]}
                    onChange={(v) => onChange({ leftHand: v })} />}
                {guitar && <Choice label="Grips" value={drill.gt.grip} disabled={disabled} options={Object.entries(GRIPS).map(([id, g]) => [id, g.label, g.text])} onChange={(v) => onGuitar({ grip: v })} />}
                {guitar && drill.gt.grip === 'small' && <Choice label="Strings" value={Math.min(drill.gt.set, gripSets(drill.size).length - 1)} disabled={disabled} options={gripSets(drill.size).map((set, i) => [i, setText(set)])} onChange={(v) => onGuitar({ set: v })} />}
                {guitar && drill.gt.grip === 'full' && <Choice wrap label="Shape" value={drill.gt.shape} disabled={disabled} options={Object.entries(SHAPES).map(([id, g]) => [id, g.label, g.text])} onChange={(v) => onGuitar({ shape: v })} />}
                {guitar && <Choice label="Around fret" value={drill.gt.home} disabled={disabled} options={HOMES} onChange={(v) => onGuitar({ home: v })} title="The chords stay near this fret" />}
                <Choice label="Order" value={drill.order} disabled={disabled}
                    options={[['order', 'Up the scale'], ['mixed', 'Mixed', 'The ones you miss come round more often'], ['progression', 'A progression', 'The chords of a progression in turn, round and round, each in the inversion nearest the chord before']]}
                    onChange={(v) => onChange({ order: v })} />
                <Choice label="Timing" value={guitar ? drill.gt.play : drill.play} disabled={disabled}
                    options={[['wait', 'Wait for me', 'Each chord waits for you'], ['timed', 'On the beat', 'Chords come with a metronome and are judged on timing too']]}
                    onChange={(v) => (guitar ? onGuitar : onChange)({ play: v })} />
            {drill.order === 'progression' && <Choice wrap label="Progression" value={drill.progression ?? 'I-IV-V-I'} disabled={disabled}
                options={Object.entries(PROGRESSIONS).map(([id, p]) => [id, progressionShort(p), p.label])} onChange={(v) => onChange({ progression: v })} />}
        </SetupGroup></Slot>
    );
}
