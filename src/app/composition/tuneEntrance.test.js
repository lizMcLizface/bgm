import { tuneIsDue, tuneHeard } from './tuneEntrance';
import { METERS } from '../meter';

const meter = METERS['4/4'], settings = { leadActivity: .4, bpm: 60, sections: { mode: 'gentle' } };
const due = (over) => tuneIsDue({ tune: null, bar: 0, bars: 4, meter, settings, section: { type: 'build', start: 0, bars: 16 }, ...over });
const heard = { heard: true, section: 0 };

test('the first tune is due after 25 seconds, or where the first full section starts', () => {
    expect(due({ bar: 4 })).toBe(false); // 16 seconds
    expect(due({ bar: 8 })).toBe(true); // 32 seconds
    expect(due({ bar: 4, section: { type: 'full', start: 4, bars: 8 } })).toBe(true);
    expect(due({ bar: 8, section: null })).toBe(true); // a piece without sections
    expect(due({ bar: 8, tune: heard })).toBe(false);
});

test('every full section has the tune by its second phrase', () => {
    const section = { type: 'full', start: 16, bars: 12 };
    expect(due({ tune: heard, bar: 16, section })).toBe(false);
    expect(due({ tune: heard, bar: 20, section })).toBe(true);
    expect(due({ tune: { heard: true, section: 16 }, bar: 20, section })).toBe(false);
    expect(due({ tune: heard, bar: 16, section: { ...section, bars: 4 } })).toBe(true); // it has only one phrase
});

test('a strong intro, a speech background and a lead turned off are left alone', () => {
    expect(due({ bar: 12, settings: { ...settings, sections: { mode: 'strong' } }, section: { type: 'intro', start: 0, bars: 16 } })).toBe(false);
    for (const leadActivity of [0, .1, .2]) expect(due({ bar: 40, settings: { ...settings, leadActivity } })).toBe(false);
});

test('what is remembered', () => {
    const none = tuneHeard(undefined, { playing: false, section: { start: 0 } });
    expect(none).toEqual({ heard: false, section: null });
    const first = tuneHeard(none, { playing: true, section: { start: 8 } });
    expect(first).toEqual({ heard: true, section: 8 });
    expect(tuneHeard(first, { playing: false, section: { start: 16 } })).toBe(first);
});
