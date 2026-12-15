# Session Mode Plan

Written 2026-11-24. Supersedes `uncaged/SESSION_MODE_FEASIBILITY.md` (2026-08-01). Nothing here is built yet.

**Goal:** a play-along practice mode. The generator plays a backing band in a chosen key, scale and tempo.
The player plays a guitar, bass or keyboard along with it. The app hears what was played, scores it, and
the band responds to the player. A scale or position the player is learning can also be practised as an
exercise. The model is the loose, encouraging "session" style of play-along game, not a note-perfect lesson
mode.

## 1. Where things stand

The 2026-08 feasibility doc had three stages: voices, then backing tracks, then input detection. bgm has
done the first two and part of the game display:

| Needed | Already in bgm |
|---|---|
| Instrument voices | Measured piano, Iowa/VSCO recordings, classic synths, drum machines |
| Sample-accurate backing | The generator, sequencer lanes (`src/app/sequencer.js`), split layers, song parts |
| Upcoming notes with timing | `upcomingNotes(generator, roles, lookahead)` in `src/app/heroNotes.js` |
| A note highway | `src/app/HeroView.jsx`: a fret-number highway for guitar and bass, falling notes for piano |
| Playable fingering | `src/app/heroFingering.js` (Viterbi over shapes within a 4-fret reach), `voicing: guitar` for pads |
| Live input | MIDI keyboard via `useLivePlay` / `holdNote` / `midiHeld` in `src/app/Tracks.jsx` |
| Band dynamics | The Intensity setting, `settings.push` (`src/app/composition/push.js`) |
| Progress and levels | The quest system in `src/app/quests/` (uncommitted) |
| Scale and position theory | In uncaged: `src/fretboard/patterns.js` (CAGED matching, shape scoring), `src/scales/` (scale tables) |

Still missing: a common note-input stream, scoring, detection from audio, practice-material lanes, and the
mode that ties these together.

## 2. Design principles

- **Check against the plan, don't recognise blind.** The generator knows every note and chord it
  expects in the next few bars. Checking "did the player play this, near this time?" is a much easier and
  more reliable problem than general transcription. Every detector below is built to check.
- **Score what is reliable.** That means: in-scale notes, chord tones on the change, timing against the
  grid, and phrase-level streaks. Chord accuracy counts only as a soft signal.
- **Build the game loop on MIDI first.** MIDI gives exact notes with no latency, so scoring, feedback and
  levels can be tuned before any microphone work. Audio detection then plugs into the same stream.
- **No model files.** Detection is DSP in an AudioWorklet (YIN, spectral flux, chroma). A neural
  transcriber is out of scope unless the asset rule changes.
- **Input setup is explicit.** Headphones or a DI cable are required for audio input. Echo cancellation,
  noise suppression and auto-gain are always off.

## 3. Stages

Each stage can be shipped and tried on its own.

**Decided 2026-11-24:** guitar and bass come first. The input is a multi-effect modeler's DI out into the
stereo line inputs of an audio interface, so the signal is clean apart from distorted patches. Desktop only:
phones are out of scope for this mode. Detection is debugged first on a page of its own (Stage 0), before
the scoring loop.

### Stage 0: `/input`, a detection debug page

A page with no backing. It picks the input device and channel (left, right or both), shows the level and
what is being detected, and prompts the player through exercises so the detectors can be checked against
known notes:

- **Instrument:** guitar (6 strings, standard tuning) or bass (4 strings).
- **Scale prompts:** a key, a scale and a fretboard position (N notes per string: 3 for seven-note scales,
  2 for pentatonics). The page asks for the position's notes up and back down, one at a time, and moves on
  when the expected note is detected.
- **Chord prompts:** a chord and a grip. The page shows the expected strings and how present each one is in
  the sound, plus a chroma display. Bass gets arpeggios and double stops instead of full grips.
- **Debug readouts:** the pitch estimate with cents offset and clarity, the onset and note-off events, an event
  log, and a recorder that saves the last 30 s as a WAV so a take can become an offline test case.

Detectors are pure modules under `src/input/` with unit tests on synthetic plucks. Stage 3 reuses them.

**Built 2026-11-24 (uncommitted).** `input/index.html` → `src/input/`: `pitch.js` (decimate + YIN every
10 ms), `notes.js` (onsets, note on/off, legato), `spectrum.js` (16384-point spectrum, chroma, per-string
presence against the expected grip), `positions.js` (N-notes-per-string positions, E/A/D grips, bass
arpeggios), `exercise.js` (prompt runs), `engine.js` (device, channel, meters, 30 s take buffer, playing a
saved take back through the same path). The page is in the local build only. Tests use Karplus-Strong
plucks (`testSignals.js`); the chord thresholds in `exercise.js` were set on those and need retuning on real
takes. Known limit: a missing string in a grip is hard to tell from a quiet one.

### Stage 1: Note stream, scoring, feedback (MIDI only)

1. **`src/app/session/noteStream.js`**: one stream of played-note events,
   `{ midi, onset, offset?, velocity, confidence, source }`. Onset times are in AudioContext time,
   corrected by the source's latency. Sources plug in:
   - `midiSource`: wraps what `useLivePlay` already receives. Confidence is 1 and latency is 0.
   - Later: `micSource`, `diSource` (Stage 3).
2. **`src/app/session/judge.js`**: a pure function. It takes the plan's expected notes (from
   `upcomingNotes`), the current chord and scale, and the played events, and returns per-note judgements:
   - `hit` (expected pitch within the timing window), `inScale`, `chordTone`, `outside`, `missed`.
   - Timing windows are set in beats, so they scale with tempo. Each judgement records the early/late offset.
   - **Two judging modes.** *Follow* scores against the written part on the highway. *Free* has no
     written part and scores only scale fit, chord-tone landings and rhythm.
3. **Feedback on the highway.** In `HeroView`:
   - Hit notes flash, missed notes fade, and played notes that weren't written show as ghost marks.
   - A streak counter and an accuracy ring.
   - On guitar and bass, played notes are placed on the fingering the player was shown.
4. **Session summary** at the end: accuracy, timing tendency (rushing or dragging), longest streak,
   the notes most often missed.

Done when a MIDI keyboard player can follow the piano highway and see believable per-note scores, and
`judge.js` has unit tests for windows, chord changes and tempo changes.

### Stage 2: Practice material (scale-pattern lanes)

1. **Port the theory from uncaged.** Scale tables, CAGED position matching and 3-notes-per-string
   positions go to `src/app/session/positions.js`. A position is a scale on a neck, limited to a fret
   window.
2. **A `pattern` lane kind** alongside the existing sequencer lanes. It generates, inside one position:
   - straight runs up and down
   - sequences (in 3rds, 4ths, groups of 3 and 4)
   - chord-tone targeting (arpeggiate the current chord, land on its 3rd or 7th at the change)
   - call and response (the band plays a phrase, the player answers)
3. **Pinned fingering.** When a position is set, `fingerMoments` is limited to that fret window instead of
   searching the whole neck, so the highway always shows the shape being learned.
4. **A Session preset family.** Each preset is a backing band (drums, bass, a rhythm chord part, no lead)
   plus a key, scale, position and pattern. The player's part is the lead.

Done when a "minor pentatonic, position 1, A, 80 bpm" session plays a backing band and a highway of the run
that stays in that box.

### Stage 3: Single notes from audio

1. **Input setup.** A device picker (USB interface or mic), the three processing options off, a
   headphone check, and an input meter.
2. **Latency calibration.** A loopback click test, or "play along with 8 clicks". Combine it with
   `AudioContext.outputLatency` where available. The result is stored per device.
3. **`src/app/session/worklets/pitch-processor.js`**: YIN or MPM with a window sized to the
   instrument (bass needs about 4096 samples, guitar about 2048), and spectral-flux onset detection.
   It emits note-on and note-off events with confidence into the note stream. The expected notes from
   the plan can sharpen it: narrow the search range, and lower the threshold for a note that is due now.
4. **Offline test set.** Record a handful of DI and mic takes of known exercises and check the detector
   against them with a script, the same way the audio renders are checked today. Check accuracy and onset
   error before tuning by ear.

Done when single-note guitar through a DI scores within a few percent of the same part played on MIDI.

### Stage 4: Chords from audio (checking only)

1. A chroma vector (a constant-Q transform, or an FFT folded to pitch classes) at each detected onset.
2. Compare it with the **expected** chord and voicing: is energy present at its pitch classes, and how much
   lands elsewhere? The result is a confidence from 0 to 1, not a chord name.
3. Optional: per-player string templates. The player plucks each open string once, and those templates
   improve the check for that guitar.
4. Strum timing counts as rhythm even when the chord check is uncertain.

Done when clean strums of the shown chord score as hits and an obviously wrong chord scores low. Fast
changes and distortion may stay weaker.

### Stage 5: The band follows the player, and levels

1. **Dynamics → intensity.** The player's loudness and note density over the last bars drive
   `settings.push`: playing harder builds the band up, and laying out thins it.
2. **Space.** If the player stops for a bar or more, the band carries on with a fill or a simpler groove.
   It never stops.
3. **Key and scale nudges** (optional, Free mode). Out-of-scale notes that are played consistently can
   move the harmony toward a mode that contains them.
4. **Tempo ladder.** Start an exercise slow and raise the tempo by small steps while accuracy holds;
   step back after repeated misses.
5. **Quests.** Positions and patterns become quest levels ("A minor pentatonic, all five positions"),
   using the quest system's progress store.

## 4. Risks

- **Low-string latency.** E1 on bass (41 Hz) needs a long window. If that window is too slow, judge bass
  timing on onsets and fill in pitch afterwards.
- **Microphone bleed.** Using the mic with speakers playing won't work. The UI needs to enforce
  headphones, and should warn when the input matches the app's own output.
- **Phone CPU.** The Pixel 8 Pro is already CPU-bound on playback. Audio detection may need to be
  desktop-only at first, or run on a lighter backing.
- **Quest system is uncommitted.** Stage 5 depends on it landing.

## 5. Open questions for the user

- Where should the mode live: a mode of the main app (a Session category plus the hero window), or its
  own page such as `/session`?
