// What a change says, cell by cell, for the email Save decisions + email… writes (lib/reviewDrafts.ts): a character
// entry's fields, and a glossary row as the font page shows it (the same cells as Review's before and after,
// GlossaryRowFull.svelte). Its words are drawn as pictures, since an email has no font to set them in.
import type { WordPiece } from './api';
import { exampleSvg, fitToInk } from './exampleSvg';
import { meaningHtml, notesOf, type GRow } from './glossary';
import { redGlyphs, rowCells, type RowCells } from './glossaryCells';
import { type GlossaryRowItem, type SpellingItem } from './merge';
import type { SideView } from './rowSides.svelte';
import * as T from './typing';

/** A piece of a cell: its text, its HTML (when it isn't just the text), or its picture: an SVG `px` tall, by `key`. */
export type Bit = { text: string; html?: string; pic?: { key: string; svg: string; px: number } };
/** A cell of a change: what the request says and, where that differs, what it said before. */
export type Cell = { label: string; now: Bit[]; was?: Bit[]; /** Between its bits: a line each, or one run. */ lines?: boolean };
type Words = Record<string, { pieces: WordPiece[]; glyphs: string[] }>;
/** One side of a change: how its rows are read and drawn, and their words laid out (rowSides.svelte.ts). */
export type CellSide = { view: SideView; words: Words };

const SITE = 'https://jianzipufont.com';
const NONE: Bit[] = [{ text: 'none' }];
const text = (t: string): Bit[] => (t ? [{ text: t }] : NONE);
const unesc = (x: string) => x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const strip = (h: string) => unesc(h.replace(/<br ?\/?>/g, '\n').replace(/<[^>]*>/g, ''));

/** A character entry: each field the request changes. */
export const spellingCells = (it: SpellingItem): Cell[] => it.fields.map((f) => ({ label: T.LABEL[f.field] ?? f.field,
  now: text(f.theirs), ...(it.status === 'changed' && (f.base || f.theirs) ? { was: text(f.base) } : {}) }));

/** A word drawn as this side has it, `em` pixels to the em; its text when it couldn't be laid out. */
function drawn(s: CellSide, side: string, word: string, mark: string[], em: number, control: string[]): Bit {
  const got = s.words[word], svg = got ? exampleSvg(got.pieces, s.view.svgs, mark, control) : null;
  if (!svg) return { text: word };
  const fit = fitToInk(svg), h = Number(fit.match(/viewBox="[^"]*?([\d.]+)"/)?.[1] ?? 1000);
  return { text: word, pic: { key: `word:${side}:${em}:${word}:${mark.join(',')}`, svg: fit, px: Math.max(12, Math.round((h * em) / 1000)) } };
}
/** A definition as the page shows it, each {{u}} drawn; its links whole, and its footnote numbers left out (the notes
 *  are at the foot of the page). */
function definition(s: CellSide, side: string, meaning: string, control: string[]): Bit[] {
  const html = meaningHtml(meaning, notesOf(s.view.layout?.footer)).replace(/<sup class="fnref">.*?<\/sup>/g, '')
    .replace(/<a href="([/#])/g, (_, c) => `<a href="${SITE}${c === '#' ? '/#' : '/'}`)
    .replace(/<text>/g, '<span style="font-family:Menlo,Consolas,monospace">').replace(/<\/text>/g, '</span>');
  return html.split(/(<jzp>[^<]*<\/jzp>)/).filter(Boolean).map((part) => {
    const w = part.match(/^<jzp>([^<]*)<\/jzp>$/);
    return w ? drawn(s, side, unesc(w[1]).trim(), [], 36, control) : { text: strip(part), html: part };
  });
}

/** A glossary row whole, as the font page shows it, with what each changed cell said before. */
export function glossaryCells(it: Pick<GlossaryRowItem, 'section' | 'title' | 'status' | 'base' | 'theirs' | 'kind' | 'row'>, before: CellSide, after: CellSide, control: string[] = []): Cell[] {
  const read = (s: CellSide, r: GRow | undefined) => (r ? rowCells(s.view, r, s.view.layout?.sections[it.section] ?? {}) : null);
  const show: [string, (c: RowCells) => unknown, (c: RowCells, s: CellSide, side: string) => Bit[], boolean?][] = [
    ['中文', (c) => c.zh, (c) => text(c.zh.join(' · '))],
    ['ASCII', (c) => c.ascii, (c) => text(c.ascii.join(', '))],
    ['拼音', (c) => c.pinyin, (c) => text(c.pinyin)],
    ['Input', (c) => c.input, (c) => (c.input.length ? c.input.map((l) => ({ text: strip(l.html), html: l.html.replaceAll('class="red"', 'style="color:#a3352b"') })) : NONE), true],
    ['Output', (c) => c.output.map((o) => o.word), (c, s, side) => (c.output.length ? c.output.map((o) => drawn(s, side, o.word, redGlyphs(s.view.typing, s.words, o), 48, control)) : NONE)],
    ['Definition', (c) => c.meaning, (c, s, side) => (c.meaning.trim() ? definition(s, side, c.meaning, control) : NONE)]
  ];
  const was = read(before, it.base), now = read(after, it.theirs);
  const [c, s, side] = now ? [now, after, 'after'] as const : [was, before, 'before'] as const;     // a row taken out: as it was
  if (!c) return [];
  return [{ label: 'Section', now: text(it.title || it.section) }, ...show.map(([label, of, bits, lines]): Cell => ({ label, now: bits(c, s, side), ...(lines ? { lines } : {}),
    ...(now && was && JSON.stringify(of(now)) !== JSON.stringify(of(was)) ? { was: bits(was, before, 'before') } : {}) }))];
}
