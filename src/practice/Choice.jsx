// Buttons in place of dropdowns (user, 2026-12-15: "everything being dropdowns is tedious to navigate"): every
// option is in sight and one click away. Choice picks one value, Chips pick several, Toggle is one on/off.

import React from 'react';

/**
 * One of a few values, as a row of joined buttons.
 * @param {object} props
 * @param {string} [props.label] - written before the buttons
 * @param {*} props.value
 * @param {Array<[*, string, string?]>} props.options - [value, text, title?]
 * @param {(v: *) => void} props.onChange
 * @param {boolean} [props.wrap] - separate buttons that wrap onto more lines (for long lists)
 */
export function Choice({ label, value, options, onChange, title, disabled = false, wrap = false }) {
    return (
        <span className={`pr-choice${wrap ? ' wrap' : ''}`} title={title}>
            {label && <em>{label}</em>}
            <span className="pr-choice-buttons">
                {options.map(([v, text, tip]) => (
                    <button key={String(v)} type="button" title={tip} disabled={disabled} className={v === value ? 'on' : ''} aria-pressed={v === value}
                        onClick={() => v !== value && onChange(v)}>{text}</button>
                ))}
            </span>
        </span>
    );
}

/** Several of a list: each button on or off; at least one stays on. */
export function Chips({ label, values, options, onChange, title, disabled = false }) {
    return (
        <span className="pr-choice wrap chips" title={title}>
            {label && <em>{label}</em>}
            <span className="pr-choice-buttons">
                {options.map(([v, text, tip]) => {
                    const on = values.includes(v);
                    return <button key={String(v)} type="button" title={tip} disabled={disabled} className={on ? 'on' : ''} aria-pressed={on}
                        onClick={() => { const next = on ? values.filter((x) => x !== v) : [...values, v]; if (next.length) onChange(next); }}>{text}</button>;
                })}
            </span>
        </span>
    );
}

/** One setting on or off, as a switch with its words beside it. */
export function Toggle({ on, onChange, children, title, disabled = false }) {
    return (
        <button type="button" className={`pr-toggle${on ? ' on' : ''}`} role="switch" aria-checked={on} title={title} disabled={disabled} onClick={() => onChange(!on)}>
            <i />{children}
        </button>
    );
}
