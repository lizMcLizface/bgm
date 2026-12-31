// Looks for planned notes that are odd in ways rhythmFeel does not cover: clashes, register, voice leading, repetition, layers and seams.
//   (ODD_PART=0/3 plans every third preset, to run the parts side by side)
//   ODD_OUT=.tmp/odd.json ODD_SEEDS=2 ODD_BARS=96 npx vitest run --config tools/vitest.audit.config.js tools/oddities.audit.js
import fs from 'node:fs';
import Generator from '../src/app/Generator';
import { BROWSABLE_SCENES, sceneSettings, sceneSlug } from '../src/app/scenes';
import { applyBook, inheritBook } from '../src/app/rulebook/session';
import { groupStarts, beatSeconds } from '../src/app/meter';

const seeds = Number(process.env.ODD_SEEDS ?? 2), count = Number(process.env.ODD_BARS ?? 96), only = process.env.ODD_ONLY?.split(','), [part, parts] = (process.env.ODD_PART ?? '0/1').split('/').map(Number);
const mod = (n) => ((n % 12) + 12) % 12, mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);

test('oddities', () => {
    const presets = {}, pooled = { song: {}, noodle: {} }, examples = {};
    for (const scene of BROWSABLE_SCENES) {
        const slug = sceneSlug(scene.name);
        if ((only && !only.includes(slug)) || BROWSABLE_SCENES.indexOf(scene) % parts !== part) continue;
        const c = {}; let plan = 'noodle';
        for (let seed = 1; seed <= seeds; seed++) {
            const g = new Generator({ ...sceneSettings(scene, seed), humanize: { timing: 0, velocity: 0, detune: 0 }, swing: 0, ornaments: 0 });
            if (g.settings.playMusic === false) continue;
            applyBook(g, inheritBook(scene.rulebook));
            plan = ['same', 'change'].includes(g.settings.melodyPlan) ? 'song' : 'noodle';
            const planner = g.planner();
            for (let bar = 0; bar < count; bar++) planner.planBar(bar);
            const bars = [...planner.plan.values()].sort((a, z) => a.bar - z.bar);
            const hit = (key, of, bad, bar, note) => {
                const e = c[key] ??= [0, 0]; e[1] += of; e[0] += bad;
                if (bad) { const list = examples[key] ??= []; if (list.filter((x) => x.startsWith(slug)).length < 3) list.push(`${slug} s${seed} b${bar} ${note ?? ''}`); }
            };
            let t = 0;
            const all = { lead: [], counter: [], pad: [], rhythm: [], bass: [], perc: [] };
            for (const b of bars) {
                b.m = b.meter ?? planner.meter; b.sec = beatSeconds(b.m, b.bpm) / b.m.unitsPerBeat; b.t = t;
                for (const e of b.events) (all[e.role] ??= []).push({ ...e, bar: b.bar, b, at: t + e.beat * b.sec, end: t + (e.beat + e.length) * b.sec });
                t += b.m.units * b.sec;
            }
            const total = t;
            for (const r of Object.keys(all)) all[r].sort((a, z) => a.at - z.at || a.midi - z.midi);
            const { lead, counter, bass } = all, chords = [...all.pad, ...all.rhythm].sort((a, z) => a.at - z.at);
            const sounding = (list, x, from = 0) => list.filter((e) => e.at <= x + 1e-4 && e.end > x + 0.02);
            const barAt = (x) => bars.findLast((b) => b.t <= x + 1e-4);
            lead.forEach((n, i) => {
                const p = lead[i - 1], b = n.b, d = n.end - n.at, name = `beat ${n.beat} midi ${n.midi} over ${b.chord.name}`;
                hit('lead outside scale', 1, !b.chord.scalePcs?.includes(mod(n.midi)) && !b.chord.pitchClasses.includes(mod(n.midi)), n.bar, name);
                if (p) {
                    const gap = n.at - p.at, jump = Math.abs(n.midi - p.midi), seam = n.b.state.phrase.start !== p.b.state.phrase.start;
                    if (gap < 1.5) hit(seam ? 'lead leap >9 at phrase seam' : 'lead leap >9 in phrase', 1, jump > 9, n.bar, `${p.midi}->${n.midi}`);
                    hit('lead overlaps itself >0.15s', 1, p.end - n.at > 0.15 && gap > 0.01, n.bar, `${(p.end - n.at).toFixed(2)}s ${p.midi}/${n.midi}`);
                    if (i > 3) hit('lead same note 5 in a row', 1, [1, 2, 3, 4].every((k) => lead[i - k].midi === n.midi) && n.at - lead[i - 4].at < 6, n.bar, `${n.midi}`);
                }
                if (d > 0.6) {
                    const under = sounding(chords, n.at + 0.03), clash = under.find((e) => [1, 13].includes(n.midi - e.midi) || n.midi - e.midi === -1);
                    hit('long lead rubs semitone with chord', 1, !!clash, n.bar, `${name} vs ${clash?.midi}`);
                    const next = bars[bars.indexOf(b) + 1];
                    if (next && n.end > next.t + 0.3 && next.chord.name !== b.chord.name) hit('lead held into new chord clashes', 1, next.chord.pitchClasses.some((pc) => mod(n.midi - pc) === 1) && !next.chord.pitchClasses.includes(mod(n.midi)), n.bar, `${n.midi} into ${next.chord.name}`);
                }
                const top = Math.max(-1, ...sounding(chords, n.at + 0.03).map((e) => e.midi));
                if (top > 0) hit('lead under top of chord', 1, n.midi < top, n.bar, `${n.midi}<${top}`);
                hit('lead shorter than 0.1s', 1, d < 0.1, n.bar, d.toFixed(2));
                const cs = sounding(counter, n.at + 0.03);
                if (cs.length) { hit('counter semitone rub with lead', 1, cs.some((e) => [1, 11, 13].includes(Math.abs(e.midi - n.midi)) && Math.min(e.end, n.end) - n.at > 0.3), n.bar, `${n.midi}/${cs.map((e) => e.midi)}`); hit('counter above lead', 1, cs.some((e) => e.midi > n.midi), n.bar, `${n.midi}/${cs.map((e) => e.midi)}`); hit('counter same note as lead', 1, cs.some((e) => e.midi === n.midi), n.bar); }
            });
            counter.forEach((n) => { if (n.end - n.at > 0.6) { const clash = sounding(chords, n.at + 0.03).find((e) => Math.abs(n.midi - e.midi) === 1 || n.midi - e.midi === 13); hit('long counter rubs semitone with chord', 1, !!clash, n.bar, `${n.midi} vs ${clash?.midi} over ${n.b.chord.name}`); } });
            bass.forEach((n, i) => {
                const p = bass[i - 1];
                if (p) hit('bass leap >12', 1, Math.abs(n.midi - p.midi) > 12, n.bar, `${p.midi}->${n.midi}`);
                hit('bass outside scale', 1, !n.b.chord.scalePcs?.includes(mod(n.midi)) && !n.b.chord.pitchClasses.includes(mod(n.midi)), n.bar, `${n.midi} over ${n.b.chord.name}`);
                if (Math.abs(n.beat) < 0.02) hit('bass downbeat not chord tone', 1, !n.b.chord.pitchClasses.includes(mod(n.midi)), n.bar, `${n.midi} over ${n.b.chord.name}`);
                const low = Math.min(999, ...sounding(chords, n.at + 0.03).map((e) => e.midi)); if (low < 999) hit('bass above lowest chord note', 1, n.midi > low, n.bar, `${n.midi}>${low}`);
                hit('bass below E1', 1, n.midi < 28, n.bar, `${n.midi}`);
            });
            for (const role of ['pad', 'rhythm']) {
                let prev = null;
                const starts = [...new Set(all[role].map((e) => Math.round(e.at * 1000) / 1000))];
                for (const e of all[role]) hit(`${role} outside chord and scale`, 1, !e.b.chord.pitchClasses.includes(mod(e.midi)) && !e.b.chord.scalePcs?.includes(mod(e.midi)), e.bar, `${e.midi} over ${e.b.chord.name}`);
                for (const s of starts) {
                    const v = all[role].filter((e) => Math.abs(e.at - s) < 0.002).map((e) => e.midi), b = all[role].find((e) => Math.abs(e.at - s) < 0.002).b;
                    hit(`${role} same key twice at once`, 1, new Set(v).size < v.length, b.bar, v.join());
                    if (v.length >= 3) { v.sort((x, y) => x - y);
                        hit(`${role} low mud`, 1, v[1] - v[0] <= 4 && v[0] < 48, b.bar, v.join());
                        if (prev && prev.join() !== v.join()) { hit(`${role} chord jumps >6`, 1, Math.abs(mean(v) - mean(prev)) > 6, b.bar, `${prev.join()} -> ${v.join()}`); hit(`${role} top jumps >9`, 1, Math.abs(v.at(-1) - prev.at(-1)) > 9, b.bar, `${prev.join()} -> ${v.join()}`); }
                        prev = v; }
                }
            }
            // layers and seams
            const roles = ['lead', 'counter', 'pad', 'rhythm', 'bass', 'perc'];
            bars.forEach((b, i) => {
                const on = (x, r) => x?.events.some((e) => e.role === r);
                for (const r of roles) {
                    if (i && i < bars.length - 1) hit(`${r} in for one bar only`, on(b, r) ? 1 : 0, on(b, r) && !on(bars[i - 1], r) && !on(bars[i + 1], r) && !sounding(all[r], b.t - 0.05).length ? 1 : 0, b.bar, b.state.phrase.section?.type);
                    if (r !== 'lead' && r !== 'counter' && i && i < bars.length - 1) hit(`${r} drops out for one bar`, on(b, r) ? 0 : 1, !on(b, r) && on(bars[i - 1], r) && on(bars[i + 1], r) && !sounding(all[r], b.t + b.m.units * b.sec / 2).length ? 1 : 0, b.bar, `${b.state.phrase.section?.type} ${b.boundaries?.section?.closing ? 'section end' : b.boundaries?.phrase?.closing ? 'phrase end' : 'mid'}`);
                    const vel = (x) => { const v = x.events.filter((e) => e.role === r).map((e) => e.velocity); return v.length ? mean(v) : null; }, a = i && vel(bars[i - 1]), z = vel(b);
                    if (a && z) hit(`${r} level jumps x1.8`, 1, Math.max(a / z, z / a) > 1.8, b.bar, `${a.toFixed(2)}->${z.toFixed(2)}`);
                }
                if (i) hit('tempo jump >3%', 1, Math.abs(b.bpm / bars[i - 1].bpm - 1) > 0.03, b.bar, `${bars[i - 1].bpm}->${b.bpm}`);
                if (i > 1) { const sig = (x, r) => x.events.filter((e) => e.role === r).map((e) => `${e.beat.toFixed(2)}:${e.midi}`).join(); for (const r of ['lead', 'rhythm', 'pad', 'bass']) if (i >= 4 && on(b, r)) hit(`${r} bar same 5 times running`, 1, [1, 2, 3, 4].every((k) => sig(bars[i - k], r) === sig(b, r)), b.bar); }
            });
            if (plan === 'song' && g.settings.leadActivity > .2) {
                hit('first tune after 60s', 1, !lead.length || lead[0].at > 60, lead[0]?.bar ?? count, `${lead[0]?.at.toFixed(0)}s`);
                const parts = new Map(); for (const b of bars) { const s = b.state.phrase.section; if (s?.type === 'full' && s.start + s.bars <= count) parts.set(s.start, (parts.get(s.start) ?? 0) + b.events.filter((e) => e.role === 'lead').length); }
                for (const [start, notes] of parts) hit('full section without the tune', 1, !notes, start);
            }
            const pitched = [...lead, ...counter, ...chords, ...bass].sort((a, z) => a.at - z.at); let end = 0, quiet = 0;
            for (const e of pitched) { if (e.at - end > 2.5) { quiet += e.at - end; hit('pitched silence >2.5s', 0, 1, e.bar, `${(e.at - end).toFixed(1)}s`); } end = Math.max(end, e.end); }
            hit('pitched silence >2.5s', bars.length, 0);
            let lastLead = 0; for (const e of lead) { if (e.at - lastLead > 45) hit('lead gone >45s', 0, 1, e.bar, `${(e.at - lastLead).toFixed(0)}s`); lastLead = Math.max(lastLead, e.end); } hit('lead gone >45s', 1, 0);
        }
        presets[slug] = { plan, ...c };
        for (const [k, [bad, of]] of Object.entries(c)) { const p = pooled[plan][k] ??= [0, 0, 0]; p[0] += +bad; p[1] += of; if (+bad) p[2]++; }
    }
    fs.writeFileSync(process.env.ODD_OUT ?? '.tmp/odd.json', JSON.stringify({ pooled, presets, examples }));
});
