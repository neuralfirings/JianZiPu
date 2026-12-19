// Spellings: how each glyph is typed (builder/inputs/components.csv). Pure helpers, no
// Svelte state: the app keeps a `Typing` map in state.svelte.ts and edits it through here.
// The checks mirror jzpbuild/typing_preview.py `issues()`; a clash or a malformed spelling
// would fail the font build, so it pauses Save.

export type Spelling = {
  vert_variant: string; common: string; latin: string; latin_alt: string;
  simplified: string; traditional: string; pinyin: string;
};
export type SpellField = keyof Spelling;
/** glyph name -> spelling. Glyph Name is the ID (it is the SVG file name). */
export type Typing = Record<string, Spelling>;

export const FIELDS: SpellField[] = ['latin', 'latin_alt', 'common', 'simplified', 'traditional', 'vert_variant', 'pinyin'];
/** Fields people type to get the glyph (Number/Symbol is built into the number rules). */
export const TYPED: SpellField[] = ['latin', 'latin_alt', 'simplified', 'traditional'];
export const EDITABLE: SpellField[] = ['latin', 'latin_alt', 'simplified', 'traditional', 'vert_variant', 'pinyin'];
export const LABEL: Record<SpellField, string> = {
  latin: 'Latin Entry', latin_alt: 'Latin Entry (Alt)', common: 'Number/Symbol',
  simplified: '简体', traditional: '繁體', vert_variant: 'Vertical form', pinyin: 'PinYin'
};
export const HELP: Record<SpellField, string> = {
  latin: 'What you type on an English keyboard: a one-letter shortcut (k) or the pinyin (lun). Letters, digits, [ and ], not starting with a digit. [ also answers to 【 typed in Chinese, ] to 】. A second glyph with the same sound adds its tone (jin3), a variant ~2, ~3… at the end (an~2 for 按乙). Several: separate them with spaces; the first is the main one.',
  latin_alt: 'Another way to type it (bl for banlun, fy for fanyin). Several: separate them with spaces (bl blun).',
  common: 'Digits and symbols typed the same in any input mode (7, 13+, /). Built into the font\'s number rules; shown, not edited.',
  simplified: 'The character(s) as typed with a simplified-Chinese input method; Chinese punctuation such as 【 】 too. Several: separate them with spaces (牵 牵甲); the first is the main one.',
  traditional: 'The traditional form, only if it differs from 简体. Several: separate them with spaces (牽 牽甲).',
  vert_variant: 'In vertical notation (after a colon) the font swaps this glyph for its centred version.',
  pinyin: 'Pinyin with tones, for search and labels. Not typed.'
};
export const CSV_FIELDS = ['glyph_name', 'vert_variant', 'common', 'latin', 'latin_alt', 'simplified', 'traditional', 'pinyin'] as const;

// letters and digits, starting with a letter; [ and ] too (builder features.spell_latin), so 【 】 type through them;
// and at the end, ~ and a number for a variant (an~2: 按乙)
const LATIN_RE = /^[A-Za-z[\]][A-Za-z0-9[\]]*(?:~[0-9]+)?$/;
const HAN_RE = /^[㐀-鿿豈-﫿\u{20000}-\u{2ffff}]+$/u;
const RESERVED = new Set(['点', '點', '徽', '。', '，']);
// after a number they make it the string (五弦 = 5S = string 5), so alone they can't type a glyph (builder features.XIAN)
const STRING_MARKS = new Set(['弦', '絃', 'S']);
const STRING_MARK_PROBLEM = 'after a number it marks a string; it can\'t type a glyph';
// CJK punctuation a Chinese spelling may hold (【 】 《 》 「 」 、 ！ …), not the marks the font reads itself:
// 。 (a position, with 点 / 徽) and ， ： ｜, which become , : | (builder typing_preview.CHINESE_RE)
const NOT_SPELLABLE = ['。', '，', '：', '｜'];
const PUNCT = '\u3001-\u3003\u3008-\u3011\u3014-\u301f\uff01-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff60';
const CHINESE_RE = new RegExp(HAN_RE.source.replace(/\]\+\$$/, PUNCT + ']+$'), 'u');

/** A field's spellings: one, or several separated by spaces (牽 牽甲, gou ggou). A space can't be part of a
 *  spelling (it ends a word), so it separates them (builder data.words). */
export const spells = (v: string | undefined | null): string[] => (v ?? '').split(/\s+/).filter(Boolean);
/** A field's main spelling: the first it holds. */
export const main = (v: string | undefined | null): string => spells(v)[0] ?? '';
/** Every spelling in these fields, in order, each once. */
export const allSpells = (s: Partial<Spelling> | undefined | null, fields: SpellField[]): string[] =>
  [...new Set(fields.flatMap((f) => spells(s?.[f])))];

export const empty = (): Spelling => ({ vert_variant: '', common: '', latin: '', latin_alt: '', simplified: '', traditional: '', pinyin: '' });
export const isEmpty = (s: Spelling | undefined) => !s || FIELDS.every((f) => !s[f]);
export const get = (t: Typing, g: string): Spelling => t[g] ?? empty();

/** md_7.6, md_13.9, md_4.blank: typed by pattern, never by a row. */
export const isDecimal = (g: string) => /^md_\d+\.(\d|blank)$/.test(g);

const CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三'];
/** How a position decimal is typed (no row needed). */
export function decimalPatterns(g: string): string[] {
  const m = /^md_(\d+)\.(\d|blank)$/.exec(g);
  if (!m) return [];
  const [n, d] = [+m[1], m[2]];
  if (d === 'blank') return [`${n}.`];   // no Chinese spelling reaches the blank decimal (七徽, 七点 give md_7)
  return [`${n}.${d}`, `${n}点${d}`, `${CN[n]}点${CN[+d]}`, `${CN[n]}徽${CN[+d]}`];
}

/** vertical form -> its horizontal partner. */
export function partners(t: Typing): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [g, s] of Object.entries(t)) if (s.vert_variant) out[s.vert_variant] = g;
  return out;
}

/** A spelling for display, falling back to the partner's for a vertical form. */
export function shown(t: Typing, g: string, f: SpellField): { value: string; inherited: string | null } {
  const own = get(t, g)[f];
  if (own || f === 'vert_variant' || f === 'common') return { value: own, inherited: null };
  const p = partners(t)[g];
  return p && t[p]?.[f] ? { value: t[p][f], inherited: p } : { value: '', inherited: null };
}

/** The tile label: the first spelling that types the glyph (Latin Entry, else Number/Symbol, else 简体). */
export function firstSpelling(t: Typing, g: string): { text: string; inherited: string | null } | null {
  for (const f of ['latin', 'common', 'simplified', 'latin_alt', 'traditional'] as SpellField[]) {
    const s = shown(t, g, f);
    if (s.value) return { text: main(s.value), inherited: s.inherited };
  }
  return null;
}

export type Issue =
  | { kind: 'clash'; space: 'latin' | 'simplified' | 'traditional'; value: string; glyphs: string[]; fields: { glyph: string; field: SpellField }[]; message: string }
  | { kind: 'invalid'; glyph: string; field: SpellField; value: string; message: string };

function latinKeys(s: Spelling): [SpellField, string][] {
  const k: [SpellField, string][] = [];
  for (const f of ['latin', 'latin_alt'] as SpellField[]) for (const w of spells(s[f])) k.push([f, w]);
  if (s.common && s.common.length > 1 && /^[A-Za-z]+$/.test(s.common)) k.push(['common', s.common]);
  return k;
}
const SPACES: Record<'latin' | 'simplified' | 'traditional', (s: Spelling) => [SpellField, string][]> = {
  latin: latinKeys,
  simplified: (s) => spells(s.simplified).map((w) => ['simplified', w]),
  traditional: (s) => spells(s.traditional).map((w) => ['traditional', w])
};
const spaceOf = (f: SpellField): 'latin' | 'simplified' | 'traditional' | null =>
  f === 'latin' || f === 'latin_alt' || f === 'common' ? 'latin' : f === 'simplified' || f === 'traditional' ? f : null;

function isPair(t: Typing, a: string, b: string) {
  return t[a]?.vert_variant === b || t[b]?.vert_variant === a;
}

/** What's wrong with one spelling (a field holding several is checked a spelling at a time: problems()). */
function formatProblem(f: SpellField, v: string, known?: Set<string>): string | null {
  if (!v) return null;
  if (f === 'latin' || f === 'latin_alt') {
    if (STRING_MARKS.has(v)) return STRING_MARK_PROBLEM;
    if (!LATIN_RE.test(v)) return /^\d/.test(v) ? 'start with a letter: a leading digit is read as a string or position number' : 'use only letters a–z, A–Z, digits, [ and ], and at the end ~ with a number (an~2)';
  } else if (f === 'simplified' || f === 'traditional') {
    if (RESERVED.has(v)) return 'alone it marks a position; it can\'t type a glyph';
    if (STRING_MARKS.has(v)) return STRING_MARK_PROBLEM;
    const bad = NOT_SPELLABLE.filter((c) => v.includes(c));
    if (bad.length) return `${bad.join('、')} is read by the font itself (a position, a comma, the vertical colon or the chord bar), so a spelling can't hold it`;
    if (!CHINESE_RE.test(v)) return 'Chinese characters and Chinese punctuation (【 】 《 》…) only';
  } else if (f === 'vert_variant' && known && !known.has(v)) {
    return `${v} doesn't exist`;
  }
  return null;
}

/** The problems of a field's value: each of its spellings checked on its own, [spelling, problem]. */
function problems(f: SpellField, v: string, known?: Set<string>): [string, string][] {
  const each = f === 'vert_variant' ? [v.trim()] : spells(v);
  return each.flatMap((w) => { const p = formatProblem(f, w, known); return p ? [[w, p] as [string, string]] : []; });
}

/** Everything that pauses Save. `known`: every glyph that exists (SVGs, design areas). */
export function issues(t: Typing, known?: Set<string>): Issue[] {
  const out: Issue[] = [];
  for (const [space, keyfn] of Object.entries(SPACES) as [keyof typeof SPACES, (s: Spelling) => [SpellField, string][]][]) {
    const claims = new Map<string, { glyph: string; field: SpellField }[]>();
    for (const [g, s] of Object.entries(t)) for (const [f, v] of keyfn(s)) {
      if (!claims.has(v)) claims.set(v, []);
      claims.get(v)!.push({ glyph: g, field: f });
    }
    for (const [value, who] of claims) {
      const glyphs = [...new Set(who.map((w) => w.glyph))].sort();
      if (glyphs.length < 2 || (glyphs.length === 2 && isPair(t, glyphs[0], glyphs[1]))) continue;
      out.push({ kind: 'clash', space, value, glyphs, fields: who,
        message: `“${value}” types ${glyphs.length} glyphs (${glyphs.join(', ')}). A spelling can make only one glyph.` });
    }
  }
  for (const [g, s] of Object.entries(t))
    for (const f of ['latin', 'latin_alt', 'simplified', 'traditional', 'vert_variant'] as SpellField[])
      for (const [w, p] of problems(f, s[f], known)) out.push({ kind: 'invalid', glyph: g, field: f, value: w, message: `“${w}”: ${p}.` });
  return out;
}

export type CellNote = { level: 'free' | 'error' | 'shared' | 'joins' | 'warn'; text: string };
/** The line under a cell while typing `value` into glyph `g`'s field `f` (SpellInput adds the icon for its level). */
export function cellNote(t: Typing, g: string, f: SpellField, value: string, known?: Set<string>, char?: (g: string) => string): CellNote | null {
  const v = value.trim();
  if (!v || f === 'pinyin') return null;
  // several spellings (space-separated): each checked on its own, the note naming the one it's about
  const words = f === 'vert_variant' ? [v] : spells(v), many = words.length > 1;
  const about = (w: string, text: string) => (many ? `${w}: ${text}` : text);
  const bad = problems(f, v, known);
  if (bad.length) return { level: 'error', text: about(bad[0][0], bad[0][1]) };
  // harmless, but nothing gained: said, not stopped
  const twice = words.find((w, i) => words.indexOf(w) !== i);
  if (twice) return { level: 'warn', text: `${twice} is there twice` };
  const space = spaceOf(f);
  if (!space) return null;
  const name = (x: string) => (char?.(x) ? `${char(x)} (${x})` : x);
  // the glyph's other fields count too: gou in latin and gou in latin_alt is one spelling twice
  const mine = SPACES[space](get(t, g)).filter(([of]) => of !== f).map(([, k]) => k);
  const again = words.find((w) => mine.includes(w));
  if (again) return { level: 'warn', text: about(again, 'this glyph has it in another column already') };
  let shared: CellNote | null = null;
  for (const w of words) {
    const others = Object.entries(t).filter(([o, s]) => o !== g && SPACES[space](s).some(([, k]) => k === w)).map(([o]) => o);
    const clash = others.filter((o) => !isPair(t, g, o));
    if (clash.length) return { level: 'error', text: about(w, `already used by ${clash.map(name).join(', ')}`) };
    if (others.length && !shared) shared = { level: 'shared', text: about(w, `shared with ${others[0]}, its vertical ${t[g]?.vert_variant === others[0] ? 'form' : 'partner'}`) };
  }
  if (space === 'latin') {
    const keys = new Map<string, string>();
    for (const [o, s] of Object.entries(t)) if (o !== g) for (const [, k] of latinKeys(s)) keys.set(k, o);
    for (const w of words)
      for (let i = 1; i < w.length; i++) {
        const a = keys.get(w.slice(0, i)), b = keys.get(w.slice(i));
        if (a && b) return { level: 'joins', text: `joins ${w.slice(0, i)} + ${w.slice(i)}: typing ${w} gives this glyph instead of ${name(a)} then ${name(b)}` };
      }
  }
  return shared ?? { level: 'free', text: many ? `${words.length} spellings, all free` : 'free' };
}

/** Glyphs whose spelling differs from the saved one. */
export function changedGlyphs(saved: Typing, cur: Typing): string[] {
  const names = new Set([...Object.keys(saved), ...Object.keys(cur)]);
  return [...names].filter((g) => FIELDS.some((f) => get(saved, g)[f] !== get(cur, g)[f])).sort();
}

/** Records for the server (PUT /api/glyphs, /api/typing/preview). */
export function toRecords(t: Typing): Record<string, string>[] {
  return Object.entries(t).filter(([, s]) => !isEmpty(s)).map(([g, s]) => ({ glyph_name: g, ...s }));
}

export function fromCatalog(rows: { glyph: string; [k: string]: unknown }[]): Typing {
  const t: Typing = {};
  for (const r of rows) {
    const s = empty();
    for (const f of FIELDS) s[f] = String(r[f] ?? '').trim();
    if (!isEmpty(s)) t[r.glyph] = s;
  }
  return t;
}

// ---------------------------------------------------------------- CSV

function csvCell(v: string) {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
export function toCsv(t: Typing, order: string[] = []): string {
  const idx = new Map(order.map((g, i) => [g, i]));
  const rows = toRecords(t).sort((a, b) => (idx.get(a.glyph_name) ?? 1e9) - (idx.get(b.glyph_name) ?? 1e9) || a.glyph_name.localeCompare(b.glyph_name));
  return [CSV_FIELDS.join(','), ...rows.map((r) => CSV_FIELDS.map((f) => csvCell(r[f] ?? '')).join(','))].join('\n') + '\n';
}

export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

/** A components.csv (old columns ID/keys/filename are ignored) as a Typing map. */
export function fromCsv(text: string): Typing {
  const [head, ...body] = parseCsvRows(text);
  if (!head) return {};
  const col = (n: string) => head.findIndex((h) => h.trim() === n);
  const gi = col('glyph_name');
  if (gi < 0) throw new Error('no glyph_name column');
  const t: Typing = {};
  for (const r of body) {
    const g = (r[gi] ?? '').trim();
    if (!g) continue;
    const s = empty();
    for (const f of FIELDS) { const i = col(f); if (i >= 0) s[f] = (r[i] ?? '').trim(); }
    t[g] = s;
  }
  return t;
}

/** Tab-separated grid from a spreadsheet paste. */
export const parseGrid = (text: string): string[][] =>
  text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));

/** "wǎng" -> "wang", "bàn lún" -> "banlun": a Latin Entry suggestion from the PinYin. */
export const pinyinToLatin = (p: string) => p.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ü/g, 'v').replace(/[^A-Za-z]/g, '').toLowerCase();

/** Everything a search box should match for a glyph: its name, every spelling (inherited ones
 *  too), the PinYin with and without tones, and a decimal's typing patterns. Lower-case. */
export function searchText(t: Typing, g: string): string {
  const parts = [g];
  for (const f of FIELDS) {
    const v = shown(t, g, f).value;
    if (v) parts.push(v, ...(f === 'pinyin' ? [pinyinToLatin(v), v.replace(/\s+/g, '')] : []));
  }
  if (isDecimal(g)) parts.push(...decimalPatterns(g));
  return parts.join(' ').toLowerCase();
}

// ---- importing a components.csv (Glyphs › List view › Import)
export type ImportMode = 'replace' | 'fill';
export type FieldChange = { field: SpellField; from: string; to: string };
/** What importing `src` over `cur` does, row by row, as `importSpelling` would: the rows it changes (each
 *  field's old and new value; `to` empty = the import empties that field), the rows it adds, how many it leaves
 *  as they are, and the rows not in the file, which an import never removes. */
export type ImportPlan = {
  changed: { glyph: string; fields: FieldChange[] }[];
  added: { glyph: string; fields: FieldChange[] }[];
  same: number;
  notInFile: string[];
};
/** One row after the import: `replace` takes every field from the file (an empty cell empties it); `fill`
 *  only fills the fields that are empty now. */
export function importSpelling(cur: Spelling | undefined, s: Spelling, mode: ImportMode): Spelling {
  const out = { ...(cur ?? empty()) };
  for (const f of FIELDS) if (mode === 'replace') out[f] = s[f] || ''; else if (!out[f]) out[f] = s[f] || '';
  return out;
}
export function importPlan(cur: Typing, src: Typing, mode: ImportMode): ImportPlan {
  const plan: ImportPlan = { changed: [], added: [], same: 0, notInFile: Object.keys(cur).filter((g) => !(g in src)).sort() };
  for (const [g, s] of Object.entries(src)) {
    const before = cur[g], after = importSpelling(before, s, mode);
    const fields = FIELDS.filter((f) => (before?.[f] ?? '') !== after[f]).map((f) => ({ field: f, from: before?.[f] ?? '', to: after[f] }));
    if (!before) plan.added.push({ glyph: g, fields });
    else if (fields.length) plan.changed.push({ glyph: g, fields });
    else plan.same++;
  }
  return plan;
}
