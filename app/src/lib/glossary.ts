// The glossary on the font page (site/glossary.json, edited in Glyphs > Glossary): its sections,
// each with its rows in page order. A row is one glyph, or a word written together (少息: md_shao +
// md_xi); its ASCII, Chinese and pinyin come from the glyphs' spellings, its meaning is its own.
// The server makes the page's tables from these (builder jzpbuild/glossary.py).
import * as T from './typing';

/** `usage`: the row's own example word as [ASCII, 中文] templates ({} = the glyph's spelling), in a usage section. */
/** `typed`: what was typed to add or edit the row (k, 勾, :shaoxi), shown again to edit it. */
/** `id`: the row's own id (r7kq2m), given once when the glossary is saved (withIds) and kept through edits and reorders:
 *  the font page's anchor for the row, so a link to it (a feedback message's, a shared one) still finds it. */
export type GlyphRow = { id?: string; glyph: string; meaning?: string; usage?: [string, string]; typed?: string };
export type WordRow = { id?: string; word: string; glyphs: string[]; meaning?: string; typed?: string; usage?: [string, string]; custom?: Custom };
/** A custom row (Make this row custom): every cell written by hand, nothing generated. Its `glyphs` (a word row's)
 *  are what it stands for; its `word` the name it goes by. `input`: what to type, a line each, <r>…</r> red;
 *  `output`: what the page draws in the font, a line each, independent of the input. */
export type Custom = { zh?: string; ascii?: string; pinyin?: string; input?: string[]; output?: string[] };
export const isCustom = (r: GRow): r is WordRow & { custom: Custom } => 'word' in r && !!r.custom;
/** A custom row's cells as the file keeps them (as clean_custom in glossary.py). */
export function cleanCustom(x: unknown): Custom {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  const text = (k: string) => { const v = String(o[k] ?? '').trim(); return v ? { [k]: v } : {}; };
  const lines = (k: string) => { const v = Array.isArray(o[k]) ? (o[k] as unknown[]).map((l) => String(l ?? '').trim()).filter(Boolean).slice(0, 6) : []; return v.length ? { [k]: v } : {}; };
  return { ...text('zh'), ...text('ascii'), ...text('pinyin'), ...lines('input'), ...lines('output') };
}
export type GRow = GlyphRow | WordRow;
/** section id -> its rows, in page order */
export type GlossaryRows = Record<string, GRow[]>;
/** `usage`: the section's default example, for rows without their own, as [ASCII, 中文] templates with {} for the
 *  row's glyph (s9{}k3); none: each row typed on its own, after a colon where it needs one. `hidden`: off the page,
 *  by its own switch or its section title's. */
export type Section = { id: string; title: string; usage?: [string, string] | null; hidden?: boolean };

/** A subtitle's default example from anywhere (a draft, the server), or null. An older file's `kind` still counts:
 *  'vertical' (or 'hidden') had none, 'usage' always one. As default_example() in glossary.py. */
export function defaultExample(m: { usage?: unknown; kind?: unknown }): [string, string] | null {
  if (m.kind === 'vertical' || m.kind === 'hidden') return null;
  const u = m.usage;
  if (Array.isArray(u) && u.length === 2 && u.every((x) => typeof x === 'string') && u.some((x) => x.trim())) return [u[0].trim(), u[1].trim()];
  return m.kind === 'usage' ? ['{}', '{}'] : null;
}

export const isWord = (r: GRow): r is WordRow => 'word' in r;
/** A row's identity within its section: g:lg_gou, w:少息 */
export const rowKey = (r: GRow) => (isWord(r) ? `w:${r.word}` : `g:${r.glyph}`);
export const rowName = (r: GRow) => (isWord(r) ? r.word : r.glyph);
export const glyphsOfRow = (r: GRow) => (isWord(r) ? r.glyphs : [r.glyph]);

/** A row as the file keeps it (trimmed, no empty meaning), or null when it isn't one. */
export function cleanRow(x: unknown): GRow | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const meaning = String(o.meaning ?? '').trim(), typed = String(o.typed ?? '').trim();
  const m = { ...(meaning ? { meaning } : {}), ...(typed ? { typed } : {}) };
  const id = typeof o.id === 'string' && isRowId(o.id) ? { id: o.id } : {};
  if (o.word != null) {
    const word = String(o.word).trim();
    const gs = Array.isArray(o.glyphs) ? o.glyphs.map((g) => String(g).trim()).filter(Boolean) : [];
    // a custom row may stand for no glyph: a term written out by hand (虚, said of the notes after it)
    return word && (gs.length || o.custom != null) ? { ...id, word, glyphs: gs, ...m, ...usageOf(o), ...(o.custom != null ? { custom: cleanCustom(o.custom) } : {}) } : null;
  }
  const glyph = String(o.glyph ?? '').trim();
  return glyph ? { ...id, glyph, ...m, ...usageOf(o) } : null;
}

/** A row's id: r and 5 of these (no 0/o, 1/l/i to misread), as ROW_ID in glossary.py. */
export const ROW_ID_CHARS = '23456789abcdefghjkmnpqrstuvwxyz';
export const isRowId = (s: unknown): s is string => typeof s === 'string' && /^r[23456789abcdefghjkmnpqrstuvwxyz]{5}$/.test(s);

/** A new row id none of `taken` has (31^5, about 29 million, for a few hundred rows: a clash is drawn again). */
export function newRowId(taken: Set<string>, random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  for (;;) {
    // 248 = 8 × 31: a byte under it picks a character evenly
    const id = 'r' + [...random(16)].filter((b) => b < 248).slice(0, 5).map((b) => ROW_ID_CHARS[b % 31]).join('');
    if (id.length === 6 && !taken.has(id)) return id;
  }
}

/** The row without its id: to compare what a row says (a draft's row against the glossary's, which has its id). */
export function sansId<R extends GRow>(r: R): Omit<R, 'id'>;
export function sansId<R extends GRow>(r: R | null | undefined): Omit<R, 'id'> | null | undefined;
export function sansId<R extends GRow>(r: R | null | undefined) {
  if (!r || !('id' in r)) return r;
  const { id: _, ...rest } = r;
  return rest;
}

/** Every row with an id, the ones it has kept: a row without one takes the id its glyph or word had in `before` (the glossary
 *  as saved: an edit that made the row anew keeps its id), else a new one; a second row with the same id gets a new one.
 *  The same object when nothing changes. */
export function withIds(rows: GlossaryRows, before: GlossaryRows = {}): GlossaryRows {
  const used = new Set<string>(), seen = new Set<string>();
  for (const list of Object.values(rows)) for (const r of list) if (isRowId(r.id)) used.add(r.id);
  const old = new Map<string, string>();
  for (const list of Object.values(before)) for (const r of list) if (isRowId(r.id) && !old.has(rowKey(r))) old.set(rowKey(r), r.id);
  let changed = false;
  const out: GlossaryRows = {};
  for (const [sid, list] of Object.entries(rows)) {
    out[sid] = list.map((r) => {
      if (isRowId(r.id) && !seen.has(r.id)) { seen.add(r.id); return r; }
      const was = old.get(rowKey(r));
      const id = was && !used.has(was) && !seen.has(was) ? was : newRowId(new Set([...used, ...seen]));
      seen.add(id); used.add(id); changed = true;
      return { id, ...sansId(r) } as GRow;
    });
  }
  return changed ? out : rows;
}

/** The row with this id, and its section; null when no row has it. */
export function rowById(rows: GlossaryRows, id: string | null | undefined): { row: GRow; section: string } | null {
  if (!isRowId(id)) return null;
  for (const [section, list] of Object.entries(rows)) for (const row of list) if (row.id === id) return { row, section };
  return null;
}

function usageOf(o: Record<string, unknown>): { usage?: [string, string] } {
  const u = Array.isArray(o.usage) && o.usage.length === 2 ? (o.usage.map((x) => String(x ?? '').trim()) as [string, string]) : null;
  return u && (u[0] || u[1]) ? { usage: u } : {};
}

/** Rows by section from anywhere (a draft, the server), cleaned; undefined when it isn't that. */
export function cleanRows(x: unknown): GlossaryRows | undefined {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined;
  const out: GlossaryRows = {};
  for (const [sid, rows] of Object.entries(x as Record<string, unknown>)) {
    if (Array.isArray(rows)) out[sid] = rows.map(cleanRow).filter((r): r is GRow => !!r);
  }
  return out;
}

const json = (rows: GRow[] | undefined) => JSON.stringify((rows ?? []).map(cleanRow));

/** The sections whose rows differ between two versions (added, removed, moved or edited). */
export function changedSections(a: GlossaryRows, b: GlossaryRows): string[] {
  // what the rows say, their ids aside (one given at a save, or lost when a row was made anew, isn't a change)
  const said = (rs: GRow[] | undefined) => rs?.map((r) => sansId(r) as GRow);
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((s) => json(said(a[s])) !== json(said(b[s]))).sort(byId);
}

/** Section ids in page order: 1a, 1b, …, 3x, 4, 99 (numbers by value, then the letters). */
export function byId(a: string, b: string): number {
  const p = (s: string) => { const m = /^(\d+)(.*)$/.exec(s); return m ? [Number(m[1]), m[2]] as const : [Infinity, s] as const; };
  const [an, ar] = p(a), [bn, br] = p(b);
  return an - bn || (ar < br ? -1 : ar > br ? 1 : 0);
}

export type Use = { sid: string; title: string; word?: string; index: number };

/** glyph -> every place it's in the glossary: its own row in a section, or a word's. */
export function usesOf(rows: GlossaryRows, sections: Section[]): Record<string, Use[]> {
  const out: Record<string, Use[]> = {};
  const title = new Map(sections.map((s) => [s.id, s.title]));
  const order = [...new Set([...sections.map((s) => s.id), ...Object.keys(rows)])];
  for (const sid of order) {
    (rows[sid] ?? []).forEach((r, index) => {
      for (const g of new Set(glyphsOfRow(r))) {
        (out[g] ??= []).push({ sid, title: title.get(sid) ?? sid, index, ...(isWord(r) ? { word: r.word } : {}) });
      }
    });
  }
  return out;
}

/** "1c", "3e in 少息, 大息", "99 (hidden)": a glyph's uses, a section at a time. */
export function describeUses(uses: Use[], sections: Section[]): string[] {
  const hidden = new Set(sections.filter((s) => s.hidden).map((s) => s.id));
  const by = new Map<string, Use[]>();
  for (const u of uses) (by.get(u.sid) ?? by.set(u.sid, []).get(u.sid)!).push(u);
  return [...by].map(([sid, us]) => {
    const own = us.some((u) => !u.word), words = us.filter((u) => u.word).map((u) => u.word!);
    const parts = [own ? 'own row' : '', words.length ? `in ${words.join(', ')}` : ''].filter(Boolean).join(', ');
    return `${sid}${hidden.has(sid) ? ' (hidden)' : ''}: ${parts}`;
  });
}

/** The rows with every use of glyph `from` renamed to `to` (Rename…); `changed`: the sections touched. */
export function renameInRows(rows: GlossaryRows, from: string, to: string): { rows: GlossaryRows; changed: string[] } {
  const changed: string[] = [];
  const out: GlossaryRows = {};
  for (const [sid, list] of Object.entries(rows)) {
    let hit = false;
    out[sid] = list.map((r) => {
      if (!glyphsOfRow(r).includes(from)) return r;
      hit = true;
      return isWord(r) ? { ...r, glyphs: r.glyphs.map((g) => (g === from ? to : g)) } : { ...r, glyph: to };
    });
    if (hit) changed.push(sid);
  }
  return { rows: out, changed };
}

/** Move the row at `from` to `to` (in the same section or another); `to.index` counts the target's
 *  rows before the move, so dropping on the gap after the row itself leaves it where it was. */
export function moveRow(rows: GlossaryRows, from: { sid: string; index: number }, to: { sid: string; index: number }): GlossaryRows {
  const out = { ...rows, [from.sid]: [...(rows[from.sid] ?? [])] };
  const [r] = out[from.sid].splice(from.index, 1);
  if (!r) return rows;
  let i = to.index;
  if (to.sid === from.sid && i > from.index) i--;
  out[to.sid] = [...(to.sid === from.sid ? out[from.sid] : rows[to.sid] ?? [])];
  out[to.sid].splice(Math.max(0, Math.min(i, out[to.sid].length)), 0, r);
  return out;
}

/** Why `r` can't go into section `sec` (null: it can). */
export function refuse(rows: GlossaryRows, r: GRow, sec: Section, except?: number): string | null {
  const k = rowKey(r);
  if ((rows[sec.id] ?? []).some((x, i) => i !== except && rowKey(x) === k)) return `${rowName(r)} is in ${sec.title} already.`;
  return null;
}

/** What changed in a section between two versions, a line per kind: "added 少息, lg_foo",
 *  "removed md_x", "moved lg_gou", "meaning of lg_gou". */
export function sectionSummary(base: GRow[], theirs: GRow[]): string[] {
  const bk = base.map(rowKey), tk = theirs.map(rowKey);
  const added = theirs.filter((r) => !bk.includes(rowKey(r))).map(rowName);
  const removed = base.filter((r) => !tk.includes(rowKey(r))).map(rowName);
  // moved: out of order among the rows both have
  const common = tk.filter((k) => bk.includes(k)), was = bk.filter((k) => tk.includes(k));
  const moved = common.filter((k, i) => k !== was[i]).map((k) => rowName(theirs[tk.indexOf(k)]));
  const meaning = theirs.filter((r) => { const b = base[bk.indexOf(rowKey(r))]; return b && (b.meaning ?? '') !== (r.meaning ?? ''); }).map(rowName);
  const usage = theirs.filter((r) => { const b = base[bk.indexOf(rowKey(r))]; return b && JSON.stringify(b.usage ?? null) !== JSON.stringify(r.usage ?? null); }).map(rowName);
  return [
    added.length ? `added ${added.join(', ')}` : '', removed.length ? `removed ${removed.join(', ')}` : '',
    moved.length ? `moved ${moved.join(', ')}` : '', meaning.length ? `definition of ${meaning.join(', ')}` : '',
    usage.length ? `example of ${usage.join(', ')}` : ''
  ].filter(Boolean);
}

// ---------------------------------------------------------------- a row's example word (usage sections)

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = (t: string) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** A template as plain text, the glyph's spelling in place of {} (what typing it means). */
export const exampleText = (t: string, spelling: string) => unesc(t.replace(/<\/?r>/g, '').split('{}').join(spelling));
/** A template as HTML, the glyph's spelling and any <r>…</r> marked: `<span class="r">`. `mark` false
 *  (a vertical section's row, whole on its own): nothing marked. */
export const exampleHtml = (t: string, spelling: string, mark = true) => mark
  ? t.split('{}').map((p) => p.replace(/<r>/g, '<span class="r">').replace(/<\/r>/g, '</span>')).join(`<span class="r">${esc(spelling)}</span>`)
  : t.replace(/<\/?r>/g, '').split('{}').join(esc(spelling));
/** A word row's example with the word marked <r>…</r>, for one saved before words were (s9k6 daiqi): its
 *  spelling in each language, the glyphs' main spellings run together (or their second ones). Whether
 *  it's red is then marksGlyph's rule, the same as for a glyph: only when the example has more in it. */
export function markWordIn(tpl: [string, string], t: T.Typing, glyphs: string[]): [string, string] {
  return tpl.map((x, k) => {
    if (!x || x.includes('<r>')) return x;
    const runs = [0, 1].map((n) => glyphs.map((g) => { const sp = spellingsIn(t, g, k === 1); return sp[n] ?? sp[0] ?? ''; }).join(''));
    const hit = [...new Set(runs)].filter(Boolean).sort((a, b) => b.length - a.length).find((a) => x.includes(esc(a)));
    return hit ? x.replace(esc(hit), `<r>${esc(hit)}</r>`) : x;
  }) as [string, string];
}
/** A vertical section's row as it is typed on its own, after a colon: [ASCII, 中文] templates. */
export function verticalTemplate(t: T.Typing, r: GRow, verticalOnly: Set<string> = new Set()): [string, string] {
  // no colon where the font sets the word vertically by itself (a glyph only a vertical word can hold: shang)
  const c = glyphsOfRow(r).some((g) => verticalOnly.has(g)) ? '' : ':';
  if (!isWord(r)) return [c + '{}', c + '{}'];
  const sp = r.glyphs.map((g) => mainSpellings(t, g));
  return [c + esc(sp.map((x) => x[0]).join('')), c + esc(sp.map((x) => x[1]).join(''))];
}
/** A row's own example as plain text, [中文, ASCII] (引上九, yin3shang9), with {} filled from the spellings
 *  in `t`; null when it has none (it shows the section's default, or is typed on its own). For Review. */
export function rowExample(r: GRow, t: T.Typing): [string, string] | null {
  if (!r.usage || !r.usage.some((x) => x.trim())) return null;
  const sp = glyphsOfRow(r).map((g) => mainSpellings(t, g));
  const fill = (k: 0 | 1) => exampleText(r.usage![k], esc(sp.map((x) => x[k]).join('')));
  return [fill(1), fill(0)];
}
/** The example a row shows, as [ASCII, 中文] templates, as Glyphs › Glossary picks it: the row's own, else its
 *  section's default (a glyph's), else the row typed on its own (a vertical section, or a word). A line whose
 *  glyph has no spelling in that language is empty. As templateOf() in GlossaryTable.svelte. */
export function rowTemplate(r: GRow, t: T.Typing, sectionUsage?: [string, string] | null, verticalOnly: Set<string> = new Set()): [string, string] {
  const own = r.usage && r.usage.some((x) => x.trim()) ? r.usage : null;
  const tpl = own ?? (sectionUsage && !isWord(r) ? sectionUsage : verticalTemplate(t, r, verticalOnly));
  const sp = isWord(r) ? ['', ''] : mainSpellings(t, r.glyph);
  return [tpl[0].includes('{}') && !sp[0] ? '' : tpl[0], tpl[1].includes('{}') && !sp[1] ? '' : tpl[1]];
}

/** The example as the font page writes it: [中文, ASCII] with <r>…</r> round what's red, the row's own
 *  spelling only when the example has more in it than the row (marksGlyph), plus any marks the example
 *  itself makes red (the chord bar in d7,7<r>|</r>06). Other text plain, not HTML-escaped. The example is
 *  rowTemplate()'s: the row's own, else its section's default, else the row on its own. */
export function rowExampleMarked(r: GRow, t: T.Typing, sectionUsage?: [string, string] | null, verticalOnly: Set<string> = new Set()): [string, string] | null {
  const tpl = rowTemplate(r, t, sectionUsage, verticalOnly);
  if (!tpl.some((x) => x.trim())) return null;
  const red = marksGlyph(tpl), sp = glyphsOfRow(r).map((g) => mainSpellings(t, g));
  const fill = (k: 0 | 1) => {
    if (!tpl[k]) return '';
    const own = sp.map((x) => x[k]).join('');
    const line = tpl[k].replace(/<r>\{\}<\/r>/g, '{}');   // a spelling marked already is marked once
    return unesc(line.split('{}').join(red ? `<r>${esc(own)}</r>` : esc(own))).replace(/<r><\/r>/g, '');
  };
  return [fill(1), fill(0)];
}
/** The glyph's main spelling in each language, as the page fills the example with. */
export function mainSpellings(t: T.Typing, g: string): [string, string] {
  const s = T.get(t, g);
  // the first of a field's spellings (it may hold several, space-separated)
  return [T.main(s.latin || s.latin_alt || s.common || T.shown(t, g, 'latin').value), T.main(s.simplified || s.traditional || T.shown(t, g, 'simplified').value)];
}

const CN = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三'];
// marks written differently in the two languages (the font reads them: , separates, | divides a chord); the
// colon that starts vertical text is : in both (the page writes :大息), and ： typed in Chinese becomes it
const PUNCT: [string, string][] = [[',', '，'], ['|', '｜']];
const hasHan = (t: string) => /[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/.test(t);

/** How glyph `g` is written in a language: its spellings there, main first (a position decimal by its pattern). */
function spellingsIn(t: T.Typing, g: string, zh: boolean): string[] {
  const m = /^md_(\d+)\.(\d)$/.exec(g);
  if (m) return zh ? [`${CN[+m[1]]}点${CN[+m[2]]}`, `${CN[+m[1]]}徽${CN[+m[2]]}`] : [`${m[1]}.${m[2]}`];
  const s = T.get(t, g);
  const own = zh ? T.allSpells(s, ['simplified', 'traditional']) : T.allSpells(s, ['latin', 'latin_alt', 'common']);
  const shown = (zh ? ['simplified', 'traditional'] : ['latin', 'latin_alt'] as T.SpellField[]).flatMap((f) => T.spells(T.shown(t, g, f as T.SpellField).value));
  return [...new Set([...own, ...shown])];
}
const punct = (text: string, zh: boolean) => [...text].map((c) => (zh && c === '：' ? ':' : PUNCT.find((p) => p[zh ? 1 : 0] === c)?.[zh ? 0 : 1] ?? c)).join('');

/** A row's example from what someone typed (`text`, in either language) and how the font typed it: the
 *  [ASCII, 中文] templates, the other language made from the glyphs' spellings. `row`: a glyph (it becomes
 *  {} in the templates) or a word's glyphs (written out); a vertical form counts as its glyph (:san, 散).
 *  `other` is null where a glyph has no spelling in that language (`missing` names it). */
export function usageFrom(text: string, typed: { glyphs: string[]; texts: string[]; clusters?: number[] }, row: string | string[], t: T.Typing):
  { error: string } | { source: string; other: string | null; zh: boolean; missing: string[] } {
  const zh = hasHan(text);
  const horizontal = T.partners(t);
  const norm = (g: string) => horizontal[g] ?? g;
  const glyph = typeof row === 'string' ? row : null;
  const need = typeof row === 'string' ? [row] : row;
  const got = new Set(typed.glyphs.map(norm));
  const lacking = need.filter((g) => !got.has(g));
  if (lacking.length) {
    const name = (g: string) => g + (mainSpellings(t, g)[1] ? ` (${mainSpellings(t, g)[1]})` : '');
    return { error: `${text} doesn't type ${lacking.map(name).join(', ')}: an example has the row's glyph${need.length > 1 ? 's' : ''} in it.` };
  }
  // the clusters: the glyphs one stretch of the text became
  const groups: { glyphs: string[]; text: string }[] = [];
  typed.glyphs.forEach((g, i) => {
    const c = typed.clusters?.[i] ?? i;
    const last = groups[groups.length - 1];
    if (last && (typed.clusters?.[i - 1] ?? i - 1) === c) last.glyphs.push(g);
    else groups.push({ glyphs: [g], text: typed.texts[i] ?? '' });
  });
  // both lines a piece at a time: its text, what it reads as when typed (`shown`, {} filled in), whether
  // it's a hui number, which a numeral or 半 right after it would turn into a decimal, and whether it's
  // part of the row's word (marked <r>…</r> when the example has more in it than the word)
  const src: { text: string; w: boolean }[] = [];
  const parts: { text: string; shown: string; num: boolean; w?: boolean }[] = [];
  let source = '';
  const missing: string[] = [];
  for (const gr of groups) {
    // a space between words (s9k3 tc): the same in both languages
    if (gr.text && !gr.text.trim()) { src.push({ text: gr.text, w: false }); parts.push({ text: gr.text, shown: gr.text, num: false }); continue; }
    const gs = gr.glyphs.filter((g) => g !== 'blank_colon' && g !== 'blank_grid' && g !== 'blank_bar');
    // the glyph's spelling the text starts with, and what's left (a comma the font swallowed: 7, → md_7)
    const spelled = gs.length === 1 ? spellingsIn(t, gs[0], zh).find((sp) => gr.text.startsWith(sp)) ?? '' : '';
    const rest = spelled ? gr.text.slice(spelled.length) : gs.length ? '' : gr.text;
    const num = gs.length === 1 && /^md_\d+$/.test(norm(gs[0]));
    if (glyph && gs.map(norm).includes(glyph)) {
      // the row's glyph: {} (its main spelling, and the page lists each spelling) unless another of its
      // spellings was typed (bl for banlun), which is kept as typed, marked
      const main = spellingsIn(t, gs[0], zh)[0];
      src.push({ text: (spelled && spelled !== main ? `<r>${esc(spelled)}</r>` : '{}') + esc(rest), w: false });
      const sh = spellingsIn(t, gs[0], !zh)[0] ?? '';
      parts.push({ text: '{}' + esc(punct(rest, zh)), shown: sh + punct(rest, zh), num });
      continue;
    }
    const w = !glyph && gs.length > 0 && gs.every((g) => need.includes(norm(g)));
    src.push({ text: esc(gr.text), w });
    if (!gs.length) { parts.push({ text: esc(punct(gr.text, zh)), shown: punct(gr.text, zh), num: false }); continue; }
    const made = gs.map((g) => spellingsIn(t, g, !zh)[0]);
    if (made.some((x) => !x)) { missing.push(gr.text); continue; }
    const tx = made.join('') + punct(rest, zh);
    parts.push({ text: esc(tx), shown: tx, num, w });
  }
  // the word's own pieces in red, when there's more to the example than the word (s9k6 daiqi, not :daiqi)
  const more = parts.some((p) => !p.w && p.shown.replace(/[:：\s]/g, ''));
  const wrap = <P extends { text: string; w?: boolean }>(ps: P[]) => ps.map((p, i) => ({ ...p,
    text: (more && p.w && !ps[i - 1]?.w ? '<r>' : '') + p.text + (more && p.w && !ps[i + 1]?.w ? '</r>' : '') }));
  source = wrap(src).map((p) => p.text).join('');
  parts.splice(0, parts.length, ...wrap(parts));
  // in Chinese, a hui number followed by a numeral or 半 reads as a decimal (名九半轮 is 名 9.5 轮): a comma keeps them apart
  let other = '';
  parts.forEach((p, i) => {
    const next = parts[i + 1];
    other += p.text + (!zh && p.num && next && /^[一二三四五六七八九十半]/.test(next.shown) && !/[，,徽点點]$/.test(p.shown) ? '，' : '');
  });
  // the colon that starts vertical text is written : in Chinese too, as the page has it (:大息)
  return { source: zh ? source.replace(/：/g, ':') : source, other: missing.length ? null : other, zh, missing };
}

// ---------------------------------------------------------------- section titles, subtitles, descriptions

/** A section title ("1: Left Hand"): its short name in the page's contents, a description, its subtitles in order. */
export type Group = { id: string; title: string; nav?: string; description?: string; hidden?: boolean; sections: string[] };
/** A subtitle's own settings (its rows are in GlossaryRows); `hidden`: switched off, not on the page. */
export type SectionMeta = { title: string; usage?: [string, string] | null; description?: string; hidden?: boolean };
/** The glossary's titles and descriptions: site/glossary.json without the rows. `footer`: the text at the foot
 *  of the page, its footnotes ([^1]: …) that the descriptions and definitions point to ([^1]). */
export type GlossaryLayout = { groups: Group[]; sections: Record<string, SectionMeta>; footer?: string };
export const emptyLayout = (): GlossaryLayout => ({ groups: [], sections: {} });

/** The subtitles in page order (by their section titles, then any no title holds), as Section. */
export function sectionList(l: GlossaryLayout): (Section & { description?: string })[] {
  const ids = [...new Set([...l.groups.flatMap((g) => g.sections), ...Object.keys(l.sections)])].filter((id) => id in l.sections);
  const off = new Set(l.groups.filter((g) => g.hidden).flatMap((g) => g.sections));
  return ids.map((id) => ({ id, ...l.sections[id], usage: l.sections[id].usage ?? null, hidden: !!l.sections[id].hidden || off.has(id) }));
}

/** A layout from anywhere (a draft, the server), cleaned; undefined when it isn't one. */
export function cleanLayout(x: unknown): GlossaryLayout | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const o = x as Record<string, unknown>;
  if (!Array.isArray(o.groups) || !o.sections || typeof o.sections !== 'object') return undefined;
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const sections: Record<string, SectionMeta> = {};
  for (const [id, m] of Object.entries(o.sections as Record<string, Record<string, unknown>>)) {
    if (!m || typeof m !== 'object') continue;
    // the old kind 'hidden' is a subtitle switched off
    const hidden = !!m.hidden || m.kind === 'hidden', u = defaultExample(m);
    sections[id] = { title: str(m.title), ...(hidden ? { hidden: true } : {}), ...(u ? { usage: u } : {}),
      ...(str(m.description) ? { description: str(m.description) } : {}) };
  }
  const groups = (o.groups as Record<string, unknown>[]).filter((g) => g && typeof g === 'object' && str(g.id)).map((g) => ({
    id: str(g.id), title: str(g.title), ...(str(g.nav) ? { nav: str(g.nav) } : {}), ...(str(g.description) ? { description: str(g.description) } : {}),
    ...(g.hidden ? { hidden: true } : {}),
    sections: Array.isArray(g.sections) ? (g.sections as unknown[]).map(String).filter((s) => s in sections) : []
  }));
  return { groups, sections, ...(str(o.footer) ? { footer: str(o.footer) } : {}) };
}

/** An id for a new section title or subtitle: what its title starts with ("3f: Ornaments" -> 3f) when
 *  that's free, else a word of the title, else s1, s2… (builder ID_RE: letters, digits, - and _). */
export function newId(title: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const lead = /^\s*([A-Za-z0-9][A-Za-z0-9_-]{0,31})\s*[:.]/.exec(title)?.[1];
  const word = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
  for (const c of [lead, word]) if (c && /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(c) && !used.has(c)) return c;
  let n = 1;
  while (used.has(`s${n}`)) n++;
  return `s${n}`;
}

// a little Markdown, the same as builder jzpbuild/glossary.py markdown(): the page's own <u>, <jzp>, <text>,
// <small> and <br>; any other HTML shows as text
const TAGS = /&lt;(\/?)(u|jzp|text|small|br ?\/?)&gt;/g;
const LINK = /\[([^\]]+)\]\(((?:https?:\/\/|\/|#)[^\s()<>"]*)\)/g;
/** [^1]: a footnote reference; a line starting `[^1]:` in the footer is the footnote itself. */
const NOTE_REF = /\[\^([A-Za-z0-9_-]{1,32})\](?!:)/g;
/** {{u}}: text the font draws (the page's <jzp>); single braces stay as typed. */
const JZP = /\{\{([^{}\n]+)\}\}/g;
const HEADING = /^(#{1,5})\s+(.+?)\s*#*$/;
const NOTE_DEF = /^\[\^([A-Za-z0-9_-]{1,32})\]:\s*(.*)$/;
/** The footnotes by label, each with its number on the page (1, 2… in the footer's order). */
export type Notes = Record<string, number>;
function inline(s: string, notes: Notes = {}): string {
  const codes: string[] = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = s.replace(TAGS, (_, slash, tag) => `<${slash}${tag}>`);
  s = s.replace(JZP, '<jzp>$1</jzp>');      // {{u}}: drawn in the font, as the page's <jzp>
  // [^1] before [links](…) read it as one; a footnote the footer hasn't got stays as typed
  s = s.replace(NOTE_REF, (m, label) => (notes[label] ? `<sup class="fnref"><a href="#fn-${label}">${notes[label]}</a></sup>` : m));
  s = s.replace(LINK, (_, t, href) => `<a href="${href}">${t}</a>`);
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])/g, '<em>$1</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<text>${codes[+i]}</text>`);
}
/** A description's HTML: paragraphs, line breaks, "- " lists, # headings (# is the page's h3, as How to type; ## its h4, as 1. Left Hand), **bold**, *italic*, `typed examples`, {{u}} drawn in the font, [links](…),
 *  and footnotes ([^1], numbered by `notes`: notesOf the footer). */
export function markdown(text: string, notes: Notes = {}): string {
  const out: string[] = [];
  const run = (lines: string[]) => {
    if (!lines.length) return;
    if (lines.every((l) => l.startsWith('- '))) out.push('<ul>' + lines.map((l) => `<li>${inline(l.slice(2), notes)}</li>`).join('') + '</ul>');
    else out.push('<p>' + lines.map((l) => inline(l, notes)).join('<br />') + '</p>');
  };
  for (const block of esc(text.trim()).split(/\n\s*\n/)) {
    let lines: string[] = [];
    for (const l of block.trim().split('\n').map((x) => x.trim()).filter(Boolean)) {
      const m = HEADING.exec(l);
      if (!m) { lines.push(l); continue; }
      // # Thank you: the page's h3, as How to type; ## an h4, as 1. Left Hand (the page's contents link to both)
      run(lines); lines = [];
      const h = Math.min(m[1].length + 2, 6);
      out.push(`<h${h}>${inline(m[2], notes)}</h${h}>`);
    }
    run(lines);
  }
  return out.join('\n');
}

/** A row's definition as the page shows it: the descriptions' Markdown on one paragraph (builder meaning_html). */
export function meaningHtml(text: string, notes: Notes = {}): string {
  return esc(text.trim()).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => inline(l, notes)).join('<br />');
}

type FooterPart = { kind: 'text'; lines: string[] } | { kind: 'notes'; notes: { label: string; text: string }[] };
/** The footer in order: runs of other text and of footnotes (builder _footer_parts). A line `[^1]: Its reference`
 *  starts a footnote, and the lines after it, up to a blank line or the next one, go on it; footnotes with only
 *  blank lines between them are one list. A label used twice: the second line shows as typed. */
function footerParts(text: string): FooterPart[] {
  const parts: FooterPart[] = [], seen = new Set<string>();
  let cont = false;
  for (const line of (text ?? '').split('\n')) {
    const m = NOTE_DEF.exec(line.trim()), last = parts[parts.length - 1];
    if (m && !seen.has(m[1])) {
      seen.add(m[1]);
      if (last?.kind === 'notes') last.notes.push({ label: m[1], text: m[2].trim() });
      else parts.push({ kind: 'notes', notes: [{ label: m[1], text: m[2].trim() }] });
      cont = true;
    } else if (cont && !m && line.trim() && last?.kind === 'notes') {
      const n = last.notes[last.notes.length - 1];
      n.text = `${n.text} ${line.trim()}`.trim();
    } else {
      cont = false;
      if (!line.trim() && last?.kind === 'notes') continue;
      if (last?.kind === 'text') last.lines.push(line);
      else parts.push({ kind: 'text', lines: [line] });
    }
  }
  return parts;
}
/** The footer's other text, and its footnotes in order. */
export function footnotes(text: string): { rest: string; notes: { label: string; text: string }[] } {
  const parts = footerParts(text);
  return { rest: parts.flatMap((p) => (p.kind === 'text' ? [p.lines.join('\n')] : [])).join('\n\n'),
    notes: parts.flatMap((p) => (p.kind === 'notes' ? p.notes : [])) };
}
export function notesOf(footer: string | undefined): Notes {
  return Object.fromEntries(footnotes(footer ?? '').notes.map((n, i) => [n.label, i + 1]));
}
/** The text at the foot of the page as the page shows it (builder footer_html): the footer as written, a little
 *  Markdown (headings included), each run of footnotes a numbered list where it stands. Empty when the footer is. */
export function footerHtml(footer: string | undefined): string {
  const parts = footerParts(footer ?? '');
  if (!parts.some((p) => p.kind === 'notes' || p.lines.join('\n').trim())) return '';
  const n = notesOf(footer);
  let at = 1;
  return parts.map((p) => {
    if (p.kind === 'text') return markdown(p.lines.join('\n'), n);
    const html = `<ol class="footnotes"${at > 1 ? ` start="${at}"` : ''}>${p.notes.map((x) => `<li id="fn-${x.label}">${inline(esc(x.text), n)}</li>`).join('')}</ol>`;
    at += p.notes.length;
    return html;
  }).filter(Boolean).join('\n');
}
/** The footnotes the glossary's text points to that the footer doesn't have: [label, where] (builder missing_notes). */
export function missingNotes(layout: GlossaryLayout, rows: GlossaryRows): [string, string][] {
  const notes = notesOf(layout.footer), out: [string, string][] = [];
  const texts: [string, string | undefined][] = [
    ...layout.groups.map((g): [string, string | undefined] => [g.title || g.id, g.description]),
    ...Object.entries(layout.sections).map(([id, s]): [string, string | undefined] => [s.title || id, s.description]),
    ...Object.entries(rows).flatMap(([id, rs]) => rs.map((r): [string, string | undefined] => [`${layout.sections[id]?.title || id}, ${rowName(r)}`, r.meaning]))
  ];
  for (const [where, t] of texts) for (const label of new Set([...(t ?? '').matchAll(NOTE_REF)].map((m) => m[1]))) if (!notes[label]) out.push([label, where]);
  return out;
}

/** What differs between two layouts: the subtitles whose title, default example or description changed
 *  (or that came or went), 'titles' when the section titles changed (names, descriptions, order), and
 *  'footer' when the footnotes did. */
export function changedLayout(a: GlossaryLayout, b: GlossaryLayout): string[] {
  const ids = [...new Set([...Object.keys(a.sections), ...Object.keys(b.sections)])]
    .filter((id) => JSON.stringify(a.sections[id] ?? null) !== JSON.stringify(b.sections[id] ?? null));
  return [...ids.sort(byId), ...(JSON.stringify(a.groups) !== JSON.stringify(b.groups) ? ['titles'] : []),
    ...((a.footer ?? '') !== (b.footer ?? '') ? ['footer'] : [])];
}

/** What changed in a subtitle's settings, in words: "title: 1a: Fingers", "description", "example". */
export function metaSummary(a: SectionMeta | undefined, b: SectionMeta | undefined): string[] {
  if (!a && b) return [`new subtitle: ${b.title}`];
  if (a && !b) return [`subtitle deleted: ${a.title}`];
  if (!a || !b) return [];
  return [a.title !== b.title ? `title: ${b.title}` : '',
    !!a.hidden !== !!b.hidden ? (b.hidden ? 'hidden' : 'shown') : '',
    (a.description ?? '') !== (b.description ?? '') ? 'description' : '', JSON.stringify(a.usage ?? null) !== JSON.stringify(b.usage ?? null) ? (b.usage ? `default example: ${b.usage.filter(Boolean).join(' / ')}` : 'no default example') : ''].filter(Boolean);
}
/** What changed in the section titles, in words. */
export function titlesSummary(a: Group[], b: Group[]): string[] {
  const by = (gs: Group[]) => new Map(gs.map((g) => [g.id, g]));
  const ma = by(a), mb = by(b), out: string[] = [];
  for (const g of b) {
    const o = ma.get(g.id);
    if (!o) { out.push(`new: ${g.title}`); continue; }
    if (o.title !== g.title) out.push(`renamed: ${o.title} → ${g.title}`);
    if (!!o.hidden !== !!g.hidden) out.push(`${g.hidden ? 'hidden' : 'shown'}: ${g.title}`);
    if ((o.nav ?? '') !== (g.nav ?? '')) out.push(`short name of ${g.title}`);
    if ((o.description ?? '') !== (g.description ?? '')) out.push(`description of ${g.title}`);
    if (o.sections.join() !== g.sections.join()) out.push(`subtitles of ${g.title}`);
  }
  for (const g of a) if (!mb.has(g.id)) out.push(`deleted: ${g.title}`);
  if (!out.length && a.map((g) => g.id).join() !== b.map((g) => g.id).join()) out.push('order');
  return out;
}

/** An example with more in it than the row's glyph alone (s9{}k3, :{}5; not {} or :{}): the page marks the glyph in it. */
export const marksGlyph = (t: [string, string]) => t.some((x) => {
  const bare = x.includes('{}') ? x : x.replace(/<r>[^<]*<\/r>/, '{}');       // a spelling written out (<r>bl</r>) is the glyph too
  return bare.includes('{}') && bare.replace(/<\/?r>/g, '').replace(/[:：]?\{\}/, '').trim() !== '';
});

/** A glyph with spellings that no glossary row shows (its vertical form counts as its partner):
 *  List view's "not in the glossary". `uses`: usesOf(); `any`: the glossary has sections at all. */
export function leftOut(t: T.Typing, g: string, uses: Record<string, Use[]>, any: boolean): boolean {
  return any && !uses[g] && !T.partners(t)[g] && !T.isEmpty(t[g])
    && (['latin', 'latin_alt', 'common', 'simplified', 'traditional'] as T.SpellField[]).some((f) => T.get(t, g)[f]);
}

/** What List view's search box finds in the Glossary column: where the glyph is ("1c: own row", the
 *  section's title, "in 少息"), or "not in the glossary". Lower-case. */
export function glossarySearchText(t: T.Typing, g: string, uses: Record<string, Use[]>, sections: Section[]): string {
  if (leftOut(t, g, uses, sections.length > 0)) return 'not in the glossary';
  const us = uses[g] ?? [];
  return [...describeUses(us, sections), ...us.map((u) => u.title)].join(' ').toLowerCase();
}
