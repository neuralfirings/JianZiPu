import { describe, expect, it } from 'vitest';
import { applyMerge, glossaryItems, glossarySection, glossaryWhat, itemName, revertItems, type Current, type GlossaryItem, type GlossaryRowItem, type Item } from './merge';
import { inTheFont, upgradeGlossary } from './requests';
import type { Bundle } from './bundle';
import type { GlossaryLayout, GlossaryRows, GRow } from './glossary';

const g = (glyph: string, meaning?: string): GRow => ({ glyph, ...(meaning ? { meaning } : {}) });
const lay = (sections: Record<string, string>): GlossaryLayout => ({
  groups: [{ id: 'all', title: '', sections: Object.keys(sections) }],
  sections: Object.fromEntries(Object.entries(sections).map(([k, title]) => [k, { title }])),
});
/** A draft with only a glossary: its rows and titles now (`theirs`) and where it started (`base`). */
const draft = (base: GlossaryRows, theirs: GlossaryRows, baseLay = lay({ '2b': 'Chords' }), theirsLay = baseLay) =>
  ({ design: { areas: {}, layouts: [] }, typing: {}, svgs: {}, manifest: { svgs: { added: [], changed: [], deleted: [] } },
     glossary: theirs, glossaryLayout: theirsLay,
     base: { design: { areas: {}, layouts: [] }, typing: {}, svgs: {}, glossary: base, glossaryLayout: baseLay } }) as unknown as Bundle;
const font = (glossary: GlossaryRows, glossaryLayout = lay({ '2b': 'Chords' })) => ({ design: { areas: {}, layouts: [] }, typing: {}, svgs: {}, glossary, glossaryLayout }) as unknown as Current;
const keepAll = (items: Item[]) => Object.fromEntries(items.map((i) => [i.id, true]));
const names = (rs?: GRow[]) => (rs ?? []).map((r) => ('glyph' in r ? r.glyph : r.word));

const start = { '2b': [g('xl_cuo'), g('xl_dacuo')] };

describe('the glossary, one row at a time', () => {
  it("a draft from before rows had ids: its untouched rows aren't changes, an edited one keeps the font's id", () => {
    const withId = { '2b': [{ id: 'r22222', ...g('xl_cuo') }, { id: 'r33333', ...g('xl_dacuo') }] };
    expect(glossaryItems(draft(start, start), font(withId))).toEqual([]);
    const items = glossaryItems(draft(start, { '2b': [g('xl_cuo', 'a chord'), g('xl_dacuo')] }), font(withId));
    expect(items.map((i) => [i.id, i.conflict])).toEqual([['glossary-row:2b:g:xl_cuo', false]]);
    expect(applyMerge(items, keepAll(items), font(withId)).glossary!['2b'][0]).toEqual({ id: 'r22222', glyph: 'xl_cuo', meaning: 'a chord' });
  });

  it('two rows added to a subtitle are two items, each added', () => {
    const items = glossaryItems(draft(start, { '2b': [g('xl_cuo'), g('xl_dacuo'), g('qia1'), g('qia2')] }), font(start));
    expect(items.map((i) => [i.id, i.status])).toEqual([['glossary-row:2b:g:qia1', 'added'], ['glossary-row:2b:g:qia2', 'added']]);
    expect(items.map((i) => itemName(i))).toEqual(['Glossary · qia1', 'Glossary · qia2']);
    expect(glossarySection(items[0] as GlossaryRowItem)).toBe('2b · Chords');
  });

  it('keeps one row without the other, between the same neighbours', () => {
    const items = glossaryItems(draft(start, { '2b': [g('xl_cuo'), g('qia1'), g('xl_dacuo'), g('qia2')] }), font(start));
    const one = applyMerge(items, { 'glossary-row:2b:g:qia2': true }, font(start));
    expect(names(one.glossary!['2b'])).toEqual(['xl_cuo', 'xl_dacuo', 'qia2']);
    const both = applyMerge(items, keepAll(items), font(start));
    expect(names(both.glossary!['2b'])).toEqual(['xl_cuo', 'qia1', 'xl_dacuo', 'qia2']);
    // the font added a row since: the draft's rows still go next to theirs, the font's stays
    const since = font({ '2b': [g('xl_cuo'), g('xl_new'), g('xl_dacuo')] });
    expect(names(applyMerge(glossaryItems(draft(start, { '2b': [g('xl_cuo'), g('qia1'), g('xl_dacuo')] }), since), { 'glossary-row:2b:g:qia1': true }, since).glossary!['2b']))
      .toEqual(['xl_cuo', 'qia1', 'xl_new', 'xl_dacuo']);
  });

  it('a row taken out, and a row whose definition changed', () => {
    const items = glossaryItems(draft(start, { '2b': [g('xl_cuo', 'pluck two strings')] }), font(start));
    expect(items.map((i) => [i.id, i.status, i.conflict])).toEqual([['glossary-row:2b:g:xl_cuo', 'changed', false], ['glossary-row:2b:g:xl_dacuo', 'deleted', false]]);
    expect(glossaryWhat(items[1] as GlossaryRowItem)).toBe('xl_dacuo');
    const m = applyMerge(items, keepAll(items), font(start));
    expect(m.glossary!['2b']).toEqual([g('xl_cuo', 'pluck two strings')]);
  });

  it('a row the font changed too conflicts; one the font already has is no change', () => {
    const items = glossaryItems(draft(start, { '2b': [g('xl_cuo', 'mine'), g('xl_dacuo')] }), font({ '2b': [g('xl_cuo', 'theirs'), g('xl_dacuo')] }));
    expect(items.map((i) => i.conflict)).toEqual([true]);
    expect(glossaryItems(draft(start, { '2b': [g('xl_cuo', 'same'), g('xl_dacuo')] }), font({ '2b': [g('xl_cuo', 'same'), g('xl_dacuo')] }))).toEqual([]);
  });

  it('a new order, or a new title, is the subtitle\'s own item', () => {
    const items = glossaryItems(draft(start, { '2b': [g('xl_dacuo'), g('xl_cuo'), g('qia1')] }), font(start));
    expect(items.map((i) => i.id)).toEqual(['glossary-row:2b:g:qia1', 'glossary:2b']);
    const sec = items[1] as GlossaryItem;
    expect([sec.whole, sec.order, glossaryWhat(sec)]).toEqual([false, true, 'the order of Chords']);
    // the order alone: the rows that are there go into the draft's order, without the new row
    expect(names(applyMerge(items, { 'glossary:2b': true }, font(start)).glossary!['2b'])).toEqual(['xl_dacuo', 'xl_cuo']);
    expect(names(applyMerge(items, keepAll(items), font(start)).glossary!['2b'])).toEqual(['xl_dacuo', 'xl_cuo', 'qia1']);
    const titled = glossaryItems(draft(start, start, lay({ '2b': 'Chords' }), lay({ '2b': 'Chords and Multi-Note' })), font(start));
    expect(titled.map((i) => [i.id, (i as GlossaryItem).order, glossaryWhat(i as GlossaryItem)])).toEqual([['glossary:2b', false, 'Chords and Multi-Note']]);
  });

  it('a new subtitle is one item, with its rows', () => {
    const items = glossaryItems(draft(start, { ...start, '2c': [g('a'), g('b')] }, lay({ '2b': 'Chords' }), lay({ '2b': 'Chords', '2c': 'Slides' })), font(start));
    const sub = items.find((i) => i.id === 'glossary:2c') as GlossaryItem;
    expect([sub.status, sub.whole, itemName(sub)]).toEqual(['added', true, 'Glossary · Slides']);
    expect(items.some((i) => i.kind === 'glossary-row')).toBe(false);
  });

  it('Undo puts a row back where it was, or takes a new one out', () => {
    const now = { '2b': [g('qia1'), g('xl_dacuo')] };      // xl_cuo taken out, qia1 added
    const items = glossaryItems(draft(start, now), font(start));
    expect(names(revertItems(items.filter((i) => i.id === 'glossary-row:2b:g:xl_cuo'), font(now)).glossary!['2b'])).toEqual(['qia1', 'xl_cuo', 'xl_dacuo']);
    expect(names(revertItems(items.filter((i) => i.id === 'glossary-row:2b:g:qia1'), font(now)).glossary!['2b'])).toEqual(['xl_dacuo']);
  });

  it('a Change Request sent with a subtitle whole reads as its rows, with its decision', () => {
    const bundle = draft(start, { '2b': [g('xl_cuo'), g('xl_dacuo'), g('qia1'), g('qia2')] });
    const old = upgradeGlossary({ bundle, item_ids: ['glyph:qia1', 'glossary:2b'], decisions: { 'glossary:2b': 'keep' } });
    expect(old.item_ids).toEqual(['glyph:qia1', 'glossary-row:2b:g:qia1', 'glossary-row:2b:g:qia2']);
    expect(old.decisions).toEqual({ 'glossary-row:2b:g:qia1': 'keep', 'glossary-row:2b:g:qia2': 'keep' });
    const now = { bundle, item_ids: ['glossary-row:2b:g:qia1'], decisions: {} };
    expect(upgradeGlossary(now)).toEqual(now);                 // sent since: nothing to read differently
  });

  it('In the font now: only rows the font has, whether or not the font\'s glossary is passed', () => {
    const bundle = draft(start, { '2b': [g('xl_cuo'), g('xl_dacuo'), g('qia1'), g('qia2')] });
    const items = glossaryItems(bundle, font(start));
    expect([...inTheFont(items, bundle, font(start))]).toEqual([]);
    const without = { design: { areas: {}, layouts: [] }, typing: {}, svgs: {} } as unknown as Current;
    expect([...inTheFont(items, bundle, without)]).toEqual([]);              // not "all of them"
    const released = font({ '2b': [g('xl_cuo'), g('xl_dacuo'), g('qia1')] });
    expect([...inTheFont(items, bundle, released)]).toEqual(['glossary-row:2b:g:qia1']);
  });
});

describe("the glossary's footnotes", () => {
  it('are one item, kept whole, undone whole, and leave a font that changed them too in conflict', () => {
    const base = lay({ '2b': 'Chords' }), mine = { ...base, footer: '[^1]: Smith, p. 12' };
    const items = glossaryItems(draft(start, start, base, mine), font(start));
    expect(items.map((i) => [i.id, itemName(i)])).toEqual([['glossary-footer', 'Glossary · footnotes']]);
    expect(applyMerge(items, keepAll(items), font(start)).glossaryLayout!.footer).toBe('[^1]: Smith, p. 12');
    expect(revertItems(items, font(start, mine)).glossaryLayout!.footer).toBeUndefined();
    // the font has them already: nothing to keep; the font changed them since: a conflict
    expect(glossaryItems(draft(start, start, base, mine), font(start, mine))).toEqual([]);
    const other = glossaryItems(draft(start, start, base, mine), font(start, { ...base, footer: '[^1]: Lee' }));
    expect(other[0].conflict).toBe(true);
  });
});
