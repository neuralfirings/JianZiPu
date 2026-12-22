// The sides of a glossary change in Review (before, the request, your Builder now): the spellings, design and drawings
// each side's rows are read and drawn with, and their words laid out by the server, all of a side's in one request.
import { api, type Design, type WordPiece } from './api';
import type { SvgMap } from './bundle';
import type { GlossaryLayout, GRow } from './glossary';
import { cellWords, rowCells, type Spelled } from './glossaryCells';
import * as T from './typing';
import { verticalOnlyGlyphs } from './vertical';

export type SideView = Spelled & { design: Design; svgs: SvgMap; layout: GlossaryLayout | undefined };
export const sideView = (design: Design, typing: T.Typing, svgs: SvgMap, layout: GlossaryLayout | undefined): SideView =>
  ({ design, typing, svgs, layout, verticalOnly: verticalOnlyGlyphs(design) });

/** One side's words as they're laid out: each word's pieces, and the glyphs it types. */
export class SideWords {
  words = $state.raw<Record<string, { pieces: WordPiece[]; glyphs: string[] }>>({});
  private asked = '';
  /** Lay out what these rows draw (each with its section's id). `extra`: the drawings the server hasn't got. */
  async load(v: SideView, rows: { section: string; row: GRow }[], extra: SvgMap) {
    const want = [...new Set(rows.flatMap(({ section, row }) => cellWords(rowCells(v, row, v.layout?.sections[section] ?? {}))))];
    const typed = { rows: T.toRecords(v.typing), svgs: extra };
    const key = JSON.stringify([want, v.design, typed]);
    if (key === this.asked) return;
    this.asked = key;
    if (!want.length) { this.words = {}; return; }
    try {
      const r = await api.words(v.design, want, typed);
      if (this.asked !== key) return;                    // asked again since
      if (r.ok) this.words = Object.fromEntries(r.words.map((w) => [w.word, { pieces: w.pieces, glyphs: w.glyphs }]));
    } catch { /* the output stays as text */ }
  }
}
