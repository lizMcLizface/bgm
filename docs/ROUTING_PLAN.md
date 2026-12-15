# Routing graph plan

Plan, 2026-11-20. Replaces the routing parts of the scrapped Rust engine
(see ROADMAP "Parked"). The engine stays native Web Audio: Web Audio is
already the graph. This work adds a data model for connections and a builder
that wires it. It extends Stage D/E of [EFFECTS_DESK_PLAN.md](EFFECTS_DESK_PLAN.md).

Rules for the whole plan (lessons from the engine attempt):
- Small stages, each ending with the full suite (`npx vitest run`) and
  `npm run build:public` passing, and the bench still sounding as before.
- No Rust/Wasm changes, no new kernels, no worker schedulers.
- Existing setups must keep their sound: serial and parallel rigs become
  presets of the graph, not separate code paths kept forever.
- No new documentation sprawl: record status in this file only (one short
  "Status" line per stage). No evidence/report files in Git.
- Do not commit, push or deploy; the user tries the result first.

## Starting point (restored code, 58ff48df)

- `src/synths/effects/graph.js` `createRack`: every stage has Web Audio
  `input`/`output`; `wire()` links a linear chain; rewire mutes `processed`
  for ~25 ms, relinks, unmutes; asynchronous allocation with disposal checks.
- `src/synths/effects/workbenchRack.js` `createParallelRack`: hard-coded
  topology (input → Dry / Drive rack / Wet rack → mixer strips → master
  insert rack → level → limiter). `createWorkbenchRack` crossfades between
  complete graphs when switching serial/parallel.
- `parallelModel.js`: `buses{drive,wet,master}` each with a unique `order`
  list; per-bus flat rack params; three racks give duplicate kinds.
- `instances.js`: instance id === kind; one instance per kind per rack.
  Drive pedals already own their params and are keyed by instance id; other
  stages are keyed by kind (`split[kind]`, `extra[kind]`) or pooled
  (contiguous insert effects share one masked inserts kernel).
- `deskState.js`: effects setup file format, versions 1-4.
- `src/synths/all/mixerAudio.js` `createMixerAudio`: channel strips with their
  own `input`/`output`, master section, limiter.

## Stage 1: graph model (pure data, no audio)

New `src/synths/effects/patchGraph.js` + tests.
- `{version:1, nodes:[{id,kind,params,enabled}], edges:[{from:{node,port},to:{node,port}}]}`.
- Node kinds: every effect kind in `INSTANCE_KINDS`, plus endpoints
  `source` (synth out), `mixer.strip` (one per strip id), `master.insert`
  boundary, `output`. Each kind declares its ports (`audio.in`, `audio.out`;
  all stereo). Reserve `event`/`control` port types in the schema but do not
  expose them yet.
- Node ids are stable strings independent of order/labels (e.g. `wet.delay`,
  `delay-2`). Params are per node, using each kind's existing parameter
  schema (the rack's `effects.*` / `inserts.*` / extras keys for that kind,
  drive pedal params as today).
- `validateGraph`: unknown kinds/ports, direction and type mismatch, missing
  endpoints, duplicate edges, cycles (reject all cycles for now). Returns a
  list of readable errors.
- Converters: `graphFromSerial(rack, instances)` and
  `graphFromParallel(parallel)` producing graphs that describe exactly what
  `createRack` / `createParallelRack` build today. Round-trip tests on the
  presets in `parallelPreset()` and the default serial rack.
Status: done 2026-11-20. `patchGraph.js` (+ 9 tests): node kinds/ports, `validateGraph`, `graphFromSerial`/`graphFromParallel` (tested on the parallel preset and the desk's serial rack), `branchChain`. Beyond the plan: kinds `space` (the legacy delay+reverb kernel, so legacy serial racks keep their sound) and `gain` (a rack's input/output trim and dry path); the master insert is one node whose out is the mixer send and whose in is the return. Full suite 367 files / 2654 tests pass.

## Stage 2: one processor per node

Make each graph node build its own stage with its own params, so two delays
(or two choruses) can exist in one graph.
- A stage factory `createNodeStage(context, node)` → `{input, output, patch(params), clear, dispose, meters?}`
  reusing the existing constructors: `createInstrumentInserts` masked to one
  effect, `createEffectsBus` split to delay or reverb (`spaceStagePacket`),
  `createExtraStage`, `createDriveStage`, the compressor block from
  `createRack`.
- Per-node packets: map a node's params to the same packet the rack builds
  today (`rackPackets`), so a single effect sounds identical to the same
  effect in the serial rack. Test: render the same input through the old
  rack and through a one-node graph and compare (existing test helpers in
  `graph.test.js` / `workbenchRack.test.js`).
- Note: no shared inserts kernel across neighbours any more; measure the
  extra cost against today's parallel rig (instances created, not a phone
  benchmark) and record it in Status.
Status: done 2026-11-20. `nodeStage.js` `createNodeStage(context,node)` + `nodePackets(node)` (15 tests): each kind's stage gets the same packet createRack gives it (checked per kind with the constructors mocked; delay/reverb compare their own keys, since the other effect is silent), `runPacket` is now exported from graph.js. Processor count (inserts kernels / space buses / extras / drives): parallel preset 1/3/2/1 in both the old rig and the graph (no extra); the desk's serial rack goes from 1 shared inserts kernel to 5 (+4, one per insert effect in the default chain). Not listened to; only packet-level equality is tested.

## Stage 3: edge builder

New `createGraphRack(context, graph, {endpoints, onError})` in
`src/synths/effects/graphRack.js`.
- Allocate stages for nodes (asynchronous, dispose on late arrival like
  `ensure()`), then connect every edge `output → input`. Fan-out and summing
  are native Web Audio; mixer strips are sum points.
- Endpoints are supplied by the host: `source` input node, mixer strip
  inputs/outputs from `createMixerAudio`, master insert in/out, final output.
- Changes: parameter-only edits patch nodes in place. Topology edits diff
  the edge set; prepare new stages first, then fade the affected output
  (or the whole graph output in the first version, as `rewire()` does),
  relink, fade back. Removed nodes are disposed after the fade; their tails
  are cut (document it).
- Swap the bench to it: `createWorkbenchRack` builds serial and parallel
  setups through `graphFromSerial` / `graphFromParallel` + `createGraphRack`.
  The old `createParallelRack` stays until Stage 3 is verified, then is
  removed. Acceptance: existing serial/parallel tests and native renders
  (dry preservation, parallel summing, muted inputs silent, master fader
  silences tails, limiter ceiling) pass unchanged through the new builder.
Status: done 2026-11-20. `graphRack.js` `createGraphRack` (8 tests: edge wiring, in-place param edits, fade/relink/dispose, late arrival, newest-edit-wins, invalid edits refused whole); `createWorkbenchRack` now builds `createSerialBench`/`createParallelBench` (graph + mixer/limiter endpoints) and `createParallelRack` is gone (its test was rewritten onto the new builder, assertions kept; node counts replace the three-rack counts). The offline native audit (tools/parallelWorkbenchAudit.js, now on `createParallelBench`) passes at 44.1/48/96 kHz in the browser pane: dry error ~1e-18, branch sum error 7e-9, muted strips 0, master fader tail 0, limiter ceiling hit. Limits: a topology edit fades the whole graph (~30 ms) and cuts removed nodes' tails; the serial rack's insert effects are one kernel each (+4 vs the old shared kernel). Full suite 369 files / 2680 tests and `npm run build:public` pass.

## Stage 4: persistence and route list

- Setup file version 5 stores `graph` (plus the existing mixer, views,
  monitors). Versions 1-4 load through the converters and keep their sound.
- A Routes panel on the bench (a desk Surface like the mixer): readable list
  of connections ("Wet · Delay → Mixer · Wet"), add/remove a connection from
  menus of valid ports, add an effect node from a palette (creates a node
  and a box), delete a node. Every edit goes through `validateGraph`; invalid
  edits are refused with the error text, never applied partially.
- Rack and parallel bench views keep working: they edit the graph (one
  routing authority). The rack's reorder/add/remove on a bus becomes edge
  edits on that branch.
- Browser check on the dev server: the default parallel rig sounds and
  meters as before; adding a second delay on Drive works; reload restores it.
Status: done 2026-11-20. Setup file version 5 stores `graph` (versions 1-4 load through the converters); `syncGraph` keeps it in step with the rack/parallel views (they own parameters and the order of a branch that is still a straight chain; a hand-wired branch keeps its wiring, a unit added there arrives unconnected); `RoutesPanel.jsx` lists connections, adds/removes them from valid-only menus, adds effects (a settings card inside the panel, not a floating desk box) and deletes them; every edit is validated whole or refused with the text. Checked on the built page in the browser pane: the default parallel rig plays and meters through the graph, a second delay added on Drive and wired in plays without console errors, reload restores it (not listened to by ear). Limits: deleting a view's unit in Routes goes through that view; the rack trims (`main.trim`/`processed`) cannot be deleted; setting a bus master to or from neutral is a topology edit. Full suite 370 files / 2698 tests and `npm run build:public` pass. Revised after the user tried it: added effects are pedals on the bench (`GraphPedals.jsx`, same EffectBox/DrivePedal faces, editing the node), Add splices into a chosen connection and starts blend effects audible, the panel explains how routing works and marks silent effects; fixed a pre-existing rack crash when selecting a bus Split/Mixer tile and the key-spread warnings in ParallelBench. Then: right-click on empty desk adds an effect there (unconnected), and every box header's "from → to" label is clickable to set that side's connections (`RouteMenus.jsx`); an unconnected side reads "Nothing" in the warning colour.

## Later stages (not for the first pass; review with the user first)

5. Connection strips on boxes: jacks showing connected count/activity,
   read-only first, then clickable menus (EFFECTS_DESK_PLAN Stage D).
6. Drawn cables: static curves, highlight, reconnect previews; physics last.
7. All page: expose each role's chain points (instrument out, instrument
   rack, mixer rack, desk strip) as graph endpoints so roles can be routed
   through bench-style graphs. `src/synths/all/host.js` wiring is the work.
8. Event ports: sequencer track → target routing through a target registry
   (SEQUENCER_DEVICE_PLAN), replacing the fixed role mapping.
9. Modulation addressed by `nodeId.paramKey` across devices. Control rate
   only (current 20 ms evaluation); no audio-rate CV.
10. Feedback edges with a mandatory delay node and gain guard.

Known limits to keep stating: parameters change at control rate; no
automatic latency/phase alignment between parallel branches.
