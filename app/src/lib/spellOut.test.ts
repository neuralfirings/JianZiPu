import { describe, expect, it } from 'vitest';
import { spellingIndex, spellingTable, spellOut, typeHint } from './spellOut';
import * as T from './typing';

const sp = (o: Partial<T.Spelling>): T.Spelling => ({ ...T.empty(), ...o });
const typing: T.Typing = {
  lg_tiao: sp({ latin: 'u', simplified: '挑' }),
  lg_gou: sp({ latin: 'k kk', simplified: '勾 句' }),
  md_dayuan: sp({ latin: 'dayuan', simplified: '打圆', traditional: '打圓' }),
  lg_yan: sp({ latin: 'V', simplified: '掩 罨', vert_variant: 'md_yan' }),
  lg_qiaqi: sp({ latin: 'c', latin_alt: 'qiaqi', simplified: '掐起', traditional: '搯起' }),
  md_7: sp({ latin: '7', simplified: '七' }), md_5: sp({ latin: '5', simplified: '五' }),
  md_3: sp({ latin: '3', simplified: '三' }), md_4: sp({ latin: '4', simplified: '四' })
};

describe('how to type a {{u}} word', () => {
  const table = spellingTable(typing);
  it('takes each glyph\'s main spellings, a vertical form its partner\'s, and writes the hui decimals out', () => {
    expect(table.lg_gou).toEqual(['k', '勾', '勾']);
    expect(table.md_yan).toEqual(['V', '掩', '掩']);
    expect(table['md_7.5']).toEqual(['7.5', '七半', '七半', '七徽半']);
  });
  it('writes a word back in 简体 and ASCII, keeping what no glyph spells', () => {
    const uk = { glyphs: ['lg_tiao', 'advance', 'lg_gou'], clusters: [0, 1, 2] };
    expect(spellOut('u+k', uk, table, 1)).toBe('挑+勾');
    expect(typeHint('u+k', uk, table)).toBe('挑+勾 · u+k');
    expect(typeHint('dayuan', { glyphs: ['blank_colon', 'md_dayuan'], clusters: [0, 0] }, table)).toBe('打圆 · dayuan');
    expect(typeHint(':罨', { glyphs: ['blank_colon', 'md_yan'], clusters: [0, 1] }, table)).toBe(':掩 · :V');
    expect(typeHint('k3,4', { glyphs: ['lg_gou', 'md_3', 'md_4'], clusters: [0, 1, 3] }, table)).toBe('勾三，四 · k3,4');
  });
  it('gives the main spellings whichever one was typed, even where the typing came out otherwise', () => {
    const index = spellingIndex(typing), odd = { glyphs: ['ch_tao', 'ch_qi'], clusters: [0, 1] };
    expect(typeHint('搯起', odd, table, index)).toBe('掐起 · c');
    expect(typeHint('qiaqi ', null, table, index)).toBe('掐起 · c');
    expect(typeHint(':罨', null, table, index)).toBe(':掩 · :V');
    expect(typeHint('nothing', { glyphs: ['n'], clusters: [0] }, table, index)).toBe('');
  });
});
