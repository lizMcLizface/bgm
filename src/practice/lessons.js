// Lessons: each chord is introduced before it is drilled, the way vocabulary apps introduce a word before they
// quiz it (user, 2026-12-10). A lesson is a few pages: the ideas it needs the first time they come up (what a
// triad is, chords of a key, sevenths, inversions, two hands), then the chord itself (what it is, how it is
// fingered), where it sits in its key, and playing it once. Pure functions: pages are data the page renders.
//
// What has been taught is kept by id: 'concept|<id>' for an idea, the chord's shape id (chords.js shapeId) for
// what it is and how it is fingered, the item id for where it sits in a key. A chord met again in another key
// only gets the "in the key" page and the play page.

import { describeChord, homeVoicing, inversionVoicing, inversionOrder, leftPc, leftKey, shapeId, INVERSIONS, makePrompt, keyName, splitScaleId, figuredNumeral } from './chords';
import { scaleById, scaleSemitones, spellScale, chordSymbol } from '../app/theory';

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th'];
const ROLE = ['root', 'third', 'fifth', 'seventh'];
const FINGER = { 1: 'thumb', 2: 'index finger', 3: 'middle finger', 4: 'ring finger', 5: 'little finger' };

/** Chord qualities by symbol suffix: a name and what it is made of. */
export const QUALITY = {
    '': { name: 'major', text: 'A major third with a minor third on top. Bright and settled.' },
    m: { name: 'minor', text: 'A minor third with a major third on top. Darker and softer than major.' },
    '°': { name: 'diminished', text: 'Two minor thirds. Tense: it wants to move on.' },
    '+': { name: 'augmented', text: 'Two major thirds. Unsettled, floating.' },
    maj7: { name: 'major seventh', text: 'A major triad with a major seventh on top. Warm and open.' },
    7: { name: 'dominant seventh', text: 'A major triad with a minor seventh on top. It pulls strongly toward the chord a fifth below: V7 to I.' },
    m7: { name: 'minor seventh', text: 'A minor triad with a minor seventh on top. Mellow.' },
    'ø7': { name: 'half-diminished seventh', text: 'A diminished triad with a minor seventh on top.' },
    '°7': { name: 'diminished seventh', text: 'Three minor thirds stacked: tense and symmetrical.' },
    'm(maj7)': { name: 'minor-major seventh', text: 'A minor triad with a major seventh on top. Dark and tense.' },
    '+maj7': { name: 'augmented major seventh', text: 'An augmented triad with a major seventh on top.' },
    '+7': { name: 'augmented seventh', text: 'An augmented triad with a minor seventh on top.' },
};
/** What the interval from the root is called, by half steps. */
export const INTERVAL_WORDS = { 0: 'the root', 2: 'a major second', 3: 'a minor third', 4: 'a major third', 5: 'a perfect fourth', 6: 'a diminished fifth', 7: 'a perfect fifth', 8: 'an augmented fifth', 9: 'a diminished seventh', 10: 'a minor seventh', 11: 'a major seventh' };

/**
 * Right-hand fingers for close position, lowest note first. Triads: 1 3 5, except the first inversion, where the
 * small step at the bottom takes 1 2 and the fourth on top is spanned by 2 to 5. Sevenths: 1 2 3 5, and 1 2 4 5
 * once the wide gap is in the upper half.
 */
export function fingering(size, inv = 0) {
    if (size >= 4) return [[1, 2, 3, 5], [1, 2, 3, 5], [1, 2, 4, 5], [1, 2, 4, 5]][inv];
    return [[1, 3, 5], [1, 2, 5], [1, 3, 5]][inv];
}

/** The chord as the lesson shows it: the keys, the fingers on them, and the left hand's key. */
export function lessonVoicing(item, chord = describeChord(item)) {
    const rh = item.inv !== undefined ? inversionVoicing(chord, item.inv) : homeVoicing(chord);
    const fingers = Object.fromEntries(rh.map((m, i) => [m, String(fingering(item.size, item.inv ?? 0)[i])]));
    const lp = leftPc(item, chord);
    const left = lp === null ? [] : [leftKey(lp, rh[0])];
    for (const m of left) fingers[m] = '5';
    return { rh, left, keys: [...left, ...rh], fingers };
}

// ---- intervals, the radicals ---------------------------------------------------------------------------------
// Chords are built from intervals the way kanji are built from radicals (user, 2026-12-10): every chord here is
// thirds stacked, a minor third (3 half steps) or a major third (4), and the root-to-fifth frame is a perfect
// fifth (7). Those three are taught before the first chord that uses them.
export const INTERVALS = {
    1: { label: 'm2', name: 'minor second', span: 1, sound: 'tight and tense: the half step, the smallest move' },
    2: { label: 'M2', name: 'major second', span: 1, sound: 'like a step: the whole step most scales are made of' },
    3: { label: 'm3', name: 'minor third', span: 2, sound: 'the darker third: the bottom of a minor chord' },
    4: { label: 'M3', name: 'major third', span: 2, sound: 'the brighter third: the bottom of a major chord' },
    5: { label: 'P4', name: 'perfect fourth', span: 3, sound: 'open and plain: a fifth turned upside down' },
    6: { label: 'TT', name: 'tritone', span: 3, sound: 'restless: three whole steps, right between the fourth and the fifth' },
    7: { label: 'P5', name: 'perfect fifth', span: 4, sound: 'open and hollow: the frame of most chords, a major third and a minor third together' },
    8: { label: 'm6', name: 'minor sixth', span: 5, sound: 'wide and bittersweet: a major third turned upside down' },
    9: { label: 'M6', name: 'major sixth', span: 5, sound: 'wide and warm: a minor third turned upside down' },
    10: { label: 'm7', name: 'minor seventh', span: 6, sound: 'a whole step short of the octave: the seventh of a dominant chord' },
    11: { label: 'M7', name: 'major seventh', span: 6, sound: 'a half step short of the octave: bright and sharp' },
    12: { label: 'P8', name: 'octave', span: 7, sound: 'the same note again, higher' },
};
// the interval one half step away with the same letter span: a major third and a minor third both span three letters
const PARTNER = { 1: 2, 2: 1, 3: 4, 4: 3, 8: 9, 9: 8, 10: 11, 11: 10, 5: 6, 6: 5, 7: 6 };
const SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const LETTERS = ['', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
/** The intervals a chord is built from: its stacked thirds, and the fifth when it is perfect. */
export function intervalsOf(chord) {
    const o = chord.offsets, steps = o.slice(1).map((x, i) => x - o[i]);
    return [...new Set([...steps.filter((d) => INTERVALS[d]), ...(o[2] - o[0] === 7 ? [7] : [])])];
}
/** "M3 + m3": the chord as its thirds. */
export const thirdsOf = (chord) => chord.offsets.slice(1).map((x, i) => INTERVALS[x - chord.offsets[i]]?.label ?? `${x - chord.offsets[i]}`).join(' + ');

/**
 * An interval's two pages: what it is, then playing it from another note of the key.
 * @param {number} n - half steps, 1..12
 * @param {{ tonic: number, scaleId: string }} key - the examples come from this key
 */
export function intervalPages(n, key) {
    const iv = INTERVALS[n], scale = scaleSemitones(scaleById(key.scaleId).intervals), names = spelledKey(key.tonic, key.scaleId);
    // pairs of this key's notes this far apart, the right number of letters up (a third: two degrees)
    const span = iv.span;
    const pairs = scale.map((x, k) => ({ k, low: x, high: scale[(k + span) % 7] + (k + span >= 7 ? 12 : 0) })).filter((p) => p.high - p.low === n);
    const first = pairs[0] ?? { k: 0, low: scale[0], high: scale[0] + n };
    const other = pairs[1] ?? (pairs[0] ? first : { k: 4, low: scale[4], high: scale[4] + n });
    const keyOf = (p) => [60 + key.tonic + p.low, 60 + key.tonic + p.high];
    const nameOf = (p) => (pairs.includes(p) ? [names[p.k], names[(p.k + span) % 7]] : [names[p.k], SHARP[(key.tonic + p.high) % 12]]);
    const [a, b] = nameOf(first), [c, d] = nameOf(other);
    const partner = INTERVALS[PARTNER[n]];
    const explain = {
        id: `interval|${n}`, kind: 'interval', eyebrow: 'A building block', title: `${iv.name[0].toUpperCase()}${iv.name.slice(1)}`, subtitle: `${iv.label} · ${n} half step${n > 1 ? 's' : ''}`,
        lines: [
            `From ${a} up ${n} half step${n > 1 ? 's' : ''} (count every key, black and white) lands on ${b}. That gap is a${/^[aeiou]/.test(iv.name) ? 'n' : ''} ${iv.name}.`,
            n === 12 ? `It is the same letter, ${a}, an octave up.` : `On the page it spans ${LETTERS[span + 1]} letter names: ${a} to ${b}.${partner && partner.span === span ? ` A${/^[aeiou]/.test(partner.name) ? 'n' : ''} ${partner.name} spans the same letters, one half step ${PARTNER[n] > n ? 'wider' : 'narrower'}.` : ''}`,
            `It sounds ${iv.sound}.`,
            pairs.length ? `In ${keyName(key.tonic, key.scaleId)}, the ${iv.name}s between its own notes: ${pairs.map((p) => nameOf(p).join('–')).join(', ')}.` : `In ${keyName(key.tonic, key.scaleId)} no two of the scale's notes make one, so it always brings in a note from outside the key.`,
        ],
        cue: { exact: keyOf(first), chordRoot: (key.tonic + first.low) % 12 },
    };
    const play = {
        id: `interval|${n}`, kind: 'play', eyebrow: 'Your turn', title: `A${/^[aeiou]/.test(iv.name) ? 'n' : ''} ${iv.name} up from ${c}`,
        lines: [`Play ${c} and the note ${n} half step${n > 1 ? 's' : ''} above it, ${d}, together. The keys are lit; any octave is fine.`],
        cue: { exact: keyOf(other), chordRoot: (key.tonic + other.low) % 12 },
        // an octave is one pitch class twice: only the lit keys tell it from a single note
        target: n === 12 ? { mode: 'exact', midis: keyOf(other) } : { mode: 'pcs', pcs: [(key.tonic + other.low) % 12, (key.tonic + other.high) % 12] },
    };
    return [explain, play];
}

/** The ideas an item needs, in the order they are taught. */
export function conceptsFor(item) {
    return ['triad', 'scale', ...(item.size >= 4 ? ['seventh'] : []), ...(item.inv !== undefined ? ['inversions'] : []), ...(item.lh ? ['lefthand'] : [])];
}

const noteRows = (chord, order) => order.map((k) => ({ name: chord.names[k], label: k === 0 ? 'R' : null, offset: chord.offsets[k] - chord.offsets[0], role: ROLE[k] }));
const spelledKey = (tonic, scaleId) => spellScale(tonic, scaleSemitones(scaleById(scaleId).intervals));

/** The pages of an idea, illustrated with chords of the item's key. */
function conceptPage(id, item) {
    const ex = (degree, size = item.size) => ({ ...item, degree, size, inv: undefined, lh: undefined });
    const I = describeChord(ex(1, 3)), key = I.key;
    const show = (it, extra = {}) => { const c = describeChord(it), v = lessonVoicing(it, c); return { exact: v.keys, left: v.left, fingers: v.fingers, chordRoot: c.root, ...extra }; };
    switch (id) {
        case 'triad': return {
            id: `concept|${id}`, kind: 'concept', eyebrow: 'The idea', title: 'What a chord is',
            lines: [
                'A chord is several notes sounding together. The common ones are stacked in thirds: start on a note, the root, skip the next scale note, take the one after, skip one, take the next.',
                `Three notes stacked this way make a triad: the root, the third and the fifth. In ${key} the triad on ${I.names[0]} is ${I.names.join(' ')}.`,
                'The third decides the colour: a major third (4 half steps above the root) sounds bright, a minor third (3) darker. The fifth is usually perfect, 7 half steps; in diminished and augmented chords it is a half step smaller or larger.',
                'A chord is named by its root and its quality: C is C major, Dm is D minor, B° is B diminished.',
            ],
            cue: show(ex(1, 3)),
        };
        case 'scale': {
            const all = [1, 2, 3, 4, 5, 6, 7].map((d) => describeChord(ex(d, 3)));
            return {
                id: `concept|${id}`, kind: 'concept', eyebrow: 'The idea', title: 'The chords of a key',
                lines: [
                    `Every note of a scale can be the root of a triad made only of that scale's notes. In ${key}: ${all.map((c) => c.symbol).join('  ')}.`,
                    `Roman numerals name them by scale step instead of by letter: ${all.map((c) => c.numeral).join('  ')}. Upper case is a major chord, lower case minor, ° diminished, + augmented.`,
                    'Numerals are why this is worth learning: a progression like I–IV–V is the same shape in every key, only the starting note moves.',
                ],
                cue: { outline: scaleSemitones(scaleById(item.scaleId).intervals).map((s) => 60 + item.tonic + s), root: [60 + item.tonic], chordRoot: item.tonic },
            };
        }
        case 'seventh': {
            const V = describeChord(ex(5, 4));
            return {
                id: `concept|${id}`, kind: 'concept', eyebrow: 'The idea', title: 'Seventh chords',
                lines: [
                    'Stack one more third on a triad and it becomes a seventh chord: root, third, fifth, seventh. Four notes.',
                    'The seventh is either major, a half step below the root\'s octave, or minor, a whole step below it. With the triad underneath that gives maj7, 7 (dominant), m7, ø7 (half-diminished) and °7 (diminished).',
                    `In ${key} the seventh chord on the 5th note is ${V.symbol}, ${V.names.join(' ')}: the ${V.numeral}.`,
                ],
                cue: show(ex(5, 4)),
            };
        }
        case 'inversions': {
            const c = describeChord(ex(1, item.size)), inv1 = { ...ex(1, item.size), inv: 1 };
            return {
                id: `concept|${id}`, kind: 'concept', eyebrow: 'The idea', title: 'Inversions',
                lines: [
                    'An inversion is the same chord with a different note at the bottom. The notes stay close together, within an octave.',
                    `Root position has the root lowest: ${c.names.join(' ')}. The 1st inversion has the third lowest: ${inversionOrder(c.names, 1).join(' ')}. The 2nd has the fifth lowest: ${inversionOrder(c.names, 2).join(' ')}.${item.size >= 4 ? ` A seventh chord also has a 3rd inversion, the seventh lowest: ${inversionOrder(c.names, 3).join(' ')}.` : ''}`,
                    'Why bother: moving from chord to chord, the nearest inversion keeps the hand in one place and lets the notes move by small steps.',
                    `They are written as slash chords, ${c.symbol}/${c.names[1]} meaning ${c.symbol} with ${c.names[1]} lowest, or with figures after the numeral: ${figuredNumeral(c.numeral, item.size, 1)}, ${figuredNumeral(c.numeral, item.size, 2)}.`,
                ],
                cue: show(inv1),
            };
        }
        case 'lefthand': {
            const c = describeChord(ex(1, item.size)), it = { ...ex(1, item.size), lh: 'root' };
            return {
                id: `concept|${id}`, kind: 'concept', eyebrow: 'The idea', title: 'Two hands',
                lines: [
                    'With two hands, the left hand plays one low note, the bass, and the right hand plays the chord above it.',
                    `"Root below": the left hand plays the root whatever the right hand does. Right hand ${c.symbol}/${c.names[1]} over a left-hand ${c.names[0]} still sounds as plain ${c.symbol}.`,
                    `"Slash bass below": the left hand plays the note after the slash, so ${c.symbol}/${c.names[1]} puts ${c.names[1]} in the left hand.`,
                    'The left hand plays its note with the little finger (5), an octave or more below the right hand. It may double it an octave up with the thumb.',
                ],
                cue: show(it),
            };
        }
        default: return null;
    }
}

/** What the chord is: its notes, the intervals, its quality. */
function meetPage(item, chord) {
    const suffix = chordSymbol(chord.offsets), q = QUALITY[suffix];
    const inv = item.inv ?? 0, v = lessonVoicing(item, chord);
    const order = inversionOrder([...chord.names.keys()], inv);
    const title = inv ? `${chord.symbol}/${chord.names[inv]}` : chord.symbol;
    const name = `${chord.names[0]} ${q ? q.name : 'chord'}`;
    const lines = [q ? q.text : `An uncommon shape this scale makes: ${chord.offsets.slice(1).map((o) => INTERVAL_WORDS[o - chord.offsets[0]] ?? `${o - chord.offsets[0]} half steps`).join(' and ')} above the root.`];
    if (item.inv !== undefined) {
        lines.push(inv
            ? `The ${INVERSIONS[inv]}: the same notes as ${chord.symbol}, with the ${ROLE[inv]}, ${chord.names[inv]}, lowest. From the bottom: ${inversionOrder(chord.names, inv).join(' ')}.`
            : `Root position: the root, ${chord.names[0]}, lowest, the others stacked above it: ${chord.names.join(' ')}.`);
    }
    lines.push(`Built from ${thirdsOf(chord)}: ${chord.offsets.slice(1).map((x, i) => `${chord.names[i]} up a ${INTERVALS[x - chord.offsets[i]]?.name ?? `${x - chord.offsets[i]} half steps`} to ${chord.names[i + 1]}`).join(', then ')}.`);
    return { id: shapeId(item), kind: 'meet', eyebrow: 'New chord', title, subtitle: inv ? `${name}, ${INVERSIONS[inv]}` : name, lines, notes: noteRows(chord, order), cue: { exact: v.keys, left: v.left, chordRoot: chord.root } };
}

/** How it is fingered. */
function fingersPage(item, chord) {
    const inv = item.inv ?? 0, v = lessonVoicing(item, chord), f = fingering(item.size, inv);
    const names = inversionOrder(chord.names, inv);
    const lines = [`Right hand: ${names.map((n, i) => `${f[i]} (${FINGER[f[i]]}) on ${n}`).join(', ')}.`];
    if (item.size < 4) lines.push(inv === 1 ? 'The bottom two notes are close, so the thumb and index finger take them; the wide gap, a fourth, is spanned between 2 and 5.' : inv === 2 ? 'The wide gap, a fourth, is at the bottom, between 1 and 3; the top two notes are a third apart.' : 'Skip a finger between notes, just as the chord skips a note of the scale.');
    else lines.push('Four notes, four fingers: one finger rests, the one over the widest gap.');
    if (v.left.length) lines.push(`Left hand: 5 (little finger) on ${chord.names[chord.pcs.indexOf(leftPc(item, chord))]}, below the right hand.`);
    lines.push('Curve the fingers, let them rest on the keys, and press every note at the same moment. On a black key, reach in toward the back of the keys.');
    return { id: shapeId(item), kind: 'fingers', eyebrow: 'How to play it', title: inv ? `${chord.symbol}/${chord.names[inv]}` : chord.symbol, lines, cue: { exact: v.keys, left: v.left, fingers: v.fingers, chordRoot: chord.root } };
}

/** Where the chord sits in its key. */
function keyPage(item, chord) {
    const scale = scaleSemitones(scaleById(item.scaleId).intervals), names = spelledKey(item.tonic, item.scaleId);
    const k = item.degree - 1, diff = ((scale[k] - MAJOR[k]) % 12 + 18) % 12 - 6;
    const lines = [
        `${chord.symbol} is built on the ${ORDINAL[k]} note of ${chord.key}, ${names[k]}: from there take every other note of the scale, ${chord.names.join(', ')}.`,
        `So in this key it is ${chord.numeral}: ${/^[♭♯]*[IV]/.test(chord.numeral) ? 'upper case, a major-type chord' : 'lower case, a minor-type chord'}${chord.numeral.includes('°') ? ', ° for diminished' : chord.numeral.includes('ø') ? ', ø for half-diminished' : chord.numeral.includes('+') ? ', + for augmented' : ''}.`,
    ];
    if (diff) lines.push(`The ${diff < 0 ? '♭' : '♯'} says its root is a half step ${diff < 0 ? 'below' : 'above'} where the major scale's ${ORDINAL[k]} note would be.`);
    return { id: item.id, kind: 'key', eyebrow: 'In the key', title: `${chord.numeral} in ${chord.key}`, lines, cue: { dim: [...scale, 12].map((s) => 60 + item.tonic + s), outline: chord.offsets.map((o) => 60 + item.tonic + o), root: [60 + item.tonic + chord.offsets[0]], chordRoot: chord.root } };
}

/** Playing it once, any octave, with the keys shown. */
function playPage(item, chord) {
    const v = lessonVoicing(item, chord), inv = item.inv ?? 0;
    const target = makePrompt(item, 1).target;
    const how = [inv ? `with ${chord.names[inv]} lowest` : item.inv !== undefined ? 'in root position' : 'in any octave or inversion', v.left.length ? `and the left hand's ${chord.names[chord.pcs.indexOf(leftPc(item, chord))]} below` : ''].filter(Boolean).join(' ');
    return { id: item.id, kind: 'play', eyebrow: 'Your turn', title: `Play ${inv ? `${chord.symbol}/${chord.names[inv]}` : chord.symbol}`, lines: [`Play it as lit, ${how}.${item.inv !== undefined || v.left.length ? ' Any octave is fine.' : ''}`], cue: { exact: v.keys, left: v.left, fingers: v.fingers, chordRoot: chord.root }, target };
}

/**
 * The pages of a lesson for some items, skipping what was taught before (`taught`: ids, see the top of the file).
 * Each page has id (what passing it teaches), kind, eyebrow, title, lines, cue (keyboard), and for 'play' a target.
 */
export function lessonPages(items, taught = {}) {
    const done = new Set(Object.keys(taught)), pages = [];
    for (const item of items) {
        const chord = describeChord(item);
        // the radicals first: each interval the chord is built from, once
        for (const n of intervalsOf(chord)) if (!done.has(`interval|${n}`)) { pages.push(...intervalPages(n, item)); done.add(`interval|${n}`); }
        for (const c of conceptsFor(item)) if (!done.has(`concept|${c}`)) { pages.push(conceptPage(c, item)); done.add(`concept|${c}`); }
        if (!done.has(shapeId(item))) { pages.push(meetPage(item, chord), fingersPage(item, chord)); done.add(shapeId(item)); }
        pages.push(keyPage(item, chord), playPage(item, chord));
        done.add(item.id);
    }
    return pages;
}

/** Has this item been introduced: its lesson done, or (progress from before lessons existed) already practised. */
export const introduced = (item, taught, records) => !!(taught[item.id] || records[item.id] || (taught._legacy && records[shapeId(item)]?.seen));

/** The drill's items still waiting for a lesson, in the drill's order. */
export const lessonQueue = (items, taught, records) => items.filter((i) => !introduced(i, taught, records));

/** Lessons come a few at a time. */
export const LESSON_BATCH = 3;

// ---- the scale explorer --------------------------------------------------------------------------------------

/** A scale degree's name against the major scale: 1 2 ♭3 4 5 6 ♭7 for Dorian. */
export function degreeName(k, semis) {
    const diff = ((semis - MAJOR[k]) % 12 + 18) % 12 - 6;
    return (diff < 0 ? '♭'.repeat(-diff) : '♯'.repeat(diff)) + (k + 1);
}

/**
 * Everything the scale explorer shows about a key: notes, steps, degrees against major, the chord on each degree,
 * and the parent scale a mode borrows its notes from.
 */
export function describeScale(tonic, scaleId) {
    const scale = scaleSemitones(scaleById(scaleId).intervals), names = spellScale(tonic, scale);
    const steps = scale.map((s, i) => ((i + 1 < scale.length ? scale[i + 1] : 12) - s));
    const { family, mode } = splitScaleId(scaleId);
    const parentId = `${family}-1`, parentScale = scaleSemitones(scaleById(parentId).intervals);
    const parentTonic = (tonic - parentScale[mode - 1] + 120) % 12;
    const degrees = scale.map((s, k) => {
        const triad = describeChord({ tonic, scaleId, degree: k + 1, size: 3 }), seventh = describeChord({ tonic, scaleId, degree: k + 1, size: 4 });
        return { k, name: names[k], pc: (tonic + s) % 12, semis: s, degree: degreeName(k, s), altered: s !== MAJOR[k], triad, seventh, quality: QUALITY[chordSymbol(triad.offsets)]?.name ?? '' };
    });
    return {
        key: keyName(tonic, scaleId), names, steps, stepNames: steps.map((d) => (d === 1 ? 'H' : d === 2 ? 'W' : d === 3 ? 'W+H' : `${d}`)),
        degrees, altered: degrees.filter((d) => d.altered).map((d) => d.degree),
        parent: mode === 1 ? null : { key: keyName(parentTonic, parentId), mode, tonic: parentTonic },
    };
}
