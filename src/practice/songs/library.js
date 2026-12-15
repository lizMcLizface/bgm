// The built-in starter set: public-domain compositions, encoded here in model.js's text format (ours to
// ship). Simplified arrangements say so in `note`. Ordered roughly from easiest; difficulty.js gives each a level.

import { buildSong } from './model';

const PD = 'Public domain composition; this encoding is free to use';

export const LIBRARY = [
    buildSong({
        id: 'au-clair', title: 'Au clair de la lune', composer: 'French folk song', source: 'built in', license: PD,
        note: 'The tune alone, right hand.', bpm: 96, beats: 4, unit: 4, keyFifths: 0,
        right: `C4/q C4/q C4/q D4/q | E4/h D4/h | C4/q E4/q D4/q D4/q | C4/w |
                C4/q C4/q C4/q D4/q | E4/h D4/h | C4/q E4/q D4/q D4/q | C4/w |
                D4/q D4/q D4/q D4/q | A3/h A3/h | D4/q C4/q B3/q A3/q | G3/w |
                C4/q C4/q C4/q D4/q | E4/h D4/h | C4/q E4/q D4/q D4/q | C4/w`,
    }),
    buildSong({
        id: 'twinkle', title: 'Twinkle, Twinkle, Little Star', composer: 'French folk song (Ah! vous dirai-je, maman)', source: 'built in', license: PD,
        note: 'Simple arrangement: the tune over one bass note per chord.', bpm: 100, beats: 4, unit: 4, keyFifths: 0,
        right: `C4/q C4/q G4/q G4/q | A4/q A4/q G4/h | F4/q F4/q E4/q E4/q | D4/q D4/q C4/h |
                G4/q G4/q F4/q F4/q | E4/q E4/q D4/h | G4/q G4/q F4/q F4/q | E4/q E4/q D4/h |
                C4/q C4/q G4/q G4/q | A4/q A4/q G4/h | F4/q F4/q E4/q E4/q | D4/q D4/q C4/h`,
        left: `C3/w | F3/h C3/h | F3/h C3/h | G2/h C3/h |
               C3/h F3/h | C3/h G2/h | C3/h F3/h | C3/h G2/h |
               C3/w | F3/h C3/h | F3/h C3/h | G2/h C3/h`,
    }),
    buildSong({
        id: 'ode-to-joy', title: 'Ode to Joy', composer: 'Ludwig van Beethoven (Symphony No. 9)', source: 'built in', license: PD,
        note: 'The theme in C, with whole-bar bass notes.', bpm: 104, beats: 4, unit: 4, keyFifths: 0,
        right: `E4/q E4/q F4/q G4/q | G4/q F4/q E4/q D4/q | C4/q C4/q D4/q E4/q | E4/q. D4/e D4/h |
                E4/q E4/q F4/q G4/q | G4/q F4/q E4/q D4/q | C4/q C4/q D4/q E4/q | D4/q. C4/e C4/h`,
        left: `C3/w | G2/w | C3/w | G2/w |
               C3/w | G2/w | C3/w | G2/h C3/h`,
    }),
    buildSong({
        id: 'minuet-g', title: 'Minuet in G major, BWV Anh. 114', composer: 'Christian Petzold (Notebook for Anna Magdalena Bach)', source: 'built in', license: PD,
        note: 'The first part (bars 1-16), encoded from the public-domain score: check against a printed edition.', bpm: 108, beats: 3, unit: 4, keyFifths: 1,
        right: `D5/q G4/e A4/e B4/e C5/e | D5/q G4/q G4/q | E5/q C5/e D5/e E5/e F#5/e | G5/q G4/q G4/q |
                C5/q D5/e C5/e B4/e A4/e | B4/q C5/e B4/e A4/e G4/e | F#4/q G4/e A4/e B4/e G4/e | A4/h. |
                D5/q G4/e A4/e B4/e C5/e | D5/q G4/q G4/q | E5/q C5/e D5/e E5/e F#5/e | G5/q G4/q G4/q |
                C5/q D5/e C5/e B4/e A4/e | B4/q C5/e B4/e A4/e G4/e | A4/q B4/e A4/e G4/e F#4/e | G4/h.`,
        left: `G3+B3+D4/h A3/q | B3/h. | C4/h. | B3/h. |
               A3/h. | G3/h. | D4/q B3/q G3/q | D4/q D3/e C4/e B3/e A3/e |
               B3/h A3/q | G3/q B3/q G3/q | C4/h. | B3/q C4/e B3/e A3/e G3/e |
               A3/h F#3/q | G3/h B3/q | C4/q D4/q D3/q | G3/h G2/q`,
    }),
    buildSong({
        id: 'fur-elise', title: 'Für Elise (opening)', composer: 'Ludwig van Beethoven, WoO 59', source: 'built in', license: PD,
        note: 'The first eight bars and the upbeat.', bpm: 66, beats: 3, unit: 8, keyFifths: 0, pickup: 0.5,
        right: `E5/s D#5/s | E5/s D#5/s E5/s B4/s D5/s C5/s | A4/e r/s C4/s E4/s A4/s | B4/e r/s E4/s G#4/s B4/s |
                C5/e r/s E4/s E5/s D#5/s | E5/s D#5/s E5/s B4/s D5/s C5/s | A4/e r/s C4/s E4/s A4/s |
                B4/e r/s E4/s C5/s B4/s | A4/q.`,
        left: `r/e | r/q. | A2/s E3/s A3/s r/s r/e | E2/s E3/s G#3/s r/s r/e |
               A2/s E3/s A3/s r/s r/e | r/q. | A2/s E3/s A3/s r/s r/e |
               E2/s E3/s G#3/s r/s r/e | A2/s E3/s A3/s r/s r/e`,
    }),
];

export const songById = (id) => LIBRARY.find((s) => s.id === id) ?? null;
