// Three-way merge of a draft into the current font: base (what the draft started from),
// theirs (the draft), current (the font as it is now). Each change is one reviewable item:
// a glyph file, one glyph's spellings, one unit of design.json (an area's settings, one glyph
// joining or leaving an area, a word type, the page center, the stroke weight, the sample sets), one
// row of the glossary added, taken out or edited, or a glossary subtitle's own settings and row order
// (a new or removed subtitle: one item with its rows). A new or removed area is one item, whole. An item conflicts when the current font
// also changed it since the base, differently. Pure functions; the Review screen and the
// "font changed since you started" update both use them.
import type { Area, Design, Layout, Relationship } from './api';
import type { Bundle, SvgMap } from './bundle';
import * as T from './typing';
import { changedSections, rowKey, rowName, sansId, type GlossaryLayout, type GRow, type GlossaryRows, type Group, type SectionMeta } from './glossary';

export type Status = 'added' | 'changed' | 'deleted';
type Base = { id: string; status: Status; conflict: boolean };
export type GlyphItem = Base & { kind: 'glyph'; key: string; base?: string; theirs?: string; current?: string };
export type FieldChange = { field: T.SpellField; base: string; theirs: string; current: string; conflict: boolean };
export type SpellingItem = Base & { kind: 'spelling'; key: string; fields: FieldChange[] };
/** `area`: an area's box, advance and label (and, for a new or removed area, its members too: the
 *  item's value then has `glyphs`); `member`: one glyph in area `name` (value true, or undefined: not in it). */
export type DesignUnit = { type: 'area' | 'member' | 'layout' | 'center' | 'glyph_weight' | 'test_sets'; name?: string; glyph?: string };
export type DesignItem = Base & {
  kind: 'design'; key: string; unit: DesignUnit; label: string; summary: string[];
  base?: unknown; theirs?: unknown; current?: unknown;
};
/** One subtitle of the glossary (site/glossary.json): its title, example and description (`meta`,
 *  from a draft that has them; undefined: not there) and the order of its rows. `whole`: a subtitle
 *  the draft adds or removes, or one the font has since removed: its rows come and go with it. Else
 *  its rows are items of their own (GlossaryRowItem), and this one is its settings (`meta` changed)
 *  and/or the order of the rows both sides keep (`order`). `base`, `theirs`, `current`: its rows. */
export type GlossaryItem = Base & { kind: 'glossary'; key: string; base: GRow[]; theirs: GRow[]; current: GRow[];
  meta?: { base?: SectionMeta; theirs?: SectionMeta; current?: SectionMeta }; whole: boolean; order: boolean };
/** One row of a glossary subtitle, added, taken out or edited (its meaning or example). `key`:
 *  `<subtitle>:<row>` (row: rowKey(), g:<glyph> or w:<word>). `theirsOrder`, `baseOrder`: the
 *  subtitle's rows on each side, to put a row back between the same neighbours. */
export type GlossaryRowItem = Base & { kind: 'glossary-row'; key: string; section: string; row: string; title: string;
  base?: GRow; theirs?: GRow; current?: GRow; baseOrder: string[]; theirsOrder: string[] };
/** The glossary's section titles: their names, short names, descriptions and which subtitles each holds, whole. */
export type GlossaryTitlesItem = Base & { kind: 'glossary-titles'; key: 'titles'; base: Group[]; theirs: Group[]; current: Group[] };
/** The glossary's footnotes (the text at the foot of the page), whole. */
export type GlossaryFooterItem = Base & { kind: 'glossary-footer'; key: 'footer'; base: string; theirs: string; current: string };
export type Item = GlyphItem | SpellingItem | DesignItem | GlossaryItem | GlossaryRowItem | GlossaryTitlesItem | GlossaryFooterItem;
export type Current = { design: Design; typing: T.Typing; svgs: SvgMap; glossary?: GlossaryRows; glossaryLayout?: GlossaryLayout };

/** JSON with each object's keys sorted: the same area written {label, size} or {size, label} is the same area
 *  (design.json from git and a draft saved by another version of the Builder can order keys differently). */
const canon = (v: unknown): string => JSON.stringify(v ?? null, (_, x) =>
  x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x);
export const same = (a: unknown, b: unknown) => canon(a) === canon(b);

/** What a glossary item changes, in words: a row's name (ji2_md, 带起); a subtitle's title (a new or
 *  removed one, or its title, example or description), or "the order of" it. */
export function glossaryWhat(it: GlossaryItem | GlossaryRowItem): string {
  if (it.kind === 'glossary-row') return rowName((it.theirs ?? it.base)!);
  const title = it.meta?.theirs?.title || it.meta?.base?.title || it.key;
  if (it.whole || !it.order) return title;
  return it.meta && !same(it.meta.base, it.meta.theirs) ? `${title}, and its order` : `the order of ${title}`;
}

/** The subtitle a glossary item is in, as the page numbers it: its id and title (1b · Speed). */
export const glossarySection = (it: GlossaryItem | GlossaryRowItem) => {
  const title = it.kind === 'glossary-row' ? it.title : it.meta?.theirs?.title || it.meta?.base?.title;
  const id = it.kind === 'glossary-row' ? it.section : it.key;
  return title ? `${id} · ${title}` : id;
};

/** An item's name in a list of changes: Glyph · lg_gou, Spellings · lg_gou, Glossary · ji2_md… */
export function itemName(i: Item): string {
  return i.kind === 'design' ? i.label : i.kind === 'spelling' ? `Spellings · ${i.key}` : i.kind === 'glossary' || i.kind === 'glossary-row' ? `Glossary · ${glossaryWhat(i)}`
    : i.kind === 'glossary-titles' ? 'Glossary · section titles' : i.kind === 'glossary-footer' ? 'Glossary · footnotes' : `Glyph · ${i.key}`;
}
const svgSame = (a?: string, b?: string) => (a == null || b == null ? a === b : a.replace(/\s+$/, '') === b.replace(/\s+$/, ''));
const status = (base: unknown, theirs: unknown): Status => (base === undefined ? 'added' : theirs === undefined ? 'deleted' : 'changed');

/** Every change the draft makes, compared with the current font. Changes the current font
 *  already has are left out. */
export function diffBundle(b: Bundle, cur: Current): Item[] {
  return [...glyphItems(b, cur), ...spellingItems(b, cur), ...designItems(b.base.design, b.design, cur.design),
    ...(b.glossary || b.glossaryLayout ? glossaryItems(b, cur) : [])];
}

/** The draft's glossary changes: each row it adds, takes out or edits, in a subtitle both sides
 *  have; each subtitle whose settings or row order it changed; a subtitle it adds or removes, whole;
 *  and its section titles when it changed them (a draft from before the glossary file has no rows to
 *  give, one from before titles no titles). */
export function glossaryItems(bundle: Bundle, cur: Pick<Current, 'glossary' | 'glossaryLayout'>): Item[] {
  const rows = bundle.glossary ?? cur.glossary ?? {}, baseRows = bundle.base.glossary ?? rows;
  const lay = bundle.glossaryLayout, baseLay = bundle.base.glossaryLayout ?? lay;
  // no glossary to compare with: compare with where the draft started (never "the font has none",
  // which would make every subtitle new and hide its rows from the other comparisons)
  const curRows = cur.glossary ?? baseRows, curLay = cur.glossary === undefined && cur.glossaryLayout === undefined ? baseLay : cur.glossaryLayout;
  const metaOf = (l: GlossaryLayout | undefined, k: string) => l?.sections[k];
  const differ = (a: unknown, b: unknown) => !same(a, b);
  // rows by what they say, their ids aside: a draft from before rows had ids, or one whose row was made anew, isn't a change
  const plain = (x: GRow | GRow[] | undefined) => (Array.isArray(x) ? x.map((r) => sansId(r)) : sansId(x));
  const rowDiffer = (a: GRow | GRow[] | undefined, b: GRow | GRow[] | undefined) => differ(plain(a), plain(b));
  const ids = new Set([...changedSections(baseRows, rows), ...(lay ? Object.keys({ ...baseLay!.sections, ...lay.sections }).filter((k) => differ(metaOf(baseLay, k), metaOf(lay, k))) : [])]);
  const keys = (rs: GRow[]) => rs.map(rowKey);
  const byKey = (rs: GRow[]) => new Map(rs.map((r) => [rowKey(r), r] as const));
  /** `a`'s rows in their order, only those `b` has too */
  const shared = (a: GRow[], b: GRow[]) => { const in_ = new Set(keys(b)); return keys(a).filter((k) => in_.has(k)); };
  const out: Item[] = [];
  for (const k of [...ids].sort()) {
    const b = baseRows[k] ?? [], t = rows[k] ?? [], c = curRows[k] ?? [];
    const meta = lay ? { base: metaOf(baseLay, k), theirs: metaOf(lay, k), current: metaOf(curLay, k) } : undefined;
    const gone = meta ? !meta.theirs : !t.length, fresh = meta ? !meta.base : !b.length;
    const inFont = curLay ? !!curLay.sections[k] : k in curRows;
    if (fresh || gone || !inFont) {
      // a subtitle that comes or goes (here or in the font since): one item, its rows with it
      if (!rowDiffer(t, c) && (!meta || !differ(meta.theirs, meta.current))) continue;
      out.push({ id: `glossary:${k}`, kind: 'glossary', key: k, status: fresh ? 'added' : gone ? 'deleted' : 'changed',
        base: b, theirs: t, current: c, ...(meta ? { meta } : {}), whole: true, order: false,
        conflict: rowDiffer(c, b) || (!!meta && curLay !== undefined && differ(meta.current, meta.base)) });
      continue;
    }
    const title = meta?.theirs?.title || meta?.base?.title || '';
    // each row the draft added, took out or edited, unless the font has it so already
    const bm = byKey(b), tm = byKey(t), cm = byKey(c);
    for (const r of [...keys(t), ...keys(b).filter((x) => !tm.has(x))]) {
      const br = bm.get(r), tr = tm.get(r), cr = cm.get(r);
      if (!rowDiffer(br, tr) || !rowDiffer(tr, cr)) continue;
      out.push({ id: `glossary-row:${k}:${r}`, kind: 'glossary-row', key: `${k}:${r}`, section: k, row: r, title,
        status: !br ? 'added' : !tr ? 'deleted' : 'changed', base: br, theirs: tr, current: cr,
        baseOrder: keys(b), theirsOrder: keys(t), conflict: rowDiffer(cr, br) });
    }
    // the subtitle itself: its settings, and the order of the rows both sides keep
    const metaChanged = !!meta && differ(meta.base, meta.theirs) && differ(meta.theirs, meta.current);
    const order = differ(shared(b, t), shared(t, b)) && differ(shared(t, c), shared(c, t));
    if (metaChanged || order) {
      out.push({ id: `glossary:${k}`, kind: 'glossary', key: k, status: 'changed', base: b, theirs: t, current: c,
        ...(meta ? { meta } : {}), whole: false, order,
        conflict: (metaChanged && curLay !== undefined && differ(meta!.current, meta!.base)) || (order && differ(shared(c, b), shared(b, c))) });
    }
  }
  if (lay && differ(baseLay!.groups, lay.groups) && differ(lay.groups, curLay?.groups)) {
    out.push({ id: 'glossary-titles', kind: 'glossary-titles', key: 'titles', status: 'changed',
      base: baseLay!.groups, theirs: lay.groups, current: curLay?.groups ?? [], conflict: !!curLay && differ(curLay.groups, baseLay!.groups) });
  }
  const foot = (l?: GlossaryLayout) => l?.footer ?? '';
  if (lay && foot(baseLay) !== foot(lay) && foot(lay) !== foot(curLay)) {
    out.push({ id: 'glossary-footer', kind: 'glossary-footer', key: 'footer', status: 'changed',
      base: foot(baseLay), theirs: foot(lay), current: foot(curLay), conflict: !!curLay && foot(curLay) !== foot(baseLay) });
  }
  return out;
}

/** Put `row` into `rows` where it is in `order` (its subtitle's rows on the side it comes from):
 *  after the nearest row before it that `rows` has, else before the nearest after it, else last. */
function placeRow(rows: GRow[], row: GRow, order: string[]) {
  const at = order.indexOf(rowKey(row)), here = keysOf(rows);
  for (let i = at - 1; i >= 0; i--) { const j = here.indexOf(order[i]); if (j >= 0) { rows.splice(j + 1, 0, row); return; } }
  for (let i = at + 1; i < order.length; i++) { const j = here.indexOf(order[i]); if (j >= 0) { rows.splice(j, 0, row); return; } }
  rows.push(row);
}
const keysOf = (rs: GRow[]) => rs.map(rowKey);
/** `rows` with the ones `to` has put in `to`'s order, each in a place one of them had (others stay put). */
function reorder(rows: GRow[], to: GRow[]): GRow[] {
  const pos = new Map(keysOf(to).map((k, i) => [k, i] as const));
  const ranked = rows.filter((r) => pos.has(rowKey(r))).sort((a, b) => pos.get(rowKey(a))! - pos.get(rowKey(b))!);
  let j = 0;
  return rows.map((r) => (pos.has(rowKey(r)) ? ranked[j++] : r));
}

function glyphItems(b: Bundle, cur: Current): GlyphItem[] {
  const m = b.manifest.svgs, out: GlyphItem[] = [];
  for (const key of [...m.added, ...m.changed, ...m.deleted].sort()) {
    const base = b.base.svgs[key], theirs = b.svgs[key], current = cur.svgs[key];
    if (svgSame(theirs, current)) continue;
    const st = m.deleted.includes(key) ? 'deleted' : m.added.includes(key) ? 'added' : 'changed';
    out.push({ id: `glyph:${key}`, kind: 'glyph', key, status: st, base, theirs, current, conflict: !svgSame(current, base) });
  }
  return out;
}

function spellingItems(b: Bundle, cur: Current): SpellingItem[] {
  const out: SpellingItem[] = [];
  for (const g of T.changedGlyphs(b.base.typing, b.typing)) {
    const bs = T.get(b.base.typing, g), ts = T.get(b.typing, g), cs = T.get(cur.typing, g);
    const fields = T.FIELDS.filter((f) => bs[f] !== ts[f] && ts[f] !== cs[f])
      .map((f) => ({ field: f, base: bs[f], theirs: ts[f], current: cs[f], conflict: cs[f] !== bs[f] }));
    if (!fields.length) continue;
    const st: Status = T.isEmpty(b.base.typing[g]) ? 'added' : T.isEmpty(b.typing[g]) ? 'deleted' : 'changed';
    out.push({ id: `spelling:${g}`, kind: 'spelling', key: g, status: st, fields, conflict: fields.some((f) => f.conflict) });
  }
  return out;
}

/** The units of design.json, as key -> value. */
function units(d: Design): Map<string, { unit: DesignUnit; value: unknown }> {
  const m = new Map<string, { unit: DesignUnit; value: unknown }>();
  for (const [name, a] of Object.entries(d.areas)) m.set(`area:${name}`, { unit: { type: 'area', name }, value: a });
  for (const l of d.layouts) m.set(`layout:${l.name}`, { unit: { type: 'layout', name: l.name }, value: l });
  m.set('center', { unit: { type: 'center' }, value: d.center });
  if (d.glyph_weight != null) m.set('glyph_weight', { unit: { type: 'glyph_weight' }, value: d.glyph_weight });
  if (d.test_sets != null) m.set('test_sets', { unit: { type: 'test_sets' }, value: d.test_sets });
  return m;
}

/** An area without its members: what an area's own item holds. */
export function areaSettings(a: Area | undefined): Omit<Area, 'glyphs'> | undefined {
  if (!a) return undefined;
  const { glyphs: _, ...rest } = a;
  return rest;
}
/** The id of glyph `g` joining or leaving area `area`. */
export const memberId = (area: string, g: string) => `design:member:${area}:${g}`;

/** The value of one design unit, undefined if absent: "area:left" (its settings, without its
 *  members), "member:left:md_x" (true when md_x is in it), "layout:standard", "center"… */
export function unitOf(d: Design, key: string): unknown {
  if (key.startsWith('member:')) {
    const [, area, ...g] = key.split(':');
    return d.areas[area]?.glyphs.includes(g.join(':')) ? true : undefined;
  }
  if (key.startsWith('area:')) return areaSettings(d.areas[key.slice(5)]);
  return units(d).get(key)?.value;
}

/** An area both sides have: its settings as one item, and each glyph that joins or leaves it as
 *  one item of its own, so a Change Request can carry some new members and leave others. */
function areaItems(name: string, b: Area, t: Area, c: Area | undefined): DesignItem[] {
  const out: DesignItem[] = [];
  const sb = areaSettings(b), st = areaSettings(t), sc = areaSettings(c);
  if (!same(sb, st) && !same(st, sc)) {
    const unit: DesignUnit = { type: 'area', name };
    out.push({ id: `design:area:${name}`, kind: 'design', key: `area:${name}`, unit, label: unitLabel(unit, t),
      summary: unitSummary(unit, { ...b, glyphs: [] }, { ...t, glyphs: [] }), status: 'changed', base: sb, theirs: st, current: sc, conflict: !same(sc, sb) });
  }
  const moved = [...t.glyphs.filter((g) => !b.glyphs.includes(g)), ...b.glyphs.filter((g) => !t.glyphs.includes(g))];
  for (const g of moved) {
    const inT = t.glyphs.includes(g), inC = !!c?.glyphs.includes(g);
    if (inT === inC) continue;
    const unit: DesignUnit = { type: 'member', name, glyph: g };
    out.push({ id: memberId(name, g), kind: 'design', key: `member:${name}:${g}`, unit, label: unitLabel(unit, t),
      summary: [inT ? 'adds it' : 'removes it'], status: inT ? 'added' : 'deleted',
      base: inT ? undefined : true, theirs: inT ? true : undefined, current: inC || undefined, conflict: !c });
  }
  return out;
}

export function designItems(base: Design, theirs: Design, current: Design): DesignItem[] {
  const B = units(base), Th = units(theirs), C = units(current), out: DesignItem[] = [];
  for (const key of new Set([...B.keys(), ...Th.keys()])) {
    const name = key.slice(5);
    if (key.startsWith('area:') && base.areas[name] && theirs.areas[name]) {
      out.push(...areaItems(name, base.areas[name], theirs.areas[name], current.areas[name]));
      continue;
    }
    const b = B.get(key)?.value, t = Th.get(key)?.value, c = C.get(key)?.value;
    if (same(b, t) || same(t, c)) continue;
    const unit = (Th.get(key) ?? B.get(key))!.unit;
    out.push({
      id: `design:${key}`, kind: 'design', key, unit, label: unitLabel(unit, (t ?? b) as Area | Layout),
      summary: unitSummary(unit, b, t), status: status(b, t), base: b, theirs: t, current: c, conflict: !same(c, b)
    });
  }
  return out;
}

export function unitLabel(u: DesignUnit, v?: Area | Layout): string {
  if (u.type === 'area') return `Area · ${(v as Area)?.label || u.name}`;
  if (u.type === 'member') return `Area · ${(v as Area)?.label || u.name} · ${u.glyph}`;
  if (u.type === 'layout') return `Word type · ${(v as Layout)?.label ?? u.name}`;
  return { center: 'Page center', glyph_weight: 'Stroke weight', test_sets: 'Sample word sets' }[u.type];
}

/** One line per thing that changed inside a unit, in words. */
export function unitSummary(u: DesignUnit, b: unknown, t: unknown): string[] {
  if (b === undefined) return ['new'];
  if (t === undefined) return ['removed'];
  if (u.type === 'area') {
    const a = b as Area, z = t as Area, out: string[] = [];
    if (!same(a.size, z.size)) out.push(`box ${a.size.join(' × ')} → ${z.size.join(' × ')}`);
    if ((a.advance ?? 0) !== (z.advance ?? 0)) out.push(`advance ${a.advance ?? 0} → ${z.advance ?? 0}`);
    const plus = z.glyphs.filter((g) => !a.glyphs.includes(g)), minus = a.glyphs.filter((g) => !z.glyphs.includes(g));
    if (plus.length) out.push(`adds ${list(plus)}`);
    if (minus.length) out.push(`removes ${list(minus)}`);
    if ((a.label ?? '') !== (z.label ?? '')) out.push(`shown as "${z.label ?? ''}"`);
    return out.length ? out : ['changed'];
  }
  if (u.type === 'layout') {
    const a = b as Layout, z = t as Layout, out: string[] = [];
    const n = ruleChanges(a, z).length;
    if (n) out.push(`${n} spacing rule${n === 1 ? '' : 's'} changed`);
    if (!same(a.slots, z.slots)) out.push('structure (parts) changed');
    if (!same(a.center, z.center)) out.push('centering changed');
    if ((a.label ?? '') !== (z.label ?? '')) out.push(`shown as "${z.label ?? ''}"`);
    return out.length ? out : ['changed'];
  }
  if (u.type === 'center') return [`${fmt(b)} → ${fmt(t)}`];
  if (u.type === 'glyph_weight') return [`${b} → ${t}`];
  return ['changed'];
}
const list = (gs: string[]) => (gs.length <= 4 ? gs.join(', ') : `${gs.slice(0, 3).join(', ')} and ${gs.length - 3} more`);
const fmt = (v: unknown) => (v && typeof v === 'object' ? Object.values(v as object).join(', ') : String(v));

/** The design summary the Import dialog shows (design.json only, no base): an area's new and
 *  removed members on one line with its other changes. */
export function designSummary(current: Design, file: Design): string[] {
  const out: string[] = [], areas = new Map<string, { label: string; parts: string[]; plus: string[]; minus: string[] }>();
  for (const i of designItems(current, file, current)) {
    if (i.unit.type !== 'area' && i.unit.type !== 'member') { out.push(`${i.label}: ${i.summary.join(', ')}`); continue; }
    const name = i.unit.name!, a = areas.get(name) ?? { label: unitLabel({ type: 'area', name }, file.areas[name] ?? current.areas[name]), parts: [], plus: [], minus: [] };
    areas.set(name, a);
    if (i.unit.type === 'area') a.parts.push(...i.summary);
    else (i.status === 'added' ? a.plus : a.minus).push(i.unit.glyph!);
  }
  for (const a of areas.values()) {
    const parts = [...a.parts, ...(a.plus.length ? [`adds ${list(a.plus)}`] : []), ...(a.minus.length ? [`removes ${list(a.minus)}`] : [])];
    out.push(`${a.label}: ${parts.join(', ')}`);
  }
  return out;
}

/** Bring the font's updates into a draft: the font's changes since the draft's base, as items to bring
 *  into the draft (theirs = the font now, current = the draft). Glyphs the draft never touched
 *  already show the font's outline, so only the draft's own glyphs can conflict. With
 *  `defaultKeep`, everything the draft didn't change comes in and conflicts keep the draft's. */
export function fontUpdateItems(base: Current, font: Current, mine: Current): Item[] {
  // `base.svgs` holds the original of every glyph the draft changed or deleted (Bundle.base.svgs)
  // and a glyph only the font has: on its own line the draft shows it already, but moving to another line (Stable
  // to Next) it's new to both the base and the draft, and comes in
  const names = new Set([...Object.keys(base.svgs), ...Object.keys(mine.svgs).filter((n) => !svgSame(mine.svgs[n], font.svgs[n])),
    ...Object.keys(font.svgs).filter((n) => !(n in base.svgs) && !(n in mine.svgs))]);
  const added: string[] = [], changed: string[] = [], deleted: string[] = [];
  const baseSvgs: SvgMap = {}, fontSvgs: SvgMap = {};
  for (const n of names) {
    const b = base.svgs[n], t = font.svgs[n];
    if (svgSame(b, t)) continue;
    if (b !== undefined) baseSvgs[n] = b;
    if (t !== undefined) fontSvgs[n] = t;
    (b === undefined ? added : t === undefined ? deleted : changed).push(n);
  }
  const pseudo = {
    manifest: { svgs: { added, changed, deleted } }, design: font.design, typing: font.typing, svgs: fontSvgs,
    ...(font.glossary ? { glossary: font.glossary } : {}), ...(font.glossaryLayout ? { glossaryLayout: font.glossaryLayout } : {}),
    base: { design: base.design, typing: base.typing, svgs: baseSvgs, ...(base.glossary ? { glossary: base.glossary } : {}),
      ...(base.glossaryLayout ? { glossaryLayout: base.glossaryLayout } : {}) }
  } as unknown as Bundle;
  return diffBundle(pseudo, mine);
}

const SPELLING_NOUN: Record<T.SpellField, string> = {
  latin: 'Latin entries', latin_alt: 'Latin entries', simplified: 'Chinese spellings', traditional: 'Chinese spellings',
  common: 'number or symbol spellings', vert_variant: 'vertical forms', pinyin: 'pinyin'
};

/** What a font update brings, in a few words: "Chinese spellings for 79 glyphs, 2 glyph drawings
 *  and 1 word type". The three biggest kinds, then "and more". */
export function updateSummary(items: Item[]): string {
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? '' : 's'}`;
  const fields = new Map<string, Set<string>>();
  let drawings = 0, sections = 0;
  const design = new Map<string, number>(), areas = new Set<string>();
  for (const it of items) {
    if (it.kind === 'glyph') drawings++;
    else if (it.kind === 'glossary' || it.kind === 'glossary-row' || it.kind === 'glossary-titles' || it.kind === 'glossary-footer') sections++;
    else if (it.kind === 'spelling') {
      for (const f of it.fields) {
        const noun = SPELLING_NOUN[f.field];
        if (!fields.has(noun)) fields.set(noun, new Set());
        fields.get(noun)!.add(it.key);
      }
    } else if (it.unit.type === 'area' || it.unit.type === 'member') {
      if (!areas.has(it.unit.name!)) design.set('area', (design.get('area') ?? 0) + 1);
      areas.add(it.unit.name!);
    } else {
      const w = it.unit.type === 'layout' ? 'word type' : 'design setting';
      design.set(w, (design.get(w) ?? 0) + 1);
    }
  }
  const parts: [number, string][] = [
    ...[...fields].map(([noun, gs]): [number, string] => [gs.size, `${noun} for ${n(gs.size, 'glyph')}`]),
    ...(drawings ? [[drawings, n(drawings, 'glyph drawing')] as [number, string]] : []),
    ...(sections ? [[sections, n(sections, 'glossary change')] as [number, string]] : []),
    ...[...design].map(([w, k]): [number, string] => [k, n(k, w)])
  ].sort((a, b) => b[0] - a[0]);
  const words = parts.slice(0, 3).map((p) => p[1]);
  if (parts.length > 3) words.push('more');
  return words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

// ---------------------------------------------------------------- applying

/** `glossary`, `glossaryLayout`: only when `cur` had them, so a caller that leaves them out can't empty them. */
export type Merged = { design: Design; typing: T.Typing; svgWrites: SvgMap; svgDeletes: string[]; glossary?: GlossaryRows;
  glossaryLayout?: GlossaryLayout; applied: Item[] };

/** Apply the kept items (`keep[id] === true`) to the current font. */
export function applyMerge(items: Item[], keep: Record<string, boolean>, cur: Current): Merged {
  const design: Design = JSON.parse(JSON.stringify(cur.design));
  const typing: T.Typing = JSON.parse(JSON.stringify(cur.typing));
  const svgWrites: SvgMap = {}, svgDeletes: string[] = [], applied: Item[] = [];
  const glossary: GlossaryRows = JSON.parse(JSON.stringify(cur.glossary ?? {}));
  const layout: GlossaryLayout = JSON.parse(JSON.stringify(cur.glossaryLayout ?? { groups: [], sections: {} }));
  const copy = <V>(v: V): V => JSON.parse(JSON.stringify(v));
  const orders: GlossaryItem[] = [];      // a subtitle's row order goes last, after its rows came and went
  for (const it of items) {
    if (!keep[it.id]) continue;
    applied.push(it);
    if (it.kind === 'glossary' && it.whole) {
      glossary[it.key] = copy(it.theirs);
      if (it.meta) {
        if (it.meta.theirs) layout.sections[it.key] = copy(it.meta.theirs);
        else { delete layout.sections[it.key]; delete glossary[it.key]; }
      }
    } else if (it.kind === 'glossary') {
      if (it.meta?.theirs && JSON.stringify(it.meta.base) !== JSON.stringify(it.meta.theirs)) layout.sections[it.key] = copy(it.meta.theirs);
      if (it.order) orders.push(it);
    } else if (it.kind === 'glossary-row') {
      const sec = (glossary[it.section] ??= []), at = keysOf(sec).indexOf(it.row);
      if (!it.theirs) { if (at >= 0) sec.splice(at, 1); }
      else if (at >= 0) sec[at] = withIdOf(sec[at], copy(it.theirs));    // the row keeps its id
      else placeRow(sec, copy(it.theirs), it.theirsOrder);
    } else if (it.kind === 'glossary-titles') layout.groups = copy(it.theirs);
    else if (it.kind === 'glossary-footer') { if (it.theirs) layout.footer = it.theirs; else delete layout.footer; }
    else if (it.kind === 'glyph') {
      if (it.theirs == null) svgDeletes.push(it.key);
      else svgWrites[it.key] = it.theirs;
    } else if (it.kind === 'spelling') {
      const s = { ...T.get(typing, it.key) };
      for (const f of it.fields) s[f.field] = f.theirs;
      if (T.isEmpty(s)) delete typing[it.key];
      else typing[it.key] = s;
    } else setUnit(design, it.unit, it.theirs);
  }
  // a section title can't hold a subtitle that isn't there (one whose own item was skipped)
  for (const g of layout.groups) g.sections = g.sections.filter((id) => id in layout.sections);
  for (const it of orders) if (glossary[it.key]) glossary[it.key] = reorder(glossary[it.key], it.theirs);
  return { design, typing, svgWrites, svgDeletes, ...(cur.glossary !== undefined ? { glossary } : {}),
    ...(cur.glossaryLayout !== undefined ? { glossaryLayout: layout } : {}), applied };
}

/** `row` with `was`'s id (a kept change to a row is the same row: its link on the font page stays). */
function withIdOf(was: GRow | undefined, row: GRow): GRow {
  return was?.id ? ({ id: was.id, ...sansId(row) } as GRow) : row;
}

function setUnit(d: Design, u: DesignUnit, v: unknown) {
  const val = v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  if (u.type === 'area') {
    const a = d.areas[u.name!];
    if (val === undefined) delete d.areas[u.name!];
    else if ('glyphs' in val) d.areas[u.name!] = val as Area;
    else if (!a) d.areas[u.name!] = { ...val, glyphs: [] } as Area;
    else {
      // settings only: the area keeps its members (and its keys' order)
      for (const k of Object.keys(a)) if (k !== 'glyphs' && !(k in val)) delete (a as Record<string, unknown>)[k];
      Object.assign(a, val);
    }
  } else if (u.type === 'member') {
    const a = d.areas[u.name!], g = u.glyph!;
    if (!a) return;     // the area is gone: nothing to add the glyph to
    if (val === undefined) a.glyphs = a.glyphs.filter((x) => x !== g);
    else if (!a.glyphs.includes(g)) a.glyphs = [...a.glyphs, g];
  } else if (u.type === 'layout') {
    const i = d.layouts.findIndex((l) => l.name === u.name);
    if (val === undefined) { if (i >= 0) d.layouts.splice(i, 1); }
    else if (i >= 0) d.layouts[i] = val as Layout;
    else d.layouts.push(val as Layout);
  } else if (u.type === 'center') d.center = val as Design['center'];
  else if (u.type === 'glyph_weight') { if (val === undefined) delete d.glyph_weight; else d.glyph_weight = val as number; }
  else { if (val === undefined) delete d.test_sets; else d.test_sets = val as Design['test_sets']; }
}

/** The current font with every change the draft makes, conflicts included: what a release would
 *  hold if Review kept it all (Check the glossary, online). Fields the draft never touched, such as
 *  a column added after it started, come from the font. */
export function withChanges(b: Bundle, cur: Current): Merged {
  const items = diffBundle(b, cur);
  return applyMerge(items, Object.fromEntries(items.map((i) => [i.id, true])), cur);
}

/** What travels with a new glyph when it is kept, skipped or sent: its spellings, its place in each area it joins and its
 *  glossary entry. (One of those kept on its own takes the new glyph along: `glyphOf`.) */
export function companions(items: Item[], g: string): string[] {
  return items.filter((i) => i.id === `spelling:${g}` || (i.kind === 'design' && i.unit.type === 'member' && i.unit.glyph === g && i.status === 'added')
    || (i.kind === 'glossary-row' && i.status === 'added' && i.row === `g:${g}`)).map((i) => i.id);
}
/** The new glyph a spelling, area-member or added glossary-row item belongs to, if the items add one. */
export function glyphOf(items: Item[], it: Item): string | null {
  const g = it.kind === 'spelling' ? it.key : it.kind === 'design' && it.unit.type === 'member' && it.status === 'added' ? it.unit.glyph!
    : it.kind === 'glossary-row' && it.status === 'added' && it.row.startsWith('g:') ? it.row.slice(2) : null;
  return g && items.find((i) => i.id === `glyph:${g}`)?.status === 'added' ? g : null;
}

/** Default choices: keep everything that doesn't conflict; conflicts keep the current font. */
export function defaultKeep(items: Item[]): Record<string, boolean> {
  return Object.fromEntries(items.map((i) => [i.id, !i.conflict]));
}

// ---------------------------------------------------------------- undoing (Your changes)

/** Put items back the way the draft started (each item's `base`), on top of `cur` (the draft now).
 *  The items come from comparing the draft with its base (Review's "mine" view). */
export function revertItems(items: Item[], cur: Current): Merged {
  const back = items.map((it): Item =>
    it.kind === 'spelling' ? { ...it, fields: it.fields.map((f) => ({ ...f, theirs: f.base })) }
      : it.kind === 'glossary' && it.meta ? { ...it, theirs: it.base, meta: { ...it.meta, theirs: it.meta.base } }
      : it.kind === 'glossary-row' ? { ...it, theirs: it.base, theirsOrder: it.baseOrder }
      : { ...it, theirs: it.base } as Item);
  return applyMerge(back, Object.fromEntries(back.map((i) => [i.id, true])), cur);
}

/** One spacing rule of a word type, as it differs between two versions of the layout. */
export type RuleChange = { key: string; status: Status; base?: Relationship; theirs?: Relationship; label: string };

/** A rule's identity within a word type: which part it places, on which axis, from what. */
export function ruleKey(r: Relationship): string {
  return [r.axis, r.elem, r.base ?? '', r.base_edge ?? '', r.elem_edge ?? ''].join('|');
}
/** Keys made unique within one layout (a repeat of the same placement gets #2, #3…). */
function keyed(rs: Relationship[]): Map<string, Relationship> {
  const m = new Map<string, Relationship>(), seen: Record<string, number> = {};
  for (const r of rs) {
    const k = ruleKey(r), n = (seen[k] = (seen[k] ?? 0) + 1);
    m.set(n === 1 ? k : `${k}#${n}`, r);
  }
  return m;
}
export const gapText = (r: Relationship) => (typeof r.gap === 'number' ? `gap ${r.gap}` : `${r.gap.length} gap${r.gap.length === 1 ? '' : 's'} by glyph`);
export function ruleLabel(r: Relationship): string {
  return `${r.axis === 'x' ? 'Horizontal' : 'Vertical'} · ${r.elem} from ${r.base ?? 'the page'} · ${gapText(r)}`;
}

/** The spacing rules that differ between two versions of a word type. */
export function ruleChanges(base: Layout, theirs: Layout): RuleChange[] {
  const B = keyed(base.relationships), Th = keyed(theirs.relationships), out: RuleChange[] = [];
  for (const key of new Set([...B.keys(), ...Th.keys()])) {
    const b = B.get(key), t = Th.get(key);
    if (same(b, t)) continue;
    out.push({ key, status: status(b, t), base: b, theirs: t, label: ruleLabel((t ?? b)!) });
  }
  return out;
}

/** `layout` with one rule put back the way it is in `base` (removed if `base` doesn't have it). */
export function revertRule(layout: Layout, base: Layout, key: string): Layout {
  const B = keyed(base.relationships), Cur = keyed(layout.relationships);
  const b = B.get(key);
  const out: Relationship[] = [];
  let placed = false;
  for (const [k, r] of Cur) {
    if (k !== key) out.push(r);
    else if (b) { out.push(JSON.parse(JSON.stringify(b))); placed = true; }
  }
  if (b && !placed) {
    // a rule the draft removed: back where it was among the base's rules that are still there
    const order = [...B.keys()], i = order.indexOf(key);
    const after = order.slice(0, i).reverse().map((k) => Cur.get(k)).find((r) => r && out.includes(r));
    out.splice(after ? out.indexOf(after) + 1 : 0, 0, JSON.parse(JSON.stringify(b)));
  }
  return { ...layout, relationships: out };
}

/** What still uses a glyph: its spellings and the areas it is a member of (before undoing a new glyph). */
export function usesOfGlyph(g: string, design: Design, typing: T.Typing): { spellings: boolean; areas: string[] } {
  return { spellings: !T.isEmpty(typing[g]), areas: Object.entries(design.areas).filter(([, a]) => a.glyphs.includes(g)).map(([n]) => n) };
}

// ---------------------------------------------------------------- line diff (for showing a unit)

export type DiffLine = { op: ' ' | '+' | '-'; text: string };

/** Line diff of two texts (longest common subsequence). Big inputs fall back to remove-all/add-all. */
export function lineDiff(a: string, b: string, maxCells = 4_000_000): DiffLine[] {
  const x = a.split('\n'), y = b.split('\n');
  if (x.length * y.length > maxCells) return [...x.map((t) => ({ op: '-' as const, text: t })), ...y.map((t) => ({ op: '+' as const, text: t }))];
  const n = x.length, m = y.length;
  const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) { out.push({ op: ' ', text: x[i] }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ op: '-', text: x[i++] });
    else out.push({ op: '+', text: y[j++] });
  }
  while (i < n) out.push({ op: '-', text: x[i++] });
  while (j < m) out.push({ op: '+', text: y[j++] });
  return out;
}

/** Only the changed lines with `context` lines around them; gaps become one "…" line. */
export function hunks(d: DiffLine[], context = 2): (DiffLine | { op: '…'; text: string })[] {
  const keepIdx = new Set<number>();
  d.forEach((l, i) => { if (l.op !== ' ') for (let k = i - context; k <= i + context; k++) keepIdx.add(k); });
  const out: (DiffLine | { op: '…'; text: string })[] = [];
  let skipped = 0;
  d.forEach((l, i) => {
    if (keepIdx.has(i)) { if (skipped) out.push({ op: '…', text: `${skipped} unchanged line${skipped === 1 ? '' : 's'}` }); skipped = 0; out.push(l); }
    else skipped++;
  });
  if (skipped && out.length) out.push({ op: '…', text: `${skipped} unchanged line${skipped === 1 ? '' : 's'}` });
  return out;
}

export const pretty = (v: unknown) => (v === undefined ? '' : JSON.stringify(v, null, 2));
