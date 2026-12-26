// The diatonic chord drill and its cue ladder (docs/PIANO_PRACTICE_PLAN.md section 2 and phase 0).
// An ITEM is one chord: a key, a scale, a degree and a size (triad or seventh). A PROMPT is that item shown
// at one tier of the ladder: what is lit, what is written, and what the judge will accept.
//
// Spelling comes from the scale (spellScale), one letter per degree, so the chord on IV of D major is
// G B D and never G B D or A♭-anything; the chord's notes are every other scale note from its root.

import { SCALE_FAMILIES, scaleById, scaleSemitones, spellScale, diatonicChord, chordSymbol, displayNumeral } from '../app/theory';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

/**
 * The scales the drill offers: the main page's seven-note scale families, each with its seven modes
 * ('Major-1' Ionian ... 'Major-7' Locrian, 'Harmonic Minor-5' Phrygian Dominant ...). Chords are stacked
 * thirds, which needs seven notes, so the hexatonic and pentatonic families are left out.
 */
export const DRILL_FAMILIES = SCALE_FAMILIES.filter((f) => f.modes.every((m) => scaleSemitones(m.intervals).length === 7));
// the two modes most people know by another name
const ALSO_KNOWN = { 'Major-1': 'major', 'Major-6': 'natural minor' };
/** 'Dorian', 'Phrygian Dominant' ... */
export const scaleName = (id) => scaleById(id).name;
/** For pickers: 'Ionian (major)', 'Dorian' ... */
export const modeLabel = (id) => (ALSO_KNOWN[id] ? `${scaleName(id)} (${ALSO_KNOWN[id]})` : scaleName(id));
/** 'Harmonic Minor-5' -> { family: 'Harmonic Minor', mode: 5 } */
export const splitScaleId = (id) => { const at = id.lastIndexOf('-'); return { family: id.slice(0, at), mode: +id.slice(at + 1) }; };

/**
 * The numeral for a chord in a mode, measured against the major scale on the same tonic, as is usual for
 * modes: in Dorian the chord on the third degree is ♭III, in Lydian the fourth is ♯iv°. displayNumeral sets
 * the case and the quality signs.
 */
export function modalNumeral(degree, offsets) {
    const diff = ((offsets[0] - MAJOR[degree - 1]) % 12 + 18) % 12 - 6;
    const sign = diff < 0 ? '♭'.repeat(-diff) : '♯'.repeat(diff);
    return sign + displayNumeral(ROMAN[degree - 1], offsets);
}

/** Keys around the circle of fifths, the order "all keys" goes through. */
export const FIFTHS = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];

/**
 * The ladder, easiest first. Each tier takes one support away; `id` is stored with progress.
 * (Tier 0, by ear, and tier 6, staff notation, come in later phases.)
 */
export const TIERS = [
    { id: 'keys', label: 'Lit keys', help: 'Exactly these keys, in this octave.' },
    { id: 'octave', label: 'Chord in one octave', help: 'The chord\'s notes are shown in one octave. Play them in any octave or inversion; doubled notes are fine.' },
    { id: 'scale', label: 'Build from the root', help: 'The scale is marked along the keys\' front edge and the root is marked. Stack every other scale note on the root.' },
    { id: 'names', label: 'Note names', help: 'Any octave, any inversion.' },
    { id: 'symbol', label: 'Chord symbol', help: 'Spell the chord from its symbol and play it.' },
    { id: 'numeral', label: 'Numeral in the key', help: 'Find the chord from the key, then spell and play it.' },
];
export const MAX_TIER = TIERS.length - 1;

/**
 * How the notes are to be played. A chord prompt is always "together"; the scale and pattern drills
 * (phase 1) will add "one after another, in order".
 */
export const HOW = {
    inversion: { id: 'inversion', label: 'Together, close', text: 'Hold every note at once: the named note lowest, the others close above it, within an octave and each once.' },
    hands: { id: 'hands', label: 'Two hands', text: 'Left hand: one note, the lowest you play (in octaves if you like). Right hand: the chord above it, all held at once.' },
    together: { id: 'together', label: 'Together', text: 'Hold every note down at the same time. Press them in any order: the chord counts the moment they are all down.' },
};

/** The key's name, spelled as its scale spells it ('D Ionian', 'F♯ Dorian', 'E♭ Harmonic Minor'). */
export function keyName(tonic, scaleId) {
    const scale = scaleSemitones(scaleById(scaleId).intervals);
    return `${spellScale(tonic, scale)[0]} ${scaleName(scaleId)}`;
}

/**
 * Everything about one chord.
 * @param {{ tonic: number, scaleId: string, degree: number, size: number }} item
 */
export function describeChord({ tonic, scaleId, degree, size }) {
    const scale = scaleSemitones(scaleById(scaleId).intervals);
    const offsets = diatonicChord(scale, degree, size);
    const spelled = spellScale(tonic, scale);
    const names = offsets.map((_, k) => spelled[(degree - 1 + 2 * k) % spelled.length]);
    const pcs = offsets.map((o) => (tonic + o) % 12);
    const symbol = names[0] + chordSymbol(offsets);
    const numeral = modalNumeral(degree, offsets);
    const scalePcs = scale.map((s) => (tonic + s) % 12);
    return { offsets, names, pcs, root: pcs[0], symbol, numeral, key: keyName(tonic, scaleId), scalePcs };
}

const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

/**
 * A name for every pitch class (index 0..11), spelled for this key and scale: the scale's own notes as the
 * scale spells them (so D♯ in B major, E♭ in B♭ major, F𝄪 in G♯ harmonic minor), the other five with sharps
 * or flats, whichever the scale itself uses.
 */
export function keyboardNames(tonic, scaleId) {
    const scale = scaleSemitones(scaleById(scaleId).intervals), spelled = spellScale(tonic, scale);
    const flats = spelled.some((n) => n.includes('♭') || n.includes('𝄫'));
    const names = [...(flats ? FLAT_NAMES : SHARP_NAMES)];
    scale.forEach((s, i) => { names[(tonic + s) % 12] = spelled[i]; });
    return names;
}

/**
 * The octave number that goes with a spelled name: B♯3 is the key C4, C♭5 is the key B4
 * (scientific pitch: the number follows the letter).
 */
export function spelledOctave(midi, name) {
    const octave = Math.floor(midi / 12) - 1, pc = ((midi % 12) + 12) % 12;
    if (name[0] === 'B' && pc < 3) return octave - 1;
    if (name[0] === 'C' && pc > 9) return octave + 1;
    return octave;
}

/** Root position, close, with the root between A3 and G♯4, so every chord sits around middle C. */
export function homeVoicing(chord) {
    const root = 57 + ((chord.root - 57) % 12 + 12) % 12;
    return chord.offsets.map((o) => root + o - chord.offsets[0]);
}

/** The key with pitch class `p` in the octave from middle C. */
const inOctave = (p) => 60 + p;

export const itemId = ({ tonic, scaleId, degree, size, inv, lh }) => `chord|${scaleId}|${tonic}|${size}|${degree}${inv === undefined && !lh ? '' : `|${inv ?? ''}`}${lh ? `|${lh}` : ''}`;

// ---- inversions ----------------------------------------------------------------------------------------------
// A named inversion is a chord in close position with a given chord tone lowest: the hand shapes that let chords
// move by small steps. Only asked when the drill's Inversions setting is "named"; otherwise any voicing counts.
export const INVERSIONS = ['root position', '1st inversion', '2nd inversion', '3rd inversion'];
export const INVERSION_SHORT = ['root', '1st', '2nd', '3rd'];
const FIGURES = { 3: ['', '⁶', '⁶₄'], 4: ['⁷', '⁶₅', '⁴₃', '⁴₂'] };
/** A numeral with its inversion figures: I⁶, V⁶₄, V⁶₅, ii⁴₂ (a seventh's own 7 gives way to the figures). */
export function figuredNumeral(numeral, size, inv) {
    if (!inv) return numeral;
    return (size >= 4 ? numeral.replace(/7$/, '') : numeral) + FIGURES[size >= 4 ? 4 : 3][inv];
}
/** The chord's tones from the lowest up for an inversion: names and pitch classes rotated. */
export const inversionOrder = (list, inv = 0) => [...list.slice(inv), ...list.slice(0, inv)];
/** Close position, the lowest note between A3 and G♯4. */
export function inversionVoicing(chord, inv = 0) {
    const order = inversionOrder(chord.pcs, inv);
    const out = [57 + ((order[0] - 57) % 12 + 12) % 12];
    for (const p of order.slice(1)) { const prev = out[out.length - 1]; out.push(prev + (((p - prev) % 12) + 12) % 12); }
    return out;
}
/**
 * The chord's shape: its pitch classes, whatever key or mode it is met in (C major as I in C, IV in G, ♭VII in D
 * Dorian). Spelling is ignored: B♯ D𝄪 F𝄪 and C E G are the same keys under the hand.
 */
const shapes = new Map();
export function shapeId(item) {
    const key = item.id ?? itemId(item);
    if (!shapes.has(key)) shapes.set(key, `shape|${[...describeChord(item).pcs].sort((a, b) => a - b).join('.')}${item.inv === undefined && !item.lh ? '' : `|${item.inv ?? ''}`}${item.lh ? `|L${item.lh}` : ''}`);
    return shapes.get(key);
}
export function parseItemId(id) {
    const [kind, scaleId, tonic, size, degree, inv, lh] = id.split('|');
    if (kind !== 'chord') return null;
    return { tonic: +tonic, scaleId, size: +size, degree: +degree, ...(inv === undefined || inv === '' ? {} : { inv: +inv }), ...(lh ? { lh } : {}) };
}

// ---- the left hand -------------------------------------------------------------------------------------------
// With a left hand, the lowest key is the left hand's single note (an octave doubling is fine) and the right hand
// plays the chord above it. 'root': the left hand plays the chord's root whatever the right hand's inversion, the
// usual way to play from a lead sheet (right hand C/E over a left-hand C sounds as plain C). 'bass': the left hand
// plays the inversion's lowest note, so the chord sounds as its slash symbol (C/E: E in the left hand).
export const LEFT_HAND = { root: 'the root', bass: 'the slash bass' };
/** The left hand's pitch class for an item, or null when the drill has no left hand. */
export const leftPc = (item, chord) => (!item.lh ? null : item.lh === 'bass' ? chord.pcs[item.inv ?? 0] : chord.root);
/** The left hand's key: that note at least an octave below the right hand's lowest key. */
export const leftKey = (p, rhLow) => rhLow - 12 - (((rhLow - 12 - p) % 12) + 12) % 12;

/**
 * The items of one drill, in the order an "in order" run takes them.
 * @param {{ tonic: number|'all', scaleId: string, size: 3|4, inversions?: 'any'|'named', leftHand?: 'none'|'root'|'bass' }} drill -
 *   named: every chord in each inversion, a row per inversion; leftHand: a left-hand note under the chord ('bass' is the root unless inversions are named)
 */
export function drillItems({ tonic, scaleId, size, inversions = 'any', leftHand = 'none' }) {
    const tonics = tonic === 'all' ? FIFTHS : [tonic];
    const invs = inversions === 'named' ? [...Array(size).keys()] : [undefined];
    const lh = leftHand === 'none' ? null : leftHand === 'bass' && inversions === 'named' ? 'bass' : 'root';
    return tonics.flatMap((t) => invs.flatMap((inv) => [1, 2, 3, 4, 5, 6, 7].map((degree) => {
        const item = { tonic: t, scaleId, degree, size, ...(inv === undefined ? {} : { inv }), ...(lh ? { lh } : {}) };
        return { ...item, id: itemId(item) };
    })));
}

/**
 * One item at one tier.
 * @returns {{ item, tier, chord, left, cue: { exact: number[], outline: number[], dim: number[], root: number[], title: string, text: string, help: string }, target }}
 *   cue.exact / outline / dim / root: keys (MIDI) to light solid, outlined, dimmed, and marked as the root.
 *   target: what the judge accepts (judge.js compareChord). left: the left hand's pitch class, null for one hand.
 */
export function makePrompt(item, tier) {
    const chord = describeChord(item), t = TIERS[Math.max(0, Math.min(MAX_TIER, tier))];
    const kind = item.size >= 4 ? 'seventh chord' : 'triad';
    const cue = { exact: [], outline: [], dim: [], root: [], title: '', text: '', help: t.help, how: HOW.together, left: [], hands: '' };
    switch (t.id) {
        case 'keys':
            cue.exact = item.voicing ?? homeVoicing(chord); // a progression passes a voice-led voicing (voiceLead)
            cue.title = 'Play these keys';
            break;
        case 'octave':
            cue.outline = chord.pcs.map(inOctave);
            cue.title = 'Play this chord';
            break;
        case 'scale':
            cue.dim = chord.scalePcs.map(inOctave);
            cue.root = [inOctave(chord.root)];
            cue.title = `Build the ${kind} on the marked root`;
            cue.text = `in ${chord.key}`;
            break;
        case 'names':
            cue.title = chord.names.join('  ');
            break;
        case 'symbol':
            cue.title = chord.symbol;
            break;
        case 'numeral':
            cue.title = chord.numeral;
            cue.text = `in ${chord.key}`;
            break;
        default: break;
    }
    const inv = item.inv;
    if (inv !== undefined) {
        // a named inversion: the voicing's order is the point, so the cue shows it and the judge checks it
        const label = INVERSIONS[inv], bassName = chord.names[inv];
        cue.how = HOW.inversion;
        cue.inversion = label;
        if (t.id === 'keys') cue.exact = inversionVoicing(chord, inv);
        if (t.id === 'octave') { cue.outline = inversionVoicing(chord, inv); cue.help = `${label}: ${bassName} lowest, the other notes close above it. Any octave.`; }
        if (t.id === 'scale') { cue.title = `Build the ${kind} on the marked root`; cue.text = `${label}, ${bassName} lowest · in ${chord.key}`; }
        if (t.id === 'names') { cue.title = inversionOrder(chord.names, inv).join('  '); cue.text = 'from the lowest note up'; }
        if (t.id === 'symbol') { cue.title = inv ? `${chord.symbol}/${bassName}` : chord.symbol; cue.text = inv ? 'the note after the slash lowest' : 'root position'; }
        if (t.id === 'numeral') { cue.title = figuredNumeral(chord.numeral, item.size, inv); cue.text = `in ${chord.key}`; cue.help = 'Figures give the inversion: ⁶ first, ⁶₄ second; for sevenths ⁶₅ first, ⁴₃ second, ⁴₂ third.'; }
    }
    const lp = leftPc(item, chord);
    if (lp !== null) {
        // the left hand: one note below; the right hand's cue stays as it was, the left's is added to it
        const lName = chord.names[chord.pcs.indexOf(lp)], rhLabel = inv !== undefined ? INVERSIONS[inv] : 'any voicing';
        const said = item.lh === 'bass' ? 'the slash bass' : 'the root';
        cue.how = HOW.hands;
        cue.left = [];
        if (t.id === 'keys') { const k = leftKey(lp, Math.min(...cue.exact)); cue.left = [k]; cue.exact = [k, ...cue.exact]; cue.hands = 'left hand: the low key · right hand: the others'; }
        if (t.id === 'octave') {
            const k = leftKey(lp, Math.min(...cue.outline)); cue.left = [k]; cue.outline = [k, ...cue.outline];
            cue.help = `Left hand: ${lName}, any octave below. Right hand: ${inv !== undefined ? cue.help : 'the chord in any voicing above it.'}`;
        }
        if (t.id === 'scale') cue.hands = `left hand: ${item.lh === 'bass' && inv ? 'the inversion\'s lowest note' : 'the root'}, below`;
        if (t.id === 'names') cue.hands = `left hand ${lName} · right hand ${inv !== undefined ? 'from the lowest note up' : 'any voicing'}`;
        if (t.id === 'symbol' || t.id === 'numeral') {
            if (item.lh === 'root') {
                // the left hand's root is the bass: the chord sounds in root position, so the symbol has no slash
                cue.title = t.id === 'symbol' ? chord.symbol : chord.numeral;
                cue.text = t.id === 'numeral' ? `in ${chord.key}` : '';
            }
            cue.hands = `left hand: ${said} · right hand: ${rhLabel}`;
        }
    }
    const right = inv !== undefined ? { mode: 'inversion', pcs: chord.pcs, bass: chord.pcs[inv] } : { mode: 'pcs', pcs: chord.pcs };
    const target = t.id === 'keys' ? { mode: 'exact', midis: cue.exact }
        : lp !== null ? { mode: 'hands', left: lp, right }
            : right;
    return { item, tier: TIERS.indexOf(t), tierId: t.id, chord, cue, target, left: lp };
}

// ---- progressions (user, 2026-12-15: "chords dont support chord progressions") -------------------------------
// A progression is a list of scale degrees played in turn, round and round. In a progression the lit keys move
// the way a pianist's hand would (voiceLead): each chord in the inversion nearest the one before.

export const PROGRESSIONS = {
    'I-IV-V-I': { label: 'I IV V I', degrees: [1, 4, 5, 1] },
    'I-V-vi-IV': { label: 'I V vi IV (pop)', degrees: [1, 5, 6, 4] },
    'I-vi-IV-V': { label: 'I vi IV V (doo-wop)', degrees: [1, 6, 4, 5] },
    'vi-IV-I-V': { label: 'vi IV I V', degrees: [6, 4, 1, 5] },
    'ii-V-I': { label: 'ii V I (jazz)', degrees: [2, 5, 1] },
    'I-vi-ii-V': { label: 'I vi ii V (turnaround)', degrees: [1, 6, 2, 5] },
    canon: { short: 'Pachelbel', label: 'I V vi iii IV I IV V (Pachelbel)', degrees: [1, 5, 6, 3, 4, 1, 4, 5] },
    circle: { short: 'Circle of fifths', label: 'I IV vii iii vi ii V I (circle of fifths)', degrees: [1, 4, 7, 3, 6, 2, 5, 1] },
    blues: { label: '12-bar blues', degrees: [1, 1, 1, 1, 4, 4, 1, 1, 5, 4, 1, 5] },
};

/** A progression's name for a button: its numerals, or its name when the numerals are too long. */
export const progressionShort = (p) => p.short ?? p.label.replace(/ \(.*\)$/, '');

const sortedKeys = (keys) => [...new Set(keys)].sort((a, b) => a - b);
/** Half steps moved between two chords: note for note from the bottom up; with different numbers of notes, each to its nearest. */
export function movement(from, to) {
    const a = sortedKeys(from), b = sortedKeys(to);
    if (a.length === b.length) return a.reduce((sum, m, i) => sum + Math.abs(m - b[i]), 0);
    return b.reduce((sum, m) => sum + Math.min(...a.map((q) => Math.abs(q - m))), 0);
}

/** The chord's notes in the voicing nearest `prev` (fewest half steps moved), kept around middle C. */
export function voiceLead(chord, prev) {
    if (!prev?.length) return homeVoicing(chord);
    const n = chord.pcs.length, centre = prev.reduce((a, b) => a + b, 0) / prev.length;
    let best = null, cost = Infinity;
    for (let inv = 0; inv < n; inv++) {
        const shape = inversionVoicing(chord, inv);
        for (const shift of [-24, -12, 0, 12]) {
            const v = shape.map((m) => m + shift);
            if (v[0] < 50 || v[v.length - 1] > 81) continue;
            const move = movement(prev, v) + Math.abs(v.reduce((a, b) => a + b, 0) / n - centre) * 0.5;
            if (move < cost) { cost = move; best = v; }
        }
    }
    return best ?? homeVoicing(chord);
}

/**
 * The item at a progression's position: the drill's item for that degree (root position when the drill has
 * named inversions, the first otherwise), with a voice-led voicing for the lit keys.
 * @param {object[]} items - the drill's chord items
 * @param {string} id - a PROGRESSIONS key
 * @param {number} pos - how many chords of the progression came before
 * @param {number[]|null} prevKeys - the keys of the chord before
 * @param {number[]|null} keys - the order the keys come round in (voiceLeading.js keyRound); the items' own by default
 * @returns {object|null} the item, with `step`: which chord of the progression it is
 */
export function progressionItem(items, id, pos, prevKeys = null, keys = null) {
    const prog = PROGRESSIONS[id] ?? PROGRESSIONS['I-IV-V-I'];
    const len = prog.degrees.length, degree = prog.degrees[((pos % len) + len) % len];
    // with every key in the drill, each time round the progression moves on to the next key (round the fifths)
    const tonics = keys ?? [...new Set(items.map((i) => i.tonic))], tonic = tonics[Math.floor(pos / len) % tonics.length];
    const same = items.filter((i) => i.degree === degree && i.tonic === tonic);
    const item = same.find((i) => !i.inv) ?? same[0];
    if (!item) return null;
    if (item.inv !== undefined) return item; // a named inversion keeps its own voicing
    return { ...item, step: ((pos % len) + len) % len, voicing: voiceLead(describeChord(item), prevKeys) };
}

/** The keys a chord item asks for, per hand, as the lit-keys tier shows them (for the staff). */
export function itemKeys(item) {
    const chord = describeChord(item);
    const right = item.inv !== undefined ? inversionVoicing(chord, item.inv) : item.voicing ?? homeVoicing(chord);
    const lp = leftPc(item, chord);
    return { right, left: lp !== null ? [leftKey(lp, Math.min(...right))] : [], chord };
}
