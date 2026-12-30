# Piano Practice Plan

Written 2026-12-09. Phase 0 built the same day (untried with a real MIDI keyboard); each section below says what of it is built.

**Goal:** a MIDI piano practice page that sets challenges (scales and patterns in given orders, chords and
their transpositions, playing to tempo, dynamics, ear work, later reading) and scores them from what the
player actually plays. It is built on what bgm already has (MIDI input, theory, the piano hero view, the
generator as a backing band, the quest system) and shares its core with [SESSION_MODE_PLAN.md](SESSION_MODE_PLAN.md)
Stage 1: the note stream and the judge are the same modules, and piano over MIDI is their easiest first user.

## 1. What the research says, and the rules that follow

A survey of the practice literature (2026-12-09; sources at the end). Most studies are small; the strength
column says how much weight each one carries.

| Finding | Strength | Rule for the app |
|---|---|---|
| Duke, Simmons & Cash 2009: practice time and repetitions did not predict next-day quality; locating an error, fixing it at once (often slower) and repeating until stable did. | Small, widely echoed | **Trouble-spot loop**: find the worst spot, isolate, slow, require N clean runs in a row, then widen and speed up again. Never "start over from the top" as the only response to a mistake. |
| Variable practice (varied leaps, varied sequences) transfers better than fixed practice; motor plans are partly independent of the exact movement. | Pilot studies | Transposition and variants are the point, not busywork: every drill runs in all keys and several orders. |
| Interleaving helps motor learning in general; music evidence is thin and mixed. | Weak for music | Mixed sets are offered, and judged by the **next-day retest**, since interleaving feels worse in the moment. |
| Guidance hypothesis: constant visual guidance breeds dependence; faded or adaptive guidance retains better. Auditory feedback is not affected. | Solid in motor learning | The **cue ladder** (section 2): cues are taken away as an item is mastered. Sound always stays. Summary feedback; timing errors inside a tolerance band are not flagged. |
| Musicians keep consolidating finger sequences after practice and across sleep; a second motor task straight after can interfere. | Lab tasks | Short sessions, spaced review, and the headline progress number is the retest a day or more later. |
| Slow practice reduces errors, but timing improves most when practice tempo matches the target tempo. Timing unevenness in a scale shows where the hand chunks it. | Small, mixed | A **tempo ladder** that climbs back up, never parks slow. Evenness (inter-onset and velocity spread) is scored and its hiccup located. |
| Sight-reading is predicted by accompanying experience and repertoire, inner hearing and processing speed, separately from motor speed. | Moderate | **Reading is its own track** (user's point, 2026-12-09): dexterity is trained on the highway or by name, reading on easy, already mastered movements. They combine only late. |
| Improvisers reproduce heard melodies at the keyboard better, in other keys too. | Correlational | Ear drills: hear it, play it, play it in another key. |
| Self-regulated learning (plan, act, reflect) improves practice quality; typical student practice is unsystematic. | Moderate | A goal per session, a prediction before the score, an automatic practice diary. |
| Falling-notes apps: no evidence found that they transfer to reading. | None | The highway is presented as a dexterity tool only. |

## 2. Two tracks and the cue ladder

**Dexterity track**: the hands. The player is shown *what* to play in a form that costs little decoding (lit
keys, the highway, a name) and is scored on accuracy, evenness, tempo and touch.

**Reading track**: the eyes. Staff notation only, of movements already mastered in the dexterity track, at
about the player's dexterity level minus one, so the effort goes into decoding. Scored on accuracy and on
keeping going.

**The cue ladder** (user's design, 2026-12-09). Each tier removes one support, so the player must supply that
piece from memory:

| Tier | Cue shown | The player supplies | Judge accepts |
|---|---|---|---|
| 0 (ear, optional) | The chord or line is only played | Everything, by ear | as tier 2 |
| 1 | The exact keys lit | Only the movement | those keys |
| 2 | The chord notes lit within one octave | Octave and voicing | the pitch classes, any octave or inversion (unless the drill names one) |
| 3 | The scale notes lit, the chord notes not marked | Which scale notes form it | as tier 2 |
| 4 | Note names (D F♯ A C♯) | Where they are | as tier 2 |
| 5a | Chord symbol (DM7) | The spelling | as tier 2 |
| 5b | Roman numeral in a key (IM7 in D) | The chord from the key, then its spelling | as tier 2 |
| 6 | Staff notation | Reading (reading track) | the written notes |

Per drill family the ladder is read sensibly: for a scale, tier 2 lights the scale's notes in one octave,
tier 3 does not exist, tier 4 lists the note names, tier 5 is the scale's name ("D Dorian, in 3rds").

Rules:
- **The tier is kept per item, not per player**: D major may be at tier 5 while F♯ major is at tier 2. An
  item steps up after 3 clean answers in a row and down after 2 misses in its last 4.
- **A hint is the player's call**: "show me" drops one tier for that prompt only, and the answer counts less.
  The next prompt is not made easier automatically.
- **Name only** (tier 4+) is also the check that a pattern drill is in the hands rather than read off the
  screen. In plain pattern drills the lit cue costs nothing and may stay; fading matters most when a fixed
  sequence is being memorised.

## 3. What already exists

| Need | In bgm |
|---|---|
| MIDI in: notes, velocity, sustain, soft pedal, reconnect, device and channel pick | `LabMidi` in `src/labs/input.js`; `useLivePlay` / `midiHeld` in `src/app/Tracks.jsx` |
| Computer-keyboard and on-screen fallback | `bindLabKeyboard` (`src/labs/input.js`), `src/labs/Piano.jsx`, `src/app/MiniKeyboard.jsx` |
| Keys, degrees, chord tones, ranges | `src/seq/harmony.js` (`makeKey`, `degreeToMidi`, `chordTones`, `fitToRange`) |
| Scale tables, spelled scales, numerals, diatonic chords, chord symbols, voice leading | `src/scales/scaleTables.js`; `src/app/theory.js` (`spellScale`, `romanDegree`, `diatonicChord`, `chordSymbol`, `voiceLead`) |
| Progressions | `src/app/progressions.js`, `composition/progressionGen.js` |
| Falling-notes piano with interval colours and chord marks | `src/app/HeroView.jsx` (`drawPiano`), fed by `upcomingNotes()` in `src/app/heroNotes.js` |
| Backing band at a fixed key and tempo, dynamics | the generator, sequencer lanes, drum machines; `settings.push` |
| Clock | `src/seq/clock.js` |
| Prompt runs | `src/input/exercise.js` (guitar; the pattern carries over) |
| Progress and levels | `src/app/quests/` |
| Piano sound | the Measured Grand |
| A local-only page | the `/input` entry in `vite.config.js` and `tools/checkPublicBuild.mjs` |

Missing: the note stream and judge, drill generators, a mastery store and scheduler, MIDI-to-audio-clock
timing, hand separation, key-aware spelling for chord tones (check what `spellScale` covers), and a staff
renderer.

## 4. Architecture

```
drill generator ──► prompts: { cue (tier), expected: [{ notes|pcs, hand?, at?, window?, velocity? }] }
 (src/practice/drills/)      │
                             ▼
              judge.js (pure) ◄── noteStream ◄── LabMidi / keyboard / on-screen (later mic, DI)
               wait mode: order only; timed mode: beat windows
                             │
                             ▼
   feedback: keyboard highlights (solid / outline / dim), piano highway, names, symbols, later staff
                             │
                             ▼
   mastery store: per item { tier, tempo, streak, history, due }  ──► scheduler (review, mixing)
                             │
                             ▼
   session summary + diary; quests via emitQuest; generator as backing band (Phase 4)
```

- **Shared core** (also Session Mode Stage 1): `src/app/session/noteStream.js` and
  `src/app/session/judge.js`, per that plan's spec, plus a pitch-class-set mode and a wait mode. Guitar
  reuses them later.
- **The practice page**: `practice/index.html` → `src/practice/`, local-only like `/input` until it is
  linked. Desktop first; a MIDI keyboard is the expected input, the computer keyboard a fallback for
  testing.
- **Data model**:
  - *Drill*: a family (chord, scale, pattern, progression, rhythm, touch, ear, reading) plus parameters.
  - *Item*: one concrete drill (family × key × variant), the unit that carries a tier and a due date.
  - *Prompt*: what is shown and what is expected for one answer.
  - *Attempt*: what was played and the judgements, kept for the diary and the trouble-spot loop.
- **Timing**: MIDI event timestamps (`performance.now()` base) are moved to AudioContext time with
  `getOutputTimestamp()`, and judged against what the player hears (`outputLatency` where available).
- **Hands**: MIDI does not say which hand played. Drills that need it use a split point (set by the
  player, default between the hands' expected ranges); hands-together drills judge each hand's notes
  against its own part by nearest expected pitch.

## 5. Phases

Each phase ships on its own and is tried by the user on the dev server before the next one starts. Sizes
are rough: S a day or two, M about a week, L more.

### Phase 0: Foundation and the chord ladder (M)

- The `/practice` page: MIDI connect and device pick (`LabMidi`), keyboard fallback, Measured Grand sound.
- `noteStream` and `judge` in **wait mode** (order only, no clock), with exact and pitch-class-set matching.
- The keyboard display with three highlight styles: solid (exact keys), outline (chord notes in one octave),
  dim (scale notes).
- Key-aware spelling (F♯ not G♭ in D major) for note names, chord symbols and numerals, building on
  `spellScale` and `chordSymbol`.
- **First drill: diatonic chords through the cue ladder** (tiers 1 to 5b), triads and sevenths, every
  key, with the per-item tier and the hint button.

Done when a player can run "diatonic sevenths in D major" from lit keys to "IM7 in D" and the tiers move by
the rules; `judge` and spelling have unit tests.

**Built 2026-12-09.** `practice/index.html` → `src/practice/` (local build only, like `/input`):
`chords.js` (items, spelling from `spellScale`, the six tiers, prompts and judge targets), `mastery.js`
(per-item records, 3 up / 2-in-4 down, hints, in-order and mixed picking), `PracticeKeys.jsx` (solid,
outlined, dimmed, root, held, and right / wrong / missing marks after an answer), `PracticePage.jsx`
(drill picker: key or all keys round the circle of fifths, major / natural / harmonic / melodic minor,
triads or sevenths, order, the tier new chords start at; progress grid; MIDI through `LabMidi`, the
computer keys, clicks; the Measured Grand after "Start sound"). Shared core: `src/app/session/noteStream.js`
and `judge.js` (wait-mode chord attempts, exact and pitch-class matching). 30 unit tests; driven in the
browser with synthetic key events (pass, miss with marks, retry, hint, higher tiers), not yet with a real
keyboard or with sound. Choices made on the way: held keys stay neutral while playing (no concurrent
right/wrong); after a miss the cue stays and the next key starts a retry, and only the first try is scored;
the answer line always shows all three forms (symbol, note names, numeral in the key). Tie keys spell as
`spellScale` does (D♯ minor and F♯ major, not E♭ minor and G♭ major). Later the same day: keys in the
app's interval colours (`labs/piano/intervals.js`), solid green / red / striped marks; every chord prompt says
how to play it ("Together"); every key can show its name spelled for the key and scale (`keyboardNames`, a
toggle); the drill uses the app's seven-note scale families and their modes (D Dorian, E Phrygian Dominant),
with numerals measured against the major scale on the same tonic (♭III in Dorian, ♯iv° in Lydian).

### Phase 1: Scales and patterns, mastery store (M)

- Pattern generators: straight up and down over 1 to 4 octaves, in 3rds, groups of 3 and 4, contrary
  motion, hands separate and together, broken chords and arpeggios. Every family in every key.
- The ladder read for scales (section 2).
- The **mastery store** (localStorage): per item tier, streak, history; the promote and demote rules.
- A session picker: choose a family and key range, or "what's due".

Done when scales and arpeggios in all keys can be run in wait mode with tiers and stored progress.

**Built 2026-12-15** (Practise: Scales). `scales.js`: patterns up and down, in thirds, groups of 3 and 4, and
the key-chord arpeggio, over 1 or 2 octaves, in any mode of the drill families; right hand, left hand, both an
octave apart, or contrary motion (mirrored by scale degree, kept to one octave so both hands stay on the
keyboard). An item is one pattern in one key (`sc|Major-1|2|thirds|1|right`), one key or all twelve. Ladder:
lit keys (the next key bright, the rest of the run outlined), the scale in one octave, note names, name only.
Past lit keys a run is accepted in any octave (the judge follows every octave shift until the keys rule all
but one out); the two notes of a two-hand step may come in either order. The first wrong key ends the run
("3rd note of 15 should be E, not D♯") and the next key starts it again. A clean run reports evenness from
the step onsets: the median spread of the gaps, notes a minute, and the longest or shortest gap if it is a
third off (the thumb-under hiccup), a first piece of phase 2. Not yet: tempo targets, sessions that draw on
scales, scales in the metronome mode.

**Fingering, worked out (2026-12-15).** `fingering.js` fingers any run for either hand, so every key, mode
and pattern gets one, not just the scales in a book (user: "dynamic" fingerings). Costs after Parncutt et al.
(1997): a relaxed span per finger pair, the thumb passing under 3 or 4 (dearer under 2, easiest over a half
step), no thumb on black keys, 5 kept for the outer end. Scales and arpeggios are fingered as an octave cycle
(every assignment of fingers 1-4 to the octave tried, the move into the next octave counted, ties to the thumb
on the key note), so the pattern repeats each octave; at the turn the cheapest finger beyond the neighbour
takes the note (5 on top of C major, 4 on top of F). This reproduces the standard fingering of all 24 major
scales (both hands, one and two octaves); harmonic minor, modes and contrary motion come out the usual way too.
Other patterns (thirds, groups) are fingered note by note (Viterbi), keeping each key's scale finger where they
can and charging for moving the hand. Shown as a line per hand in the card (crossings marked, the next finger
highlighted), on the next key at the lit-keys tier and on the octave's keys at the next tier; a setting hides
it. A clean run's hiccup is tied to the crossing it falls on ("where the right-hand thumb passes under finger
3"). Weak spots: thirds in flat keys can start with the thumb on a black key; the left-hand C arpeggio comes out
5-3-2-1, not the more usual 5-4-2-1.

### Phase 2: Time and touch (M-L)

- **Timed mode** in the judge: windows in beats, early or late offsets, misses.
- A metronome from `seq/clock.js` with count-in; the piano highway (`drawPiano`) fed from drill prompts
  through an adapter that returns `upcomingNotes`' shape.
- **Tempo ladder**: up a step after a clean run, back after repeated misses; target tempo per item.
- **Evenness and touch metrics**: the spread of inter-onset intervals and velocities, the hiccup marked on the
  keyboard (for example the thumb-under). Touch drills: crescendo over a scale, accent every 3rd note, top
  voice louder than the chord.
- **Metronome dropout**: the click drops out for 2 to 4 bars and the drift is measured.
- **Trouble-spot loop** on timed takes: the worst span is looped slower until 3 clean runs, then widened
  and sped back up.

Done when a scale at a set tempo gives believable timing, evenness and velocity scores, and the loop
isolates a planted hiccup in a simulated take.

**Started 2026-12-09, brought forward for the chord drill** (user's call: judge against a
visual and audible metronome, not raw speed). `src/app/session/metronome.js`: clicks scheduled ahead on the
AudioContext clock, and `heardContextTime`, which maps a press (performance.now) to the context time then
reaching the speakers through `getOutputTimestamp` (falling back to subtracting the output latency), so
presses are judged against what was heard. `judge.js judgeChordSlot`: a chord's slot runs from half a beat
before its beat to half a beat before the next; it reports right/wrong notes, the first key's offset from
the beat and the spread from first key to completed chord, in beats (on the beat within 0.1, early/late within
0.25; struck within 0.12, rolled within 0.25, else loose); keys held over from the last chord count.
`practice/runTiming.js` (slot beats, event log, summary with rushing/dragging) and `TimedRun.jsx` ("Play:
With metronome"): a bar of count-in, a chord every 1/2/4/8 beats, runs of 8/16/32 or endless, bpm ±5, click
on/off, beat dots in time with the heard click, the next chord written underneath or marked with dots on the
keys for the visual tiers, a chip per judged chord and a summary with a tempo suggestion. A clean timed answer
(right notes, within 0.25 beat, spread within 0.25 beat) is what steps an item up. Tested by unit tests and a
headless run; the headless key presses carry 30-100 ms of their own lag, so the accuracy of the timing itself
is unchecked until a real MIDI keyboard is used. Learning stays untimed (user, 2026-12-09: "when learning chords the last thing you want is time pressure"):
"Wait for me" is the default, and metronome mode asks only for chords past the lit-keys tier
(`mastery.js readyForTempo`); a chord that drops back to lit keys leaves the metronome until it is learned
again untimed. Not yet: velocity, sequences in tempo (phase 1 material),
the automatic tempo ladder, the trouble-spot loop.

**Scales on the beat, and the tempo ladder (2026-12-23).** The scale card has "Wait for me / On the beat". On the
beat: four beats of count-in, then 1 to 4 notes a beat, each judged against the click.
- `src/app/session/timedLine.js` (pure): a LINE is steps `{ midis, at, places? }`, pitches due on beats. It knows no
  instrument. Each press goes to the nearest note of its pitch inside a window that narrows with speed; the rest are
  missed or extra. Any octave past the lit keys, but one octave for the whole line. A pass is clean (everything
  played, nothing extra, 9 in 10 in time), rough, or fair; an even run that is all to one side of the beat is a lean
  (setup delay or habit: the card points to Key delay), never rough. The worst few notes in a row are the trouble
  spot, named with the thumb crossing if there is one.
- `tempoLadder.js`: each pattern in each key has its own tempo per notes-a-beat, kept in its record (`tempo`): up 5
  after a clean pass until the target, back 5 after two rough ones in a row. Every change is written on the card, and
  "Climb to the target" switches it off. At the target it stops and says so.
- `src/practice/useTimedLine.js` runs the clock, the clicks and the rounds, also instrument-free.
- "Loop the trouble spot" plays only the notes around it, 10 bpm slower, 5 up per clean round, until they hold at full
  tempo; it moves neither the pattern's record nor its tempo.
- "Quiet bars": every second bar without click or lights, after the count-in and a first bar with them.
- Direction is its own choice (`motions.js`): up and down, up, down, down and up, for every pattern and hand.
Open: touch drills, scales in sessions.

### Phase 3: Harmony and transposition (M)

- Progressions as drills: ii-V-I, I-vi-IV-V, the generator's progressions, around the circle of fifths or in
  random keys, at tier 5b (numerals in a key) as the target.
- Inversions on request; **voice-leading score**: total semitone movement compared with `voiceLead`'s
  smoothest path.
- Cadences and borrowed chords as later item sets.

Done when "ii-V-I in all 12 keys, smooth voicing" runs in wait and timed modes with a voice-leading score.

### Phase 4: The band and the ear (M-L)

- The generator as backing (drums, bass, a soft pad, no lead) in the drill's key and tempo, with
  `settings.push` held low.
- **Comping**: play the chord on each change (tiers 4 to 5b over a running band).
- **Call and response**: the band plays a phrase from its plan, the player answers it, then answers it in
  another key. Tier 0 (by ear) for chords and short lines.
- **Free mode** (from the Session plan): in-scale, chord tone on the change, 3rd and 7th guide tones.

Done when a ii-V-I comping drill over the band scores chord changes in time, and call and response judges a
played-back phrase.

### Phase 5: Scheduling and reflection (M)

- **Spaced review**: items fall due by box (1, 2, 4, 8 ... days); a session draws from due items first.
- **Mixed sessions** across families and keys, with the in-session score shown beside the retest score.
- **Next-day retest** as the headline progress number.
- **Plan and reflect**: a goal at the start, a prediction before each scored take, an automatic diary (what
  was practised, tiers moved, trouble spots).
- **Quests**: levels and milestones through `emitQuest`, once the quest system is committed.

Done when a week of short sessions builds a review queue and a diary that read sensibly.

**Sessions started 2026-12-09**, shaped by the user: one session whenever there is time,
nothing tied to days, no accounts, light progress tracking. A session is 5, 10, 15 or 30 minutes on the drill
picked above (locked while it runs) and always has the same shape (`sessionPlan.js`):
recall (chords seen longest ago first, no hints), learn (Wait for me, mixed, chords still being learned plus at
most 2-4 new ones; the limit is new material, not rounds), tempo (metronome runs of learned chords, not in 5
minutes, skipped until two chords are past lit keys), close (summary, last session's clean % beside this one, an
optional one-line note shown at the next start). Splits 1/4/0, 2/5/3, 3/7/5, 5/14/11 minutes; a block with
nothing to do gives its time to learn. The clock counts only while playing (a key in the last 20 s or a run
going), a block ends after the chord or run in progress, and "On to ..." / "End session" skip ahead.
Progress lives in localStorage with the records: the last 100 sessions plus running totals, chords met / ready
for the metronome / at the top, no streaks or reminders; "Save a backup" / "Load a backup" move it to another
browser as a JSON file. No study gives a minute target (Wiseheart et al. 2017 found no spacing effect in piano
learning); the shape rests on sleep consolidation (Simmons 2011), interleaving and recall-before-relearn.
Spaced review by box intervals is not built: recall's oldest-first order stands in for it.

**Shape and context (2026-12-09, user's call).** Progress has two layers (`mastery.js`): the hand shape
(`chords.js shapeId`, the chord's pitch classes, so C major is one shape whether it is I in C, IV in G or ♭VII
in D Dorian, and whatever the spelling) owns lit keys and chord in one octave; the chord in its key and mode owns
build from the root, names, symbol and numeral. A chord met in a new key starts where its shape is, so only new
shapes start from lit keys. Misses in a key stop at the context floor and never push the shape back.
The metronome's readiness reads the shape. Old per-chord records migrate on load and on loading a backup.
**Named inversions (2026-12-09).** Drill setting Inversions: "Any voicing" (as before) or "Named inversions":
every chord in root position and each inversion (21 triads, 28 sevenths per key, a grid row per inversion). Each
inversion is its own hand shape (`shape|0.4.7|1`), so the lower tiers are learned once per inversion across
keys. Judge mode 'inversion' (`judge.js`): the chord's notes, each once, within an octave, the named tone lowest;
a miss names the wrong lowest note or the spread. Cues: the voicing lit or outlined in order, names from the
lowest up, slash symbols (C/E), figured numerals (I⁶, V⁶₄, V⁶₅, ii⁴₂). With Left hand "None" a left-hand
bass note breaks the shape. Open: the nearest-inversion drill (voice leading through a progression).

**Left hand (2026-12-09).** Drill setting Left hand: None, Root below, or (with named inversions) Slash bass
below. Judge mode 'hands': the lowest key is the left hand (an octave doubling above it is fine) and must be
the root, or for the slash bass the inversion's lowest tone; the keys above are the right hand, judged as any
voicing or as the named inversion. Root below with a right-hand inversion is the lead-sheet way to play: the
cue at the symbol and numeral tiers is the plain chord (C, I) with "left hand: the root · right hand: 1st
inversion"; with the slash bass it is C/E or I⁶. Items and shapes are separate per left-hand setting
(`chord|…|inv|root`, `shape|…|inv|Lroot`). The lit-keys tiers show the left hand's key an octave or more below
the right hand, edged amber and tagged L. A miss says "Add the left hand" when the right hand alone was right,
or names the wrong left-hand note. Open: judging bass movement in the metronome mode.

**Lessons and the scale explorer (2026-12-10).** Asked for after a first look: chords introduced before they
are drilled, the way vocabulary apps introduce a word before quizzing it, and a way to explore the current
scale. `lessons.js` builds a lesson as pages:
- the intervals a chord is built from, the radicals (minor third, major third, perfect fifth): what each is,
  then playing it from another note of the key. Every chord here is stacked thirds, so after the first chord
  usually no new interval is needed; the chord page says what it is built from ("M3 + m3");
- ideas the first time they come up: what a chord is, the chords of a key and numerals, sevenths, inversions,
  two hands;
- the chord's shape: its notes and intervals in colour, its quality, and its fingering (triads 1 3 5, first
  inversion 1 2 5; sevenths 1 2 3 5 / 1 2 4 5; left hand 5), finger numbers drawn on the keys;
- where it sits in the key (degree, numeral, accidentals against major), then playing it once.

What has been taught is kept by id (`interval|4`, `concept|triad`, the shape id, the item id) under `lessons` in
localStorage and in backups, so a known shape met in a new key gets only the key page and the play page.
The drill only asks chords that have had their lesson; the Lessons tab takes the next three of the drill, a
session's learn block opens a lesson inline for a chord new to the player, and the grid shows the rest
dashed (click: its lesson). Progress from before lessons counts as taught (`_legacy`).
The "Explore the scale" tab shows the key's notes, its W/H steps, each degree against major (♭3 ♭7 in Dorian),
the chord on each degree (click: lit on the keys, Play sounds it), and a mode's parent scale.

**Interval drill (2026-12-10).** Drill setting Practise: Chords or Intervals. For intervals the player picks
what to practise: which intervals (chips, m2 to P8), direction (up, down, both), how (together; one after the
other; a run, each note the interval from the last, C E G♯ C), and start notes (the key's, or all twelve).
`intervals.js`: an item is a skill (`iv|run|up|4`) with its own record, the start note drawn per prompt. Ladder:
lit keys, count the half steps (start lit, the steps numbered), from the lit key, names only. Judge: together
passes when the two right keys are held (the start note at the right end); apart and runs check each key down
against the last, and the first wrong one ends the try with what it was ("that was a minor third; a major
third is 4"). Notes are spelled by letter (a minor third up from G is B♭). Each interval gets a lesson first
(all twelve now have one). Sessions still run the chord drill only.
Open: sessions for intervals; unlocking a chord when its intervals are learned, not only introduced.

**Lessons first and key delay (2026-12-14).** A "Lessons first" setting (on by default): off, every chord and
interval is asked straight away and the lessons stay in their tab. A Key delay tab measures how late presses
arrive: tap along to a 90 bpm click for 16 beats, and the median gap from click to tap (strays more than a
third of a beat off left out; `runTiming.js calibrate`) is saved per input (MIDI, computer keys, on-screen keys,
localStorage `keyDelay`, also editable by hand). Metronome mode takes it off each press before judging. It
includes the player's own habit of tapping ahead, which is the point: "on the beat" is judged as they hear it.

### Phase 6: The reading track (L)

- A staff renderer (a library such as VexFlow, or a small own renderer for grand staff, key signatures,
  simple rhythms).
- Tier 6 for chords and scales.
- **Sight-reading generator**: endless fresh, easy material built only from the player's mastered movements;
  judged on accuracy and on keeping going (no stopping to fix).
- Later, a combined stage: reading with the band (accompanying), the strongest predictor of reading skill.

Done when a player can read generated four-bar pieces at a set level and see accuracy and continuity scores.

## 5b. Songs and notation (planned 2026-12-15)

User, 2026-12-15: practising real pieces is a core part of learning; songs should be graded, drawn from free
libraries, and practised falling-notes style, one key at a time, or from the score, which needs proper staff
notation on the page.

**Sources** (license per piece, shown with the song):
- **Built in**: a starter set of public-domain compositions encoded here (folk tunes, Beethoven, Bach /
  Petzold, Schumann's Album for the Young ...), simplified where marked. Ours to ship.
- **Import**: a `.mid` or MusicXML file the player has. Stays in the browser.
- **Mutopia Project** (LilyPond, PDF and MIDI per piece; each piece's license is CC BY, CC BY-SA or public
  domain, composer and editor dead 70+ years): the natural first library to browse; downloads stay a user
  action unless the player asks for more.
- **PDMX** (Long et al. 2024: about 250k public-domain or CC0 MusicXML scores from MuseScore, with a MuseScore
  complexity value 0-3; use the `no_license_conflict` subset): large, uneven, MusicXML (so it carries
  spelling, hands and fingering when the uploader entered them). A later, offline-built index rather than a live
  dependency.
- Not Lakh MIDI or similar pop collections: mostly copyrighted songs.

**Difficulty**: our own estimate on a 1-9 scale, so it matches the Henle levels the research uses (CIPI,
Ramoneda et al. 2024: 652 pieces with Henle levels; the best score-based models reach about 40% balanced
accuracy, so a level is a guide, not a verdict). Features per hand: notes per second at the marked tempo, the
share of chords and their size, the widest stretch inside one hand, leaps, the range, accidentals outside the
key, rhythmic variety (distinct durations, syncopation, tuplets), and hands together vs alone. A source's own
grade (Henle level, syllabus grade, PDMX complexity) is shown beside ours when known. Recommendation: songs one
level above the player's comfortable level, with the player's level inferred from the songs and drills they
pass cleanly.

**Ways to practise a song** (every one: right hand, left hand or both; a loop over chosen bars; tempo as a
percentage; the other hand can sound along):
1. **Wait for me** (one step at a time): the next chord or note waits until it is played. Wrong notes are
   counted but do not block. Per-bar accuracy marks the trouble spots.
2. **Falling notes**: the piano-hero view in time with a count-in; each note judged early, late or missed
   (the metronome mode's judge), the next notes coloured by finger or hand.
3. **From the score**: the grand staff with a cursor, in wait or timed mode, and the falling notes hidden.
   This is the reading track's tier 6 for real music.
Loop and slow-down follow the trouble-spot rule from phase 2: the worst bars are looped slower until clean,
then widened and sped back up.

**Notation**: VexFlow 5 (MIT, its Bravura font bundled, no CDN): grand staff, key and time signatures, notes
quantised to the beat grid (16ths and eighth triplets), rests, ties across bar lines, chords per hand, ledger
lines, a cursor and per-note colouring. Built so the drills can use it too (scales, chords and intervals on the
staff: the cue ladder's tier 6). MusicXML import keeps the file's spelling; MIDI import spells notes from the
key signature.

**Hands from a MIDI file**: two tracks or two channels become right and left; one track is split by a
moving split point (each note goes to the hand whose recent notes are nearer, with a span limit per hand).

**Phases**: (a) song model, MIDI import, difficulty estimate, a built-in starter set, wait mode with the
staff and a piano roll; (b) the falling-notes view in time, loops and tempo, trouble bars; (c) MusicXML
import; a Mutopia browser; recommendations by level; (d) staff cues in the drills (tier 6), sight-reading.

**Built (a), 2026-12-15** (src/practice/songs, Practise: Songs). Five built-in pieces (Au clair de la lune,
Twinkle, Ode to Joy, the Minuet in G, the opening of Für Elise), written in a small text format (model.js) and
tested so that every bar adds up. MIDI import (midiFile.js): format 0 and 1, tempo, time and key signature,
timing snapped to 16ths and triplets, hands from two tracks or channels or split by register; kept in
localStorage. Difficulty 1-9 (difficulty.js) from note rate, chords, stretches, leaps, notes outside the key,
rhythm and how independent the hands are, with the reasons shown; calibrated on the starter set only
(1, 1, 2, 2, 4). Wait mode (songPlay.js): any order within a step, wrong notes counted per bar but not
blocking, the other hand sounding along at the chosen tempo; at the end, clean bars and up to three trouble
bars, each a button that loops bars around it; best per song, hands and bar range. Score.jsx draws the grand
staff with VexFlow (loaded on first use) with a cursor, missed chords in red, the other hand grey; SongRoll.jsx
shows falling notes over the keyboard that slide to each step.

**Built (b), 2026-12-15**: Play "In time" (timedSong.js, TimedSong.jsx). A bar of count-in (an upbeat starts
where it falls in the bar), the metronome per written beat, the notes falling at the tempo. Each press matches
the nearest note of its pitch within 250 ms; a note unplayed when its window closes is missed, a press that
matches nothing is extra, a hit more than 130 ms off counts against its bar. Live: hits green and misses red
in the falling notes, misses red on the score, the last offset. A pass ends with clean bars, notes played and
on time, the average lean early or late, and up to three trouble bars to loop. Repeat goes round again;
"Speed up when clean" adds a notch of tempo (50-100% in tens) after each clean pass. The other hand sounds on
its beat; the key delay (Key delay tab) is taken off each press. Best per range kept apart from wait mode,
with the fastest clean tempo.

**Built (c), 2026-12-15**: MusicXML import (musicXml.js): partwise .musicxml/.xml and compressed .mxl (fflate),
the two-staff part as the hands (else two parts by register, else a split), ties joined, grace and cue notes
left out, backup/forward, upbeat from a short or implicit first bar, tempo from <sound> or the metronome mark;
repeats are played once as written. MIDI files with more than two tracks (LilyPond writes one per voice) are
parted into hands where the tracks' average pitches are furthest apart. The Mutopia browser
(MutopiaBrowser.jsx, "Find a piece…"): 576 solo keyboard pieces (tools/mutopiaCatalog.mjs, from Mutopia's
search table) each with an estimated level, length and bar count from its MIDI file (tools/mutopiaLevels.mjs,
files cached in .tmp/mutopia); search, level range, style, licence, order; "Practise" fetches the MIDI file
through the dev server's /mutopia/ftp proxy (vite.config.js; Mutopia sends no CORS headers) and opens the first
8 bars; a link to the printed PDF. Levels against known grades: Schumann Op. 68/1 at 2, the Bach minuets at 2,
BWV 846 prelude 4 and fugue 7, the whole Für Elise 6, Satie's Gymnopédies 5 and Debussy's first Arabesque 8
(about a level high). The proxy only exists on the dev and preview servers.

**Built (d), 2026-12-15**: Fingering for a whole song (songFingering.js), per hand: the scale drill's dynamic
programme over the song's steps, with chords (fingers in order across the hand, each neighbouring pair costed
by its relaxed span), whole-hand shifts as an alternative to any move (cheaper over a rest; the same finger
reused within reach costs), 5 at the outer end of what is near, no crossing straight after a leap, crossings
over a fourth or more kept for where nothing else fits. Shown on the score (above the treble, below the bass,
for the hands played) and on the lit keys; a "Fingering" checkbox. It matches printed editions on the Minuet in
G and the opening of Für Elise (tested). "What next?" (recommend.js, WhatNext.jsx): your level is the hardest
piece played clean (85% of a run's bars) over 90% of its bars, the right hand's own when you mostly play it
alone; per started piece the next step (bars still going wrong, the next eight bars, both hands, in time at
70% then a notch faster); four new pieces at that level or half a level above, short ones first, one per
composer, from the built-in set and the Mutopia catalogue. Progress entries now carry the level they were
played at. Mutopia mirror (tools/mutopiaMirror.mjs): every catalogued piece's MIDI file (7 MB, committed) and
A4 PDF (about 85 MB, git-ignored) under practice/mutopia/ftp/; the dev and preview servers serve them first and
only go to the site for a missing file; a local `vite build` copies them into dist/. Not yet: a check of the
Minuet and Für Elise encodings against a printed edition.

**Reworked 2026-12-15 after playing it** (user: punishing, uninspired, inconsistent menus, intervals out of key):
- One top bar for every drill (Practise, Key, Scale family, Mode, Note names); each drill's own options sit in a
  panel at the side. Wrong keys in scales are slips you play on through.
- Scale card: pattern tabs (shift-click to mix), note chips with name and finger, the run on a staff with
  fingering. Arpeggios on I, I IV V or every degree; triads or sevenths; from root, 3rd, 5th or 7th; straight,
  broken or Alberti (fingered like songs). The timing strip shows each note early or late against a steady pulse.
- Intervals: "Stay in the key" (no G♯ in C major; a run climbs by the key's own thirds, C E G B, judged note by
  note) and "Carry on from the last note" (the next interval starts where you ended, turning round at the edge of
  C4 to F5). A staff shows this interval and the next, faint, and an "Up next" line names it.
- Chords: Order "A progression" (I IV V I, pop, doo-wop, ii V I, turnaround, Pachelbel, circle of fifths,
  12-bar blues), each chord lit in the inversion nearest the one before. A staff and "Up next" show the next
  chord. Chords on the beat no longer need learning in Wait for me first ("only learned chords" brings it back).
- No dropdowns: button rows. What to practise sits on each card; the side keeps only Practice (how it runs) and
  Show (what is drawn). A wrong answer does not change the card's height.
- The help level is the player's: a Help row on every card picks any level, easier or harder. Three clean
  answers in a row offer less help, a few misses offer more; the level never changes on its own. Half-step
  counts and playing order on the keys are square tags, so they are not read as finger numbers.

## 6. Guitar and bass

Added 2026-12-09. The research rules (section 1), the two tracks, the architecture and the scheduler apply
unchanged; this section says what differs. Input detection itself is
[SESSION_MODE_PLAN.md](SESSION_MODE_PLAN.md) stages 0, 3 and 4 (`/input`, built, untried on a real
instrument).

**Judge pitches, not strings** (user's decision, 2026-12-09). A note counts if its pitch is right, whatever
string or fret it was played on. A player who finds an easier fingering for the requested notes has done
something useful, not wrong, so nothing is lost by allowing it, and the detector never has to guess the
string. The shown position is a suggestion and the cue, not a rule. Tier 2 and up accept any octave, as on
piano.

**What changes per drill family:**

| Piano | Guitar and bass |
|---|---|
| Cue ladder | Exact fret dots → chord tones in the position box → scale notes in the box → note names → chord symbol → numeral in a key → tab. Staff notation is optional, in the reading track only. |
| Item = family × key × variant | The same, plus the **position** the cue shows (CAGED or 3-notes-per-string), since each position is a different shape to learn; pitch judging lets the player leave it. |
| Scales and patterns | The same orders, shown in one position; plus **shift drills** that join two positions. |
| Chords, inversions | Grips (guitar), string sets for inversions; arpeggios and double stops on bass (`positions.js` has them). Chords from audio are checked as a 0-1 confidence (Session Stage 4), so chord items step up on rhythm and a confidence threshold, not on exact notes. |
| Evenness | Onset spread from detected onsets; amplitude spread instead of velocity, scored more loosely. |
| Touch drills | Accents only; fine dynamics are not judged from audio. |
| Voice-leading score | Guitar comping, with the smooth path limited to playable grips (`heroFingering.js`). |
| Hands | No hand split. Picking technique (alternate, economy, legato) cannot be heard reliably: a self-chosen setting, not a score. |

**Bass:** time is the main skill, so the timed judge, metronome dropout and the backing band come before
the cue ladder: locking with the kick, playing on, ahead of or behind the beat, ghost notes, root-fifth-octave
and approach-note lines over changes. Low notes (E1, 41 Hz) are slow to detect: judge timing on the onset and
fill in the pitch after (Session plan risk).

**A shortcut:** a guitar with MIDI out (hex pickup) gives exact notes and runs the piano judge almost as is.

**Already in bgm:** `src/input/` (pitch, onsets, chroma, `positions.js`, `exercise.js`, `Fretboard.jsx`),
`MiniFretboard.jsx`, `heroFingering.js`, the fret-number highway in HeroView, `chordFingering.js`.

**Order:** piano Phases 0-2 build the shared judge and mastery store on MIDI. Guitar and bass then add a
pitch-only audio source to the note stream, the fretboard cue styles (exact dots, box outline, dimmed scale
notes) and the position in the item key. Their drill sets can be built while detection is tuned on real DI
takes. Done when a DI guitar runs the chord ladder and a scale in a position, with scores close to the same
drill played on MIDI.

### Guitar and bass in the scale drill (built 2026-12-23)

Scales, "On: Piano / Guitar / Bass". Same help levels, judges, tempo ladder and trouble-spot loop as the piano.

**The source** (`useInstrumentInput.js`): the `/input` detector, loaded when connected, feeding the note stream as
`guitar` or `bass`, with the device, channel and detector settings saved on `/input`.
- `src/input/clock.js` dates a pluck on the page's clock from the promptest block of the last 1.2 s. Short on purpose: an
  audio hiccup loses samples and moves the true offset for good.
- `noteStream.cancel` takes back a ghost touch or a misread attack; both judges undo it.
- Key delay has its own row for guitar and bass: connect in the scale drill, then measure there.
- The input's AudioContext plays a constant at -120 dB. One that puts out only zeros is taken off the sound card after
  about 30 s and run by a timer; measured, it then ran a third slow and lost input. `/input` had this too.

**The runs** (`frets.js`): a pattern × direction × path. Paths: a position, a diagonal, an octave along one string, a
shift (up one position, down the next). Whole scale or the pentatonic inside it; one position or string, or all in
turn, each with its own record. Arpeggios are the chord's notes wherever they fall in the shape.

**The picture**: the neck in place of the keys (next note ringed, a wrong one red), and a staff, a tab, or both
(`Score.jsx` `tab`), written an octave above where it sounds, the cursor and missed notes on both. Trouble spots name
the string change or the shift.

Checked with synthetic plucks through the real page, not yet with an instrument.

**Next:** chords by strum from the existing chord check; tab for songs; bends, slides, hammer-ons and picking marks on
the tab (shown, not judged). `/input` stays as the bench for tuning the detector.

## 6b. Built 2026-12-23 to 26

- **Sessions for everything** (`sessionPlan.js` `sessionItem`): scales, intervals and guitar or bass drills are session
  steps like chords and songs, each with its own record.
- **Backing band** (`backing.js`, `BandBar.jsx`): drums and bass under timed chord and strum runs, following the chords,
  and **Play along** (`JamView.jsx`), a progression to improvise over, not judged.
- **Strummed guitar chords** (`strums.js`, `StrumDrill.jsx`): the microphone hears whether the chord was right and, on the
  beat, whether it was in time; a wrong strum is shown string by string. Passes at 0.7 of the match (`/input` uses 0.85,
  which refused 61 of 345 correct synthesised grips; 0.7 refuses one). It hears poorly when a string that should be muted
  rings with a note the chord has anyway (about 42% get through); the card says so.
- **Progressions through all keys** (`voiceLeading.js`, `ProgressionBoard.jsx`): scored on right chords and on how little
  the hand moves, against the closest shape there is. Key order up in fourths, fifths, semitones or at random.

Checked with synthetic plucks and simulated keys through the real page, not with an instrument.

## 6c. The neck in its own right, 2026-12-30

- **One instrument for the page** (`PracticePage.jsx` `withInstrument`): Piano, Guitar or Bass in the header, handed on to
  every drill. Songs are for the piano; the bass has no strummed chords.
- **Tab, not a staff** (`NeckRun.jsx`): frets on strings in the neck's colours, names and suggested fingers under them,
  groups boxed. The neck is always drawn whole, nut at the left, so fret 0 never moves. The staff is a switch, off by default.
- **Fingers** (`frets.js` `withFingers`): the cheapest way up the shape, a finger per fret with a reach where needed.
- **Patterns for the neck** (`NECK_PATTERNS`): whole shape, root to root, one chord, chord changes (four notes a chord
  through a progression inside the shape), and the step patterns, kept to an octave with the current group picked out.
- **Intervals on the neck**, one note after the other, and the scale explorer on the neck.

**Chord changes, reworked the same day** (`changes.js`, `neckFingers.js`). *In a line*: four notes a chord, each chord carrying on from the last,
turning at the edges of the shape, or only up (or down), each chord starting above (below) where the last one started, and on its own root where the line begins or starts over; on all strings or a set of four. *Voice led*: each chord a close triad (or a seventh with
its second voice from the top dropped an octave) on three or four neighbouring strings, in the inversion that moves least from the last, pulled to a chosen fret. A progression can run 1, 2 or 4 rounds
without a stop, and the next run starts from where the last ended. No note twice running (a line along one string aside). Fingers come from the notes
actually played: a cheapest path over hand positions for lines, whole grips for voiced chords (only index and ring lie flat).

**Strummed chords, reworked the same day** (`strums.js`, `StrumDrill.jsx`, `ChordSheet.jsx`). Each chord takes the grip easiest to reach from the one before
(hand travel, fingers that stay, how hard the shape is), kept around a chosen fret, and keeps that grip for the whole drill (`gripBook`). Full chords, or small ones on
three or four strings, voice led. The next chord is picked ahead and shown as a chord box and faintly on the neck. A sheet under the neck has every chord as a box and as tab;
from it: all of the progression, one change, or one chord. A touch that leaves the strings quieter than before (the hand muting), or far fainter than the last right strum, is not
judged (`isStrum`; the engine's `chordCheck` carries the level `before` and `after`).

**Inputs**: MIDI is the piano's, the audio input the guitar's and bass's; each shows only its own. Both connect again by themselves on the next visit where the
browser still allows it (MIDI: "allow on every visit"), and a guitar input also when it is plugged in later. Disconnect turns that off.
"Show input" opens the input view under the neck (`InputView.jsx`, its parts shared with /input in `input/Monitor.jsx`): a tuner, the notes in the
sound, the pitch trace and the detector's settings, saved with /input's. While "Tune the strings" is on, nothing played is judged.

## 7. Testing

- Everything that judges is pure and unit-tested with simulated note streams: early and late notes,
  chords played as slight spreads, wrong octaves, held notes, pedal.
- Timing checks use synthetic takes with a planted unevenness or drift.
- No audio rendering is needed until Phase 4; the backing band reuses the generator's existing checks.
- Each phase ends with the user trying it on the dev server with a real MIDI keyboard.

## 8. Risks and open questions

- **Where it lives**: its own `/practice` page (proposed) or a mode of the main app. The page keeps the
  calm-listening app untouched; linking it from the main page can come later.
- **Latency**: MIDI-to-audio-clock mapping and output latency differ per device. A tap-along calibration
  may be needed for timed scores.
- **Hand separation** is heuristic; crossed hands and close spreads will confuse it.
- **Chords played as spreads**: a chord counts once all its notes are down within a small window (about 80 ms,
  to tune); the window must not swallow fast broken chords.
- **Phones** are out of scope (CPU, and MIDI on phones is rare).
- **Order with Session Mode**: the shared core is built here first; guitar and bass then add their
  sources to it.

## Sources

- Duke, Simmons & Cash 2009, summaries: https://musicmark.org.uk/news/8-things-top-practicers-do-differently, https://www.structural-learning.com/research-briefings/practise-the-hard-bit
- Deliberate practice: https://pubmed.ncbi.nlm.nih.gov/8945787/, https://journals.sagepub.com/doi/abs/10.1177/0956797610373933, https://pmc.ncbi.nlm.nih.gov/articles/PMC7461852
- Interleaving: https://www.frontiersin.org/article/10.3389/fpsyg.2016.01251, https://ir.lib.uwo.ca/psychd_uht/42
- Feedback and guidance: https://pmc.ncbi.nlm.nih.gov/articles/PMC5486555, https://arxiv.org/html/2603.06253v1, https://www.biorxiv.org/content/10.1101/2025.10.23.683818.full.pdf
- Sleep and spacing: https://pmc.ncbi.nlm.nih.gov/articles/PMC4966959, https://apexlab.uchicago.edu/docs/papers/SleepConsolidation.pdf, https://blog.smu.edu/research/?p=5527, https://repositories.lib.utexas.edu/handle/2152/3023
- Sight-reading: https://edisciplinas.usp.br/pluginfile.php/5556036/mod_resource/content/0/Artigo-KopiezLee-DynamicModelSightReading-2006.pdf, https://eldorado.tu-dortmund.de/items/ae75f7dc-15ae-401a-a35a-92532a600590/full
- Tempo, chunking, variability: https://pmc.ncbi.nlm.nih.gov/articles/PMC3499913, https://pmc.ncbi.nlm.nih.gov/articles/PMC5832267, https://doi.org/10.3389%2Ffnhum.2014.00598, https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4656827/, https://www.mcgill.ca/spl/files/spl/PalmerMeyer2000.pdf
- Ear and improvisation: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5105996/, https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2021.757052/pdf
- Self-regulated learning: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5006062/, https://pmc.ncbi.nlm.nih.gov/articles/PMC12734040
- Synchronisation: https://link.springer.com/10.1186/s40101-023-00327-2
