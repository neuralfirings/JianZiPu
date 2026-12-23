// What a glossary row shows, cell by cell, from the spellings it's read with: the Glossary view (GlossaryTable.svelte)
// and Review's rows before and after (GlossaryRowFull.svelte), which read the same row with different spellings.
import { exampleHtml, exampleText, glyphsOfRow, isCustom, isWord, mainSpellings, marksGlyph, markWordIn, rowTemplate, type GRow } from './glossary';
import { JZP_WORD } from './glossaryDrafts';
import * as T from './typing';

/** The spellings a row is read with, and the glyphs the font sets vertically by itself (vertical.ts). */
export type Spelled = { typing: T.Typing; verticalOnly: Set<string> };
/** A section as far as its rows' cells need it: its default example, none in a section typed a row at a time. */
type Sec = { usage?: [string, string] | null };

export function asciiOf(t: T.Typing, g: string): string[] {
  const sp = T.get(t, g), p = T.partners(t);
  const own = T.allSpells(sp, ['latin', 'latin_alt', 'common']);    // a field may hold several spellings, space-separated
  const v = sp.vert_variant ? T.get(t, sp.vert_variant) : null;
  return own.length || !p[g] ? [...own, ...T.allSpells(v, ['latin', 'latin_alt', 'common'])] : T.spells(T.shown(t, g, 'latin').value);
}
export const zhOf = (t: T.Typing, g: string) => {
  const s = T.get(t, g);
  return [...new Set([...T.spells(s.simplified || T.shown(t, g, 'simplified').value), ...T.spells(s.traditional)])];
};
export const pyOf = (t: T.Typing, g: string) => T.get(t, g).pinyin || T.shown(t, g, 'pinyin').value;

/** The colon a vertical word starts with, unless the font sets it vertically by itself (shang, not :shang). */
export const colonFor = (c: Spelled, ...gs: string[]) => (gs.some((g) => c.verticalOnly.has(g)) ? '' : ':');
/** The row is typed on its own after a colon: a vertical section's row or a word, unless its own example isn't a
 *  vertical word (/ in Vibratos and Slides with the example s9/k3 is spelled /, not :/). As alone() in glossary.py. */
export const alone = (r: GRow, s: Sec) => (!s.usage || isWord(r)) && !(r.usage?.some((l) => l.trim()) && !r.usage.some((l) => /^[:：]/.test(l.trim())));

/** The ASCII cell: its spellings, ", " between them. */
export function ascii(c: Spelled, r: GRow, s: Sec): string {
  if (isWord(r)) return (alone(r, s) ? colonFor(c, ...r.glyphs) : '') + r.glyphs.map((g) => asciiOf(c.typing, g)[0] ?? '?').join('');
  if (!alone(r, s)) return asciiOf(c.typing, r.glyph).join(', ');
  // each spelling with its own glyph's colon: 散's 0 needs one, its vertical form's san doesn't
  const sp = T.get(c.typing, r.glyph), v = sp.vert_variant;
  const own = T.allSpells(sp, ['latin', 'latin_alt', 'common']);
  const theirs = v ? T.allSpells(T.get(c.typing, v), ['latin', 'latin_alt', 'common']) : [];
  if (!own.length && !theirs.length) return asciiOf(c.typing, r.glyph).map((a) => colonFor(c, r.glyph) + a).join(', ');
  return [...own.map((a) => colonFor(c, r.glyph) + a), ...theirs.map((a) => colonFor(c, v) + a)].join(', ');
}
/** The 中文 cell, as the font page writes it: 轮 · 輪. */
export function chinese(c: Spelled, r: GRow, s: Sec): string {
  if (isWord(r)) return (alone(r, s) ? colonFor(c, ...r.glyphs) : '') + r.glyphs.map((g) => zhOf(c.typing, g)[0] ?? '?').join('');
  const pre = alone(r, s) ? colonFor(c, r.glyph) : '';
  return zhOf(c.typing, r.glyph).map((z) => pre + z).join(' · ');
}
export const pinyin = (c: Spelled, r: GRow) => glyphsOfRow(r).map((g) => pyOf(c.typing, g)).filter(Boolean).join(' ');

/** A custom row's text with its <r>…</r> marks drawn red (everything else escaped). */
export const redHtml = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!).replace(/&lt;r&gt;/g, '<span class="red">').replace(/&lt;\/r&gt;/g, '</span>');
/** A custom row's Output line, word by word, with the text of each word marked <r>…</r> (a mark may
 *  cross a space: s9<r>xuyan 6</r>). */
export function outParts(line: string): { word: string; marked: string[] }[] {
  const out: { word: string; marked: string[] }[] = [];
  let on = false;
  for (const tok of line.split(/\s+/).filter(Boolean)) {
    let word = '', cur = '';
    const marked: string[] = [];
    for (const bit of tok.split(/(<\/?r>)/)) {
      if (bit === '<r>') { on = true; continue; }
      if (bit === '</r>') { on = false; if (cur) marked.push(cur); cur = ''; continue; }
      word += bit;
      if (on) cur += bit;
    }
    if (cur) marked.push(cur);
    if (word) out.push({ word, marked });
  }
  return out;
}

/** A row's cells as the font page shows them, to read only. `input`: how to type it, a line each, as HTML with
 *  <span class="red"> marks; `output`: the words drawn, each with the glyphs in red (a custom row's: the text they're
 *  typed with); `shared`: its example is the section's default one. */
export type RowCells = {
  custom: boolean; glyphs: string[]; zh: string[]; ascii: string[]; pinyin: string; shared: boolean;
  input: { html: string; zh: boolean }[]; output: { word: string; glyphs?: string[]; marked?: string[] }[]; meaning: string;
};
export function rowCells(c: Spelled, r: GRow, s: Sec): RowCells {
  const split = (x: string, by: string) => x.split(by).map((v) => v.trim()).filter(Boolean);
  const glyphs = glyphsOfRow(r), meaning = r.meaning ?? '';
  if (isCustom(r)) {
    const x = r.custom;
    return { custom: true, glyphs, zh: split(x.zh ?? '', ' · '), ascii: split(x.ascii ?? '', ','), pinyin: x.pinyin ?? '', shared: false, meaning,
      input: (x.input ?? []).map((l) => ({ html: redHtml(l), zh: /[\u3400-\u9fff]/.test(l) })), output: (x.output ?? []).flatMap(outParts) };
  }
  let tpl = rowTemplate(r, c.typing, s.usage, c.verticalOnly);
  const sp: [string, string] = isWord(r) ? ['', ''] : mainSpellings(c.typing, r.glyph);
  const word = tpl[0] ? exampleText(tpl[0], sp[0]) : tpl[1] ? exampleText(tpl[1], sp[1]) : '';
  if (isWord(r)) tpl = markWordIn(tpl, c.typing, r.glyphs);
  const red = marksGlyph(tpl);
  return {
    custom: false, glyphs, zh: split(chinese(c, r, s), ' · '), ascii: split(ascii(c, r, s), ','), pinyin: pinyin(c, r), shared: !!s.usage && !isWord(r) && !r.usage, meaning,
    input: ([1, 0] as const).filter((k) => tpl[k]).map((k) => ({ html: exampleHtml(tpl[k], sp[k], red).replaceAll('class="r"', 'class="red"'), zh: k === 1 })),
    output: word ? [{ word, glyphs: red ? glyphs.flatMap((g) => [g, T.get(c.typing, g).vert_variant].filter(Boolean)) : [] }] : []
  };
}
/** The glyphs to draw red in a row's output: the row's own, or what a custom row's marked text types (its other form too). */
export function redGlyphs(t: T.Typing, words: Record<string, { glyphs: string[] }>, o: RowCells['output'][number]): string[] {
  const p = T.partners(t);
  return o.glyphs ?? (o.marked ?? []).flatMap((m) => words[m]?.glyphs ?? []).flatMap((g) => [g, T.get(t, g).vert_variant, p[g]].filter(Boolean) as string[]);
}
/** The words to lay out to draw a row: its output, the text marked red in it, and the {{u}} in its definition. */
export const cellWords = (x: RowCells): string[] =>
  [...new Set([...x.output.flatMap((o) => [o.word, ...(o.marked ?? [])]), ...[...x.meaning.matchAll(JZP_WORD)].map((m) => m[1].trim())])].filter(Boolean);
