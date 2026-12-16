import { describe, it, expect } from 'vitest';
import {
  empty, issues, cellNote, firstSpelling, shown, partners, changedGlyphs, toRecords, fromCatalog,
  toCsv, fromCsv, parseGrid, pinyinToLatin, isDecimal, decimalPatterns, type Typing, type Spelling
} from './typing';

const sp = (s: Partial<Spelling>): Spelling => ({ ...empty(), ...s });
const base = (): Typing => ({
  lg_gou: sp({ latin: 'k', simplified: '勾', pinyin: 'gōu' }),
  lg_tuo: sp({ latin: 'h', simplified: '托' }),
  lg_ti: sp({ latin: 'i', simplified: '剔' }),
  lg_lun: sp({ latin: 'lun', simplified: '轮', traditional: '輪', vert_variant: 'md_lun' }),
  md_lun: sp({}),
  md_san: sp({ common: '0', simplified: '散', vert_variant: 'md_san2' }),
  md_san2: sp({ latin: 'san' })
});

describe('issues', () => {
  it('finds nothing in a clean set', () => expect(issues(base())).toEqual([]));
  it('names the spelling and both glyphs of a clash', () => {
    const t = base(); t.lg_tuo.latin = 'k';
    const [e] = issues(t);
    expect(e).toMatchObject({ kind: 'clash', value: 'k', glyphs: ['lg_gou', 'lg_tuo'] });
    expect(e.message).toContain('lg_gou');
  });
  it('lets a vertical pair share a spelling, and nothing else', () => {
    const t = base(); t.md_lun.latin = 'lun';
    expect(issues(t)).toEqual([]);
    t.lg_ti.latin = 'lun';
    expect(issues(t).map((e) => e.kind)).toEqual(['clash']);
  });
  it('treats Latin Entry and its Alt as one namespace', () => {
    const t = base(); t.lg_tuo.latin_alt = 'k';
    expect(issues(t)).toHaveLength(1);
  });
  it.each([
    ['latin', '4xi', 'start with a letter'], ['latin', 'ban-lun', 'only letters'],
    ['simplified', 'abc', 'Chinese characters and Chinese punctuation'], ['simplified', '点', 'marks a position'],
    ['simplified', '名：', 'read by the font itself'], ['traditional', '｜', 'read by the font itself'], ['latin', '4[', 'start with a letter']
  ] as const)('rejects %s = %s', (f, v, msg) => {
    const t = base(); t.lg_ti[f] = v;
    expect(issues(t)[0].message).toContain(msg);
  });
  it.each([
    ['latin', '['], ['latin', ']'], ['latin_alt', '[k'], ['simplified', '【'], ['traditional', '【反】'], ['simplified', '《》'], ['simplified', '推出']
  ] as const)('takes %s = %s', (f, v) => {
    const t = base(); t.lg_ti[f] = v;
    expect(issues(t)).toEqual([]);
  });
  it('checks vertical forms against the known glyphs', () => {
    const t = base(); t.lg_ti.vert_variant = 'md_nope';
    expect(issues(t, new Set(Object.keys(t)))[0].message).toContain('md_nope');
  });
});

describe('several spellings in one field', () => {
  it('checks each spelling on its own, in issues and in the cell', () => {
    const t = base(); t.lg_gou.latin_alt = 'gou ggou'; t.lg_gou.traditional = '牽 牽甲';
    expect(issues(t)).toEqual([]);
    t.lg_tuo.latin_alt = 'tuo ggou';
    expect(issues(t)).toMatchObject([{ kind: 'clash', value: 'ggou', glyphs: ['lg_gou', 'lg_tuo'] }]);
    t.lg_tuo.latin_alt = 'tuo';
    t.lg_ti.simplified = '剔 a';
    expect(issues(t)).toMatchObject([{ kind: 'invalid', glyph: 'lg_ti', field: 'simplified', value: 'a' }]);
    t.lg_ti.simplified = '剔';
    expect(cellNote(t, 'lg_tuo', 'latin_alt', 'tuo ggou')?.text).toBe('ggou: already used by lg_gou');
  });

describe('the string marks', () => {
  it('keeps S, 弦 and 絃 alone for marking a string (五弦, 5S)', () => {
    const t = base();
    for (const [field, v] of [['latin', 'S'], ['latin_alt', 'S'], ['simplified', '弦'], ['traditional', '絃']] as const) {
      const u = structuredClone(t); u.lg_ti[field] = v;
      expect(issues(u)).toMatchObject([{ kind: 'invalid', glyph: 'lg_ti', field, value: v }]);
      expect(cellNote(u, 'lg_ti', field, v)?.text).toContain('marks a string');
    }
    const ok = structuredClone(t); ok.lg_ti.latin_alt = 'Sti'; ok.lg_ti.simplified = '弦外';
    expect(issues(ok)).toEqual([]);
  });
});

  it('takes a variant as ~ and a number at the end of a Latin spelling, nowhere else', () => {
    const t = base(); t.lg_ti.latin_alt = 'ti~2 ti2b~3';
    expect(issues(t)).toEqual([]);
    for (const bad of ['ti~', '~2', 'ti~x', 't~2b', 'ti~2~3']) {
      t.lg_ti.latin_alt = bad;
      expect(issues(t)).toMatchObject([{ kind: 'invalid', glyph: 'lg_ti', field: 'latin_alt', value: bad }]);
    }
    expect(cellNote(t, 'lg_tuo', 'traditional', '托 托甲')).toEqual({ level: 'free', text: '2 spellings, all free' });
    expect(cellNote(t, 'lg_tuo', 'simplified', '托 a')?.text).toContain('a: Chinese characters');
    expect(cellNote(t, 'lg_tuo', 'latin_alt', 'h')?.level).toBe('warn');            // already its Latin Entry
    expect(cellNote(t, 'lg_tuo', 'latin_alt', 'to to')?.level).toBe('warn');
  });
  it('labels a tile with the main (first) spelling', () => {
    const t = base(); t.lg_gou.latin = 'k gou';
    expect(firstSpelling(t, 'lg_gou')?.text).toBe('k');
  });
});

describe('cellNote', () => {
  it('says free, taken, shared, joins, invalid', () => {
    const t = base();
    expect(cellNote(t, 'lg_tuo', 'latin', 't')?.level).toBe('free');
    expect(cellNote(t, 'lg_tuo', 'latin', 'k', undefined, (g) => (g === 'lg_gou' ? '勾' : ''))?.text).toBe('already used by 勾 (lg_gou)');
    expect(cellNote(t, 'md_lun', 'latin', 'lun')?.level).toBe('shared');
    expect(cellNote(t, 'lg_tuo', 'latin', 'ki')?.level).toBe('joins');
    expect(cellNote(t, 'lg_tuo', 'latin', '4k')?.level).toBe('error');
    expect(cellNote(t, 'lg_tuo', 'latin', '')).toBeNull();
    expect(cellNote(t, 'lg_tuo', 'pinyin', 'tuō')).toBeNull();
  });
});

describe('vertical forms and labels', () => {
  it('maps vertical forms to their partner', () => expect(partners(base())).toEqual({ md_lun: 'lg_lun', md_san2: 'md_san' }));
  it('shows the partner\'s spelling as inherited, but keeps its own', () => {
    const t = base();
    expect(shown(t, 'md_lun', 'latin')).toEqual({ value: 'lun', inherited: 'lg_lun' });
    expect(shown(t, 'md_san2', 'latin')).toEqual({ value: 'san', inherited: null });
    expect(shown(t, 'md_san2', 'simplified')).toEqual({ value: '散', inherited: 'md_san' });
  });
  it('labels a tile with the first working spelling', () => {
    const t = base();
    expect(firstSpelling(t, 'lg_gou')?.text).toBe('k');
    expect(firstSpelling(t, 'md_san')?.text).toBe('0');
    expect(firstSpelling(t, 'md_lun')).toEqual({ text: 'lun', inherited: 'lg_lun' });
    expect(firstSpelling(t, 'md_nothing')).toBeNull();
  });
});

describe('decimals', () => {
  it('recognises position decimals', () => {
    expect(isDecimal('md_7.6')).toBe(true);
    expect(isDecimal('md_13.blank')).toBe(true);
    expect(isDecimal('md_7')).toBe(false);
  });
  it('spells their patterns', () => {
    expect(decimalPatterns('md_7.6')).toEqual(['7.6', '7点6', '七点六', '七徽六']);
    expect(decimalPatterns('md_12.blank')).toEqual(['12.']);
  });
});

describe('records and CSV', () => {
  it('lists what changed', () => {
    const a = base(), b = base(); b.lg_gou.latin = 'g'; b.new_one = sp({ latin: 'x' });
    expect(changedGlyphs(a, b)).toEqual(['lg_gou', 'new_one']);
  });
  it('drops empty rows from records', () => {
    expect(toRecords(base()).map((r) => r.glyph_name)).not.toContain('md_lun');
  });
  it('reads the catalog, ignoring glyphs with nothing', () => {
    const t = fromCatalog([{ glyph: 'a', latin: 'x', areas: [] }, { glyph: 'b', latin: '' }]);
    expect(Object.keys(t)).toEqual(['a']);
  });
  it('round-trips through CSV, in the given order, quoting commas', () => {
    const t = base(); t.lg_ti.pinyin = 'a, b';
    const text = toCsv(t, ['md_san', 'lg_gou']);
    expect(text.split('\n')[0]).toBe('glyph_name,vert_variant,common,latin,latin_alt,simplified,traditional,pinyin');
    expect(text.split('\n')[1].startsWith('md_san,')).toBe(true);
    expect(text).toContain('"a, b"');
    const back = fromCsv(text);
    expect(back.lg_ti.pinyin).toBe('a, b');
    expect(back.lg_lun).toEqual(t.lg_lun);
  });
  it('imports an old CSV with ID/keys/filename columns', () => {
    const t = fromCsv('ID,keys,filename,glyph_name,vert_variant,common,latin,latin_alt,simplified,traditional,pinyin\n1,s,md_ming,md_ming,,,s,,名,,míng\n');
    expect(t.md_ming).toEqual({ ...empty(), latin: 's', simplified: '名', pinyin: 'míng' });
  });
  it('drops the old glossary columns: the glossary is site/glossary.json now', () => {
    const t = fromCsv('glyph_name,latin,simplified,glossary,glossary_order,meaning\nlg_gou,k,勾,2a: Basic Right Hand,1,pluck\n');
    expect(t.lg_gou).toEqual({ ...empty(), latin: 'k', simplified: '勾' });
    expect(toCsv(t).split('\n')[0]).toBe('glyph_name,vert_variant,common,latin,latin_alt,simplified,traditional,pinyin');
  });
  it('parses a spreadsheet paste', () => expect(parseGrid('a\tb\nc\td\n')).toEqual([['a', 'b'], ['c', 'd']]));
  it('suggests a Latin Entry from the PinYin', () => {
    expect(pinyinToLatin('wǎng')).toBe('wang');
    expect(pinyinToLatin('bàn lún')).toBe('banlun');
  });
});
