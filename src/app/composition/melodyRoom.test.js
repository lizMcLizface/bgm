import { yieldToMelody } from './melodyRoom';
import { METERS } from '../meter';

const chord = { pitchClasses: [0, 4, 7, 11] }; // Cmaj7, at 60 bpm a beat is a second
const fit = (events, lead) => yieldToMelody(events, { lead, chord, meter: METERS['4/4'], bpm: 60 });
const pad = (midi, beat = 0, length = 4, role = 'pad') => ({ role, midi, beat, length });
const root = (over) => ({ role: 'lead', midi: 72, beat: 0, length: 3, ...over });

test('the seventh struck under a held root is left out', () => {
    for (const midi of [71, 59]) expect(fit([pad(64), pad(67), pad(midi)], [root()]).map((e) => e.midi)).toEqual([64, 67]);
});

test('a seventh already sounding ends where the root comes in', () => {
    const [, , seventh] = fit([pad(64), pad(67), pad(71)], [root({ beat: 2, length: 2 })]);
    expect(seventh).toMatchObject({ midi: 71, length: 2 });
});

test('a figure plays another chord note and keeps its beat', () => {
    const out = fit([pad(64, 0, 1), pad(71, 1, 1), pad(67, 2, 1)], [root()]);
    expect(out.map((e) => e.beat)).toEqual([0, 1, 2]);
    expect(chord.pitchClasses).toContain(out[1].midi % 12);
    expect(out[1].midi % 12).not.toBe(11);
});

test('what does not rub stays as it is', () => {
    const chords = [pad(64), pad(67), pad(71)], same = (lead, events = chords) => expect(fit(events, lead)).toEqual(events);
    same([]);
    same([root({ midi: 76 })]); // the third
    same([root({ length: .4 })]); // passing
    same([root({ midi: 84 })], [pad(64), pad(67), pad(59)]); // two octaves off
    same([root()], [pad(71, 0, 4, 'counter')]); // not a chord part
    same([root({ midi: 65 })]); // a fourth over the third: the third is not a colour note
});
