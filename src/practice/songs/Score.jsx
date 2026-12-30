// The grand staff of a song, drawn with VexFlow (MIT; its Bravura font is bundled, nothing is fetched). The
// layout comes from notation.js; this draws it in systems that wrap to the box's width, and marks each chord's
// drawing with its start time so the cursor (`at`) can colour the chord being asked for. VexFlow is loaded on
// first use, so the rest of the page does not carry it. With `fingers` (songFingering.js), each chord of the hands
// being played carries its finger numbers: above the treble staff's notes, below the bass staff's.

import React, { useEffect, useRef, useState } from 'react';
import { layoutSong, keySpec } from './notation';
import { fingerKey } from './songFingering';

let vexflow = null;
async function loadVexFlow() {
    if (!vexflow) {
        vexflow = await import('vexflow/bravura');
        await document.fonts.load('30px Bravura').catch(() => {});
    }
    return vexflow;
}

const STAFF_GAP = 80, SYSTEM = 200, MIN_BAR = 170, NOTE_W = 29, LEAD = 90;

/**
 * Draws the song; returns a map from a chord's start (quarter notes) to its SVG elements.
 * @param {HTMLElement} box
 */
export async function drawScore(box, song, width, { hands = 'both', muted = true, fingers = null, staves: shown = ['right', 'left'], tab = null } = {}) {
    const VF = await loadVexFlow();
    const { Renderer, Stave, StaveNote, Voice, Formatter, Beam, StaveTie, StaveConnector, Dot, Accidental, Tuplet, FretHandFinger, Modifier, TabStave, TabNote, GhostNote } = VF;
    box.innerHTML = '';
    const bars = layoutSong(song), spec = keySpec(song.keyFifths ?? 0);
    // a bar is as wide as its busiest one needs, so eighths and their tab numbers do not run over the bar line
    const room = width - 20 - LEAD, minBar = Math.max(MIN_BAR, ...bars.map((b) => Math.max(...shown.map((h) => b.staves[h].length)) * NOTE_W));
    const perLine = Math.max(1, Math.floor(room / minBar));
    const lines = Math.ceil(bars.length / perLine);
    // a run that fits on one line spreads out over it, up to half as wide again
    const unit = lines === 1 ? Math.min(room / bars.length, minBar * 1.5) : room / perLine;
    const renderer = new Renderer(box, Renderer.Backends.SVG);
    // one staff (a scale for one hand) or the grand staff
    const staffRoom = shown.length === 2 ? SYSTEM : tab?.alone ? 0 : 120, system = staffRoom + (tab ? 26 + tab.strings * 13 + 30 : 0);
    renderer.resize(width, lines * system + 10);
    const ctx = renderer.getContext();
    const marks = new Map();
    const pending = { right: null, left: null }; // a tie waiting for the next bar
    for (let line = 0; line < lines; line++) {
        const y = 10 + line * system;
        const row = bars.slice(line * perLine, (line + 1) * perLine);
        let x = 10;
        row.forEach((bar, k) => {
            const w = unit + (k === 0 ? LEAD : 0);
            const staves = {};
            shown.forEach((hand, q) => {
                const st = staves[hand] = new Stave(x, y + q * STAFF_GAP, w);
                if (k === 0) {
                    st.addClef(hand === 'right' ? 'treble' : 'bass').addKeySignature(spec);
                    if (line === 0) st.addTimeSignature(`${song.beats}/${song.unit}`);
                }
                if (!tab?.alone) st.setContext(ctx).draw();
                else st.setContext(ctx);
            });
            // the tab staff, its notes starting level with the staff's
            let tabStave = null;
            if (tab) {
                tabStave = new TabStave(x, y + staffRoom - (tab.alone ? 20 : 30), w, { numLines: tab.strings });
                if (k === 0) tabStave.addClef('tab');
                tabStave.setContext(ctx);
                const from = Math.max(staves[shown[0]].getNoteStartX(), tabStave.getNoteStartX());
                staves[shown[0]].setNoteStartX(from); tabStave.setNoteStartX(from);
                tabStave.draw();
                if (!tab.alone) for (const side of k === 0 ? ['singleLeft', 'singleRight'] : ['singleRight']) new StaveConnector(staves[shown[0]], tabStave).setType(side).setContext(ctx).draw();
            }
            if (shown.length === 2) {
                if (k === 0) {
                    new StaveConnector(staves.right, staves.left).setType('brace').setContext(ctx).draw();
                    new StaveConnector(staves.right, staves.left).setType('singleLeft').setContext(ctx).draw();
                }
                new StaveConnector(staves.right, staves.left).setType('singleRight').setContext(ctx).draw();
            }
            const voices = [], extras = [], drawn = {};
            for (const hand of shown) {
                const items = bar.staves[hand];
                const notes = items.map((it) => {
                    const n = new StaveNote({ keys: it.keys, duration: `${it.code}${it.rest ? 'r' : ''}`, clef: hand === 'right' ? 'treble' : 'bass', autoStem: !it.rest });
                    if (it.dots) Dot.buildAndAttach([n], { all: true });
                    const f = fingers && !it.rest && !it.tieIn && (hands === 'both' || hands === hand) ? fingers.get(fingerKey(hand, it.source)) : null;
                    if (f) {
                        const order = it.midis.map((_, q) => q);
                        if (hand === 'left') order.reverse();
                        for (const q of order) {
                            const finger = f[it.midis[q]];
                            if (finger) n.addModifier(new FretHandFinger(String(finger)).setPosition(hand === 'right' ? Modifier.Position.ABOVE : Modifier.Position.BELOW), q);
                        }
                    }
                    return n;
                });
                // triplets in threes
                for (let i = 0; i < items.length; i++) {
                    if (!items[i].triplet) continue;
                    let j = i;
                    while (j < items.length && items[j].triplet && j - i < 3) j++;
                    extras.push(new Tuplet(notes.slice(i, j)));
                    i = j - 1;
                }
                const voice = new Voice({ numBeats: song.beats, beatValue: song.unit }).setStrict(false).addTickables(notes);
                voices.push(voice);
                drawn[hand] = { notes, items, voice };
            }
            Accidental.applyAccidentals(voices, spec);
            const tabNotes = tab ? bar.staves[shown[0]].map((it) => {
                const p = !it.rest && !it.tieIn ? tab.places.get(it.source) : null, duration = it.code;
                const n = p ? new TabNote({ positions: [{ str: tab.strings - p.string, fret: p.fret }], duration }) : new GhostNote({ duration });
                if (it.dots) Dot.buildAndAttach([n], { all: true });
                return n;
            }) : null;
            const tabVoice = tabNotes ? new Voice({ numBeats: song.beats, beatValue: song.unit }).setStrict(false).addTickables(tabNotes) : null;
            const fmt = new Formatter();
            const all = tabVoice ? [...voices, tabVoice] : voices;
            all.forEach((v) => fmt.joinVoices([v]));
            fmt.formatToStave(all, staves[shown[0]]);
            const mark = (note, it, hand) => {
                const el = note.getSVGElement();
                if (!el) return;
                el.setAttribute('data-start', String(it.source));
                el.setAttribute('data-line', `${line * system} ${(line + 1) * system}`); // its line of music, for scrolling it into view
                el.classList.add(`sc-${hand}`);
                if (muted && hands !== 'both' && hands !== hand) el.classList.add('sc-other');
                const list = marks.get(it.source) ?? [];
                list.push(el); marks.set(it.source, list);
            };
            if (tabVoice) {
                tabVoice.draw(ctx, tabStave);
                bar.staves[shown[0]].forEach((it, i) => { if (!it.rest && !it.tieIn) mark(tabNotes[i], it, 'tab'); });
                if (tab.alone) { x += w; return; }
            }
            for (const hand of shown) {
                const { notes, items, voice } = drawn[hand];
                const beams = Beam.generateBeams(notes.filter((n, i) => !items[i].rest && !items[i].triplet));
                voice.draw(ctx, staves[hand]);
                beams.forEach((b) => b.setContext(ctx).draw());
                // ties inside the bar, and from the bar before
                items.forEach((it, i) => {
                    if (it.tieIn) {
                        const from = i > 0 && items[i - 1].tieOut ? { note: notes[i - 1], it: items[i - 1] } : pending[hand];
                        if (from) {
                            const idx = it.midis.map((_, q) => q);
                            new StaveTie({ firstNote: from.note, lastNote: notes[i], firstIndexes: idx, lastIndexes: idx }).setContext(ctx).draw();
                        }
                    }
                    if (!it.rest && !it.tieIn) mark(notes[i], it, hand);
                });
                const last = items[items.length - 1];
                pending[hand] = last && last.tieOut ? { note: notes[notes.length - 1], it: last } : null;
            }
            extras.forEach((t) => t.setContext(ctx).draw());
            x += w;
        });
    }
    return marks;
}

/**
 * @param {object} props
 * @param {object} props.song
 * @param {number|null} props.at - the start of the chord asked for now (quarter notes)
 * @param {Set<number>} [props.missed] - starts of chords missed in this run, drawn red
 * @param {'right'|'left'|'both'} props.hands - the other hand is drawn grey
 * @param {Map<string, Record<number, number>>|null} [props.fingers] - fingerSong's fingering, shown for the hands played
 * @param {Set<number>|null} [props.other] - starts drawn faint: what comes after (the next interval or chord)
 * @param {{ strings: number, places: Map<number, { string: number, fret: number }>, alone?: boolean }|null} [props.tab] - a tab staff
 *   under a single staff (alone: in its place): string (0 the lowest) and fret by start
 * @param {string[]|null} [props.staves] - ['right'] or ['left'] for one staff; the grand staff otherwise
 */
export default function Score({ song, at, missed, hands, fingers = null, staves = null, other = null, tab = null }) {
    const box = useRef(null), marks = useRef(new Map());
    const [width, setWidth] = useState(0);
    const [ready, setReady] = useState(0);
    useEffect(() => {
        const el = box.current;
        const ro = new ResizeObserver(() => setWidth(Math.round(el.clientWidth / 40) * 40));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    useEffect(() => {
        if (!width) return undefined;
        let live = true;
        drawScore(box.current, song, width, { hands, fingers, ...(staves ? { staves } : {}), tab }).then((m) => { if (live) { marks.current = m; setReady((r) => r + 1); } })
            .catch((e) => { if (live && box.current) box.current.textContent = `The score could not be drawn: ${e.message}`; });
        return () => { live = false; };
    }, [song, width, hands, fingers, staves?.join(), tab]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        for (const [start, els] of marks.current) {
            for (const el of els) {
                el.classList.toggle('sc-now', start === at);
                el.classList.toggle('sc-missed', !!missed?.has(start) && start !== at);
                el.classList.toggle('sc-ahead', !!other?.has(start) && start !== at);
            }
        }
        const now = marks.current.get(at)?.[0];
        if (now && box.current) {
            // the whole line of music, staff and tab together, and only when part of it is out of sight
            const [top, bottom] = now.getAttribute('data-line').split(' ').map(Number), { scrollTop, clientHeight } = box.current;
            if (top < scrollTop - 1 || bottom > scrollTop + clientHeight + 20) box.current.scrollTo({ top, behavior: 'smooth' });
        }
    }, [at, missed, other, ready]);
    return <div className="pr-score" ref={box} />;
}
