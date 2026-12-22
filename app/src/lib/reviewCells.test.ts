// What the review email's cards say about a character entry and a glossary row.
import { describe, it, expect } from 'vitest';
import type { Design } from './api';
import type { GRow } from './glossary';
import type { SpellingItem } from './merge';
import { glossaryCard, spellingCells, type Bit, type Cell } from './reviewCells';
import { sideView } from './rowSides.svelte';

const design = { version: 2, center: { x: 0, y: 0 }, areas: {}, layouts: [] } as unknown as Design;
const SVG = '<svg viewBox="0 0 10 10"><path d="M0 0h9v9z"/></svg>';
const said = (cs: Cell[]) => cs.map((c) => [c.label, c.now.map((b) => b.text).join('|'), ...(c.was ? [c.was.map((b) => b.text).join('|')] : [])]);
const layout = { groups: [], sections: { s: { id: 's', title: 'Speed', usage: ['s9{}k3', ''] as [string, string] } }, footer: '[^1]: A book' };
const side = (typing: object, words: string[] = []) => ({ view: sideView(design, typing as never, { du4: SVG }, layout as never),
  words: Object.fromEntries(words.map((w) => [w, { glyphs: ['du4'], pieces: [{ elements: [{ glyph: 'du4', x: 0, y: 0, size: [500, 500] }] }] as never }])) });
const row = (o: Partial<GRow> = {}) => ({ glyph: 'du4', ...o }) as GRow;
const item = (o: { base?: GRow; theirs?: GRow }) => ({ section: 's', title: 'Speed', ...o });
const words = (bs: Bit[]) => bs.map((b) => b.text).join('|');

describe('spellingCells', () => {
  it('the fields the request changes, with what a changed entry had before; a new one just says', () => {
    const fields = [{ field: 'latin', base: '', theirs: 'du', current: '', conflict: false }, { field: 'simplified', base: '度', theirs: '', current: '', conflict: false }];
    expect(said(spellingCells({ status: 'changed', fields } as unknown as SpellingItem))).toEqual([['Latin Entry', 'du', 'none'], ['简体', 'none', '度']]);
    expect(said(spellingCells({ status: 'added', fields: fields.slice(0, 1) } as unknown as SpellingItem))).toEqual([['Latin Entry', 'du']]);
  });
});
describe('glossaryCard', () => {
  const typing = { du4: { latin: 'du', simplified: '度', pinyin: 'dù' } };
  it('a new row as the page has it, its words drawn once they are laid out', () => {
    const { section, now, was } = glossaryCard(item({ theirs: row({ meaning: 'Pass **over** {{du}}[^1] <script> [more](#x)' }) }), side({}), side(typing, ['s9duk3', 'du']))!;
    expect([section, was, now.changed, now.zh, now.pinyin, now.ascii]).toEqual(['Speed', undefined, [], ['度'], 'dù', ['du']]);
    expect([words(now.input), words(now.output), words(now.meaning)]).toEqual(['s9duk3', 's9duk3', 'Pass over |du| <script> more']);
    expect(now.output[0].pic).toMatchObject({ key: 'word:after:48:s9duk3:du4' });
    expect(now.meaning[1].pic?.key).toBe('word:after:36:du:');
    const html = now.meaning.map((b) => b.html).join('');
    expect(html).toContain('&lt;script&gt; <a href="https://jianzipufont.com/#x">more</a>');
    expect(html).not.toContain('fnref');
  });
  it('a changed row: as it was too, and which cells changed; words not laid out stay as text', () => {
    const { now, was } = glossaryCard(item({ base: row({ meaning: 'Old' }), theirs: row({ meaning: 'New' }) }), side({ du4: { latin: 'duo', simplified: '度', pinyin: 'dù' } }), side(typing))!;
    expect(now.changed).toEqual(['ascii', 'example', 'meaning']);
    expect([was!.ascii, words(was!.meaning), words(now.meaning)]).toEqual([['duo'], 'Old', 'New']);
    expect(now.output[0]).toEqual({ text: 's9duk3' });
  });
  it('a row taken out: as it was; one that reads the same: once', () => {
    const gone = glossaryCard(item({ base: row({ meaning: 'Old' }) }), side(typing), side({}))!;
    expect([words(gone.now.meaning), gone.was]).toEqual(['Old', undefined]);
    expect(glossaryCard(item({ base: row(), theirs: row() }), side(typing), side(typing))!.was).toBeUndefined();
  });
});
