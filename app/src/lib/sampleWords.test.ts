import { describe, it, expect } from 'vitest';
import { fits, swaps, wordsAbout } from './sampleWords';
import type { Design, WordPayload } from './api';
import * as T from './typing';

const design = { version: 2, center: { x: 500, y: 300 }, layouts: [],
  areas: { right: { size: [600, 600], glyphs: ['lg_gou', 'lg_tiao'] }, zhu: { size: [200, 600], glyphs: ['mod_zhu'] }, string: { size: [300, 300], glyphs: ['md_3'] } } } as unknown as Design;
const sp = (latin: string, common = '') => ({ ...T.empty(), latin, common });
const typing: T.Typing = { lg_gou: sp('k'), lg_tiao: sp('u'), mod_zhu: sp('', '\\'), md_3: sp('', '3') };
// a toy shaper: \ is 注, k 勾, u 挑, 3 the string
const G: Record<string, [string, string]> = { '\\': ['mod_zhu', 'zhu'], k: ['lg_gou', 'right'], u: ['lg_tiao', 'right'], '3': ['md_3', 'string'] };
const word = (w: string): WordPayload['words'][number] => {
  const els = [...w].filter((c) => G[c]).map((c) => ({ name: G[c][1], area: G[c][1], glyph: G[c][0], x: 0, y: 0, size: [1, 1] as [number, number] }));
  return { word: w, glyphs: els.map((e) => e.glyph), advance: 1000, pieces: [{ glyphs: els.map((e) => e.glyph), layout: 'standard', pen: 0, elements: els }] };
};
const shape = async (ws: string[]) => ws.map(word);

describe('sample words for a change', () => {
  it('a word fits when its word type has the rule’s parts and a glyph the change is about', () => {
    expect(fits(word('\\u3'), { glyphs: ['lg_tiao'], layout: 'standard', parts: ['zhu', 'right'] })).toBe(true);
    expect(fits(word('\\k3'), { glyphs: ['lg_tiao'], layout: 'standard', parts: ['zhu', 'right'] })).toBe(false);
    expect(fits(word('k3'), { glyphs: ['lg_gou'], parts: ['zhu'] })).toBe(false);
    expect(fits(word('k3'), { glyphs: [] })).toBe(true);
  });
  it('swaps a glyph of the same area in: k3 gives u3 for 挑', () => {
    expect(swaps([word('\\k3')], ['lg_tiao'], design, typing)).toEqual(['\\u3']);
    expect(swaps([word('\\k3')], ['md_3'], design, typing)).toEqual([]);          // no Latin spelling to swap in
  });
  it('finds words for a spacing rule of 挑 even when no sample word has it', async () => {
    const ws = await wordsAbout({ glyphs: ['lg_tiao'], layout: 'standard', parts: ['zhu', 'right'] }, design, typing, shape);
    expect(ws.length).toBeGreaterThan(0);
    expect(ws.every((w) => w.includes('u') && w.includes('\\'))).toBe(true);
  });
});
