import { describe, expect, it } from 'vitest';
import * as T from './typing';

const sp = (o: Partial<T.Spelling>): T.Spelling => ({ ...T.empty(), ...o });
const CUR: T.Typing = {
  md_a: sp({ latin: 'a', simplified: '甲', pinyin: 'jiǎ' }),
  md_b: sp({ latin: 'b', simplified: '乙' }),
  md_c: sp({ latin: 'c' }),
  md_kept: sp({ latin: 'k' })
};
const FILE: T.Typing = {
  md_a: sp({ latin: 'a', simplified: '甲', pinyin: 'jiǎ' }),          // the same
  md_b: sp({ latin: 'bb', traditional: '乙' }),                       // latin changes, 简体 emptied, 繁體 added
  md_c: sp({ latin: '', pinyin: 'cí' }),                              // latin emptied (replace), pinyin filled
  md_new: sp({ latin: 'n', simplified: '新' })                        // a new row
};

describe('importPlan', () => {
  it('replace: every changed field with its old and new value, emptied ones too; new rows; rows not in the file', () => {
    const p = T.importPlan(CUR, FILE, 'replace');
    expect(p.same).toBe(1);
    expect(p.changed).toEqual([
      { glyph: 'md_b', fields: [{ field: 'latin', from: 'b', to: 'bb' }, { field: 'simplified', from: '乙', to: '' }, { field: 'traditional', from: '', to: '乙' }] },
      { glyph: 'md_c', fields: [{ field: 'latin', from: 'c', to: '' }, { field: 'pinyin', from: '', to: 'cí' }] }
    ]);
    expect(p.added).toEqual([{ glyph: 'md_new', fields: [{ field: 'latin', from: '', to: 'n' }, { field: 'simplified', from: '', to: '新' }] }]);
    expect(p.notInFile).toEqual(['md_kept']);
  });
  it('fill: only empty fields change, nothing is emptied', () => {
    const p = T.importPlan(CUR, FILE, 'fill');
    expect(p.changed).toEqual([
      { glyph: 'md_b', fields: [{ field: 'traditional', from: '', to: '乙' }] },
      { glyph: 'md_c', fields: [{ field: 'pinyin', from: '', to: 'cí' }] }
    ]);
    expect(p.same).toBe(1);
  });
  it('importSpelling gives the rows the plan describes', () => {
    expect(T.importSpelling(CUR.md_b, FILE.md_b, 'replace')).toEqual(sp({ latin: 'bb', traditional: '乙' }));
    expect(T.importSpelling(CUR.md_b, FILE.md_b, 'fill')).toEqual(sp({ latin: 'b', simplified: '乙', traditional: '乙' }));
    expect(T.importSpelling(undefined, FILE.md_new, 'fill')).toEqual(FILE.md_new);
  });
});
