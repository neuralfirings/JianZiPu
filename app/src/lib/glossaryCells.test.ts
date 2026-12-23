// A glossary row's cells as the font page shows them, read with given spellings (Review's rows before and after).
import { describe, expect, it } from 'vitest';
import { cellWords, rowCells } from './glossaryCells';
import * as T from './typing';

const sp = (x: Partial<T.Spelling>) => ({ vert_variant: '', common: '', latin: '', latin_alt: '', simplified: '', traditional: '', pinyin: '', ...x }) as T.Spelling;
const typing: T.Typing = { lg_li: sp({ latin: 'U li', simplified: '历', traditional: '歷', pinyin: 'lì' }), md_qi: sp({ latin: 'qi', simplified: '起', pinyin: 'qǐ' }), md_dui: sp({ latin: 'dui', simplified: '对', pinyin: 'duì' }) };
const c = { typing, verticalOnly: new Set<string>() };

describe('rowCells', () => {
  it("a glyph's row: its spellings, and its section's example with the glyph in red", () => {
    const x = rowCells(c, { glyph: 'lg_li', meaning: 'Like {{:u}} and {{ duiqi }}' }, { usage: ['0{}5', '散{}五'] });
    expect(x).toMatchObject({ custom: false, zh: ['历', '歷'], ascii: ['U', 'li'], pinyin: 'lì', shared: true,
      input: [{ html: '散<span class="red">历</span>五', zh: true }, { html: '0<span class="red">U</span>5', zh: false }], output: [{ word: '0U5', glyphs: ['lg_li'] }] });
    expect(cellWords(x)).toEqual(['0U5', ':u', 'duiqi']);
  });
  it('a word typed on its own, after a colon unless the font sets it vertically by itself; none of it red', () => {
    const r = { word: '对起', glyphs: ['md_dui', 'md_qi'] };
    expect(rowCells(c, r, {})).toMatchObject({ zh: [':对起'], ascii: [':duiqi'], pinyin: 'duì qǐ', shared: false, output: [{ word: ':duiqi', glyphs: [] }], meaning: '' });
    expect(rowCells({ typing, verticalOnly: new Set(['md_qi']) }, r, {})).toMatchObject({ zh: ['对起'], ascii: ['duiqi'], output: [{ word: 'duiqi' }] });
  });
  it('a custom row is as it was written, its marks red and its output word by word', () => {
    const x = rowCells(c, { word: '急', glyphs: ['md_qi'], custom: { zh: '急 · 急急', ascii: 'ji~2, ji', pinyin: 'jí', input: ['<r>急</r>吟 <b>'], output: ['<r>急</r>吟 猱'] } }, {});
    expect(x).toMatchObject({ custom: true, zh: ['急', '急急'], ascii: ['ji~2', 'ji'], input: [{ html: '<span class="red">急</span>吟 &lt;b&gt;', zh: true }],
      output: [{ word: '急吟', marked: ['急'] }, { word: '猱', marked: [] }] });
    expect(cellWords(x)).toEqual(['急吟', '急', '猱']);
  });
});
