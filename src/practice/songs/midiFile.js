// Reading a standard MIDI file (.mid, format 0 or 1) into a song (model.js). Timing is snapped to the nearest
// 16th or eighth triplet so the notes can be engraved; tempo, time and key signature come from the first such
// events; hands come from the tracks or channels, or are split (splitHands) when one track holds both.

const text = (bytes) => new TextDecoder('latin1').decode(bytes);

/** The raw events of every track: { track, tick, type: 'on'|'off'|'tempo'|'time'|'key'|'name', ... } */
export function readMidi(buffer) {
    const data = new Uint8Array(buffer), view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (text(data.subarray(0, 4)) !== 'MThd') throw new Error('Not a MIDI file (no MThd header)');
    const headerLen = view.getUint32(4), tracks = view.getUint16(10), division = view.getUint16(12);
    if (division & 0x8000) throw new Error('SMPTE-timed MIDI files are not supported');
    const events = [];
    let pos = 8 + headerLen;
    for (let tr = 0; tr < tracks && pos + 8 <= data.length; tr++) {
        if (text(data.subarray(pos, pos + 4)) !== 'MTrk') throw new Error(`Track ${tr + 1} has no MTrk header`);
        const end = pos + 8 + view.getUint32(pos + 4);
        let p = pos + 8, tick = 0, status = 0;
        const varLen = () => { let v = 0, b; do { b = data[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80 && p < end); return v; };
        while (p < end) {
            tick += varLen();
            let b = data[p];
            if (b & 0x80) { status = b; p++; } // otherwise running status: b is the first data byte
            if (status === 0xff) {
                const type = data[p++], len = varLen(), body = data.subarray(p, p + len);
                p += len;
                if (type === 0x51 && len === 3) events.push({ track: tr, tick, type: 'tempo', usPerQuarter: (body[0] << 16) | (body[1] << 8) | body[2] });
                else if (type === 0x58 && len >= 2) events.push({ track: tr, tick, type: 'time', beats: body[0], unit: 2 ** body[1] });
                else if (type === 0x59 && len >= 2) events.push({ track: tr, tick, type: 'key', fifths: (body[0] << 24) >> 24, minor: !!body[1] });
                else if (type === 0x03) events.push({ track: tr, tick, type: 'name', name: text(body).trim() });
                else if (type === 0x2f) break;
                continue;
            }
            if (status === 0xf0 || status === 0xf7) { p += varLen(); continue; }
            const kind = status & 0xf0, channel = status & 0x0f;
            const d1 = data[p++], d2 = kind === 0xc0 || kind === 0xd0 ? 0 : data[p++];
            if (kind === 0x90 && d2 > 0) events.push({ track: tr, tick, type: 'on', channel, midi: d1, vel: d2 / 127 });
            else if (kind === 0x80 || (kind === 0x90 && d2 === 0)) events.push({ track: tr, tick, type: 'off', channel, midi: d1 });
        }
        pos = end;
    }
    return { division, events };
}

/** Snap a time in quarter notes to the nearest 16th or eighth-note triplet. */
export function snap(t) {
    const a = Math.round(t * 4) / 4, b = Math.round(t * 3) / 3;
    return Math.round((Math.abs(a - t) <= Math.abs(b - t) + 1e-3 ? a : b) * 1e6) / 1e6;
}

/**
 * Split one stream of notes between the hands: each note goes to the hand whose recent notes are nearer, and a
 * hand never stretches more than about a tenth across notes that start together.
 */
export function splitHands(notes) {
    let right = 67, left = 48;
    const out = [];
    const groups = [];
    for (const n of [...notes].sort((a, b) => a.start - b.start || b.midi - a.midi)) {
        const g = groups[groups.length - 1];
        if (g && Math.abs(g[0].start - n.start) < 1e-6) g.push(n); else groups.push([n]);
    }
    for (const g of groups) {
        // high to low: the top notes go right until the right hand's reach from its top note is used up
        const top = g[0].midi, bottom = g[g.length - 1].midi;
        for (const n of g) {
            let hand;
            if (g.length > 1 && top - bottom > 16) hand = top - n.midi <= 14 ? 'right' : 'left';
            else hand = Math.abs(n.midi - right) <= Math.abs(n.midi - left) ? 'right' : 'left';
            out.push({ ...n, hand });
        }
        const r = out.slice(-g.length).filter((n) => n.hand === 'right'), l = out.slice(-g.length).filter((n) => n.hand === 'left');
        if (r.length) right = (right + Math.max(...r.map((n) => n.midi))) / 2;
        if (l.length) left = (left + Math.min(...l.map((n) => n.midi))) / 2;
        if (right - left < 7) { right += 3; left -= 3; }
    }
    return out;
}

/**
 * A song from a MIDI file's bytes.
 * @param {ArrayBuffer} buffer
 * @param {string} [fileName]
 */
export function songFromMidi(buffer, fileName = 'Imported MIDI') {
    const { division, events } = readMidi(buffer);
    const first = (type) => events.filter((e) => e.type === type).sort((a, b) => a.tick - b.tick)[0];
    const tempo = first('tempo'), time = first('time'), key = first('key');
    const open = new Map(), raw = [];
    for (const e of [...events].sort((a, b) => a.tick - b.tick || (a.type === 'off' ? -1 : 1))) {
        const id = `${e.track}:${e.channel}:${e.midi}`;
        if (e.type === 'on') { if (!open.has(id)) open.set(id, e); }
        else if (e.type === 'off' && open.has(id)) {
            const on = open.get(id);
            open.delete(id);
            raw.push({ midi: on.midi, startTick: on.tick, endTick: e.tick, track: on.track, channel: on.channel, vel: on.vel });
        }
    }
    if (!raw.length) throw new Error('The file has no notes');
    let notes = raw.map((n) => {
        const start = snap(n.startTick / division);
        return { midi: n.midi, start, dur: Math.max(0.25, snap(n.endTick / division) - start), vel: n.vel, track: n.track, channel: n.channel };
    });
    // hands: with notes on two or more tracks (or channels), the tracks are parted where their average pitches
    // are furthest apart, the higher ones right (LilyPond, as on Mutopia, writes a track per staff or voice);
    // with one, the notes are split by register
    const by = (k) => [...new Set(notes.map((n) => n[k]))];
    const pick = by('track').length >= 2 ? 'track' : by('channel').length >= 2 ? 'channel' : null;
    if (pick) {
        const mean = (v) => { const xs = notes.filter((n) => n[pick] === v).map((n) => n.midi); return xs.reduce((s, x) => s + x, 0) / xs.length; };
        const ranked = by(pick).map((v) => ({ v, m: mean(v) })).sort((a, b) => b.m - a.m);
        let cut = 1, gap = -1;
        for (let i = 1; i < ranked.length; i++) if (ranked[i - 1].m - ranked[i].m > gap) { gap = ranked[i - 1].m - ranked[i].m; cut = i; }
        const right = new Set(ranked.slice(0, cut).map((r) => r.v));
        notes = notes.map((n) => ({ ...n, hand: right.has(n[pick]) ? 'right' : 'left' }));
    } else notes = splitHands(notes);
    // the song starts at its first note's bar
    const beats = time?.beats ?? 4, unit = time?.unit ?? 4, barLen = (beats * 4) / unit;
    const shift = Math.floor(Math.min(...notes.map((n) => n.start)) / barLen) * barLen;
    notes = notes.map(({ midi, start, dur, vel, hand }) => ({ midi, start: snap(start - shift), dur, vel, hand })).sort((a, b) => a.start - b.start || a.midi - b.midi);
    const name = events.find((e) => e.type === 'name' && e.track === 0 && e.name)?.name;
    return {
        id: `midi:${fileName}`, title: name || fileName.replace(/\.midi?$/i, ''), composer: '', source: `imported: ${fileName}`, license: 'your file',
        bpm: tempo ? Math.round(60e6 / tempo.usPerQuarter) : 120, beats, unit, keyFifths: key?.fifths ?? 0, pickup: 0, notes,
    };
}
