// Which finger frets each note on guitar and bass (docs/PIANO_PRACTICE_PLAN.md 6c). Three cases, each the cheapest
// way through by dynamic programming: a scale shape (the same fingers up and down), a line in the order it is played
// (chord notes, with leaps between strings), and chord shapes held as grips. 0 an open string, 1 index to 4 little finger.

export const FINGER_NAMES = ['open string', 'index finger', 'middle finger', 'ring finger', 'little finger'];

/** The cheapest path: `options(i)` lists the choices at step i, `cost(a, b, i)` what going from choice a to b costs (a null at the first). */
function cheapest(n, options, cost) {
    let best = [];
    for (let i = 0; i < n; i++) {
        best = options(i).map((b) => {
            if (!i) return { cost: cost(null, b, 0), b, from: null };
            let top = null;
            for (const a of best) { const c = a.cost + cost(a.b, b, i); if (!top || c < top.cost) top = { cost: c, b, from: a }; }
            return top;
        });
    }
    const path = [];
    for (let at = best.reduce((a, b) => (!a || b.cost < a.cost ? b : a), null); at; at = at.from) path.unshift(at.b);
    return path;
}

// ---- a scale shape ---------------------------------------------------------------------------------------
// A finger per fret, a reach between neighbouring fingers where three notes on a string need it, few moves of the hand.
const REACH = { '1>2': 0.5, '1>3': 0.8, '2>3': 1.1, '1>4': 0.5, '2>4': 0.7, '3>4': 1 };
function shapeCost(a, fa, b, fb) {
    if (!fa || !fb) return fb && !fa ? 0.3 * Math.abs(b.fret - fb) : 0; // off an open string: the hand by the nut
    const move = Math.abs((b.fret - fb) - (a.fret - fa));
    if (a.string !== b.string) return fa === fb && a.fret !== b.fret ? 1.5 + move : 0.8 * move + (fa === fb ? 0.5 : 0);
    if (fb <= fa) return 3 + 0.2 * move; // the hand slides up the string
    const reach = (b.fret - a.fret) - (fb - fa);
    if (reach < 0) return 1.2 * -reach;
    return reach === 0 ? 0 : reach === 1 ? REACH[`${fa}>${fb}`] : 3 + reach;
}
/** The notes of a shape, lowest first, each with the finger suggested for it. */
export function withFingers(notes) {
    const path = cheapest(notes.length, (i) => (notes[i].fret === 0 ? [0] : [1, 2, 3, 4].filter((f) => notes[i].fret >= f)),
        (a, b, i) => (a == null ? 0.1 * Math.max(0, b - 1) : shapeCost(notes[i - 1], a, notes[i], b)));
    return notes.map((n, i) => ({ ...n, finger: path[i] }));
}

// ---- a line ------------------------------------------------------------------------------------------------
// The hand sits at a fret (the index finger's) with a finger per fret above it; a finger may reach one fret further.
/** One finger over two strings at the same fret: the index lies flat, the ring finger can, the others hardly. */
const BARRE = { 1: 0.3, 2: 6, 3: 0.7, 4: 6 };
const STRETCH = { 2: 0.6, 3: 0.9, 4: 0.4 };
/** Notes in the order they are played, each with a finger. */
export function lineFingers(notes) {
    const options = (i) => {
        const { fret } = notes[i];
        if (!fret) return [{ f: 0, hand: null, cost: 0 }];
        return [1, 2, 3, 4].flatMap((f) => [{ f, hand: fret - f + 1, cost: 0 }, ...(f > 1 ? [{ f, hand: fret - f, cost: STRETCH[f] }] : [])]).filter((o) => o.hand >= 1);
    };
    const path = cheapest(notes.length, options, (a, b, i) => {
        if (!a || !b.f) return b.cost;
        if (!a.f) return b.cost + 0.1 * Math.abs(b.hand - 1); // off an open string, near the nut
        const move = Math.abs(b.hand - a.hand), p = notes[i - 1], n = notes[i];
        let cost = b.cost + move + (move ? 0.2 : 0);
        if (a.f === b.f) {
            if (p.string === n.string) cost += p.fret === n.fret ? 0 : 2; // a slide
            else cost += p.fret === n.fret ? BARRE[b.f] * (Math.abs(p.string - n.string) === 1 ? 1 : 1.6) : 2.5; // a roll, or a hop
        } else if (p.string === n.string && p.fret === n.fret) cost += 2;
        return cost;
    });
    return notes.map((n, i) => ({ ...n, finger: path[i].f }));
}

// ---- grips -------------------------------------------------------------------------------------------------
/** The ways to hold a few notes on different strings (lowest string first): { f: finger per note, hand, cost }. */
function grips(notes) {
    const out = [];
    const add = (f) => {
        if (f.length < notes.length) { (notes[f.length].fret ? [1, 2, 3, 4] : [0]).forEach((x) => add([...f, x])); return; }
        let cost = 0;
        for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length; j++) {
            if (!f[i] || !f[j]) continue;
            const frets = notes[j].fret - notes[i].fret, fingers = f[j] - f[i];
            if (!frets) {
                if (!fingers) { if (notes.slice(i + 1, j).some((n) => n.fret < notes[i].fret)) return; if (f.indexOf(f[i]) === i && f.indexOf(f[i], i + 1) === j) cost += BARRE[f[i]] * (f.filter((x) => x === f[i]).length - 1) ** (f[i] === 1 ? 1 : 2) + (notes.slice(j + 1).some((n) => !n.fret) ? 1.5 : notes.some((n) => !n.fret) ? 0.7 : 0); } // laid across the strings, counted once
                else if (fingers < 0) return; // side by side in one fret: the higher string takes the higher finger
                else cost += 0.35 * fingers;
            } else {
                if (Math.sign(fingers) !== Math.sign(frets)) return;
                const reach = Math.abs(frets) - Math.abs(fingers);
                cost += reach > 0 ? 0.6 * reach * reach : 0.5 * -reach;
            }
        }
        const held = f.flatMap((x, i) => (x ? [notes[i].fret - x + 1] : []));
        out.push({ f, hand: held.length ? held.reduce((a, b) => a + b, 0) / held.length : null, cost });
    };
    add([]);
    return out;
}
const held = new Map();
/** The easiest way to hold one chord: { notes with fingers, hand: the fret the hand sits at, cost }, or null where no hand can. */
export function holdGrip(notes) {
    const key = notes.map((n) => `${n.string}:${n.fret}`).join();
    if (!held.has(key)) held.set(key, grips(notes).reduce((a, g) => (!a || g.cost < a.cost ? g : a), null));
    const g = held.get(key);
    return g && { notes: notes.map((n, i) => ({ ...n, finger: g.f[i] })), hand: g.hand, cost: g.cost };
}
/** Chord shapes one after the other (each its notes, lowest string first), with fingers: a finger stays where a note does. */
export function gripFingers(shapes) {
    const options = shapes.map(grips);
    const path = cheapest(shapes.length, (i) => options[i], (a, b, i) => {
        if (!a) return b.cost;
        let cost = b.cost + (a.hand != null && b.hand != null ? 0.25 * Math.abs(b.hand - a.hand) : 0);
        shapes[i].forEach((n, k) => { if (n.fret && n.fret === shapes[i - 1][k]?.fret && a.f[k] !== b.f[k]) cost += 0.3; });
        return cost;
    });
    return shapes.map((s, i) => s.map((n, k) => ({ ...n, finger: path[i].f[k] })));
}
