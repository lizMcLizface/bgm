import { describe, it, expect } from 'vitest';
import { drillItems, makePrompt, PROGRESSIONS, progressionItem } from './chords';


describe('progressions', () => {
    const items = drillItems({ tonic: 0, scaleId: 'Major-1', size: 3 });
    it('voice-leads each chord near the one before', () => {
        const c = progressionItem(items, 'I-V-vi-IV', 0, null), g = progressionItem(items, 'I-V-vi-IV', 1, c.voicing);
        expect(c.voicing).toEqual([60, 64, 67]);
        expect(g.voicing).toEqual([59, 62, 67]); // B D G: one hand shape, two fingers move a step
        const am = progressionItem(items, 'I-V-vi-IV', 2, g.voicing), f = progressionItem(items, 'I-V-vi-IV', 3, am.voicing);
        expect(am.voicing).toEqual([60, 64, 69]);
        expect(f.voicing).toEqual([60, 65, 69]);
        expect(makePrompt(f, 0).cue.exact).toEqual([60, 65, 69]);
    });
    it('goes round and round', () => {
        expect(progressionItem(items, 'ii-V-I', 3, null).degree).toBe(2);
        expect(Object.values(PROGRESSIONS).every((p) => p.degrees.every((d) => d >= 1 && d <= 7))).toBe(true);
    });
});
