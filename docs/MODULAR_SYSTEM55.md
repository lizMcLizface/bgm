# Modular synth (/synths/modular): survey, System 55 study and design

A patchable modular synthesizer in plain Web Audio, with a Eurorack-style rack and cables. The first rack emulates the
Behringer System 55 (the Eurorack re-issue of the Moog System 55). This file is the research that the build stands on,
what was verified against a source and what was estimated.

## 1. How modular synths work (survey)

### Signals and the "everything is a voltage" rule
In a modular every jack carries a voltage, and any output can go into any input: audio, control voltage (CV) and
gates/triggers are only conventions on the same wire. Inputs on most modules are summed when a module has several
of one kind (two FM inputs add). An output can feed many inputs (stackable cables, or a passive *multiple*); two
outputs are never joined directly (a mixer does that).

| Signal | Eurorack convention | Moog 900 / System 55 |
|---|---|---|
| Audio | about ±5 V (10 Vpp) | about ±0.5–2 V (Behringer 921B: typically −4 dBu) |
| Pitch CV | 1 V/octave, f = f₀·2^V | 1 V/oct at the 921B; the original 921A drove its oscillators at 0.5 V/oct internally (power-rail limit), the Behringer link is 1 V/oct |
| Modulation CV | 0..10 V unipolar or ±5 V bipolar | ±6 V (904A fixed control voltage ±6 V; 902 0..6 V) |
| Gate | 0 V off, ~5–10 V while held | **S-trigger**: active-low, a switch to ground for as long as the key is held (911 "hold low until release") |
| Trigger | 1–10 ms pulse, 5–10 V | V-trigger +3.6..5 V (960 stage outs, 962), converted with the 961 |
| Clock | train of triggers | 960 oscillator output: pulse at 90 % duty |

Typical input thresholds are Schmitt triggers around 1–2 V (rising) and ~0.1–0.5 V (falling); clocked modules ignore
clocks for ~1 ms after a reset.

### Common module families
- **Sources**: VCO (saw/triangle/sine/pulse, PWM, hard/soft sync, linear vs exponential FM, sub-oscillator),
  noise (white/pink, sample & hold), wavetable/complex oscillators.
- **Filters (VCF)**: low-pass ladder (24 dB/oct, resonance up to self-oscillation), high-pass, band-pass, multimode
  state-variable, fixed filter banks (formant-like EQ), resonators.
- **Amplifiers (VCA)**: linear (for CV/modulation) and exponential (natural loudness curves) response.
- **Envelopes**: AD, ADSR (Moog: attack T1, initial decay T2, sustain Esus, release T3), looping envelopes, slew/glide.
- **LFOs**: slow oscillators; on a Moog any 921 at the LO range is the LFO.
- **Sequencers**: step sequencers (rows of knobs per step, clock in, step trigger outs), sequential switches (route one of N inputs to an output).
- **Logic and timing**: clock dividers, trigger delays, gate/trigger converters, comparators, envelope followers.
- **Utilities**: mixers (with inverted outputs), attenuators/attenuverters, multiples, offsets, CV summers.
- **Interfaces**: MIDI-to-CV (pitch, gate, velocity, mod wheel), audio out, external input.

### The I/O of a system
- **In**: a keyboard controller gives pitch CV and a gate (S-trig on the Moog). Today a MIDI-CV module (Behringer CM1A)
  does it, with S- or V-trig and a range for "System 15/35/55" scaling. Glide (portamento) lives on the keyboard (951).
- **Out**: a modular has no fixed output; the last VCA goes to an output module or line out.
- **Normalling**: some jacks carry a default signal until something is plugged in (the 995 top input feeds the middle
  and bottom attenuators; on a 962 plugging input 3 turns the 2-way switch into a 3-way one).
- **Trunks/console panels**: the original System 55 cabinet carried keyboard CV and triggers on switched console
  panels (CP3A: four lit switches route the controllers to the oscillators; 992 routes them to the filter; 993
  routes triggers to the envelopes and envelopes to VCAs). The Behringer modules keep these as front-panel switches.

## 2. Existing systems studied

### Moog System 55 (1973) and the 900 series
The largest Moog "system" of the 1970s: three-tier cabinet, 951 keyboard, 7 oscillators (921A driver + 921B slaves,
and 921), 904A/B/C filters, 914 fixed filter bank, 5 × 902 VCA, 911 envelopes and 911A dual trigger delay, 960
sequencer with 961 interface and 962 switch, 992/993/995/CP3 console panels. Its character: oscillators slaved to a
driver so they track together, the 4-pole transistor ladder that self-oscillates into a clean sine, RC envelopes,
and the 960+962 sequencing of the Berlin school (Tangerine Dream, Klaus Schulze) and Emerson's lead.

### Behringer System 55 (2020) — the target
38 modules in two Eurorack Go cases (Thomann kit list):

| Count | Module | Function (Behringer quick start guide unless marked) |
|---|---|---|
| 1 | CM1A | MIDI→CV: CV and TRIG outs, trig mode V or S, "System 15/35/55" CV range, mono or duophonic |
| 3 | CP3A-O | Oscillator controller: 3 summed CV inputs + EXT with attenuator, 4 routing switches, 3 parallel outs "frequency control to osc" |
| 2 | 921A | Oscillator driver: FREQUENCY knob (semitone/octave rocker), WIDTH 10–90 %, 2 summed freq CV ins, 2 summed width ins, outs: freq link + width link (drives up to 12 × 921B) |
| 6 | 921B | Oscillator: FREQUENCY ±12 semitones, RANGE LO/32'/16'/8'/4'/2', link freq (1 V/oct, ±6 V, <1 Hz..>40 kHz), link width (1 V/16 %, 10..90 %), SYNC weak/off/strong + SYNC IN (±6 semitone lock), AC MOD, DC MOD, outs sine/tri/saw/rect |
| 1 | 921 | Full VCO: FREQUENCY ±6 oct or ±12 st (SCALE), COARSE RNG audio 1 Hz–80 kHz / sub 0.01–800 Hz, RANGE 32'..1', WIDTH + 2 width CV (1 V/15 %), CLAMPING POINT + V/S trig ins (reset), AUX out with waveform (6) and level, 3 freq CV ins, 4 wave outs |
| 1 | 904A | Low-pass: FIXED CONTROL VOLTAGE ±6 V, RANGE 1 = 1 Hz–5 kHz, 2 = 4 Hz–20 kHz, 3 = 16 Hz–80 kHz, 24 dB/oct, REGENERATION to self-oscillation, 3 CV ins 1 V/oct (12 oct) |
| 1 | 904B | High-pass (same control scheme; guide PDF unreadable — mirrored from 904A) |
| 1 | 914 | Fixed filter bank: 12 band-pass at 125, 175, 250, 350, 500, 700, 1k, 1.4k, 2k, 2.8k, 4k, 5.6k Hz (Q≈7, cut only), plus low-pass (100 Hz, 24 dB) and high-pass |
| 1 | 923 | Filters: noise source with a low-pass and a high-pass (not verified; modelled after the Moog 923) |
| 1 | 903A | Random signal generator: white and pink noise outs |
| 5 | 902 | VCA: LIN/EXP, FIXED CONTROL VOLTAGE 0–6 V, 2 sig ins, 2 sig outs, 3 control ins (±6 V) |
| 4 | 911 | Envelope: T1 attack, T2 decay, T3 release (2 ms–10 s each), Esus 0–5.5 V, S-TRIG IN (active low, held), OUT 0..+6 V |
| 1 | 911A | Dual trigger delay: DELAY 2 ms–10 s per half, S-TRIG IN/OUT each, COUPLING off/parallel/series; the trigger must be held for the delay time before the out fires |
| 1 | 960 | Sequential controller: oscillator RANGE 1–6 (0.04–0.5, 0.17–2, 0.7–8, 2.75–30, 11–130, 44–500 Hz) + VERNIER (3 oct), CONTROL INPUT 1 V/oct, ON/OFF buttons and V-trig ins, OSC OUT (90 % duty); 8 stages × 3 rows of knobs, MODE normal/skip/stop per stage, a 9th stage (skip or stop, stops the oscillator), SET buttons, stage IN (V-trig, jumps) and OUT (+5 V while active); row outs ×1/×2/×4 (2, 4, 8 V max); 3RD ROW TIMING switch; SHIFT in and button |
| 1 | 961 | Interface: V-trig→S-trig (A: level, B: one-shot 37 ms–5 s "switch on time"), S→V (≈4 V), audio→V-trig with sensitivity (modularsynthesis.com) |
| 1 | 962 | Sequential switch: 3 SIG IN, OUTPUT ×2, 3 trig ins / outs / buttons, SHIFT (active high > 1 V); 2-way until input 3 is patched |
| 1 | 992 | Control voltages: 3 CV ins + EXT with *inverting* attenuator (−10..+10), 4 switches, 3 parallel outs "to LPF" |
| 2 | 995 | Attenuators: 3, top input normalled to middle and bottom (modularsynthesis.com) |
| 3 | CP3A-M | Mixer: 4 channel ins with gain, master gain, + and − outs, a multiple |
| 1 | CP35 | Attenuators (panel not verified) |

Documented wiring in the guides: the 960 + 962 **24-stage sequence** (960 stage-1 OUT → 962 SHIFT; rows A, B, C →
962 SIG IN 1–3; 962 OUTPUT is the 24-step CV; leave C out for 16), the 921A → 921B link chaining, CP3A-O → 921A
keyboard routing, 992 → 904A, 911A → 911. Moog's own patch books and the System 55 owner's manual were not
retrievable; the other built-in patches are reconstructions of well-known 55 patches, marked as such.

## 3. The emulation

**Units.** Every cable carries volts as plain sample values (1.0 = 1 V). Pitch is 1 V/oct everywhere; 0 V at
8' is middle C (261.63 Hz), so the keyboard's 0 V is C4 and the 921B RANGE is organ footage. Audio leaves the VCOs at
±2 V (close to −4 dBu); the output module divides by 5.

**Gates.** One convention inside: a gate is high above 1.5 V and low below 0.5 V. S-trigger jacks are labelled as on
the hardware but take the same positive gates (the polarity of a contact closure has no meaning in software), so the
961 is a pulse shaper/converter, not a polarity flipper.

**Graph.** Each module is a small Web Audio subgraph. Sums, attenuators, switches, multiples, the mixer and the 914
are native nodes (GainNode, ConstantSourceNode, BiquadFilterNode); everything with state or exponential response
(921/921B oscillators with sync and PWM, 904A ladder, 904B, 902, 911, 911A, 960, 961, 962) is an AudioWorklet
processor whose DSP lives in `dsp.js` (unit-tested in Node). Web Audio silences cycles that have no DelayNode, so a
cable that closes a loop (a stage OUT patched back to an IN, filter feedback) gets a 128-frame DelayNode; all other
cables are direct.

**Interface.** Three rows of 3U panels at true HP proportions; knobs drag vertically (Shift fine, double-click
default, wheel), rotary switches snap, rocker/lever switches toggle. Cables are drawn as sagging curves in an SVG
layer: drag from any jack to any compatible jack (output→input), drag an input's plug away to unplug, click a cable to
select it and Delete to remove. Multiples are passive jacks that act as either end. Patches (modules' knob settings +
cables) save to the browser and export as JSON.

**Open/estimated.** 904B and 923 panels; 914 high-pass corner; CP35 panel; the 921B "weak" sync (modelled as
soft-sync reversal); the 902 exponential law (12 dB/V); ladder tuning of regeneration vs real hardware; the 960
row-3 timing law (row C volts added to the clock's 1 V/oct input).

## Sources
- Behringer quick start guides (adorama.com/col/productManuals/: BE960SEC, BE962SEQSWI, BE911EGEN, BE921AOSCDR,
  BE921BOSC, BE921VCO, BE904AVCPF, BE902CA, BECP3AMMIXER, BECP3AO, BE911ADTD, BE992CV, BECM1A).
- Thomann kit list: https://www.thomann.co.uk/behringer_system_55.htm
- 914 bands and Q: Behringer 914 manual (manualowl / juno.co.uk 772806).
- modularsynthesis.com Moog pages (921A, 921B, 902, 904A–C, 903A, 911, 911A, 914, 960, 961, 962, 992–995, CP3, System 55).
- VCV Rack voltage standards: https://vcvrack.com/manual/VoltageStandards
