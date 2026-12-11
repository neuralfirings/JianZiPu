import { describe, expect, it } from 'vitest';
import { rowChoices, rowNamed, rowUrl } from './feedbackRows';
import type { Typing } from './typing';

const typing = { md_qing: { simplified: '轻', traditional: '輕', pinyin: 'qīng', latin: 'qing' } } as unknown as Typing;
const rows = { '1a': [{ id: 'r7kq2m', glyph: 'md_qing' }, { glyph: 'md_new' }], '3e': [{ id: 'r22222', word: '名七', glyphs: ['md_ming', 'md_7'] }] };

describe("a message's glossary row", () => {
  it('is chosen from the rows with an id, by section', () => {
    const c = rowChoices(rows, typing, (s) => `Section ${s}`);
    expect(c.map((x) => [x.value, x.label, x.group])).toEqual([['r7kq2m', '轻 · 輕 · qīng', 'Section 1a'], ['r22222', '名七', 'Section 3e']]);
    expect(c[0].search).toContain('qing');
  });
  it('shows by its 中文 and links to the page', () => {
    expect(rowNamed(rows, typing, 'r7kq2m')).toEqual({ label: '轻', section: '1a' });
    expect(rowNamed(rows, typing, 'r33333')).toBeNull();
    expect(rowUrl('https://jianzipufont.com/vnext', 'r7kq2m')).toBe('https://jianzipufont.com/vnext#r7kq2m');
  });
});
