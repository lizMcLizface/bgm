//! A Prophet '08 / Rev2-inspired polysynth, one layer (phase 1 of docs/PROPHET08_RESEARCH.md).
//! Per voice: two oscillators (off, saw, saw+tri, triangle, pulse, with shape mod), a Rev2
//! sub-octave square and white noise → a 2- or 4-pole low-pass (Osc 1 can modulate the cutoff
//! at audio rate) → VCA → pan. Three DADSR envelopes (filter, amplifier, Env 3 with repeat) and
//! four LFOs run in every voice, and a modulation bus routes them, the eight free slots and the five controller routes onto one list of destinations, numbered as the
//! '08 numbers them, with the Rev2's additions after. Always the Rev2's full set (the '08 switch is gone).
//! Envelope, LFO and glide times follow the Oracle 5's Prophet-5 laws (the user's decision);
//! modulation depths, the cutoff law and the drift depth are estimates.
use crate::alloc::{choose, KeyStack, Slot};
use crate::dsp::*;

pub const VOICES: usize = 16;
pub const PARAMS: usize = 137;
const TICK: usize = 16;
const LFOS: usize = 4;
const SLOTS: usize = 8;
const SOURCES: usize = 23;
pub const DESTS: usize = 53;

pub mod id {
    // id 0 was the '08/Rev2 switch: unused now, and the ids after it keep their numbers
    pub const O1_FREQ: usize = 1;
    pub const O1_FINE: usize = 2;
    pub const O1_SHAPE: usize = 3;
    pub const O1_MOD: usize = 4;
    pub const O1_GLIDE: usize = 5;
    pub const O1_KEY: usize = 6;
    pub const O2_FREQ: usize = 7;
    pub const O2_FINE: usize = 8;
    pub const O2_SHAPE: usize = 9;
    pub const O2_MOD: usize = 10;
    pub const O2_GLIDE: usize = 11;
    pub const O2_KEY: usize = 12;
    pub const SYNC: usize = 13;
    pub const SUB: usize = 14;
    pub const OSC_MIX: usize = 15;
    pub const NOISE: usize = 16;
    pub const SLOP: usize = 17;
    pub const GLIDE_MODE: usize = 18;
    pub const OSC_RESET: usize = 19;
    pub const BEND_RANGE: usize = 20;
    pub const CUTOFF: usize = 21;
    pub const RES: usize = 22;
    pub const POLES: usize = 23;
    pub const F_ENV: usize = 24;
    pub const F_VEL: usize = 25;
    pub const F_KEY: usize = 26;
    pub const AUDIO_MOD: usize = 27;
    /// Delay, attack, decay, sustain, release from here, for each envelope.
    pub const F_DELAY: usize = 28;
    pub const VCA_LEVEL: usize = 33;
    pub const A_ENV: usize = 34;
    pub const A_VEL: usize = 35;
    pub const PAN_SPREAD: usize = 36;
    pub const VOLUME: usize = 37;
    pub const A_DELAY: usize = 38;
    pub const E3_DEST: usize = 43;
    pub const E3_AMT: usize = 44;
    pub const E3_VEL: usize = 45;
    pub const E3_DELAY: usize = 46;
    pub const E3_REPEAT: usize = 51;
    /// LFO n (0–3) at LFO + 7n: rate (Hz), sync, division, shape, amount, destination, key sync.
    pub const LFO: usize = 52;
    /// Slot n (0–7) at SLOT + 3n: source, amount, destination.
    pub const SLOT: usize = 80;
    /// Controller routes, amount then destination: wheel, pressure, breath, velocity, foot.
    pub const CTRL: usize = 104;
    pub const UNISON: usize = 114;
    pub const UNI_VOICES: usize = 115;
    pub const UNI_DETUNE: usize = 116;
    pub const KEY_MODE: usize = 117;
    pub const VOICES: usize = 118;
    pub const OVERSAMPLE: usize = 119;
    pub const BPM: usize = 120;
    /// Clock division (13, '08 order), then the arpeggiator: on, mode, octaves, repeats, latch.
    pub const CLOCK_DIV: usize = 121;
    pub const ARP: usize = 122;
    pub const ARP_MODE: usize = 123;
    pub const ARP_RANGE: usize = 124;
    pub const ARP_REPEATS: usize = 125;
    pub const ARP_LATCH: usize = 126;
    /// The gated sequencer: on, trigger mode, then each track's destination and (Rev2) slew.
    pub const SEQ: usize = 127;
    pub const SEQ_TRIGGER: usize = 128;
    pub const SEQ_DEST: usize = 129;
    pub const SEQ_SLEW: usize = 133;
}

/// Modulation destinations: 0–43 as the '08 numbers them, then the Rev2's additions.
#[allow(dead_code)]
pub mod dest {
    pub const OSC1_FREQ: usize = 1;
    pub const OSC2_FREQ: usize = 2;
    pub const OSC_FREQ: usize = 3;
    pub const OSC_MIX: usize = 4;
    pub const NOISE: usize = 5;
    pub const OSC1_SHAPE: usize = 6;
    pub const OSC2_SHAPE: usize = 7;
    pub const OSC_SHAPE: usize = 8;
    pub const CUTOFF: usize = 9;
    pub const RES: usize = 10;
    pub const AUDIO_MOD: usize = 11;
    pub const VCA: usize = 12;
    pub const PAN: usize = 13;
    pub const LFO_FREQ: usize = 14;
    pub const LFO_ALL_FREQ: usize = 18;
    pub const LFO_AMT: usize = 19;
    pub const LFO_ALL_AMT: usize = 23;
    /// Filter, amplifier and Env 3 amounts, then all three.
    pub const ENV_AMT: usize = 24;
    pub const ENV_ALL_AMT: usize = 27;
    pub const ATTACK: usize = 28;
    pub const DECAY: usize = 32;
    pub const RELEASE: usize = 36;
    pub const MOD_AMT: usize = 40;
    pub const MOD5_AMT: usize = 44;
    pub const SUB: usize = 48;
    pub const SLOP: usize = 49;
}

/// Modulation sources, numbered as the '08 numbers them; DC and the audio output are the Rev2's.
mod src {
    pub const LFO: usize = 5;
    pub const FILTER_ENV: usize = 9;
    pub const AMP_ENV: usize = 10;
    pub const ENV3: usize = 11;
    pub const BEND: usize = 12;
    pub const WHEEL: usize = 13;
    pub const PRESSURE: usize = 14;
    pub const BREATH: usize = 15;
    pub const FOOT: usize = 16;
    pub const EXPRESSION: usize = 17;
    pub const VELOCITY: usize = 18;
    pub const NOTE: usize = 19;
    pub const NOISE: usize = 20;
    pub const DC: usize = 21;
    pub const AUDIO: usize = 22;
}

const DEFAULTS: [(usize, f32); 35] = [
    (id::CLOCK_DIV, 6.), (id::ARP_RANGE, 1.), (id::ARP_REPEATS, 1.),
    (id::O1_SHAPE, 1.), (id::O1_KEY, 1.), (id::O2_SHAPE, 1.), (id::O2_FINE, 6.), (id::O2_KEY, 1.),
    (id::OSC_MIX, 0.5), (id::SLOP, 0.02), (id::BEND_RANGE, 2.), (id::CUTOFF, 2400.), (id::RES, 0.1), (id::POLES, 1.),
    (id::F_ENV, 0.35), (id::F_VEL, 0.4), (id::F_KEY, 0.5), (id::F_DELAY + 1, 0.0029), (id::F_DELAY + 2, 0.6),
    (id::F_DELAY + 3, 0.3), (id::F_DELAY + 4, 0.4), (id::A_ENV, 1.), (id::A_VEL, 0.4), (id::PAN_SPREAD, 0.3),
    (id::VOLUME, 0.6), (id::A_DELAY + 1, 0.0029), (id::A_DELAY + 2, 0.8), (id::A_DELAY + 3, 0.9), (id::A_DELAY + 4, 0.35),
    (id::UNI_VOICES, 4.), (id::UNI_DETUNE, 0.25), (id::KEY_MODE, 4.), (id::VOICES, 8.), (id::OVERSAMPLE, 1.), (id::BPM, 120.),
];

/// The Prophet-5 laws the Oracle 5 uses (prophet/sysex.js CALIBRATION): attack 2.9 ms–29.3 s,
/// decay and release 10 ms–100 s, exponential in the knob.
const ATTACK_LAW: (f32, f32) = (0.0029, 29.3);
const FALL_LAW: (f32, f32) = (0.01, 100.);
fn knob(seconds: f32, law: (f32, f32)) -> f32 {
    log2(bound(seconds, law.0, law.1) / law.0) / log2(law.1 / law.0)
}
fn seconds(knob: f32, law: (f32, f32)) -> f32 {
    law.0 * exp2(bound(knob, 0., 1.) * log2(law.1 / law.0))
}
/// Synced LFO rates: cycles per sequencer step (a sixteenth note), '08 order "32 steps" … "1/16 step".
const CYCLES_PER_STEP: [f32; 16] =
    [1. / 32., 1. / 16., 1. / 8., 1. / 6., 1. / 4., 1. / 3., 1. / 2., 2. / 3., 1., 1.5, 2., 3., 4., 6., 8., 16.];
/// Clock divisions ('08 order, half note … sixty-fourth triplets): steps per beat, and the long step's share of a swung pair.
const STEPS_PER_BEAT: [f32; 13] = [0.5, 1., 2., 2., 2., 3., 4., 4., 4., 6., 8., 12., 24.];
const SWING: [f32; 13] = [0.5, 0.5, 0.5, 7. / 12., 2. / 3., 0.5, 0.5, 7. / 12., 2. / 3., 0.5, 0.5, 0.5, 0.5];
/// Step values past 125: Reset (back to step 1) and, on track 1, Rest (no gate).
const RESET: f32 = 126.;
const REST: f32 = 127.;
/// The key the arpeggiator plays its notes on.
const ARP_KEY: u32 = 0xffff_ff00;
/// Extended ids (the host's id − 256): the sequencer steps, 16 per track (absolute ids 512–575).
const EXT_STEPS: usize = 256;

/// A key the arpeggiator holds: still down, or latched.
#[derive(Clone, Copy)]
struct ArpKey {
    key: u32,
    note: f32,
    velocity: f32,
    down: bool,
}

/// LFO shapes in panel order: triangle, reverse saw, saw, square, random.
const LFO_SHAPES: [u32; 5] = [LFO_TRIANGLE, LFO_SAW_DOWN, LFO_SAW_UP, LFO_SQUARE, LFO_SAMPLE_HOLD];
/// The keyboard priority per key mode (low, low retrigger, high, high retrigger, last, last retrigger) for [`KeyStack::pick`].
const PRIORITY: [u32; 6] = [0, 2, 4, 5, 1, 3];

/// Resonance 0–1 → ladder feedback (sings from about 0.87, as the Oracle 5's).
fn feedback(resonance: f32) -> f32 {
    4.6 * bound(resonance, 0., 1.)
}

/// One oscillator's waves for a shape (0 off, 1 saw, 2 saw+tri, 3 tri, 4 pulse) and shape mod `m` (0–1),
/// with the pulse width the [`VcOsc`] needs.
fn waves(shape: u32, m: f32) -> (Waves, f32) {
    let m = bound(m, 0., 1.);
    match shape {
        // two saws, the second shifted by half the shape mod: saw(t) + saw(t + φ) is 2·saw(t) plus a pulse of width 1 − φ,
        // so it stays band-limited; at full shape mod it is a saw an octave up
        1 => (Waves { saw: 1., pulse: 0.5 * (m * 20.).min(1.), tri: 0., sine: 0. }, (1. - 0.5 * m).clamp(0.02, 0.98)),
        2 => (Waves { saw: 0.5 * (1. - m), pulse: 0., tri: 0.5 * (1. + m), sine: 0. }, 0.5),
        3 => (Waves { saw: m, pulse: 0., tri: 1. - m, sine: 0. }, 0.5),
        // shape mod narrows the pulse from square; at the end of its travel it closes and goes silent, as the '08's does
        4 => (Waves { saw: 0., pulse: ((1. - m) * 25.).min(1.), tri: 0., sine: 0. }, (0.5 - 0.49 * m).max(0.01)),
        _ => (Waves::NONE, 0.5),
    }
}
const SQUARE: Waves = Waves { saw: 0., pulse: 1., tri: 0., sine: 0. };

/// An ADSR with a delay before the attack.
#[derive(Clone, Copy)]
struct Dadsr {
    env: Adsr,
    wait: f32,
}
impl Dadsr {
    const ZERO: Self = Self { env: Adsr::ZERO, wait: 0. };
    fn gate(&mut self, delay: f32) {
        if delay > 0. {
            self.wait = delay;
        } else {
            self.wait = 0.;
            self.env.attack();
        }
    }
    fn release(&mut self) {
        self.wait = 0.;
        self.env.release();
    }
    fn elapse(&mut self, seconds: f32) {
        if self.wait > 0. {
            self.wait -= seconds;
            if self.wait <= 0. {
                self.wait = 0.;
                self.env.attack();
            }
        }
    }
    fn idle(&self) -> bool {
        self.wait <= 0. && self.env.stage == IDLE
    }
}

#[derive(Clone, Copy)]
struct Setup {
    os: usize,
    srv: f32,
    sync: bool,
    poles4: bool,
}

#[derive(Clone, Copy)]
struct Voice {
    onset: Onset,
    key: u32,
    note: f32,
    velocity: f32,
    poly: f32,
    pressure: f32,
    down: bool,
    held: bool,
    active: bool,
    fresh: bool,
    stamp: u32,
    /// unison position −1…1 (0 in poly mode), and the side pan spread puts the voice on
    offset: f32,
    side: f32,
    rng: Rng,
    o1: VcOsc,
    o2: VcOsc,
    sub: VcOsc,
    /// glided pitch of each oscillator, and its glide step per tick
    pitch: [f32; 2],
    glide: [f32; 2],
    lfo: [Lfo; LFOS],
    lfo_out: [f32; LFOS],
    fenv: Dadsr,
    aenv: Dadsr,
    e3: Dadsr,
    ladder: Ladder,
    svf: Svf,
    /// last tick's destination sums: they modulate the amounts, rates and times this tick
    prev: [f32; DESTS],
    w1: Waves,
    w2: Waves,
    dt1: f32,
    dt1_d: f32,
    dt2: f32,
    dt2_d: f32,
    pw1: f32,
    pw1_d: f32,
    pw2: f32,
    pw2_d: f32,
    l1: f32,
    l1_d: f32,
    l2: f32,
    l2_d: f32,
    ls: f32,
    ls_d: f32,
    ln: f32,
    ln_d: f32,
    cut: f32,
    cut_d: f32,
    g: f32,
    g_d: f32,
    k: f32,
    audio_mod: f32,
    vca: f32,
    vca_d: f32,
    amt: f32,
    amt_d: f32,
    pan: (f32, f32),
    /// amplifier envelope attack, decay, release coefficients per (voice-rate) sample, and its sustain
    ac: [f32; 3],
    sustain: f32,
    tune: [f32; 2],
    wander: [Lfo; 2],
}
impl Voice {
    const ZERO: Self = Self {
        onset: Onset::DONE, key: 0, note: 60., velocity: 0., poly: 0., pressure: 0., down: false, held: false, active: false,
        fresh: true, stamp: 0, offset: 0., side: 0., rng: Rng(1), o1: VcOsc::ZERO, o2: VcOsc::ZERO, sub: VcOsc::ZERO,
        pitch: [60.; 2], glide: [f32::INFINITY; 2], lfo: [Lfo::new(1); LFOS], lfo_out: [0.; LFOS], fenv: Dadsr::ZERO,
        aenv: Dadsr::ZERO, e3: Dadsr::ZERO, ladder: Ladder::ZERO, svf: Svf::ZERO, prev: [0.; DESTS], w1: Waves::NONE,
        w2: Waves::NONE, dt1: 0., dt1_d: 0., dt2: 0., dt2_d: 0., pw1: 0.5, pw1_d: 0., pw2: 0.5, pw2_d: 0., l1: 0., l1_d: 0.,
        l2: 0., l2_d: 0., ls: 0., ls_d: 0., ln: 0., ln_d: 0., cut: 10., cut_d: 0., g: 0., g_d: 0., k: 0., audio_mod: 0.,
        vca: 0., vca_d: 0., amt: 0., amt_d: 0., pan: (1., 1.), ac: [1.; 3], sustain: 0., tune: [0.; 2],
        wander: [Lfo::new(2); 2],
    };
}

/// What a voice needs to know when a key starts it.
struct Start {
    delay: [f32; 3],
    key_sync: [bool; LFOS],
    phase: [f32; LFOS],
    /// glide times of the two oscillators (0 = none), fixed time rather than fixed rate, glide this note
    glide: [f32; 2],
    fixed_time: bool,
    glide_on: bool,
    reset: bool,
    ringing: bool,
    ts: f32,
}

pub struct Oracle8 {
    sr: f32,
    pub p: [f32; PARAMS],
    dirty: bool,
    setup: Setup,
    voices: [Voice; VOICES],
    stamp: u32,
    until: usize,
    /// free-running LFO phases a voice without key sync joins
    phase: [f32; LFOS],
    unison: bool,
    stack: KeyStack,
    playing: Option<(u32, f32)>,
    dec: [HalfBand; 2],
    bend_to: f32,
    bend: f32,
    pressure: f32,
    modulation: f32,
    modulation_s: f32,
    expression: f32,
    expression_s: f32,
    brightness: f32,
    soft: f32,
    pedal: bool,
    /// the layer's output, digitised at control rate (the Rev2's "Audio Out" source)
    out: f32,
    master: f32,
    pub steals: u32,
    shape_p: [f32; SHAPE_PARAMS],
    /// amplifier envelope shape at the voice rate, filter envelope shape at the control rate
    shapes: [EnvShape; 2],
    /// keys physically down, whatever plays them
    pressed: KeyStack,
    /// the clock: position in the current step (0–1), which half of a swung pair, the gate still open, running, the step's length
    clock: f32,
    parity: bool,
    gate_open: bool,
    running: bool,
    step_len: f32,
    /// the gated sequencer: step values (0–125, Reset, Rest), each track's position, its value (0–1, slewed) and target
    steps: [[f32; 16]; 4],
    seq_pos: [usize; 4],
    seq_val: [f32; 4],
    seq_target: [f32; 4],
    rest: bool,
    /// the arpeggiator: its keys in the order played, its place, repeats left, the last note and whether it sounds
    arp: [ArpKey; 16],
    arp_len: usize,
    arp_pos: usize,
    arp_rep: usize,
    arp_last: (f32, f32),
    arp_sounding: bool,
    /// the first note waits for the next tick, so every key of a chord struck together is in it
    arp_pending: bool,
    arp_rng: Rng,
}

impl Oracle8 {
    pub const fn new() -> Self {
        Self {
            sr: 48000., p: [0.; PARAMS], dirty: true, setup: Setup { os: 1, srv: 48000., sync: false, poles4: true },
            voices: [Voice::ZERO; VOICES], stamp: 0, until: 0, phase: [0.; LFOS], unison: false, stack: KeyStack::EMPTY,
            playing: None, dec: [HalfBand::ZERO; 2], bend_to: 0., bend: 0., pressure: 0., modulation: 0., modulation_s: 0.,
            expression: 1., expression_s: 1., brightness: 0., soft: 0., pedal: false, out: 0., master: 0., steals: 0,
            shape_p: [0.; SHAPE_PARAMS], shapes: [EnvShape::NATIVE; 2],
            pressed: KeyStack::EMPTY, clock: 0., parity: false, gate_open: false, running: false, step_len: 0.125,
            steps: [[0.; 16]; 4], seq_pos: [0; 4], seq_val: [0.; 4], seq_target: [0.; 4], rest: false,
            arp: [ArpKey { key: 0, note: 0., velocity: 0., down: false }; 16], arp_len: 0, arp_pos: 0, arp_rep: 0,
            arp_last: (60., 1.), arp_sounding: false, arp_pending: false, arp_rng: Rng(0x7f4a_7c15),
        }
    }

    pub fn init(&mut self, sr: f32) {
        *self = Self::new();
        self.sr = sr;
        for &(i, v) in DEFAULTS.iter() {
            self.p[i] = v;
        }
        for n in 0..LFOS {
            let base = id::LFO + 7 * n;
            self.p[base] = [5., 0.4, 0.15, 7.][n];
            self.p[base + 2] = 8.;
        }
        self.p[id::LFO + 5] = dest::OSC_FREQ as f32;
        // the mod wheel brings in LFO 1's vibrato
        self.p[id::CTRL] = 0.1;
        self.p[id::CTRL + 1] = dest::LFO_AMT as f32;
        let mut rng = Rng(0x2545_f491);
        for (n, v) in self.voices.iter_mut().enumerate() {
            let seed = (n as u32 + 1).wrapping_mul(0x9e37_79b9);
            v.rng = Rng(0x68e3_1da4 ^ seed);
            v.tune = [rng.next(), rng.next()];
            v.wander = [Lfo::new(0x0b4b_9f71 ^ seed), Lfo::new(0x5f35_6495 ^ seed)];
            for (i, l) in v.lfo.iter_mut().enumerate() {
                *l = Lfo::new(0x3c6e_f372 ^ seed ^ (i as u32).wrapping_mul(0x85eb_ca6b));
            }
            // alternate voices go to opposite sides
            v.side = if n % 2 == 0 { -1. } else { 1. } * (1. - 0.5 * ((n / 2) as f32 / 8.));
            v.o1.phase = 0.5 + 0.5 * rng.next();
            v.o2.phase = 0.5 + 0.5 * rng.next();
        }
    }

    /// Envelope shapes: amplitude 0–7, filter 8–15 (see [`EnvShape`]).
    pub fn set_shape(&mut self, i: usize, value: f32) {
        self.shape_p[i] = value;
        self.dirty = true;
    }

    pub fn set(&mut self, i: usize, value: f32) {
        if i < PARAMS && value.is_finite() {
            self.p[i] = value;
            self.dirty = true;
        }
    }

    /// Ids above the shared effects (the host's id − 256): the gated sequencer's steps at 256 + 16·track + step.
    pub fn set_ext(&mut self, i: usize, value: f32) {
        if (EXT_STEPS..EXT_STEPS + 64).contains(&i) && value.is_finite() {
            let k = i - EXT_STEPS;
            self.steps[k / 16][k % 16] = value.round().clamp(0., REST);
        }
    }

    /// The sequencer for the host's display: 4 track 1's step, 5 tracks 2–4 packed (step + 16·step + 256·step), 6 running.
    pub fn seq_stat(&self, which: u32) -> f32 {
        match which {
            4 => self.seq_pos[0] as f32,
            5 => (self.seq_pos[1] + 16 * self.seq_pos[2] + 256 * self.seq_pos[3]) as f32,
            _ => (self.running && self.p[id::SEQ] >= 0.5) as u32 as f32,
        }
    }

    pub fn active(&self) -> u32 {
        self.voices.iter().filter(|v| v.active).count() as u32
    }

    fn poly_count(&self) -> usize {
        (self.p[id::VOICES].round() as usize).clamp(1, VOICES)
    }

    fn choice(&self, i: usize, n: usize) -> usize {
        (bound(self.p[i], 0., (n - 1) as f32).round()) as usize
    }

    /// Whether any route reaches `d` (so the audio-rate path can switch on for a modulated Audio Mod).
    fn routes_to(&self, d: usize) -> bool {
        let to = |i: usize| self.p[i].round() as usize == d;
        (0..LFOS).any(|n| to(id::LFO + 7 * n + 5))
            || to(id::E3_DEST)
            || (0..SLOTS).any(|n| to(id::SLOT + 3 * n + 2))
            || (0..5).any(|n| to(id::CTRL + 2 * n + 1))
    }

    fn start_info(&self, glide_on: bool) -> Start {
        let p = &self.p;
        let ts = TICK as f32 / self.sr;
        let mut key_sync = [false; LFOS];
        for (n, k) in key_sync.iter_mut().enumerate() {
            *k = p[id::LFO + 7 * n + 6] >= 0.5;
        }
        let delay = |i: usize| bound(p[i], 0., 30.);
        Start {
            delay: [delay(id::F_DELAY), delay(id::A_DELAY), delay(id::E3_DELAY)],
            key_sync,
            phase: self.phase,
            glide: [bound(p[id::O1_GLIDE], 0., 10.), bound(p[id::O2_GLIDE], 0., 10.)],
            fixed_time: self.choice(id::GLIDE_MODE, 4) >= 2,
            glide_on,
            reset: p[id::OSC_RESET] >= 0.5,
            ringing: self.setup.poles4 && feedback(p[id::RES]) >= 3.95,
            ts,
        }
    }

    fn start(v: &mut Voice, key: u32, note: f32, velocity: f32, offset: f32, retrigger: bool, s: &Start) {
        let fresh = !v.active;
        if fresh {
            v.fresh = true;
            v.pressure = 0.;
            v.ladder = Ladder::ZERO;
            v.svf = Svf::ZERO;
            v.prev = [0.; DESTS];
            if s.ringing {
                v.ladder.ring();
            }
            v.pitch = [note; 2];
        }
        if !s.glide_on {
            v.pitch = [note; 2];
        }
        // the '08's glide is a constant rate (the Prophet-5 law: `glide` seconds for five octaves) or a constant time
        for o in 0..2 {
            let t = s.glide[o];
            v.glide[o] = if t <= 0. {
                f32::INFINITY
            } else if s.fixed_time {
                ((note - v.pitch[o]).abs() * s.ts / t).max(1e-6)
            } else {
                60. * s.ts / t
            };
        }
        v.key = key;
        v.note = note;
        v.velocity = velocity;
        v.offset = offset;
        v.poly = 0.;
        v.down = true;
        v.held = false;
        if retrigger || fresh {
            for n in 0..LFOS {
                if s.key_sync[n] {
                    v.lfo[n].phase = 0.;
                } else if fresh {
                    v.lfo[n].phase = s.phase[n];
                }
            }
            if s.reset {
                v.o1.phase = 0.;
                v.o2.phase = 0.;
                v.sub.phase = 0.;
            }
            v.fenv.gate(s.delay[0]);
            v.aenv.gate(s.delay[1]);
            v.e3.gate(s.delay[2]);
        }
        if fresh {
            v.onset.arm();
        }
        v.active = true;
    }

    fn release(v: &mut Voice) {
        v.down = false;
        v.held = false;
        v.fenv.release();
        v.aenv.release();
        v.e3.release();
    }

    /// Unison: move every stacked voice to `key`/`note`.
    fn unison_play(&mut self, key: u32, note: f32, velocity: f32, retrigger: bool, glide_on: bool) {
        let count = (self.p[id::UNI_VOICES].round() as usize).clamp(1, self.poly_count());
        let s = self.start_info(glide_on);
        self.stamp = self.stamp.wrapping_add(1);
        for i in 0..count {
            let offset = if count > 1 { 2. * i as f32 / (count - 1) as f32 - 1. } else { 0. };
            let v = &mut self.voices[i];
            v.stamp = self.stamp;
            Self::start(v, key, note, velocity, offset, retrigger, &s);
        }
        for v in self.voices[count..].iter_mut().filter(|v| v.down || v.held) {
            Self::release(v);
        }
        self.playing = Some((key, note));
    }

    fn legato(&self) -> bool {
        self.choice(id::GLIDE_MODE, 4) % 2 == 1
    }

    fn arp_on(&self) -> bool {
        self.p[id::ARP] >= 0.5
    }

    fn seq_on(&self) -> bool {
        self.p[id::SEQ] >= 0.5
    }

    /// Trigger modes: 0 normal, 1 no reset, 2 no gate, 3 no gate and no reset, 4 key step.
    fn trigger(&self) -> usize {
        self.choice(id::SEQ_TRIGGER, 5)
    }

    /// The sequencer gates the envelopes itself (Normal and No reset, the arpeggiator off).
    fn seq_gates(&self) -> bool {
        self.seq_on() && !self.arp_on() && self.trigger() <= 1
    }

    pub fn note_on(&mut self, key: u32, note: f32, velocity: f32) {
        if !note.is_finite() {
            return;
        }
        if self.dirty {
            self.prepare();
        }
        let note = note.clamp(0., 127.);
        let velocity = bound(velocity, 0., 1.);
        let first = self.pressed.len == 0;
        self.pressed.push(key, note);
        if self.arp_on() {
            self.arp_add(key, note, velocity, first);
            return;
        }
        self.play_on(key, note, velocity);
        if self.seq_on() {
            // a new step 1 (or a sequence picked up again) gates every held key, or shuts them all on a rest
            let moved = match self.trigger() {
                0 | 2 => {
                    self.seq_restart();
                    true
                }
                4 => {
                    self.seq_advance();
                    false
                }
                _ if first || !self.running => {
                    self.seq_continue();
                    true
                }
                _ => false,
            };
            if moved && self.seq_gates() {
                self.gate_voices(!self.rest);
            }
        }
    }

    pub fn note_off(&mut self, key: u32) {
        self.pressed.remove(key);
        if self.arp_on() {
            self.arp_release(key);
            return;
        }
        self.play_off(key);
    }

    /// Back to step 1 of every track, at the start of a step.
    fn seq_restart(&mut self) {
        self.seq_pos = [0; 4];
        self.seq_load();
        self.clock = 0.;
        self.parity = false;
        self.gate_open = true;
    }

    /// The next step, at the start of a step (a sequence that does not reset picks up where it was).
    fn seq_continue(&mut self) {
        self.seq_advance();
        self.clock = 0.;
        self.gate_open = true;
    }

    fn seq_advance(&mut self) {
        for t in 0..4 {
            let mut at = (self.seq_pos[t] + 1) % 16;
            if self.steps[t][at] == RESET {
                at = 0;
            }
            self.seq_pos[t] = at;
        }
        self.seq_load();
    }

    /// The values of the current steps. Rest on track 1 keeps its value and holds the gate shut.
    fn seq_load(&mut self) {
        for t in 0..4 {
            let v = self.steps[t][self.seq_pos[t]];
            if t == 0 {
                self.rest = v == REST;
                if self.rest {
                    continue;
                }
            }
            self.seq_target[t] = if v >= RESET { if v == RESET { 0. } else { 1. } } else { v / 125. };
        }
    }

    /// Opens or shuts the envelopes of every voice whose key is down, as a sequencer step does.
    fn gate_voices(&mut self, open: bool) {
        let s = self.start_info(true);
        for v in self.voices.iter_mut().filter(|v| v.active && (v.down || v.held)) {
            if open {
                v.fenv.gate(s.delay[0]);
                v.aenv.gate(s.delay[1]);
                v.e3.gate(s.delay[2]);
            } else {
                v.fenv.release();
                v.aenv.release();
                v.e3.release();
            }
        }
    }

    fn arp_add(&mut self, key: u32, note: f32, velocity: f32, first: bool) {
        let was = self.arp_len;
        // latched, a key after all were let go starts a new arpeggio (the Rev2's relatch)
        if first && self.p[id::ARP_LATCH] >= 0.5 {
            self.arp_len = 0;
        }
        // a key plays only once
        if let Some(i) = self.arp[..self.arp_len].iter().position(|k| k.key == key || k.note == note) {
            self.arp.copy_within(i + 1..self.arp_len, i);
            self.arp_len -= 1;
        }
        if self.arp_len == self.arp.len() {
            self.arp.copy_within(1.., 0);
            self.arp_len -= 1;
        }
        self.arp[self.arp_len] = ArpKey { key, note, velocity, down: true };
        self.arp_len += 1;
        if was == 0 {
            // the arpeggio starts on the key, from its first note
            self.arp_pos = 0;
            self.arp_rep = 0;
            self.clock = 0.;
            self.parity = false;
            self.gate_open = true;
            if self.seq_on() && (first || matches!(self.trigger(), 0 | 2)) {
                self.seq_restart();
            }
            self.arp_pending = true;
        }
    }

    fn arp_release(&mut self, key: u32) {
        let latch = self.p[id::ARP_LATCH] >= 0.5;
        let mut i = 0;
        while i < self.arp_len {
            if self.arp[i].key == key {
                self.arp[i].down = false;
                if !latch {
                    self.arp.copy_within(i + 1..self.arp_len, i);
                    self.arp_len -= 1;
                    continue;
                }
            }
            i += 1;
        }
        if self.arp_len == 0 && self.arp_sounding {
            self.play_off(ARP_KEY);
            self.arp_sounding = false;
        }
    }

    /// Drops what the arpeggiator no longer holds when it or its latch is switched off.
    fn arp_tidy(&mut self) {
        if !self.arp_on() {
            self.arp_len = 0;
        } else if self.p[id::ARP_LATCH] < 0.5 {
            let mut n = 0;
            for i in 0..self.arp_len {
                if self.arp[i].down {
                    self.arp[n] = self.arp[i];
                    n += 1;
                }
            }
            self.arp_len = n;
        }
        if self.arp_len == 0 && self.arp_sounding {
            self.arp_sounding = false;
            self.play_off(ARP_KEY);
        }
    }

    /// The arpeggiator's next note: Up, Down, Up-Down (ends not repeated), Assign (the order played) or Rev2 Random,
    /// over 1–3 octaves (Rev2), each note played 1–3 times (Rev2).
    fn arp_next(&mut self) -> Option<(f32, f32)> {
        let n = self.arp_len;
        if n == 0 {
            return None;
        }
        if self.arp_rep > 0 {
            self.arp_rep -= 1;
            return Some(self.arp_last);
        }
        let mode = self.choice(id::ARP_MODE, 5);
        let range = bound(self.p[id::ARP_RANGE], 1., 3.).round() as usize;
        let reps = bound(self.p[id::ARP_REPEATS], 1., 3.).round() as usize;
        let mut order = [0usize; 16];
        for (i, o) in order.iter_mut().enumerate().take(n) {
            *o = i;
        }
        if mode != 3 {
            let keys = &self.arp;
            order[..n].sort_by(|a, b| keys[*a].note.total_cmp(&keys[*b].note));
        }
        let up = n * range;
        let len = if mode == 2 && up > 1 { 2 * up - 2 } else { up };
        let k = if mode == 4 {
            (((self.arp_rng.next() + 1.) * 0.5 * up as f32) as usize).min(up - 1)
        } else {
            let k = self.arp_pos % len;
            self.arp_pos = k + 1;
            match mode {
                1 => up - 1 - k,
                2 if k >= up => 2 * up - 2 - k,
                _ => k,
            }
        };
        let key = self.arp[order[k % n]];
        self.arp_last = ((key.note + 12. * (k / n) as f32).min(127.), key.velocity);
        self.arp_rep = reps - 1;
        Some(self.arp_last)
    }

    fn arp_step(&mut self) {
        if self.arp_sounding {
            self.play_off(ARP_KEY);
            self.arp_sounding = false;
        }
        if let Some((note, velocity)) = self.arp_next() {
            self.play_on(ARP_KEY, note, velocity);
            self.arp_sounding = true;
        }
    }

    /// Steps per second at the tempo and clock division (swing averaged out).
    fn step_rate(&self) -> f32 {
        bound(self.p[id::BPM], 30., 250.) / 60. * STEPS_PER_BEAT[self.choice(id::CLOCK_DIV, 13)]
    }

    /// Runs the clock for `ts` seconds: the gate shuts half way through a step, and each new step moves the
    /// sequencer and plays the arpeggiator or opens the sequencer's gate.
    fn run_clock(&mut self, ts: f32) {
        let arp = self.arp_on() && self.arp_len > 0;
        let seq = self.seq_on() && self.trigger() != 4 && (arp || self.pressed.len > 0 || self.voices.iter().any(|v| v.held));
        self.running = arp || seq;
        let div = self.choice(id::CLOCK_DIV, 13);
        let share = if self.parity { 1. - SWING[div] } else { SWING[div] };
        self.step_len = 2. * share / self.step_rate();
        if !self.running {
            return;
        }
        if self.arp_pending {
            self.arp_pending = false;
            if arp {
                self.arp_step();
                return;
            }
        }
        self.clock += ts / self.step_len;
        if self.gate_open && self.clock >= 0.5 {
            self.gate_open = false;
            if self.arp_sounding {
                self.play_off(ARP_KEY);
                self.arp_sounding = false;
            } else if self.seq_gates() {
                self.gate_voices(false);
            }
        }
        if self.clock >= 1. {
            self.clock = (self.clock - 1.).min(0.99);
            self.parity = !self.parity;
            self.gate_open = true;
            if seq {
                self.seq_advance();
            }
            if arp {
                self.arp_step();
            } else if self.seq_gates() && !self.rest {
                self.gate_voices(true);
            }
        }
    }

    fn play_on(&mut self, key: u32, note: f32, velocity: f32) {
        if !note.is_finite() {
            return;
        }
        if self.dirty {
            self.prepare();
        }
        let note = note.clamp(0., 127.);
        let velocity = bound(velocity, 0., 1.);
        if self.unison {
            let mode = self.choice(id::KEY_MODE, 6);
            let priority = PRIORITY[mode];
            let first = self.stack.len == 0;
            self.stack.push(key, note);
            if let Some((k, n)) = self.stack.pick(priority) {
                if first || self.playing.map(|p| p.0) != Some(k) || self.voices[0].held {
                    let retrigger = first || mode % 2 == 1 || !self.voices[0].down;
                    // the legato glide modes glide only from a key still held
                    let glide_on = !self.legato() || !first;
                    self.unison_play(k, n, velocity, retrigger, glide_on);
                }
            }
            return;
        }
        let n = self.poly_count();
        let mut slots = [Slot { active: false, down: false, held: false, note: 0., stamp: 0, level: 0. }; VOICES];
        for (slot, v) in slots.iter_mut().zip(self.voices.iter()) {
            *slot = Slot { active: v.active, down: v.down, held: v.held, note: v.note, stamp: v.stamp, level: v.aenv.env.value };
        }
        let index = choose(&slots[..n], note);
        if self.voices[index].active && self.voices[index].down && self.voices[index].note != note {
            self.steals += 1;
        }
        let s = self.start_info(true);
        self.stamp = self.stamp.wrapping_add(1);
        let v = &mut self.voices[index];
        v.stamp = self.stamp;
        Self::start(v, key, note, velocity, 0., true, &s);
    }

    fn play_off(&mut self, key: u32) {
        let pedal = self.pedal;
        if self.unison {
            self.stack.remove(key);
            let mode = self.choice(id::KEY_MODE, 6);
            match self.stack.pick(PRIORITY[mode]) {
                Some((k, n)) if self.playing.map(|p| p.0) != Some(k) => {
                    let velocity = self.voices[0].velocity;
                    self.unison_play(k, n, velocity, mode % 2 == 1, true);
                }
                Some(_) => {}
                None => {
                    for v in self.voices.iter_mut().filter(|v| v.active && v.down) {
                        if pedal {
                            v.down = false;
                            v.held = true;
                        } else {
                            Self::release(v);
                        }
                    }
                    self.playing = None;
                }
            }
            return;
        }
        for v in self.voices.iter_mut().filter(|v| v.active && v.down && v.key == key) {
            if pedal {
                v.down = false;
                v.held = true;
            } else {
                Self::release(v);
            }
        }
    }

    pub fn poly_pressure(&mut self, key: u32, value: f32) {
        for v in self.voices.iter_mut().filter(|v| v.active && v.key == key) {
            v.poly = bound(value, 0., 1.);
        }
    }

    pub fn control(&mut self, which: u32, value: f32) {
        use crate::cs80::control::*;
        if !value.is_finite() {
            return;
        }
        match which {
            BEND => self.bend_to = value.clamp(-48., 48.),
            PRESSURE => self.pressure = value.clamp(0., 1.),
            MOD => self.modulation = value.clamp(0., 1.),
            EXPRESSION => self.expression = value.clamp(0., 1.),
            BRIGHTNESS => self.brightness = value.clamp(-1., 1.),
            SOFT => self.soft = value.clamp(0., 1.),
            SUSTAIN => {
                self.pedal = value >= 0.5;
                if !self.pedal {
                    for v in self.voices.iter_mut().filter(|v| v.active && v.held) {
                        Self::release(v);
                    }
                }
            }
            _ => {}
        }
    }

    pub fn panic(&mut self) {
        for v in self.voices.iter_mut() {
            v.active = false;
            v.down = false;
            v.held = false;
            v.fenv = Dadsr::ZERO;
            v.aenv = Dadsr::ZERO;
            v.e3 = Dadsr::ZERO;
            v.ladder = Ladder::ZERO;
            v.svf = Svf::ZERO;
        }
        self.stack = KeyStack::EMPTY;
        self.playing = None;
        self.dec = [HalfBand::ZERO; 2];
        self.pedal = false;
        self.pressed = KeyStack::EMPTY;
        self.arp_len = 0;
        self.arp_sounding = false;
        self.running = false;
    }

    fn prepare(&mut self) {
        let p = &self.p;
        let sync = p[id::SYNC] >= 0.5;
        let audio = p[id::AUDIO_MOD] > 0. || self.routes_to(dest::AUDIO_MOD);
        let os = match bound(p[id::OVERSAMPLE], 0., 2.).round() as u32 {
            0 => 1,
            2 => 2,
            _ => if sync || audio { 2 } else { 1 },
        };
        if os != self.setup.os {
            self.dec = [HalfBand::ZERO; 2];
        }
        let srv = self.sr * os as f32;
        self.setup = Setup { os, srv, sync, poles4: p[id::POLES] >= 0.5 };
        let unison = p[id::UNISON] >= 0.5;
        if unison != self.unison {
            self.unison = unison;
            for v in self.voices.iter_mut().filter(|v| v.down || v.held) {
                Self::release(v);
            }
            self.stack = KeyStack::EMPTY;
            self.playing = None;
        }
        self.shapes = [
            EnvShape::new(&self.shape_p[..SHAPE_PER_ENV], srv),
            EnvShape::new(&self.shape_p[SHAPE_PER_ENV..], self.sr / TICK as f32),
        ];
        self.dirty = false;
        self.arp_tidy();
    }

    /// An LFO's rate in Hz before modulation: free (up to 500 Hz, the Rev2's) or a division of the tempo.
    fn lfo_hz(&self, n: usize) -> f32 {
        let base = id::LFO + 7 * n;
        if self.p[base + 1] >= 0.5 {
            CYCLES_PER_STEP[self.choice(base + 2, 16)] * self.step_rate()
        } else {
            bound(self.p[base], 0.03, 500.)
        }
    }

    fn tick(&mut self) {
        if self.dirty {
            self.prepare();
        }
        let s = self.setup;
        let sr = self.sr;
        let srv = s.srv;
        let ts = TICK as f32 / sr;
        let rate = sr / TICK as f32;
        let p = self.p;
        let fast = smoothing(0.006, rate);
        self.bend += (self.bend_to - self.bend) * fast;
        self.expression_s += (self.expression - self.expression_s) * fast;
        self.modulation_s += (self.modulation - self.modulation_s) * fast;
        self.run_clock(ts);
        // sequencer values: each track slews over up to a step
        let seq_on = self.seq_on();
        for t in 0..4 {
            let slew = bound(self.p[id::SEQ_SLEW + t], 0., 1.);
            self.seq_val[t] = if slew > 0. {
                self.seq_val[t] + (self.seq_target[t] - self.seq_val[t]) * smoothing(0.3 * slew * self.step_len, rate)
            } else {
                self.seq_target[t]
            };
        }
        let seq_x = if seq_on { self.seq_val } else { [0.; 4] };
        let mut lfo_hz = [0f32; LFOS];
        for (n, hz) in lfo_hz.iter_mut().enumerate() {
            *hz = self.lfo_hz(n);
            self.phase[n] = (self.phase[n] + *hz * ts).fract();
        }
        let on = |i: usize| p[i] >= 0.5;
        let choice = |i: usize, n: usize| (bound(p[i], 0., (n - 1) as f32).round()) as usize;
        let dest_of = |i: usize| bound(p[i], 0., (DESTS - 1) as f32).round() as usize;
        let lfo_dest: [usize; LFOS] = [dest_of(id::LFO + 5), dest_of(id::LFO + 12), dest_of(id::LFO + 19), dest_of(id::LFO + 26)];
        let lfo_shape: [u32; LFOS] = [0, 1, 2, 3].map(|n| LFO_SHAPES[choice(id::LFO + 7 * n + 3, 5)]);
        let slots = SLOTS;
        let max_src = SOURCES - 1;
        let mut slot_src = [0usize; SLOTS];
        let mut slot_dest = [0usize; SLOTS];
        for n in 0..slots {
            let sidx = bound(p[id::SLOT + 3 * n], 0., (SOURCES - 1) as f32).round() as usize;
            slot_src[n] = if sidx > max_src { 0 } else { sidx };
            slot_dest[n] = dest_of(id::SLOT + 3 * n + 2);
        }
        // controller routes: wheel, pressure, breath, velocity, foot
        let ctrl_src = [src::WHEEL, src::PRESSURE, src::BREATH, src::VELOCITY, src::FOOT];
        let mut ctrl_dest = [0usize; 5];
        for (n, d) in ctrl_dest.iter_mut().enumerate() {
            *d = dest_of(id::CTRL + 2 * n + 1);
        }
        let e3_dest = dest_of(id::E3_DEST);
        let seq_dest: [usize; 4] = [0, 1, 2, 3].map(|t| if seq_on { dest_of(id::SEQ_DEST + t) } else { 0 });
        let bend_n = (self.bend / bound(p[id::BEND_RANGE], 1., 12.)).clamp(-1., 1.);
        let wheel = self.modulation_s;
        let expression = self.expression_s;
        let audio_out = self.out;
        let bend = self.bend;
        let o_freq = [bound(p[id::O1_FREQ], -36., 84.).round(), bound(p[id::O2_FREQ], -36., 84.).round()];
        let o_fine = [bound(p[id::O1_FINE], -50., 50.) / 100., bound(p[id::O2_FINE], -50., 50.) / 100.];
        let o_key = [on(id::O1_KEY), on(id::O2_KEY)];
        let o_shape = [choice(id::O1_SHAPE, 5) as u32, choice(id::O2_SHAPE, 5) as u32];
        let o_mod = [bound(p[id::O1_MOD], 0., 1.), bound(p[id::O2_MOD], 0., 1.)];
        // the Rev2's 0–127 (the '08 only went to 5); at full the wander is about a semitone and a half
        let slop_base = bound(p[id::SLOP], 0., 1.);
        let detune = 0.5 * bound(p[id::UNI_DETUNE], 0., 1.);
        let base_cut = log2(bound(p[id::CUTOFF], 10., 25000.)) + 1.5 * self.brightness - self.soft;
        let key_track = 2. * bound(p[id::F_KEY], 0., 1.);
        let volume = bound(p[id::VOLUME], 0., 1.);
        // two oscillators crossfaded at half each sit about 4 dB under the Oracle 5's two at full: this brings Init level with its Plain
        let master = volume * volume * expression * (1. - 0.35 * self.soft) * 0.8;
        let press_k = smoothing(0.025, rate);
        let channel_pressure = self.pressure;
        let inv = 1. / (TICK * s.os) as f32;
        let wander_rate = 0.25 * ts;
        let spread = bound(p[id::PAN_SPREAD], 0., 1.);
        let env = |base: usize| {
            [
                knob(p[base + 1], ATTACK_LAW),
                knob(p[base + 2], FALL_LAW),
                bound(p[base + 3], 0., 1.),
                knob(p[base + 4], FALL_LAW),
            ]
        };
        let (fk, ak, ek) = (env(id::F_DELAY), env(id::A_DELAY), env(id::E3_DELAY));
        let repeat = on(id::E3_REPEAT);
        let vel = |amount: f32, velocity: f32| 1. - bound(amount, 0., 1.) * (1. - velocity);
        self.master = master;
        let shape_f = self.shapes[1];
        for v in self.voices.iter_mut().filter(|v| v.active) {
            v.pressure += (v.poly.max(channel_pressure) - v.pressure) * press_k;
            v.fenv.elapse(ts);
            v.aenv.elapse(ts);
            v.e3.elapse(ts);
            let prev = v.prev;
            // the sources
            let mut x = [0f32; SOURCES];
            x[1..5].copy_from_slice(&seq_x);
            for n in 0..LFOS {
                let hz = (lfo_hz[n] * exp2(10. * (prev[dest::LFO_FREQ + n] + prev[dest::LFO_ALL_FREQ]))).min(0.45 * rate);
                v.lfo_out[n] = v.lfo[n].step(hz * ts, lfo_shape[n]);
                x[src::LFO + n] = v.lfo_out[n];
            }
            x[src::FILTER_ENV] = v.fenv.env.value;
            x[src::AMP_ENV] = v.aenv.env.value;
            x[src::ENV3] = v.e3.env.value;
            x[src::BEND] = bend_n;
            x[src::WHEEL] = wheel;
            x[src::PRESSURE] = v.pressure;
            x[src::FOOT] = expression;
            x[src::EXPRESSION] = expression;
            x[src::VELOCITY] = v.velocity;
            x[src::NOTE] = v.note / 127.;
            x[src::NOISE] = v.rng.next();
            x[src::DC] = 1.;
            x[src::AUDIO] = audio_out;
            // the routes, with last tick's sums on their amounts
            let mut d = [0f32; DESTS];
            let mut add = |to: usize, value: f32, amount: f32| {
                if to != 0 {
                    // pitch wants fine control near zero: its depth goes as the square of the amount
                    let a = if to <= dest::OSC_FREQ { amount * amount.abs() } else { amount };
                    d[to] += value * a;
                }
            };
            for n in 0..LFOS {
                let a = (p[id::LFO + 7 * n + 4] + prev[dest::LFO_AMT + n] + prev[dest::LFO_ALL_AMT]).clamp(-1., 1.);
                add(lfo_dest[n], x[src::LFO + n], a);
            }
            let e3a = (p[id::E3_AMT] + prev[dest::ENV_AMT + 2] + prev[dest::ENV_ALL_AMT]).clamp(-1., 1.) * vel(p[id::E3_VEL], v.velocity);
            add(e3_dest, x[src::ENV3], e3a);
            for n in 0..slots {
                let m = if n < 4 { dest::MOD_AMT + n } else { dest::MOD5_AMT + n - 4 };
                let a = (p[id::SLOT + 3 * n + 1] + prev[m]).clamp(-1., 1.);
                if slot_src[n] != 0 {
                    add(slot_dest[n], x[slot_src[n]], a);
                }
            }
            for n in 0..5 {
                add(ctrl_dest[n], x[ctrl_src[n]], bound(p[id::CTRL + 2 * n], -1., 1.));
            }
            // sequencer tracks: a step's 0–125 is half a semitone each on pitch, otherwise the destination's range
            for t in 0..4 {
                let to = seq_dest[t];
                if to != 0 {
                    add(to, if to <= dest::OSC_FREQ { seq_x[t] * 62.5 / 48. } else { seq_x[t] * 125. / 127. }, 1.);
                }
            }
            v.prev = d;
            // envelopes: the filter envelope and Env 3 at the control rate, the amplifier's per sample
            let times = |k: &[f32; 4], n: usize, srate: f32| {
                let a = seconds(k[0] + d[dest::ATTACK + n] + d[dest::ATTACK + 3], ATTACK_LAW);
                let dd = seconds(k[1] + d[dest::DECAY + n] + d[dest::DECAY + 3], FALL_LAW);
                let r = seconds(k[3] + d[dest::RELEASE + n] + d[dest::RELEASE + 3], FALL_LAW);
                [attack_coefficient(a, srate), fall_coefficient(dd, srate), fall_coefficient(r, srate)]
            };
            let fc = times(&fk, 0, rate);
            let fr = shape_f.rates(fc[0], fc[1], fc[2], false);
            let fe = v.fenv.env.run(&shape_f, &fr, fc[0], fc[1], fk[2], fc[2], false);
            let ec = times(&ek, 2, rate);
            v.e3.env.tick(ec[0], ec[1], ek[2], ec[2]);
            if repeat && (v.down || v.held) && v.e3.env.stage == DECAY && v.e3.env.value - ek[2] < 0.01 + 0.02 * (1. - ek[2]) {
                v.e3.gate(bound(p[id::E3_DELAY], 0., 30.));
            }
            v.ac = times(&ak, 1, srv);
            v.sustain = ak[2];
            // pitches, with glide
            for o in 0..2 {
                v.pitch[o] += (v.note - v.pitch[o]).clamp(-v.glide[o], v.glide[o]);
            }
            let slop = bound(slop_base + d[dest::SLOP], 0., 1.);
            let mut dt = [0f32; 2];
            for o in 0..2 {
                let drift = 1.5 * slop * (0.5 * v.tune[o] + 0.5 * v.wander[o].step(wander_rate * (1. + 0.3 * o as f32), LFO_DRIFT));
                let key = if o_key[o] { v.pitch[o] } else { 60. };
                let pitch = key + o_freq[o] + o_fine[o] + bend + detune * v.offset + drift
                    + 48. * (d[dest::OSC1_FREQ + o] + d[dest::OSC_FREQ]);
                dt[o] = (note_hz(pitch) / srv).min(0.45);
            }
            let mut wv = [(Waves::NONE, 0.5f32); 2];
            for o in 0..2 {
                let m = o_mod[o] + d[dest::OSC1_SHAPE + o] + d[dest::OSC_SHAPE];
                wv[o] = waves(o_shape[o], m);
            }
            v.w1 = wv[0].0;
            v.w2 = wv[1].0;
            let mix = bound(p[id::OSC_MIX] + d[dest::OSC_MIX], 0., 1.);
            let l1 = 1. - mix;
            let l2 = mix;
            let ls = bound(p[id::SUB] + d[dest::SUB], 0., 1.);
            let ln = bound(p[id::NOISE] + d[dest::NOISE], 0., 1.);
            let f_amt = (p[id::F_ENV] + d[dest::ENV_AMT] + d[dest::ENV_ALL_AMT]).clamp(-1., 1.) * vel(p[id::F_VEL], v.velocity);
            let cut = base_cut + key_track * (v.pitch[0] - 60.) / 12. + 10. * f_amt * fe + 10. * d[dest::CUTOFF];
            let hz = exp2(cut);
            let g = warp(hz, srv);
            let res = bound(p[id::RES] + d[dest::RES], 0., 1.);
            v.k = if s.poles4 { feedback(res) * (1. - ((hz - 0.3 * sr) / (0.15 * sr)).clamp(0., 1.)) } else { damping(0.98 * res) };
            v.audio_mod = 4. * bound(p[id::AUDIO_MOD] + d[dest::AUDIO_MOD], 0., 1.);
            let vca = bound(p[id::VCA_LEVEL] + d[dest::VCA], 0., 1.);
            let amt = bound(p[id::A_ENV] + d[dest::ENV_AMT + 1] + d[dest::ENV_ALL_AMT], 0., 1.) * vel(p[id::A_VEL], v.velocity);
            v.pan = pan((spread * v.side + d[dest::PAN]).clamp(-1., 1.));
            if v.fresh {
                v.fresh = false;
                v.dt1 = dt[0];
                v.dt2 = dt[1];
                v.pw1 = wv[0].1;
                v.pw2 = wv[1].1;
                v.l1 = l1;
                v.l2 = l2;
                v.ls = ls;
                v.ln = ln;
                v.cut = cut;
                v.g = g;
                v.vca = vca;
                v.amt = amt;
            }
            v.dt1_d = (dt[0] - v.dt1) * inv;
            v.dt2_d = (dt[1] - v.dt2) * inv;
            v.pw1_d = (wv[0].1 - v.pw1) * inv;
            v.pw2_d = (wv[1].1 - v.pw2) * inv;
            v.l1_d = (l1 - v.l1) * inv;
            v.l2_d = (l2 - v.l2) * inv;
            v.ls_d = (ls - v.ls) * inv;
            v.ln_d = (ln - v.ln) * inv;
            v.cut_d = (cut - v.cut) * inv;
            v.g_d = (g - v.g) * inv;
            v.vca_d = (vca - v.vca) * inv;
            v.amt_d = (amt - v.amt) * inv;
        }
    }

    pub fn render(&mut self, left: &mut [f32], right: &mut [f32]) {
        let n = left.len();
        left.fill(0.);
        right.fill(0.);
        let drone = self.p[id::VCA_LEVEL] > 0.;
        // the sequencer shuts the gate between steps of a held key: its voices wait, silent, for the next step
        let keep = self.seq_gates();
        let mut at = 0;
        while at < n {
            if self.until == 0 {
                self.tick();
                self.until = TICK;
            }
            let m = self.until.min(n - at);
            let s = self.setup;
            let master = self.master;
            let mut l2 = [0f32; 2 * TICK];
            let mut r2 = [0f32; 2 * TICK];
            let len = m * s.os;
            for v in self.voices.iter_mut().filter(|v| v.active) {
                if s.os == 2 {
                    render_voice(v, &s, &self.shapes[0], master, &mut l2[..len], &mut r2[..len]);
                } else {
                    render_voice(v, &s, &self.shapes[0], master, &mut left[at..at + m], &mut right[at..at + m]);
                }
                // a VCA level above zero keeps released voices droning, as on the original
                if v.aenv.idle() && !drone && !(keep && (v.down || v.held)) {
                    v.active = false;
                    v.down = false;
                    v.held = false;
                    v.fenv = Dadsr::ZERO;
                    v.e3 = Dadsr::ZERO;
                }
            }
            if s.os == 2 {
                for j in 0..m {
                    left[at + j] = self.dec[0].tick(l2[2 * j], l2[2 * j + 1]);
                    right[at + j] = self.dec[1].tick(r2[2 * j], r2[2 * j + 1]);
                }
            }
            at += m;
            self.until -= m;
            self.out = (2. * left[at - 1]).clamp(-1., 1.);
        }
    }
}

#[inline(always)]
fn render_voice(v: &mut Voice, s: &Setup, shape: &EnvShape, master: f32, left: &mut [f32], right: &mut [f32]) {
    let (pl, pr) = v.pan;
    let [aa, ad, ar] = v.ac;
    let rates = shape.rates(aa, ad, ar, false);
    let audio = v.audio_mod != 0.;
    for i in 0..left.len() {
        v.dt1 += v.dt1_d;
        v.dt2 += v.dt2_d;
        v.pw1 += v.pw1_d;
        v.pw2 += v.pw2_d;
        v.l1 += v.l1_d;
        v.l2 += v.l2_d;
        v.ls += v.ls_d;
        v.ln += v.ln_d;
        v.cut += v.cut_d;
        v.g += v.g_d;
        v.vca += v.vca_d;
        v.amt += v.amt_d;
        let (b, wrap) = v.o2.step(v.dt2, v.pw2, &v.w2, 0.);
        let reset = if s.sync { wrap } else { 0. };
        let (a, _) = v.o1.step(v.dt1, v.pw1, &v.w1, reset);
        let sub = if v.ls > 1e-4 { v.sub.step(0.5 * v.dt1, 0.5, &SQUARE, 0.).0 } else { 0. };
        let noise = v.rng.next();
        let x = 0.5 * (v.l1 * a + v.l2 * b + v.ls * sub + v.ln * noise) + 1e-5 * noise;
        let g = if audio { warp(exp2(v.cut + v.audio_mod * a), s.srv) } else { v.g };
        let y = if s.poles4 { v.ladder.tick(x, g, v.k) } else { v.svf.tick(x, g, v.k).0 };
        let e = v.aenv.env.run(shape, &rates, aa, ad, v.sustain, ar, false);
        let o = y * (v.vca + v.amt * e).min(1.) * master * v.onset.tick();
        left[i] += o * pl;
        right[i] += o * pr;
    }
}
