// The Text tool: characters typed in the base font (TW-Kai), set as one line of outlines.
// The server sends each character's outline in the font's own units (GET /api/base-font/outline,
// jzpbuild/base_outline.py); this sets them side by side at a size, as SVG the scene imports.
import type { BaseOutline, WordPayload } from '$lib/api';
import { parseSvg } from '$lib/svg';

/** The size a new text starts at: the glyph box's height, so one character fills the box. */
export function defaultTextSize(box: [number, number]): number {
  return Math.round(box[1]);
}

/** The typed characters as one SVG, `size` units to the em, the first character's origin at 0, 0
 *  (baseline at y 0, y down). Null when there's nothing to draw. Each character keeps its own
 *  advance, so a line of them is spaced as the font spaces it. */
export function textSvg(o: Pick<BaseOutline, 'upm' | 'chars'>, size: number): string | null {
  const k = size / (o.upm || 1000);
  if (!(k > 0)) return null;
  let x = 0;
  const parts: string[] = [];
  for (const c of o.chars) {
    if (c.d) parts.push(`<path transform="translate(${r3(x)} 0) scale(${r6(k)})" d="${c.d}"/>`);
    x += c.advance * k;
  }
  if (!parts.length) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg"><g fill="black">${parts.join('')}</g></svg>`;
}
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Say which characters the base font hasn't got ("TW-Kai has no 这 or 么"). */
export function missingNote(missing: string[], font = 'TW-Kai'): string | null {
  if (!missing.length) return null;
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} or ${missing[missing.length - 1]}`;
  return `${font} has no ${list}. A simplified character may be there in its traditional form.`;
}

/** Words typed in the JianZiPu font, as the live preview lays them out (POST /api/words with the unsaved
 *  spellings and drawings, as the Tester does): each glyph's drawing at its place, the words side by side by
 *  their advance, in the font's units (1000 to the em), y down, the baseline at 0. `svgOf`: a glyph's
 *  drawing (the editor's unsaved outline first). Null when nothing in them has a drawing; `missing`: the
 *  glyphs that have none (a character the font doesn't turn into a glyph, or a glyph not drawn yet). */
export function jzpSvg(words: WordPayload['words'], svgOf: (g: string) => string | undefined, control: string[] = []): { svg: string | null; missing: string[] } {
  const parts: string[] = [], missing: string[] = [];
  let pen = 0;
  for (const w of words) {
    const els = w.pieces.flatMap((p) => p.elements).filter((e) => e.glyph && !control.includes(e.glyph));
    // what the font typed but couldn't place in a word (a letter or a character it doesn't spell as a glyph)
    const placed = new Set(w.pieces.flatMap((p) => p.elements.map((e) => e.glyph)));
    for (const g of w.glyphs) if (!placed.has(g) && !control.includes(g) && !missing.includes(g)) missing.push(g);
    for (const e of els) {
      const g = parseSvg(svgOf(e.glyph));
      if (!g) { if (!missing.includes(e.glyph)) missing.push(e.glyph); continue; }
      const [vx, vy, vw, vh] = g.viewBox.split(/[\s,]+/).map(Number);
      const k = Math.min(e.size[0] / vw, e.size[1] / vh);
      const dx = pen + e.x + (e.size[0] - vw * k) / 2 - vx * k, dy = -(e.y + e.size[1]) + (e.size[1] - vh * k) / 2 - vy * k;
      parts.push(`<g transform="translate(${r3(dx)} ${r3(dy)}) scale(${r6(k)})">${g.inner}</g>`);
    }
    const right = els.length ? Math.max(...els.map((e) => e.x + e.size[0])) : 0;
    pen += Math.max(w.advance || 0, right) + 200;     // a little room between words
  }
  return { svg: parts.length ? `<svg xmlns="http://www.w3.org/2000/svg"><g fill="black">${parts.join('')}</g></svg>` : null, missing };
}

/** A typed text's SVG (in font units, 1000 to the em) at `size` units to the em. */
export const scaledSvg = (svg: string, size: number) =>
  svg.replace(/<g fill="black">/, `<g fill="black" transform="scale(${r6(size / 1000)})">`);

/** Say which glyphs the JianZiPu font has no drawing for. */
export function jzpMissingNote(missing: string[]): string | null {
  if (!missing.length) return null;
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}`;
  return `Nothing to draw for ${list}, so ${missing.length === 1 ? "it's" : "they're"} left out: the font doesn't spell ${missing.length === 1 ? 'it' : 'them'} as a glyph with a drawing. Check the spelling, or draw the glyph first.`;
}
