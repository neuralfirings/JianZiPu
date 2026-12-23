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
/** A field of a character entry: what the request says and, where it had one, what it said before. */
export type Cell = { label: string; now: Bit[]; was?: Bit[] };
/** A glossary row's cells as the font page has them; `changed`: the ones that aren't as they were before. */
export type RowSide = { zh: string[]; pinyin: string; ascii: string[]; input: Bit[]; output: Bit[]; meaning: Bit[]; changed: (keyof typeof PARTS)[] };
/** A glossary row for its card, laid out as on the font page; `was` when the request changes one that was there. */
export type RowCard = { section: string; now: RowSide; was?: RowSide };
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

const PARTS = { zh: (c: RowCells) => [c.zh, c.pinyin], ascii: (c: RowCells) => c.ascii, example: (c: RowCells) => [c.input, c.output.map((o) => o.word)], meaning: (c: RowCells) => c.meaning };
/** A glossary row as the font page shows it, and as it was where the request changes it. */
export function glossaryCard(it: Pick<GlossaryRowItem, 'section' | 'title' | 'base' | 'theirs'>, before: CellSide, after: CellSide, control: string[] = []): RowCard | null {
  const read = (s: CellSide, r: GRow | undefined) => (r ? rowCells(s.view, r, s.view.layout?.sections[it.section] ?? {}) : null);
  const was = read(before, it.base), now = read(after, it.theirs);
  const changed = now && was ? (Object.keys(PARTS) as (keyof typeof PARTS)[]).filter((k) => JSON.stringify(PARTS[k](now)) !== JSON.stringify(PARTS[k](was))) : [];
  const side = (s: CellSide, name: string, c: RowCells): RowSide => ({ zh: c.zh, pinyin: c.pinyin, ascii: c.ascii, changed,
    input: c.input.map((l) => ({ text: strip(l.html), html: l.html.replaceAll('class="red"', 'style="color:#a3352b"') })),
    output: c.output.map((o) => drawn(s, name, o.word, redGlyphs(s.view.typing, s.words, o), 48, control)),
    meaning: c.meaning.trim() ? definition(s, name, c.meaning, control) : [] });
  const section = it.title || it.section;
  if (now) return { section, now: side(after, 'after', now), ...(was && changed.length ? { was: side(before, 'before', was) } : {}) };
  return was ? { section, now: side(before, 'before', was) } : null;       // a row taken out: as it was
}
