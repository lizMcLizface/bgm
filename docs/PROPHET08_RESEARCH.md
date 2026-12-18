# Prophet '08 / Rev2-style synth for /synths — research

Status: phases 1 and 2 built 2026-12-18 (one layer; clock, arpeggiator, gated sequencer; sections 8 and 9),
unheard. Phases 3–6 not started.

One engine model that covers both the Dave Smith Instruments **Prophet '08**
(2007, 8 voices) and its successor, the **Prophet Rev2** (2017, 8 or 16 voices).
The Rev2 keeps the '08's voice and adds to it, so the engine is built to the
Rev2 superset. A **'08 / Rev2 switch** hid the extras and limited the ranges to the
'08 until 2026-12-18; the user dropped it (the sounds are original, so the '08's limits only took things away). Working display name, brand-free like Oracle 5 and Pluto 8:
**Oracle 8** (the Rev2 mode could show as "Oracle 8 R2").

Sources:
- *Prophet '08 Operation Manual* v1.0 (DSI, Aug 2007): Program Parameters,
  Keyboard Modes, Gated Sequencer, Arpeggiator, modulation tables, Program
  Parameter Data.
- *Prophet Rev2 User's Guide* (DSI, 2017), read through the ManualsLib copy
  (French/English): oscillators, filter, envelopes, LFOs, modulation, effects,
  arpeggiator, sequencer, globals, Appendix A/B (mod sources/destinations),
  Appendix E (CC, NRPN and program parameter tables).
- Rev2 Manual Addendum, OS 1.0.7.2 (layer audition and copy).

Decision (user, 2026-12-17): support the Rev2 as well, and base envelope and LFO
times on the Prophet-5 model the Oracle 5 already uses (section 4).

## 1. The shared architecture

- Per voice: 2 DCOs → mixer (+ white noise, + Rev2 sub-octave) → Curtis analog
  low-pass (2 or 4 pole) → VCA → per-voice pan. Three DADSR envelopes, four
  LFOs per voice.
- **A program has two layers, A and B**, each a complete patch with its own
  unison, arpeggiator and sequencer settings (Rev2: and its own effect).
  - **Normal**: all voices play one layer (EDIT LAYER B picks which).
  - **Stack**: every key plays A on the first half of the voices and B on the
    second half.
  - **Split**: keys below the split point play A, the rest B. The split point is
    stored in the program.
  - Same idea as the Pluto 8's Whole / Dual / Split (`jupiter.rs`).
- Modulation sends each source to one destination, with free slots on top
  (4 on the '08, 8 on the Rev2). There is no Poly-Mod. Osc 1 → cutoff
  "Audio Mod" is the only audio-rate route.
- A 4-track × 16-step gated sequencer and an arpeggiator on a program BPM.

## 2. Parameters per layer

'08 values from its manual; the Rev2 column lists only what changes.

### Oscillators (×2)
| Parameter | '08 | Rev2 |
|---|---|---|
| Freq | 0–120 semitones (C0–C10) | same range (manual: 9 octaves 16 Hz–8 kHz with transpose) |
| Fine | −50…+50 cents | same |
| Shape | Off, Saw, Tri, Saw+Tri, Pulse with width 0–99 in one knob (pulse silent at 0 and 99) | Shape 0–4 (Off, Saw, Saw+Tri, Tri, Pulse) **plus Shape Mod 0–99 on every wave**, not only pulse |
| Glide | 0–127 per oscillator | same, plus a Glide on/off switch |
| Key tracking | on/off per oscillator | same |
| Note reset | — | per oscillator: restart the wave at each key |
| Sync 2→1 | on/off | same |
| Sub octave | — | 0–127, square one octave below Osc 1 |
| Osc Mix | 0–127 crossfade | same |
| Noise | 0–127 white | same |
| Slop | 0–5 | 0–127 |
| Glide mode | Fixed rate, Fixed rate legato, Fixed time, Fixed time legato | same |
| Pitch bend range | 0–12 | same |

### Low-pass filter (same on both)
2/4-pole switch (self-oscillates in 4-pole); cutoff 0–164 steps (over 13
octaves); resonance 0–127; env amount −127…+127; velocity 0–127; key amount
0–127 (64 = 1 semitone per note); Audio Mod 0–127 (Osc 1 into the cutoff);
envelope Delay, Attack, Decay, Sustain, Release 0–127.

### Amplifier (same on both)
VCA level 0–127 (for drones), env amount 0–127, velocity 0–127, pan spread
0–127 (alternate voices go to opposite sides), voice volume 0–127, DADSR 0–127.
Rev2 adds a pan mode setting.

### Envelope 3 / Aux envelope (same on both)
Destination, amount −127…+127, velocity 0–127, DADSR, Repeat (loops
Delay-Attack-Decay while held).

### LFOs (×4, per voice)
| | '08 | Rev2 |
|---|---|---|
| Frequency | 0–150 free (30 s per cycle at 0, 8 Hz at 90, semitone steps to 261 Hz at 150); values above 150 are 16 synced rates from 32 steps to 1/16 step | 0–150 (manual: 0.022 Hz–500 Hz) and a separate **Clock Sync** switch |
| Shapes | Triangle, Rev saw, Saw, Square, Random | same five |
| Amount | 0–100 | 0–127 |
| Key sync, one destination | yes | yes |

### Modulation
| | '08 | Rev2 |
|---|---|---|
| Free slots | 4 | 8 |
| Fixed routes (amount + destination) | Mod wheel, Pressure, Breath, Velocity, Foot | same |
| Sources | 22: Seq 1–4, LFO 1–4, Filter env, Amp env, Env 3, Pitch bend, Mod wheel, Pressure, Breath, Foot, Expression, Velocity, Note number, Noise | 23 (+ off): adds **DC** and **Audio Out** (digitised output) |
| Destinations | 43 | 53 (+ off) |

Rev2 destinations (Appendix B): Osc 1/2/all freq, Osc 1 level, Osc mix,
Noise level, Sub osc level, Osc 1/2/all shape, Filter cutoff, Resonance, Audio
mod, VCA, Pan, LFO 1–4/all freq, LFO 1–4/all amount, the three envelopes'
amount, attack, decay and release (singly and all), Mod 1–8 amount, Osc slop,
FX mix, FX param 1, FX param 2. The '08 list is the same idea with pulse-width
destinations instead of shape and no sub/slop/FX entries. The two lists are
numbered differently, so the engine keeps one internal list (the union) and
each importer maps its own numbers onto it.

### Effects (Rev2 only, one per layer)
On/off, type, Mix 0–127, Param 1 (0–255), Param 2 (0–127), clock sync for
delays (max 1 s, halved until it fits). Types: Mono delay, Stereo DDL, BBD
delay, Chorus, Phaser high, Phaser low, Phaser "Mst" (Oberheim 6-stage),
Flanger 1 (high feedback), Flanger 2 (no feedback), Reverb, Ring mod
(Oberheim; Param 2 = pitch tracking to the lowest note), Distortion,
High-pass filter. The kernel already has a chorus, BBD and space effects in
`fx.rs`; ring mod, phasers, flangers, distortion and the HP filter are new.

### Keys, unison, arpeggiator, sequencers
| | '08 | Rev2 |
|---|---|---|
| Unison | 1 voice, all voices, all with detune 1/2/3; assign low/high/last ± retrigger | voice count 1–16 (or the chord), detune 0–16, **chord memory** |
| Arpeggiator | Up, Down, Up-Down, Assign; latch | adds Random; octave range 1–3; repeats 1–3; relatch |
| Gated sequencer | 4 tracks × 16 steps, values 0–125, Reset, Rest on track 1, gate = half a step, 5 trigger modes | same, plus per-track **slew** |
| Poly sequencer | — | **64 steps, up to 6 notes per step, each with a velocity**; ties and rests; plays alongside the keyboard; turns the arp off while it runs |
| Clock | BPM 30–250, 13 divisions with half/full swing | same, plus tap tempo; 13 divisions |

### Globals that touch the sound (Rev2)
Stereo/mono, alternative tunings (equal + 16 built in, more by SysEx),
separate Layer B outputs, Multi mode (layers on two MIDI channels), 8 velocity
curves. Alternative tunings fit the per-note `detune` the main app already has.

### Program data
- '08: NRPN 0–199 for layer A, 200–399 for layer B; a dump is 384 bytes sent as
  439 in DSI's "packed MS bit" format. 2 banks × 128.
- Rev2: program NRPNs from 0 up to about 1043 per layer (main parameters
  0–185, gated steps 192–255, poly sequencer notes and velocities 276–1043).
  The layer B offset and the dump size still need the remaining table page.
  8 banks × 128 (U1–U4 user, F1–F4 factory).
- Both use the same packing as the Prophet-5 file the Oracle 5 importer
  already decodes. Sequential offers the factory banks of both as free .syx.

## 3. Front panel and page layout

'08: oscillators in two rows (Osc 1 above Osc 2); LFOs and mod slots each have
**1–4 select buttons** that switch one set of knobs; "Misc" is a select/value
list; with Edit Sequencer on, the Filter and Amp knobs become the 16 step
knobs. 2×16 character LCD, 8 voice LEDs.

Rev2 panel sections (from its front-panel diagram): Master volume, Clock (BPM,
tap tempo, divide), Arpeggiator, Sequencer (gated/poly, tie, rest, track,
parameter), Modulation (source, destination, amount), LFOs (frequency, clock
sync, shape, destination, amount, key sync), Oscillators, Low-pass filter, Aux
envelope, Amplifier, Effect (on, select, mix, param 1, param 2, clock sync),
Program/Bank with Write, Compare, Global, Stack A+B, Split A|B, Edit Layer B.
OLED display.

Proposed page, in three rows like the Oracle 5 page:

1. **Oscillators** (Osc 1 | Osc 2 | sub, mix, noise, slop, sync) and **Glide /
   keys** (glide mode, key tracking, bend, unison, voices, detune, chord memory).
2. **Low-pass filter** + DADSR · **Amplifier** + DADSR · **Envelope 3**.
3. **LFO** with 1–4 tabs · **Modulation** with slot tabs (4 or 8) and a
   controllers tab · **Effect** (Rev2 only).

The top bar gets: '08 / Rev2 switch, **A | B** edit toggle, Normal / Stack /
Split, split point. The sequencers and the arpeggiator get their own panel: the
gated sequencer as 4 rows of 16 bars (Reset/Rest marks, destination and slew per
row), the poly sequencer as a 64-step note grid. The `/synths/all` sequencer
work (`src/synths/seq`, chord steps) may already have a grid to reuse. A
touch screen can't use the hardware trick of knobs that change meaning.

## 4. Envelope and LFO times from the Prophet-5

Neither manual gives envelope or LFO times in seconds. The user's decision is to
use the Oracle 5's Prophet-5 laws, which are sourced (CEM 3310 datasheet,
Rev 3 technical manual; see `SYNTHS_ASSUMPTIONS.md`), mapping the 0–127 values
onto the Prophet-5 knob 0–1:

- **Envelopes**: knob = value/127; attack 2.9 ms–29.3 s (time to peak), decay
  and release 10 ms–100 s (to −43 dB), exponential in the knob, true RC curves
  (`prophet/sysex.js` CALIBRATION `attackS`/`decayS`, `expMap`; `prophet.rs`
  `attack_coefficient`/`fall`). Delay uses the attack law. Sustain is linear.
- **LFO**: the Prophet-5 law is 0.05–25 Hz exponential over the knob. The '08
  manual's own anchors (about 0.033 Hz at 0, 8 Hz at 90, then semitone steps to
  261 Hz at 150) span almost the same ratio below 90 (about 8 octaves against
  the Prophet-5's 9), so: 0–90 follows the Prophet-5 curve, stretched to end on
  8 Hz at 90, and 91–150 follows the documented semitone steps. Rev2 mode lets
  the top reach 500 Hz as its manual says. Clock-synced rates are exact
  divisions of the BPM.
- Glide: the Prophet-5 glide law (`glideS` 5 ms–5 s) for both glide modes.

This keeps one set of curves across the Oracle synths, so any later fix to the
Prophet-5 calibration improves this model too.

## 5. What we already have

| Need | Existing piece |
|---|---|
| Kernel slot, ABI, worklet, offline render | `synth-engine/classics` (`lib.rs` `model!` dispatch, `offline.js`) |
| Two layers, Whole/Dual/Split, half the pool per layer | `jupiter.rs` / `obxa.rs` (`PAIR_PARAMS`) |
| Oscillators with saw/tri/pulse, sync | `dsp::VcOsc`, `saw`/`pulse` with BLEP |
| 2/4-pole resonant low-pass | `dsp::Ladder` (+ `taps`); Oracle 5 already has a 2/4-pole switch (id 73) |
| Audio-rate mod at 2× rate | Oracle 5's oversampled Poly-Mod path, `HalfBand` |
| Envelope laws, ADSR, shapes | Oracle 5 envelope mapping, `dsp::Adsr`, `EnvShape` (ids 180–195) |
| LFO with S&H | `dsp::Lfo` |
| Unison, key priority, chord memory | `alloc::KeyStack`, Oracle 5 `priority` and `chord1–10` |
| Arpeggiator (up/down/up-down/random, hold) | inside `jupiter.rs`, would need moving to a shared module |
| Chorus, BBD delay, reverb | `fx.rs` (shared space effects, ids from 200) |
| Panel UI | `SynthShell`, `group()` rows, `Knob`, envelope shape editor |
| .syx import | `prophet/sysex.js` + `BankBrowser` (same packing) |

## 6. What has to be added

### Kernel (`synth-engine/classics/src/prophet08.rs`, roughly 1,500–2,000 lines)
1. **Model 14** in `lib.rs`: constant, `Host` field, `model!` arm,
   `syn_param_count`, the `syn_init` bound, `MODELS` in `offline.js`.
2. **Parameter space.** About 120 sound parameters per layer, plus 64 gated
   steps and up to 768 poly-sequencer values. Two layers do not fit under 180
   (envelope shapes) and 200 (effects). Plan: sound parameters for layer B
   above the effects (e.g. ids 256+, widening `syn_param`'s routing), and the
   sequencer data through a separate call like `syn_seq`. This is the one ABI
   change.
3. **'08 / Rev2 switch** as a parameter: limits ranges ('08 slop 0–5, LFO amount
   0–100, 4 slots), hides sub osc, shape mod, effects, poly sequencer.
4. **DADSR** (delay stage) and Env 3 **repeat**. Three envelopes per voice, so
   a third set of shape ids or Env 3 shares one.
5. **Modulation bus**: per voice, each control tick (`TICK` = 16 samples as in
   `prophet.rs`), sum up to 22 routes (4 LFOs, Env 3, 8 slots, 5 controllers,
   4 seq tracks) into the union destination list, including routes that
   modulate other routes' amounts, LFO rates, envelope rates and effect
   parameters. The main new piece of design; nothing in the kernel does a
   general matrix yet. "Audio Out" as a source means feeding the layer's output
   back at control rate.
6. **Oscillators**: Saw+Tri, shape mod on every wave (Rev2), pulse silent at 0
   and 99 ('08), sub octave, note reset, per-oscillator glide and four glide
   modes, per-oscillator key tracking, slop, Osc Mix crossfade.
7. **Filter**: Curtis-style 2/4-pole, bipolar env amount, key amount 64 = 1
   semitone per note, Audio Mod at audio rate (2× path).
8. **LFO rate law** (section 4), synced rates, five shapes.
9. **Clock, arpeggiator, gated sequencer, poly sequencer** per layer, with the
   trigger modes and slew. MIDI clock in can come later.
10. **Voice allocation**: 8 or 16 voices, Normal/Stack/Split, unison with voice
    count, detune and chord memory, pan spread, VCA level.
11. **Effects** (Rev2): one per layer; new ring mod, phasers, flangers,
    distortion and high-pass, plus the existing chorus/BBD/reverb.

### Web side (touchpoints the Oracle 5 already uses)
- `src/synths/prophet08/`: `params.js` (both layers, append-only ids),
  `presets.js`, `Prophet08Page.jsx`, gated-step and poly-step grid components,
  `sysex.js` for both formats + tests, `BankBrowser.jsx`.
- Registration: `models.js` `SYNTHS`, `index.jsx` `PAGES`, `SynthsHome.jsx`
  (card + group), `SynthGraphic.jsx`, `ui/VoicePanel.jsx`, `all/host.js`,
  `effects/params.js`, `ensemble/state.js`, `app/shareExtras.js`,
  `tools/checkPublicBuild.mjs`, `vite.config.js`.
- Tests: `engine/prophet08.test.js` (pitch, filter sweep, DADSR timing against
  the Prophet-5 law, LFO rates, sequencer timing, stack/split, '08 vs Rev2
  limits), plus the kernel staleness and public-build checks.
- `docs/SYNTHS_ASSUMPTIONS.md`: a section marking what is sourced (ranges and
  step laws from the manuals) and what is borrowed from the Prophet-5.

### Sounds
Only derived sounds ship. Neither model has printed patch books, so the
FM7/VectorVS route fits: import the free factory .syx locally, use only their
aggregate statistics for a generator and a generated suite, plus hand-made Init
and layered demo programs. Factory banks stay a local import, as on the
Oracle 5.

## 7. Risks and open questions

- **No reference to A/B against.** No official plugin exists for either model.
  Borrowing the Prophet-5 laws gives consistent, sourced curves but not the
  '08's own; the cutoff law, resonance and slop depth are still estimates.
- **Rev2 data layout**: the layer B NRPN offset and the program dump size are
  on a manual page not yet read; needed before the Rev2 .syx importer.
- **Effects** add the most new DSP outside the voice; they could come last.
- **Mobile cost**: 16 voices × 4 LFOs × 22 routes at a 16-sample tick is cheap
  next to the audio path; the 2× rate for Audio Mod and sync should switch on
  only when used, as the Oracle 5 does. 16 voices of two oscillators plus a
  ladder is close to the Oracle 5's own maximum (16), so it should run.
- **Phasing suggestion**: (1) one layer, '08 voice + 3 envelopes + 4 LFOs + the
  mod bus with the '08/Rev2 switch, page rows 1–3; (2) clock, arpeggiator and
  gated sequencer with its grid; (3) two layers with Stack/Split; (4) Rev2 poly
  sequencer; (5) Rev2 effects; (6) .syx import for both and the generated suite.

## 8. Phase 1 as built (2026-12-18)

- Kernel `synth-engine/classics/src/prophet08.rs`, model 14 (`Oracle8`), 121 parameters for one layer
  (`src/synths/prophet08/params.js` lists them). Page `/synths/prophet08/` (`Prophet08Page.jsx`), 12 original
  sounds (`presets.js`, bank `public/synth-presets/prophet08-originals.yaml`), tests `engine/prophet08.test.js`.
- Modulation numbering: sources 0–20 and destinations 0–43 are the '08's own numbers, so an '08 importer maps
  them one to one; the Rev2 additions follow (sources 21 DC, 22 Audio out; destinations 44–47 Mod 5–8, 48 sub,
  49 slop, 50–52 FX, unused until phase 5). The Rev2 numbering differs and will need a table in its importer.
- Units: times in seconds and rates in Hz on the Prophet-5 laws (a log fader between the law's ends is the
  knob), envelope delay 0–30 s, amounts −1…1. Osc freq is semitones from the key (the '08's C3 = 0).
- No '08 mode (removed 2026-12-18, the user's call): always the Rev2's full set. Id 0, the old switch, is unused;
  the ids after it keep their numbers. An '08 importer would map shape mod on non-pulse waves to 0 and clamp slop to 5/127.
- Estimates, not sourced: pitch modulation depth (48 semitones at full, square law on the amount), 10 octaves
  of cutoff or LFO rate per full amount, cutoff 10 Hz–25 kHz, slop up to 1.5 semitones, unison detune up to
  half a semitone, Audio Mod up to 4 octaves, the 2-pole filter (a state-variable low-pass), Rev2 shape mod on
  saw (a second saw shifted up to half a cycle: an octave up at full), saw+tri and tri (crossfades).
- Levels set against the Oracle 5: Init and most sounds sit at about −24 dB RMS for a four-note chord, as its
  Plain does.
- Not in phase 1: sequencer tracks as sources (silent), breath (no host control yet), chord memory, the
  second layer, arpeggiator and sequencers, effects, .syx import.

## 9. Phase 2 as built (2026-12-18)

- Ids 121–136: clock division (13, '08 order), arpeggiator (on, mode, octaves, repeats, latch), sequencer (on,
  trigger mode, a destination and a Rev2 slew per track). The 64 step values sit at ids 512–575, which `syn_param`
  sends to the model's extended space (`set_ext`) above the shared effects; layer B will need its own range there.
- Clock: steps per second = BPM/60 × the division's steps per beat; half swing makes swung pairs 7:5, full swing
  2:1 (estimates of the '08's timings). Synced LFO divisions now count these steps, not fixed sixteenths.
- Sequencer as in the manual: values 0–125, Reset and (track 1) Rest past them, gate for half a step, trigger
  modes Normal / No reset / No gate / No gate, no reset / Key step. A track's value is a mod source (Seq 1–4) and
  goes to its own destination at full depth; on a pitch destination a step is half a semitone. Rev2 slew glides
  over up to 0.3 of a step (estimate).
- Arpeggiator: Up, Down, Up-down (ends not repeated), Assign (order played), Rev2 Random, 1–3 octaves and 1–3
  repeats on the Rev2; gate half a step; latch adds keys on the '08 and relatches (new arpeggio after all keys
  went up) on the Rev2. The first note waits one control tick so a chord's keys all count. With the arpeggiator
  on, the sequencer follows its notes (its steps do not gate).
- Page: a fourth row (Clock, Arpeggiator, Sequencer with track tabs, a 4×16 step grid with Draw / Reset / Rest
  tools and a playhead from `syn_stat` 4–6). Three new sounds use it: Step Bass, Arp Glass (Rev2), Swing Pulse ('08).
- Not yet: tap tempo, MIDI clock sync, the Rev2 poly sequencer (phase 4).
- Routing (after phase 2, the user's design): every route on show in one full-width row of four tiers instead
  of tabs and menus spread over the panel: Modulators (filter and amp envelopes' wired routes, Env 3, LFO 1–4),
  Sequencer (tracks 1–4), Inputs (wheel, pressure, breath, velocity, foot) and Routes (the 4/8 general slots).
  A route is a row filled in (destination, source for the general slots, an amount bar); rows that do nothing are
  dimmed. `src/synths/prophet08/Routing.jsx`, test `Routing.test.jsx`. Parameters unchanged.
- Sequencer box (2026-12-18, the user's design over several rounds): the clock, arpeggiator and gated sequencer left the panel for a
  floating box in one row, as wide as the panel (`SeqBox.jsx`, header button "Sequencer"; the shell's new `desk` prop draws page
  windows on the desk), built only from existing controls: faders, Off/On choices, pick buttons. The tracks are a 4×16 grid of
  DI-Poly's routing-matrix cells (`SeqGrid.jsx`: drag to set, double-click clears; on track 1 a drag down from zero makes a rest);
  per row the Length and Slew knobs before the cells, and after them the header's display-and-knob picker for the destination.
  Holding that knob is Learn (`src/synths/ui/learn.js`, generic; `PresetKnob` got an optional `onHold`): then touch a panel
  control; `DEST_OF_KEY` in params.js maps controls to destinations, others dim. Shared controls carry `data-key`.
- LFOs (same day): one box, the four rate faders side by side, the shapes as a 4×5 icon matrix (DI-Poly's wave icons), Sync and Key
  as a column of buttons each. The user rejected separate LFO boxes, horizontal bars and invented controls: reuse what exists.

## Sources
- Prophet '08 Operation Manual v1.0 — https://www.analoguehaven.com/sequential/prophet-08/manual.pdf
- Prophet Rev2 User's Guide (ManualsLib copy) — https://www.manualslib.fr/manual/983660/Dave-Smith-Instruments-Prophet-Rev2.html
- Prophet Rev2 Manual Addendum OS 1.0.7.2 — https://www.davesmithinstruments.com/wp-content/uploads/2017/08/Prophet-Rev2-Manual-Addendum-OS-v1.0.7.2.pdf
- Prophet '08 factory banks — https://sequential.com/support/download/prophet-08-sounds/
- Prophet Rev2 factory banks — https://sequential.com/?p=6987
- Sound On Sound, DSI Prophet Rev2 review — https://www.soundonsound.com/reviews/dsi-prophet-rev-2
