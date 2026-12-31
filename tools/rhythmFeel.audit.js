// How a preset's rhythms sit, over every browsable music preset: what makes a melody stumble or an accompaniment sound mechanical, as counts.
//   FEEL_OUT=.tmp/feel.json npx vitest run --config tools/vitest.audit.config.js tools/rhythmFeel.audit.js
import fs from 'node:fs';
import Generator from '../src/app/Generator';
import { BROWSABLE_SCENES, sceneSettings, sceneSlug } from '../src/app/scenes';
import { applyBook, inheritBook } from '../src/app/rulebook/session';
import { beatSeconds } from '../src/app/meter';
import { leadFeel, chordFeel, addCounts } from './rhythmFeelMetrics';

const seeds = Number(process.env.FEEL_SEEDS ?? 3), count = Number(process.env.FEEL_BARS ?? 96), only = process.env.FEEL_ONLY?.split(',');

test('rhythm feel', () => {
    const report = {}, pooled = { song: {}, noodle: {} }, ops = {}, meters = {};
    for (const scene of BROWSABLE_SCENES) {
        const slug = sceneSlug(scene.name);
        if (only && !only.includes(slug)) continue;
        const mine = {};
        let plan = 'noodle';
        for (let seed = 1; seed <= seeds; seed++) {
            const g = new Generator({ ...sceneSettings(scene, seed), humanize: { timing: 0, velocity: 0, detune: 0 }, swing: 0, ornaments: 0 });
            if (g.settings.playMusic === false) continue;
            applyBook(g, inheritBook(scene.rulebook));
            plan = ['same', 'change'].includes(g.settings.melodyPlan) ? 'song' : 'noodle';
            const planner = g.planner();
            for (let bar = 0; bar < count; bar++) planner.planBar(bar);
            const bars = [...planner.plan.values()].sort((a, z) => a.bar - z.bar).map((b) => ({ ...b, meter: b.meter ?? planner.meter }));
            bars.forEach((b, i) => {
                const lead = leadFeel(b, beatSeconds(b.meter, b.bpm)), c = b.state.composition, at = b.bar - b.state.phrase.start;
                if (lead) {
                    addCounts(mine, lead);
                    const op = `${c?.development?.operations[at] ?? '-'}+${c?.grammar?.operations[at] ?? '-'}`;
                    if (plan === 'song') { addCounts(ops[op] ??= {}, lead); addCounts(meters[g.settings.meter ?? '4/4'] ??= {}, lead); }
                }
                for (const role of ['pad', 'rhythm']) addCounts(mine, chordFeel(b, bars[i - 1], role, beatSeconds(b.meter, b.bpm)));
            });
        }
        report[slug] = { plan, ...mine };
        addCounts(pooled[plan], mine);
    }
    const share = (c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, k.endsWith('Bars') || k === 'leadNotes' ? v : +(v / (k.startsWith('lead') ? c.leadBars : c.chordBars)).toFixed(3)]));
    const out = { pooled: Object.fromEntries(Object.entries(pooled).map(([k, v]) => [k, share(v)])), meters: Object.fromEntries(Object.entries(meters).map(([k, v]) => [k, share(v)])),
        ops: Object.fromEntries(Object.entries(ops).sort((a, z) => z[1].leadBars - a[1].leadBars).map(([k, v]) => [k, share(v)])), presets: Object.fromEntries(Object.entries(report).map(([k, v]) => [k, { plan: v.plan, ...share({ ...v, plan: undefined }) }])) };
    fs.mkdirSync('.tmp', { recursive: true });
    fs.writeFileSync(process.env.FEEL_OUT ?? '.tmp/rhythm-feel.json', JSON.stringify(out, null, 1));
});
