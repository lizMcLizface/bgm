// Where a drill's parts go on the page. A drill draws its playing card and, from the same component, its settings,
// its progress grid and the report of the last run; the page keeps the card and the keys (or the neck) together at
// the top and gives the rest a place of its own below, so nothing stands between the player and what to play.
// Without a page around it (a drill on its own, in a test) the parts are drawn in place.

import React, { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';

export const SlotContext = createContext(null);

/** @param {{ name: 'setup'|'progress'|'report'|'under', children: React.ReactNode }} props */
export default function Slot({ name, children }) {
    const slots = useContext(SlotContext);
    if (!slots) return <>{children}</>;
    return slots[name] ? createPortal(children, slots[name]) : null;
}

/** A titled group of settings: a row each, the names in one column and the buttons in the next. */
export function SetupGroup({ title, children, ...rest }) {
    return <fieldset className="pr-group pr-setup-group" {...rest}><h3>{title}</h3>{children}</fieldset>;
}
