// How much help the card gives, as buttons the player can press either way at any time, and the drill's offer
// to change it after a streak or a few misses (mastery.js: offers, never silent changes).

import React from 'react';
import { Choice } from './Choice.jsx';

/**
 * @param {object} props
 * @param {Array<{ id: string, label: string, help: string }>} props.tiers - the drill's ladder, most help first
 * @param {number} props.value - the level shown now
 * @param {'up'|'down'|null} [props.offer]
 * @param {(tier: number) => void} props.onPick
 * @param {() => void} props.onDismiss - keep the level, wave the offer away
 * @param {string} [props.how] - how the notes are played, written after the levels
 */
export default function HelpLevels({ tiers, value, offer = null, onPick, onDismiss, how = '', disabled = false }) {
    const up = offer === 'up' && value < tiers.length - 1, down = offer === 'down' && value > 0;
    return (
        <div className="pr-help-levels">
            <Choice label="Help" value={value} onChange={onPick} disabled={disabled}
                options={tiers.map((t, k) => [k, t.label, `${t.help}${k === 0 ? ' (most help)' : k === tiers.length - 1 ? ' (least help)' : ''}`])}
                title="How much the keys and the card show you. Pick any level, easier or harder, at any time" />
            {how && <span className="pr-help-how">{how}</span>}
            {up && <span className="pr-offer up">Three clean in a row. <button type="button" className="small primary" onClick={() => onPick(value + 1)}>Try less help: {tiers[value + 1].label.toLowerCase()}</button> <button type="button" className="small" onClick={onDismiss}>Stay here</button></span>}
            {down && <span className="pr-offer down">A few misses. <button type="button" className="small" onClick={() => onPick(value - 1)}>More help: {tiers[value - 1].label.toLowerCase()}</button> <button type="button" className="small" onClick={onDismiss}>Keep going</button></span>}
        </div>
    );
}
