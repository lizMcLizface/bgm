// Reading MusicXML (score-partwise; .musicxml / .xml, or compressed .mxl) into a song (model.js). The piano part
// is the one with two staves (staff 1 right hand, staff 2 left), else two parts (the higher one right), else
// one staff split between the hands by register. Ties are joined, grace and cue notes left out, repeats played
// once as written. Tempo from the first <sound tempo>, else the first metronome mark.

import { unzipSync, strFromU8 } from 'fflate';
import { snap, splitHands } from './midiFile';

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const kids = (el, name) => [...(el?.children ?? [])].filter((c) => c.localName === name);
const kid = (el, name) => kids(el, name)[0] ?? null;
const num = (el, name, fallback = 0) => { const k = kid(el, name); const v = k ? parseFloat(k.textContent) : NaN; return Number.isFinite(v) ? v : fallback; };
const BEAT_UNIT = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 };

/** The MusicXML text inside an .mxl file (a zip). */
export function unzipMxl(bytes) {
    const files = unzipSync(new Uint8Array(bytes));
    const container = files['META-INF/container.xml'];
    let path = container ? strFromU8(container).match(/full-path="([^"]+)"/)?.[1] : null;
    if (!path || !files[path]) path = Object.keys(files).find((f) => !f.startsWith('META-INF') && /\.(xml|musicxml)$/i.test(f));
    if (!path) throw new Error('No score inside the .mxl file');
    return strFromU8(files[path]);
}

/** Notes of one part: [{ midi, start, dur, staff }] in quarter notes, plus what the part says about the piece. */
function readPart(part) {
    const notes = [], ties = new Map();
    let divisions = 1, at = 0, fifths = null, beats = null, unit = null, staves = 1, tempo = null, pickup = 0;
    const measures = kids(part, 'measure');
    measures.forEach((m, mi) => {
        let pos = 0, longest = 0, lastStart = 0;
        for (const el of m.children) {
            const name = el.localName;
            if (name === 'attributes') {
                divisions = num(el, 'divisions', divisions);
                const key = kid(el, 'key'), time = kid(el, 'time');
                if (key && fifths == null) fifths = num(key, 'fifths', 0);
                if (time && beats == null) { beats = num(time, 'beats', 4); unit = num(time, 'beat-type', 4); }
                staves = num(el, 'staves', staves);
            } else if (name === 'backup') pos -= num(el, 'duration') / divisions;
            else if (name === 'forward') { pos += num(el, 'duration') / divisions; longest = Math.max(longest, pos); }
            else if (name === 'direction' || name === 'sound') {
                const sound = name === 'sound' ? el : el.querySelector('sound');
                if (tempo == null && sound?.getAttribute('tempo')) tempo = parseFloat(sound.getAttribute('tempo'));
                const metro = el.querySelector?.('metronome');
                if (tempo == null && metro) {
                    const per = num(metro, 'per-minute', NaN), u = BEAT_UNIT[kid(metro, 'beat-unit')?.textContent.trim()] ?? 1;
                    if (Number.isFinite(per)) tempo = per * u * (kid(metro, 'beat-unit-dot') ? 1.5 : 1);
                }
            } else if (name === 'note') {
                if (kid(el, 'grace') || kid(el, 'cue')) continue;
                const dur = num(el, 'duration') / divisions;
                const chord = !!kid(el, 'chord');
                const start = chord ? lastStart : pos;
                if (!chord) { lastStart = pos; pos += dur; longest = Math.max(longest, pos); }
                const pitch = kid(el, 'pitch');
                if (!pitch || kid(el, 'rest')) continue;
                const midi = 12 * (num(pitch, 'octave') + 1) + STEP[kid(pitch, 'step').textContent.trim()] + Math.round(num(pitch, 'alter', 0));
                const staff = num(el, 'staff', 1);
                const tieTypes = kids(el, 'tie').map((t) => t.getAttribute('type'));
                const key = `${staff}:${midi}`;
                const open = ties.get(key);
                if (tieTypes.includes('stop') && open && Math.abs(open.start + open.dur - (at + start)) < 1e-3) {
                    open.dur += dur;
                    if (!tieTypes.includes('start')) ties.delete(key);
                    continue;
                }
                const note = { midi, start: at + start, dur, staff };
                notes.push(note);
                if (tieTypes.includes('start')) ties.set(key, note); else ties.delete(key);
            }
        }
        const full = beats ? (beats * 4) / unit : longest;
        // a short first bar is an upbeat; any other bar moves on by what it holds (a full bar if empty)
        const len = longest > 1e-6 ? longest : full;
        if (mi === 0 && (m.getAttribute('implicit') === 'yes' || len < full - 1e-6)) pickup = len;
        at += len;
    });
    return { notes, fifths, beats, unit, staves, tempo, pickup };
}

/**
 * A song from MusicXML text.
 * @param {string} xml
 * @param {string} [fileName]
 */
export function songFromMusicXml(xml, fileName = 'Imported score') {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('The file is not valid XML');
    const root = doc.documentElement;
    if (root.localName === 'score-timewise') throw new Error('Timewise MusicXML is not supported; export it as partwise');
    if (root.localName !== 'score-partwise') throw new Error('Not a MusicXML score');
    const parts = kids(root, 'part').map((p) => ({ id: p.getAttribute('id'), ...readPart(p) })).filter((p) => p.notes.length);
    if (!parts.length) throw new Error('The score has no notes');
    const info = parts[0];
    let notes;
    const piano = parts.find((p) => p.staves >= 2 && new Set(p.notes.map((n) => n.staff)).size >= 2);
    if (piano) notes = piano.notes.map((n) => ({ ...n, hand: n.staff === 1 ? 'right' : 'left' }));
    else if (parts.length === 2) {
        const mean = (p) => p.notes.reduce((s, n) => s + n.midi, 0) / p.notes.length;
        const [hi, lo] = mean(parts[0]) >= mean(parts[1]) ? parts : [parts[1], parts[0]];
        notes = [...hi.notes.map((n) => ({ ...n, hand: 'right' })), ...lo.notes.map((n) => ({ ...n, hand: 'left' }))];
    } else notes = splitHands(parts[0].notes);
    const text = (sel) => doc.querySelector(sel)?.textContent.trim() || '';
    const title = text('work > work-title') || text('movement-title') || fileName.replace(/\.(musicxml|mxl|xml)$/i, '');
    return {
        id: `xml:${fileName}`, title, composer: text('identification > creator[type="composer"]'), source: `imported: ${fileName}`, license: 'your file',
        bpm: Math.round(info.tempo ?? parts.find((p) => p.tempo)?.tempo ?? 100), beats: info.beats ?? 4, unit: info.unit ?? 4, keyFifths: info.fifths ?? 0,
        pickup: info.pickup,
        notes: notes.map(({ midi, start, dur, hand }) => ({ midi, start: snap(start), dur: Math.max(0.25, snap(dur)), hand })).sort((a, b) => a.start - b.start || a.midi - b.midi),
    };
}

/** A song from a dropped or chosen file: MIDI, MusicXML or .mxl, by its name and first bytes. */
export async function songFromFile(file, { fromMidi }) {
    const bytes = await file.arrayBuffer(), head = new Uint8Array(bytes.slice(0, 4));
    if (head[0] === 0x4d && head[1] === 0x54 && head[2] === 0x68 && head[3] === 0x64) return fromMidi(bytes, file.name); // MThd
    if (head[0] === 0x50 && head[1] === 0x4b) return songFromMusicXml(unzipMxl(bytes), file.name); // PK: zip
    return songFromMusicXml(new TextDecoder().decode(bytes), file.name);
}
