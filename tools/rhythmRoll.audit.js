// Prints a preset's planned attacks bar by bar on a 16th grid, with the phrase decisions behind them, to read a rhythm without hearing it.
//   ROLL_ONLY=mildly-alarmed ROLL_SEED=1 ROLL_BARS=48 npx vitest run --config tools/vitest.audit.config.js tools/rhythmRoll.audit.js
// One character a 16th (an eighth in compound metres): digits are the notes struck together, '-' a note still held, '.' silence, '|' a beat group.
import fs from 'node:fs';
import Generator from '../src/app/Generator';
import { BROWSABLE_SCENES, sceneSettings, sceneSlug } from '../src/app/scenes';
import { applyBook, inheritBook } from '../src/app/rulebook/session';
import { groupStarts } from '../src/app/meter';

const only = (process.env.ROLL_ONLY ?? 'mildly-alarmed').split(','), seed = Number(process.env.ROLL_SEED ?? 1), count = Number(process.env.ROLL_BARS ?? 48);
const roles = (process.env.ROLL_ROLES ?? 'lead,counter,rhythm,pad,bass').split(',');

function row(events, meter) {
    const res = meter.unitsPerBeat === 1 ? 4 : 2, starts = groupStarts(meter);
    let out = '';
    for (let i = 0; i < meter.units * res; i++) {
        const at = i / res, struck = events.filter((e) => Math.abs(Math.round(e.beat * res) - i) < 1e-6).length;
        if (starts.includes(at)) out += '|';
        out += struck ? String(Math.min(9, struck)) : events.some((e) => e.beat < at && e.beat + e.length > at + 0.02) ? '-' : '.';
    }
    return out;
}

test('rhythm roll', () => {
    const lines = [];
    for (const scene of BROWSABLE_SCENES.filter((s) => only.includes(sceneSlug(s.name)))) {
        const g = new Generator({ ...sceneSettings(scene, seed), humanize: { timing: 0, velocity: 0, detune: 0 }, swing: 0, ornaments: 0 });
        applyBook(g, inheritBook(scene.rulebook));
        const planner = g.planner();
        for (let bar = 0; bar < count; bar++) planner.planBar(bar);
        lines.push(`== ${scene.name} · seed ${seed} · ${g.settings.bpm} bpm`);
        for (const b of [...planner.plan.values()].sort((a, z) => a.bar - z.bar)) {
            const p = b.state.phrase, c = b.state.composition, at = b.bar - p.start, meter = b.meter ?? planner.meter;
            lines.push([String(b.bar).padStart(3), (b.chord.name ?? '').padEnd(8), (p.section?.type ?? '-').slice(0, 5).padEnd(5), `${c?.phrase.role ?? ''}`.slice(0, 6).padEnd(6),
                ...roles.map((role) => { const events = b.events.filter((e) => e.role === role); return `${role[0]}${events.length ? row(events, meter) : ' '.repeat(meter.units * (meter.unitsPerBeat === 1 ? 4 : 2) + groupStarts(meter).length)}`; }),
                at === 0 ? `${p.layers ?? ''} pad:${p.padStyle ?? '-'}/${p.padPattern ?? ''}/${p.padStep} rh:${p.rhythmStyle ?? '-'}/${p.rhythmPattern ?? ''}/${p.rhythmStep ?? ''} bass:${p.bassStyle}` : '',
                `${c?.development?.operations[at] ?? ''}+${c?.grammar?.operations[at] ?? ''}`].join(' '));
        }
    }
    fs.mkdirSync('.tmp', { recursive: true });
    fs.writeFileSync(process.env.ROLL_OUT ?? '.tmp/rhythm-roll.txt', lines.join('\n'));
});
