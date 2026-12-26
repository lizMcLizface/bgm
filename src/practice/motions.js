// How a run moves through a list of notes, lowest first (docs/PIANO_PRACTICE_PLAN.md, "Merging the input in"):
// the sequence (straight, thirds, groups) and the direction, the same for any instrument. The notes may be
// anything: scale degrees on the piano, places on a fretboard.

export const DIRECTIONS = {
    updown: { label: 'Up and down', text: 'up and down' },
    up: { label: 'Up', text: 'up only' },
    down: { label: 'Down', text: 'down only, from the top' },
    downup: { label: 'Down and up', text: 'down from the top and back up' },
};

const GROUP = { groups3: 3, groups4: 4 };

/** The way up through `notes` in a sequence: 'straight', 'thirds', 'groups3' or 'groups4'. */
export function rise(notes, sequence = 'straight') {
    const out = [], n = notes.length;
    if (sequence === 'thirds') { for (let i = 0; i + 2 < n; i++) out.push(notes[i], notes[i + 2]); return out; }
    const size = GROUP[sequence];
    if (size) { for (let i = 0; i + size <= n; i++) out.push(...notes.slice(i, i + size)); return out; }
    return [...notes];
}

/** The way down: the same sequence from the top. */
export const fall = (notes, sequence = 'straight') => rise([...notes].reverse(), sequence);

/** One part after another; a note the first ends on and the second starts with is played once. */
export const joinParts = (a, b) => [...a, ...(a.length && a[a.length - 1] === b[0] ? b.slice(1) : b)];

/** A way up and a way down put in the direction asked for. */
export function inDirection(up, down, direction = 'updown') {
    if (direction === 'up') return up;
    if (direction === 'down') return down;
    return direction === 'downup' ? joinParts(down, up) : joinParts(up, down);
}
