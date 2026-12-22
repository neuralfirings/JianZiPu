// What the review email's cards say about a character entry and a glossary row.
import { describe, it, expect } from 'vitest';
import type { Design } from './api';
import type { GRow } from './glossary';
import type { SpellingItem } from './merge';
import { glossaryCells, spellingCells, type Cell } from './reviewCells';
import { sideView } from './rowSides.svelte';

const design = { version: 2, center: { x: 0, y: 0 }, areas: {}, layouts: [] } as unknown as Design;
const SVG = '<svg viewBox="0 0 10 10"><path d="M0 0h9v9z"/></svg>';
const said = (cs: Cell[]) => cs.map((c) => [c.label, c.now.map((b) => b.text).join('|'), ...(c.was ? [c.was.map((b) => b.text).join('|')] : [])]);
const layout = { groups: [], sections: { s: { id: 's', title: 'Speed', usage: ['s9{}k3', ''] as [string, string] } }, footer: '[^1]: A book' };
const side = (typing: object, words: string[] = []) => ({ view: sideView(design, typing as never, { du4: SVG }, layout as never),
  words: Object.fromEntries(words.map((w) => [w, { glyphs: ['du4'], pieces: [{ elements: [{ glyph: 'du4', x: 0, y: 0, size: [500, 500] }] }] as never }])) });
const row = (o: Partial<GRow> = {}) => ({ glyph: 'du4', ...o }) as GRow;
const item = (o: object) => ({ kind: 'glossary-row' as const, section: 's', title: 'Speed', row: 'g:du4', status: 'changed' as const, ...o });

describe('spellingCells', () => {
  it('the fields the request changes, with what a changed entry had before; a new one just says', () => {
    const fields = [{ field: 'latin', base: '', theirs: 'du', current: '', conflict: false }, { field: 'simplified', base: '度', theirs: '', current: '', conflict: false }];
    expect(said(spellingCells({ status: 'changed', fields } as unknown as SpellingItem))).toEqual([['Latin Entry', 'du', 'none'], ['简体', 'none', '度']]);
    expect(said(spellingCells({ status: 'added', fields: fields.slice(0, 1) } as unknown as SpellingItem))).toEqual([['Latin Entry', 'du']]);
  });
});
describe('glossaryCells', () => {
  const typing = { du4: { latin: 'du', simplified: '度', pinyin: 'dù' } };
  it('a new row whole, its words drawn once they are laid out', () => {
    const cs = glossaryCells(item({ status: 'added', theirs: row({ meaning: 'Pass **over** {{du}}[^1] <script> [more](#x)' }) }), side({}), side(typing, ['s9duk3', 'du']));
    expect(said(cs)).toEqual([['Section', 'Speed'], ['中文', '度'], ['ASCII', 'du'], ['拼音', 'dù'], ['Input', 's9duk3'], ['Output', 's9duk3'], ['Definition', 'Pass over |du| <script> more']]);
    expect(cs[5].now[0].pic).toMatchObject({ key: 'word:after:48:s9duk3:du4' });
    const def = cs[6].now;
    expect(def[1].pic?.key).toBe('word:after:36:du:');
    expect(def.map((b) => b.html).join('')).toContain('&lt;script&gt; <a href="https://jianzipufont.com/#x">more</a>');
    expect(def.map((b) => b.html).join('')).not.toContain('fnref');
  });
  it('a changed row: before only where it differs; words not laid out stay as text', () => {
    const cs = glossaryCells(item({ base: row({ meaning: 'Old' }), theirs: row({ meaning: 'New' }) }), side({ du4: { latin: 'duo', simplified: '度', pinyin: 'dù' } }), side(typing));
    expect(cs.filter((c) => c.was).map((c) => c.label)).toEqual(['ASCII', 'Input', 'Output', 'Definition']);
    expect(said(cs)[6]).toEqual(['Definition', 'New', 'Old']);
    expect(cs[5].now[0]).toEqual({ text: 's9duk3' });
  });
  it('a row taken out: as it was', () => {
    expect(said(glossaryCells(item({ status: 'deleted', base: row({ meaning: 'Old' }) }), side(typing), side({})))[6]).toEqual(['Definition', 'Old']);
  });
});
