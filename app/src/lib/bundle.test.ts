// @vitest-environment node
// (fflate tells files from folders with instanceof Uint8Array, which jsdom's realm breaks)
import { describe, expect, it } from 'vitest';
import type { Design } from './api';
import { applySvgs, BundleError, diffSvgs, fromJson, fromStored, fromZip, isEmptyBundle, makeBundle, toJson, toZip, validate, zipName } from './bundle';
import { applyMerge, companions, defaultKeep, designSummary, diffBundle, fontUpdateItems, glyphOf, hunks, lineDiff, revertItems, revertRule, ruleChanges, updateSummary, usesOfGlyph, withChanges } from './merge';
import type { Layout, Relationship } from './api';
import * as T from './typing';
import type { GlossaryRows } from './glossary';

const design = (): Design => ({
  version: 2,
  center: { x: 500, y: 300 },
  areas: {
    left: { label: 'Left hand', size: [350, 350], glyphs: ['md_ming'] },
    hui: { label: '徽 position', size: [350, 350], glyphs: ['md_7'] }
  },
  layouts: [{ name: 'standard', slots: [{ name: 'left', alternatives: [['left']] }], relationships: [], center: {} }]
} as unknown as Design);
const sp = (latin: string): T.Spelling => ({ ...T.empty(), latin });
const SVG = (d: string) => `<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`;
const base = { commit: 'abc', design_hash: 'd0', csv_hash: 'c0' };
const baseSvgs = { md_ming: SVG('M0 0h10v10z'), md_7: SVG('M1 1h10v10z'), md_old: SVG('M2 2h5v5z') };

function draft() {
  const d = design();
  d.areas.hui.size = [380, 350];
  d.areas.char = { label: 'Character', size: [350, 350], glyphs: ['md_new'] };
  return makeBundle({
    design: d, typing: { md_7: sp('qi'), md_new: sp('xin') },
    svgs: { md_ming: baseSvgs.md_ming, md_7: SVG('M1 1h20v20z'), md_new: SVG('M3 3h9v9z') },
    baseDesign: design(), baseTyping: { md_7: sp('7') }, baseSvgs, base,
    author: { id: 'u1', name: 'Mei Lin' }, now: new Date('2026-10-18T10:00:00Z')
  });
}

describe('draft bundle', () => {
  it('lists added, changed and deleted glyph files, ignoring a trailing newline', () => {
    expect(diffSvgs({ a: 'x', b: 'y', c: 'z' }, { a: 'x\n', b: 'Y', d: 'w' })).toEqual({ added: ['d'], changed: ['b'], deleted: ['c'] });
  });
  it('reads a stored draft whether the jsonb column holds the object or the same JSON as a string', () => {
    const b = draft();
    expect(fromStored(JSON.parse(toJson(b)))).toEqual(fromJson(toJson(b)));
    expect(fromStored(toJson(b))).toEqual(fromJson(toJson(b)));
    expect(() => fromStored('"not a draft"')).toThrow(BundleError);
  });
  it('keeps only changed glyphs, plus the originals a merge needs', () => {
    const b = draft();
    expect(b.manifest.svgs).toEqual({ added: ['md_new'], changed: ['md_7'], deleted: ['md_old'] });
    expect(Object.keys(b.svgs).sort()).toEqual(['md_7', 'md_new']);
    expect(Object.keys(b.base.svgs).sort()).toEqual(['md_7', 'md_old']);
    expect(b.manifest.base).toEqual(base);
    expect(applySvgs(baseSvgs, b)).toEqual({ md_ming: baseSvgs.md_ming, md_7: SVG('M1 1h20v20z'), md_new: SVG('M3 3h9v9z') });
    expect(isEmptyBundle(b)).toBe(false);
  });
  it('round-trips through JSON and zip', () => {
    const b = draft();
    expect(fromJson(toJson(b))).toEqual(b);
    const z = fromZip(toZip(b));
    expect(z.manifest).toEqual(b.manifest);
    expect(z.design).toEqual(b.design);
    expect(z.svgs).toEqual(b.svgs);
    expect(z.base.svgs).toEqual(b.base.svgs);
    expect(z.typing.md_new.latin).toBe('xin');
    expect(z.base.typing.md_7.latin).toBe('7');
    expect(zipName(b)).toBe('jzp-draft-mei-lin-2026-10-18.zip');
  });
  it('refuses what it cannot open, in words', () => {
    expect(() => validate({})).toThrow(BundleError);
    const b = draft();
    expect(() => validate({ ...b, manifest: { ...b.manifest, format: 99 } })).toThrow(/newer Builder/);
    expect(() => validate({ ...b, svgs: { '../x': 'y' } })).toThrow(/Bad glyph name/);
    expect(() => fromZip(new Uint8Array([1, 2, 3]))).toThrow(/not a .zip/);
  });
  it('an untouched draft is empty', () => {
    const b = makeBundle({ design: design(), typing: {}, svgs: baseSvgs, baseDesign: design(), baseTyping: {}, baseSvgs, base });
    expect(isEmptyBundle(b)).toBe(true);
  });
});

describe('three-way merge', () => {
  const current = () => ({ design: design(), typing: { md_7: sp('7') } as T.Typing, svgs: { ...baseSvgs } });

  it('turns a draft into reviewable items, none conflicting when the font did not move', () => {
    const items = diffBundle(draft(), current());
    expect(items.map((i) => i.id)).toEqual([
      'glyph:md_7', 'glyph:md_new', 'glyph:md_old', 'spelling:md_7', 'spelling:md_new', 'design:area:hui', 'design:area:char'
    ]);
    expect(items.every((i) => !i.conflict)).toBe(true);
    const hui = items.find((i) => i.id === 'design:area:hui')!;
    expect(hui.kind === 'design' && hui.summary).toEqual(['box 350 × 350 → 380 × 350']);
    expect(items.find((i) => i.id === 'glyph:md_old')!.status).toBe('deleted');
  });
  it('flags conflicts where the font changed the same thing differently, and skips what it already has', () => {
    const cur = current();
    cur.design.areas.hui.size = [400, 350];                  // the font changed the same area
    cur.typing.md_new = sp('xin');                            // the font already has this spelling
    cur.svgs.md_7 = SVG('M1 1h30v30z');                       // and changed the same glyph
    const items = diffBundle(draft(), cur);
    expect(items.find((i) => i.id === 'design:area:hui')!.conflict).toBe(true);
    expect(items.find((i) => i.id === 'glyph:md_7')!.conflict).toBe(true);
    expect(items.some((i) => i.id === 'spelling:md_new')).toBe(false);
    const keep = defaultKeep(items);
    expect(keep['design:area:hui']).toBe(false);
    expect(keep['design:area:char']).toBe(true);
  });
  it('keeps the glossary column under a draft saved before it existed', () => {
    const old = 'glyph_name,vert_variant,common,latin,latin_alt,simplified,traditional,pinyin\n';
    const b = makeBundle({
      design: design(), typing: T.fromCsv(old + 'md_7,,7,qi,,,,qī\n'), svgs: baseSvgs,
      baseDesign: design(), baseTyping: T.fromCsv(old + 'md_7,,7,,,,,qī\n'), baseSvgs, base,
      author: { id: 'u1', name: 'Mei Lin' }, now: new Date('2026-10-18T10:00:00Z')
    });
    const cur = { ...current(), typing: { md_7: { ...T.empty(), common: '7', pinyin: 'qī', glossary: '3c: Numbers' } } as T.Typing };
    const items = diffBundle(b, cur);
    expect(items.map((i) => i.kind === 'spelling' && i.fields.map((f) => f.field))).toEqual([['latin']]);
    expect(applyMerge(items, defaultKeep(items), cur).typing.md_7).toMatchObject({ latin: 'qi', glossary: '3c: Numbers' });
  });
  it('puts every change of a draft, conflicts too, on the font as it is now', () => {
    const old = 'glyph_name,vert_variant,common,latin,latin_alt,simplified,traditional,pinyin\n';
    const b = makeBundle({
      design: design(), typing: T.fromCsv(old + 'md_7,,7,qi,,,,qī\nmd_9,,9,jiu,,,,jiǔ\n'), svgs: baseSvgs,
      baseDesign: design(), baseTyping: T.fromCsv(old + 'md_7,,7,,,,,qī\nmd_9,,9,,,,,jiǔ\n'), baseSvgs, base,
      author: { id: 'u1', name: 'Mei Lin' }, now: new Date('2026-10-18T10:00:00Z')
    });
    const cur = { ...current(), typing: {
      md_7: { ...T.empty(), common: '7', pinyin: 'qī', glossary: '3c: Numbers' },
      md_9: { ...T.empty(), common: '9', latin: 'nine', pinyin: 'jiǔ', glossary: '3c: Numbers' }
    } as T.Typing };
    const m = withChanges(b, cur);
    expect(m.typing.md_7).toMatchObject({ latin: 'qi', glossary: '3c: Numbers' });   // not the draft's empty column
    expect(m.typing.md_9).toMatchObject({ latin: 'jiu', glossary: '3c: Numbers' });  // a conflict: the draft's
  });
  it('keeps the meaning column under a draft saved before it existed', () => {
    const old = 'glyph_name,vert_variant,common,latin,latin_alt,simplified,traditional,pinyin,glossary\n';
    const b = makeBundle({
      design: design(), typing: T.fromCsv(old + 'md_7,,7,qi,,,,qī,\n'), svgs: baseSvgs,
      baseDesign: design(), baseTyping: T.fromCsv(old + 'md_7,,7,,,,,qī,\n'), baseSvgs, base,
      author: { id: 'u1', name: 'Mei Lin' }, now: new Date('2026-10-18T10:00:00Z')
    });
    const cur = { ...current(), typing: { md_7: { ...T.empty(), common: '7', pinyin: 'qī', meaning: 'Seventh hui' } } as T.Typing };
    const items = diffBundle(b, cur);
    expect(items.map((i) => i.kind === 'spelling' && i.fields.map((f) => f.field))).toEqual([['latin']]);
    expect(applyMerge(items, defaultKeep(items), cur).typing.md_7).toMatchObject({ latin: 'qi', meaning: 'Seventh hui' });
  });
  it('applies only the kept items', () => {
    const cur = current();
    const items = diffBundle(draft(), cur);
    const keep = { ...defaultKeep(items), 'glyph:md_old': false, 'spelling:md_7': false };
    const m = applyMerge(items, keep, cur);
    expect(m.design.areas.hui.size).toEqual([380, 350]);
    expect(m.design.areas.char.glyphs).toEqual(['md_new']);
    expect(m.typing.md_7.latin).toBe('7');
    expect(m.typing.md_new.latin).toBe('xin');
    expect(Object.keys(m.svgWrites).sort()).toEqual(['md_7', 'md_new']);
    expect(m.svgDeletes).toEqual([]);
    expect(cur.design.areas.hui.size).toEqual([350, 350]);   // the current font object is untouched
  });
  it('adds, replaces and removes word types by name', () => {
    const t = design();
    t.layouts[0].label = 'Standard word';
    t.layouts.push({ ...t.layouts[0], name: 'chord', label: 'Chord' });
    const b = makeBundle({ design: t, typing: {}, svgs: baseSvgs, baseDesign: design(), baseTyping: {}, baseSvgs, base });
    const cur = current();
    const items = diffBundle(b, cur);
    expect(items.map((i) => i.id)).toEqual(['design:layout:standard', 'design:layout:chord']);
    const m = applyMerge(items, defaultKeep(items), cur);
    expect(m.design.layouts.map((l) => l.name)).toEqual(['standard', 'chord']);
    expect(m.design.layouts[0].label).toBe('Standard word');
  });
  it('summarises an imported design in words', () => {
    const f = design();
    f.areas.left.glyphs.push('md_a', 'md_b');
    expect(designSummary(design(), f)).toEqual(['Area · Left hand: adds md_a, md_b']);
    f.areas.left.size = [360, 350];
    f.areas.hui.glyphs = [];
    expect(designSummary(design(), f)).toEqual(['Area · Left hand: box 350 × 350 → 360 × 350, adds md_a, md_b', 'Area · 徽 position: removes md_7']);
  });
});

describe("an area's members, each its own item", () => {
  const cur = (d = design()) => ({ design: d, typing: {}, svgs: baseSvgs });
  function twoNew() {
    const d = design();
    d.areas.left.glyphs.push('md_a', 'md_b');
    d.areas.left.size = [360, 350];
    d.areas.hui.glyphs = [];
    return makeBundle({ design: d, typing: { md_a: sp('a') }, svgs: { ...baseSvgs, md_a: SVG('M0 0h1v1z'), md_b: SVG('M0 0h2v2z') },
      baseDesign: design(), baseTyping: {}, baseSvgs, base });
  }
  it('lists the box apart from each glyph that joins or leaves', () => {
    const items = diffBundle(twoNew(), cur());
    expect(items.filter((i) => i.kind === 'design').map((i) => [i.id, i.status, i.label, ...(i.kind === 'design' ? i.summary : [])])).toEqual([
      ['design:area:left', 'changed', 'Area · Left hand', 'box 350 × 350 → 360 × 350'],
      ['design:member:left:md_a', 'added', 'Area · Left hand · md_a', 'adds it'],
      ['design:member:left:md_b', 'added', 'Area · Left hand · md_b', 'adds it'],
      ['design:member:hui:md_7', 'deleted', 'Area · 徽 position · md_7', 'removes it']
    ]);
  });
  it('keeps some members and skips others; the box alone leaves the members as they are', () => {
    const items = diffBundle(twoNew(), cur());
    const m = applyMerge(items, { 'design:member:left:md_b': true, 'design:member:hui:md_7': true }, cur());
    expect(m.design.areas.left).toEqual({ label: 'Left hand', size: [350, 350], glyphs: ['md_ming', 'md_b'] });
    expect(m.design.areas.hui.glyphs).toEqual([]);
    const now = design();
    now.areas.left.glyphs.push('md_font');            // the font added one meanwhile
    const m2 = applyMerge(diffBundle(twoNew(), cur(now)), { 'design:area:left': true }, cur(now));
    expect(m2.design.areas.left).toEqual({ label: 'Left hand', size: [360, 350], glyphs: ['md_ming', 'md_font'] });
    expect(Object.keys(m2.design.areas.left)).toEqual(['label', 'size', 'glyphs']);
  });
  it('a member of an area the font removed meanwhile conflicts, and is left out', () => {
    const now = design();
    delete (now.areas as Record<string, unknown>).left;
    const items = diffBundle(twoNew(), cur(now)).filter((i) => i.id.startsWith('design:member:left'));
    expect(items.map((i) => i.conflict)).toEqual([true, true]);
    expect(applyMerge(items, { 'design:member:left:md_a': true }, cur(now)).design.areas.left).toBeUndefined();
  });
  it('a new area is one item, members and all', () => {
    expect(diffBundle(draft(), cur()).filter((i) => i.id.includes('char')).map((i) => i.id)).toEqual(['design:area:char']);
  });
  it('a new glyph takes its spellings and its places in areas along, and one of those takes the glyph', () => {
    const items = diffBundle(twoNew(), cur());
    expect(companions(items, 'md_a')).toEqual(['spelling:md_a', 'design:member:left:md_a']);
    expect(glyphOf(items, items.find((i) => i.id === 'design:member:left:md_b')!)).toBe('md_b');
    expect(glyphOf(items, items.find((i) => i.id === 'design:member:hui:md_7')!)).toBeNull();
  });
  it("a new glyph's glossary entry travels with it, and takes the glyph along", () => {
    const items = [
      { id: 'glyph:md_a', kind: 'glyph', key: 'md_a', status: 'added' },
      { id: 'glossary-row:1e:g:md_a', kind: 'glossary-row', key: '1e:g:md_a', section: '1e', row: 'g:md_a', status: 'added' },
      { id: 'glossary-row:1e:g:md_yin', kind: 'glossary-row', key: '1e:g:md_yin', section: '1e', row: 'g:md_yin', status: 'added' },
      { id: 'glossary-row:1e:w:带起', kind: 'glossary-row', key: '1e:w:带起', section: '1e', row: 'w:带起', status: 'added' }
    ] as unknown as Parameters<typeof companions>[0];
    expect(companions(items, 'md_a')).toEqual(['glossary-row:1e:g:md_a']);
    expect(glyphOf(items, items[1])).toBe('md_a');
    expect(glyphOf(items, items[2])).toBeNull();   // a glyph the font has already
    expect(glyphOf(items, items[3])).toBeNull();   // a word
  });
  it('undoes one member', () => {
    const b = twoNew();
    const items = diffBundle(b, cur()).filter((i) => i.id === 'design:member:left:md_a');
    expect(revertItems(items, cur(b.design)).design.areas.left.glyphs).toEqual(['md_ming', 'md_b']);
  });
  it('counts an area once in a font update', () => {
    expect(updateSummary(diffBundle(twoNew(), cur()).filter((i) => i.kind === 'design'))).toBe('2 areas');
  });
});

describe('updating a draft to a newer font', () => {
  it('brings in what the draft did not touch and asks about what both changed', () => {
    const base = { design: design(), typing: { md_7: sp('7') } as T.Typing, svgs: { md_7: baseSvgs.md_7 } };
    // the font since: area hui resized, md_ming redrawn, md_7 redrawn, a new spelling
    const font = { design: design(), typing: { md_7: sp('7'), md_ming: sp('ming') } as T.Typing, svgs: { ...baseSvgs, md_ming: SVG('M0 0h11v11z'), md_7: SVG('M1 1h40v40z') } };
    font.design.areas.hui.size = [360, 350];
    // the draft: md_7 redrawn its own way, area left relabelled; md_ming rides the font already
    const mine = { design: design(), typing: { md_7: sp('7') } as T.Typing, svgs: { ...font.svgs, md_7: SVG('M1 1h20v20z') } };
    mine.design.areas.left.label = 'Left';
    const items = fontUpdateItems(base, font, mine);
    expect(items.map((i) => [i.id, i.conflict])).toEqual([['glyph:md_7', true], ['spelling:md_ming', false], ['design:area:hui', false]]);
    const m = applyMerge(items, defaultKeep(items), mine);
    expect(m.svgWrites).toEqual({});                          // Keep mine for md_7
    expect(m.design.areas.hui.size).toEqual([360, 350]);
    expect(m.design.areas.left.label).toBe('Left');
    expect(m.typing.md_ming.latin).toBe('ming');
    const take = applyMerge(items, { ...defaultKeep(items), 'glyph:md_7': true }, mine);
    expect(take.svgWrites).toEqual({ md_7: SVG('M1 1h40v40z') });
  });
  it('brings in a glyph only the other line has, moving there (Stable to Next)', () => {
    const stable = { design: design(), typing: {}, svgs: { ...baseSvgs } };
    const next = { design: design(), typing: {}, svgs: { ...baseSvgs, chuo_md: SVG('M2 2h9v9z') } };
    const mine = { design: design(), typing: {}, svgs: { ...baseSvgs } };
    const items = fontUpdateItems(stable, next, mine);
    expect(items.map((i) => [i.id, i.status, i.conflict])).toEqual([['glyph:chuo_md', 'added', false]]);
    expect(applyMerge(items, defaultKeep(items), mine).svgWrites).toEqual({ chuo_md: SVG('M2 2h9v9z') });
    // and back: Next to Stable takes it out
    const back = fontUpdateItems(next, stable, { ...mine, svgs: next.svgs });
    expect(back.map((i) => [i.id, i.status])).toEqual([['glyph:chuo_md', 'deleted']]);
  });
  it('sees no change in an area whose keys are only in another order', () => {
    const font = { design: design(), typing: {}, svgs: { ...baseSvgs } };
    const mine = { design: design(), typing: {}, svgs: { ...baseSvgs } };
    const { label, ...rest } = mine.design.areas.hui;
    mine.design.areas.hui = { ...rest, label } as typeof label & never;
    expect(Object.keys(mine.design.areas.hui)[0]).not.toBe(Object.keys(font.design.areas.hui)[0]);
    expect(fontUpdateItems(font, font, mine)).toEqual([]);
    const b = makeBundle({ design: mine.design, typing: {}, svgs: mine.svgs, baseDesign: font.design, baseTyping: {}, baseSvgs: font.svgs, base: null as never, author: {} });
    expect(diffBundle(b, font)).toEqual([]);
  });
  it('drops changes the font already has', () => {
    const base = { design: design(), typing: {}, svgs: { md_7: baseSvgs.md_7 } };
    const font = { design: design(), typing: {}, svgs: { ...baseSvgs, md_7: SVG('M9 9h1v1z') } };
    const mine = { design: design(), typing: {}, svgs: { ...baseSvgs, md_7: SVG('M9 9h1v1z') } };
    expect(fontUpdateItems(base, font, mine)).toEqual([]);
  });
});

describe('what a font update brings, in words', () => {
  const sp = (key: string, ...fields: T.SpellField[]) =>
    ({ id: `spelling:${key}`, kind: 'spelling', key, status: 'changed', conflict: false,
       fields: fields.map((field) => ({ field, base: '', theirs: 'x', current: '', conflict: false })) }) as never;
  const gl = (key: string) => ({ id: `glyph:${key}`, kind: 'glyph', key, status: 'changed', conflict: false }) as never;
  const lay = (name: string) => ({ id: `design:layout:${name}`, kind: 'design', unit: { type: 'layout', name }, status: 'changed', conflict: false }) as never;
  it('counts glyphs per kind of change, biggest first', () => {
    expect(updateSummary([sp('md_1', 'simplified'), sp('md_2', 'traditional', 'pinyin'), gl('md_3')]))
      .toBe('Chinese spellings for 2 glyphs, pinyin for 1 glyph and 1 glyph drawing');
    expect(updateSummary([sp('md_1', 'latin', 'latin_alt')])).toBe('Latin entries for 1 glyph');
    const gs = (key: string) => ({ id: `glossary:${key}`, kind: 'glossary', key, status: 'changed', conflict: false }) as never;
    expect(updateSummary([lay('standard'), lay('chord'), gl('a'), sp('c', 'simplified'), gs('3e')]))
      .toBe('2 word types, Chinese spellings for 1 glyph, 1 glyph drawing and more');
    expect(updateSummary([gs('3e'), gs('1a')])).toBe('2 glossary changes');
    expect(updateSummary([])).toBe('');
  });
});

describe('line diff', () => {
  it('marks removed and added lines and folds unchanged runs', () => {
    const d = lineDiff('a\nb\nc\nd\ne\nf\ng', 'a\nb\nC\nd\ne\nf\ng');
    expect(d.filter((l) => l.op !== ' ')).toEqual([{ op: '-', text: 'c' }, { op: '+', text: 'C' }]);
    const h = hunks(d, 1);
    expect(h.map((l) => l.op)).toEqual(['…', ' ', '-', '+', ' ', '…']);
  });
});

describe('undoing one change (Your changes)', () => {
  // what Review's "mine" view compares the draft with: what it started from
  const startedFrom = (b: ReturnType<typeof draft>) => {
    const svgs: Record<string, string> = { ...baseSvgs, ...b.base.svgs };
    for (const n of b.manifest.svgs.added) delete svgs[n];
    return { design: b.base.design, typing: b.base.typing, svgs };
  };
  const now = (b: ReturnType<typeof draft>) => ({ design: b.design, typing: b.typing, svgs: { ...baseSvgs, ...b.svgs } });

  it('puts one item back and leaves the rest', () => {
    const b = draft();
    const items = diffBundle(b, startedFrom(b));
    const one = (id: string) => revertItems(items.filter((i) => i.id === id), now(b));
    expect(one('design:area:hui').design.areas.hui.size).toEqual([350, 350]);
    expect(one('design:area:hui').design.areas.char).toBeDefined();        // other changes stay
    expect(one('design:area:char').design.areas.char).toBeUndefined();     // a new area goes
    expect(one('glyph:md_7').svgWrites).toEqual({ md_7: baseSvgs.md_7 });  // the original outline
    expect(one('glyph:md_new').svgDeletes).toEqual(['md_new']);            // a new glyph goes
    expect(one('glyph:md_old').svgWrites).toEqual({ md_old: baseSvgs.md_old }); // a deleted one comes back
    expect(one('spelling:md_7').typing.md_7.latin).toBe('7');
    expect(one('spelling:md_new').typing.md_new).toBeUndefined();
  });

  it('says what still uses a glyph', () => {
    const b = draft();
    expect(usesOfGlyph('md_new', b.design, b.typing)).toEqual({ spellings: true, areas: ['char'] });
    expect(usesOfGlyph('md_old', b.design, b.typing)).toEqual({ spellings: false, areas: [] });
  });

  const rel = (elem: string, gap: number, base: string | null = 'left', axis: 'x' | 'y' = 'y'): Relationship => ({ axis, elem, base, gap });
  const layout = (rs: Relationship[]): Layout => ({ name: 'standard', slots: [], relationships: rs, center: {} } as unknown as Layout);

  it('lists spacing rules that changed, one by one', () => {
    const before = layout([rel('a', 10), rel('b', 20), rel('c', 30)]);
    const after = layout([rel('a', 10), rel('b', 25), rel('d', 5)]);
    expect(ruleChanges(before, after).map((r) => [r.key, r.status])).toEqual([['y|b|left||', 'changed'], ['y|c|left||', 'deleted'], ['y|d|left||', 'added']]);
    expect(ruleChanges(before, after)[0].label).toBe('Vertical · b from left · gap 25');
  });

  it('undoes one rule and keeps the others', () => {
    const before = layout([rel('a', 10), rel('b', 20), rel('c', 30)]);
    const after = layout([rel('a', 10), rel('b', 25), rel('d', 5)]);
    expect(revertRule(after, before, 'y|b|left||').relationships).toEqual([rel('a', 10), rel('b', 20), rel('d', 5)]);
    expect(revertRule(after, before, 'y|d|left||').relationships).toEqual([rel('a', 10), rel('b', 25)]);
    // a removed rule comes back where it was
    expect(revertRule(after, before, 'y|c|left||').relationships).toEqual([rel('a', 10), rel('b', 25), rel('c', 30), rel('d', 5)]);
    expect(revertRule(layout([rel('b', 25)]), before, 'y|a|left||').relationships).toEqual([rel('a', 10), rel('b', 25)]);
  });
});

describe('the glossary in a draft', () => {
  const g = (glyph: string, meaning?: string) => ({ glyph, ...(meaning ? { meaning } : {}) });
  const w = (word: string) => ({ word, glyphs: ['md_a', 'md_b'] });
  const mk = (glossary: GlossaryRows | undefined, baseGlossary: GlossaryRows | undefined) => makeBundle({
    design: design(), typing: {}, svgs: baseSvgs, baseDesign: design(), baseTyping: {}, baseSvgs, base, glossary, baseGlossary
  });
  it('carries it through JSON and the zip, and an old draft has none', () => {
    const b = mk({ '3e': [w('少息'), g('md_a', 'rest')], '1a': [g('md_ming')] }, { '3e': [g('md_a')], '1a': [g('md_ming')] });
    expect(isEmptyBundle(b)).toBe(false);
    expect(fromJson(toJson(b)).glossary).toEqual(b.glossary);
    expect(fromZip(toZip(b)).glossary).toEqual(b.glossary);
    expect(fromZip(toZip(b)).base.glossary).toEqual({ '3e': [g('md_a')], '1a': [g('md_ming')] });
    const old = mk(undefined, undefined);
    expect(old.glossary).toBeUndefined();
    expect(isEmptyBundle(old)).toBe(true);
    expect(diffBundle(old, { design: design(), typing: {}, svgs: baseSvgs, glossary: { '3e': [g('md_a')] } })).toEqual([]);
    // a draft from the words.csv days: its words are dropped, the font's glossary stands
    const legacy = fromJson(JSON.stringify({ ...JSON.parse(toJson(old)), words: [{ word: '少息', glyphs: 'md_a md_b' }] }));
    expect((legacy as { words?: unknown }).words).toBeUndefined();
  });
  it('reviews a subtitle row by row, its order on its own, and leaves alone what the Builder has already', () => {
    const b = mk({ '3e': [w('少息'), g('md_a')], '1a': [g('md_y'), g('md_x')], '2a': [g('lg_gou')] },
                 { '3e': [g('md_a')], '1a': [g('md_x'), g('md_y')], '2a': [] });
    const cur = { design: design(), typing: {}, svgs: baseSvgs, glossary: { '3e': [g('md_a'), g('md_c')], '1a': [g('md_x'), g('md_y')], '2a': [g('lg_gou')] } };
    const items = diffBundle(b, cur).filter((i) => i.kind === 'glossary' || i.kind === 'glossary-row');
    expect(items.map((i) => [i.id, i.status, i.conflict])).toEqual([['glossary:1a', 'changed', false], ['glossary-row:3e:w:少息', 'added', false]]);
    const m = applyMerge(items, { 'glossary:1a': true, 'glossary-row:3e:w:少息': true }, cur);
    // the new word goes in before md_a, as in the draft; md_c, which the Builder added since, stays
    expect(m.glossary).toEqual({ '3e': [w('少息'), g('md_a'), g('md_c')], '1a': [g('md_y'), g('md_x')], '2a': [g('lg_gou')] });
    expect(applyMerge(items, {}, { design: design(), typing: {}, svgs: baseSvgs }).glossary).toBeUndefined();   // left out: untouched
  });
});

describe("the glossary's titles in a draft", () => {
  const lay = (title: string, desc = '') => ({ groups: [{ id: 'right', title: '2: Right', sections: ['2a'] }],
    sections: { '2a': { title, ...(desc ? { description: desc } : {}) } } });
  const mk = (l: ReturnType<typeof lay>, bl: ReturnType<typeof lay>) => makeBundle({
    design: design(), typing: {}, svgs: baseSvgs, baseDesign: design(), baseTyping: {}, baseSvgs, base,
    glossary: { '2a': [] }, baseGlossary: { '2a': [] }, glossaryLayout: l, baseGlossaryLayout: bl });
  it('travels in JSON and the zip, and a subtitle\'s title goes with its rows in Review', () => {
    const b = mk(lay('2a: New', '**d**'), lay('2a: Old'));
    expect(isEmptyBundle(b)).toBe(false);
    expect(fromJson(toJson(b)).glossaryLayout).toEqual(b.glossaryLayout);
    expect(fromZip(toZip(b)).base.glossaryLayout).toEqual(lay('2a: Old'));
    const cur = { design: design(), typing: {}, svgs: baseSvgs, glossary: { '2a': [] }, glossaryLayout: lay('2a: Old') };
    const items = diffBundle(b, cur);
    expect(items.map((i) => [i.id, i.conflict])).toEqual([['glossary:2a', false]]);
    const m = applyMerge(items, { 'glossary:2a': true }, cur);
    expect(m.glossaryLayout!.sections['2a']).toEqual({ title: '2a: New', description: '**d**' });
  });
  it('keeps section titles whole, and never lists a subtitle that was skipped', () => {
    const fresh = { groups: [{ id: 'right', title: '2: Right', sections: ['2a', '2b'] }],
      sections: { '2a': { title: '2a' }, '2b': { title: '2b: New' } } };
    const b = makeBundle({ design: design(), typing: {}, svgs: baseSvgs, baseDesign: design(), baseTyping: {}, baseSvgs, base,
      glossaryLayout: fresh, baseGlossaryLayout: lay('2a') });
    const cur = { design: design(), typing: {}, svgs: baseSvgs, glossary: {}, glossaryLayout: lay('2a') };
    const items = diffBundle(b, cur);
    expect(items.map((i) => i.id)).toEqual(['glossary:2b', 'glossary-titles']);
    const m = applyMerge(items, { 'glossary-titles': true }, cur);              // titles kept, the new subtitle skipped
    expect(m.glossaryLayout!.groups[0].sections).toEqual(['2a']);
  });
});
