// An example word drawn as one SVG, for the font page's drafts (lib/glossaryDrafts.ts: a glossary row whose glyph
// isn't in the font yet) and the glossary's drawn words: laid out by the Builder, each glyph's drawing in its part's box.
import type { WordPiece } from './api';
import type { SvgMap } from './bundle';
import { parseSvg } from './svg';
import { drawingOf } from './twins';

/** An example word as one standalone SVG, as Glyphs › Glossary draws it (GlossaryExample.svelte): each
 *  glyph at its place in the word, the glyphs in `mark` in the font page's red, the rest in ink; the
 *  control glyphs (a vertical word's colon) left out. Its frame is the parts' boxes, padded: a drawing
 *  can reach past its box, so in a browser fitToInk() then frames the ink itself. Its size is in font
 *  units (1000 to the em), as the page's examples are set. Null when nothing in it has a drawing. */
export function exampleSvg(pieces: WordPiece[], svgs: SvgMap, mark: string[], control: string[] = []): string | null {
  const els = pieces.flatMap((p) => p.elements).filter((e) => e.glyph && !control.includes(e.glyph) && parseSvg(drawingOf(e.glyph, svgs)));
  if (!els.length) return null;
  const x0 = Math.min(...els.map((e) => e.x)), x1 = Math.max(...els.map((e) => e.x + e.size[0]));
  const y0 = Math.min(...els.map((e) => e.y)), y1 = Math.max(...els.map((e) => e.y + e.size[1]));
  const pad = 0.1 * Math.max(x1 - x0, y1 - y0);
  const box = [x0 - pad, -(y1 + pad), x1 - x0 + 2 * pad, y1 - y0 + 2 * pad].map(r2);
  // each glyph's drawing scaled into its part's box as <svg viewBox> would (centred, aspect kept), but as a
  // group, so the ink can be measured and nothing is clipped at the box
  const parts = els.map((e) => {
    const g = parseSvg(drawingOf(e.glyph, svgs))!;
    const [vx, vy, vw, vh] = g.viewBox.split(/[\s,]+/).map(Number);
    const k = Math.min(e.size[0] / vw, e.size[1] / vh);
    const dx = e.x + (e.size[0] - vw * k) / 2 - vx * k, dy = -(e.y + e.size[1]) + (e.size[1] - vh * k) / 2 - vy * k;
    const color = mark.includes(e.glyph) ? '#a3352b' : '#2b2724';   // site/index.html's --accent and --ink
    return `<g transform="translate(${r2(dx)} ${r2(dy)}) scale(${r2(k * 1e4) / 1e4})" color="${color}" fill="${color}">${g.inner}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" width="${box[2]}" height="${box[3]}"><g class="ink">${parts.join('')}</g></svg>\n`;
}
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Words in a row as one SVG (Review's example beside a note: `cao shangcaoxia`), each word's parts where the live
 *  preview put them, the words a third of an em apart. Null when nothing in them has a drawing. */
export function exampleLine(words: { pieces: WordPiece[] }[], svgs: SvgMap, gap = 330): string | null {
  const out: WordPiece[] = [];
  let at = 0;
  for (const w of words) {
    const els = w.pieces.flatMap((p) => p.elements).filter((e) => e.glyph && parseSvg(drawingOf(e.glyph, svgs)));
    if (!els.length) continue;
    const x0 = Math.min(...els.map((e) => e.x)), x1 = Math.max(...els.map((e) => e.x + e.size[0]));
    out.push(...w.pieces.map((p) => ({ ...p, elements: p.elements.map((e) => ({ ...e, x: e.x - x0 + at })) })));
    at += x1 - x0 + gap;
  }
  return out.length ? exampleSvg(out, svgs, []) : null;
}

/** One glyph's drawing as a picture of its own: its file, the frame grown to hold strokes that reach past it. */
export function glyphSvg(svg: string): string {
  const g = parseSvg(svg);
  if (!g) return svg;
  const box = g.viewBox.split(/[\s,]+/).map(Number), grown = frameWithInk(box, g.inner);
  if (grown.every((n, i) => n === box[i])) return svg;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${grown.join(' ')}" width="${grown[2]}" height="${grown[3]}">${g.inner}</svg>\n`;
}

/** A glyph's frame (its viewBox: x, y, width, height), grown to hold its ink: a stroke can reach past the frame it's drawn
 *  in, and a picture of the frame alone would cut it off. `inner`: its shapes. As it is where nothing can measure it. */
export function frameWithInk([x, y, w, h]: number[], inner: string, doc: Document | undefined = typeof document === 'undefined' ? undefined : document): number[] {
  if (!doc) return [x, y, w, h];
  const host = doc.createElement('div');
  host.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden';
  host.innerHTML = `<svg viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}"><g>${inner}</g></svg>`;
  doc.body.append(host);
  try {
    const b = (host.querySelector('g') as SVGGraphicsElement | null)?.getBBox?.();
    if (!b || !b.width || !b.height) return [x, y, w, h];
    const pad = 0.01 * Math.max(w, h), x0 = Math.min(x, b.x - pad), y0 = Math.min(y, b.y - pad);
    return [x0, y0, Math.max(x + w, b.x + b.width + pad) - x0, Math.max(y + h, b.y + b.height + pad) - y0].map(r2);
  } finally {
    host.remove();
  }
}

/** How far a drawing reaches past its box on each side, as parts of the box's width or height (0: it stays inside, or
 *  only just touches the edge). Measured once a drawing. */
export type Past = { l: number; t: number; r: number; b: number };
const pasts = new Map<string, Past>();
export function pastBox(svg: string | null | undefined): Past {
  const none = { l: 0, t: 0, r: 0, b: 0 }, g = parseSvg(svg ?? undefined);
  if (!g) return none;
  const hit = pasts.get(svg!);
  if (hit) return hit;
  const [x, y, w, h] = g.viewBox.split(/[\s,]+/).map(Number), [x0, y0, w0, h0] = frameWithInk([x, y, w, h], g.inner);
  const part = (n: number, of: number) => { const p = n / of; return p > 0.02 && Number.isFinite(p) ? p : 0; };
  const out = { l: part(x - x0, w), t: part(y - y0, h), r: part(x0 + w0 - x - w, w), b: part(y0 + h0 - y - h, h) };
  pasts.set(svg!, out);
  return out;
}
/** A drawing's box size (its longer side), in its own units, which are the font's: a drawing isn't scaled to its area,
 *  so one in a 350 box is about half the size of one in a 660 box. 0: no drawing. */
export function boxSize(svg: string | null | undefined): number {
  const g = parseSvg(svg ?? undefined), [, , w, h] = g ? g.viewBox.split(/[\s,]+/).map(Number) : [0, 0, 0, 0];
  return Math.max(w, h) || 0;
}
/** The room drawings need round one box as big as the biggest of theirs, each at its own size with its bottom left
 *  corner on the box's (where the font puts it), so shown side by side they line up. */
export const pastAll = (svgs: (string | null | undefined)[]): Past => svgs.filter((s) => boxSize(s)).map((s) => {
  const p = pastBox(s), m = boxSize(s) / Math.max(...svgs.map(boxSize));
  return { l: p.l * m, b: p.b * m, t: Math.max(0, m * (1 + p.t) - 1), r: Math.max(0, m * (1 + p.r) - 1) };
})
  .reduce((a, p) => ({ l: Math.max(a.l, p.l), t: Math.max(a.t, p.t), r: Math.max(a.r, p.r), b: Math.max(a.b, p.b) }), { l: 0, t: 0, r: 0, b: 0 });

/** The example's frame moved onto its ink (measured in the page), a little padding round it, so no
 *  stroke that reaches past its part's box is cut off. In a browser only; elsewhere it comes back as is. */
export function fitToInk(svg: string, doc: Document | undefined = typeof document === 'undefined' ? undefined : document): string {
  if (!doc) return svg;
  const host = doc.createElement('div');
  host.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden';
  host.innerHTML = svg;
  doc.body.append(host);
  try {
    const root = host.querySelector('svg'), ink = host.querySelector('g.ink') as SVGGraphicsElement | null;
    const b = ink?.getBBox?.();
    if (!root || !b || !b.width || !b.height) return svg;
    const pad = Math.max(10, 0.03 * Math.max(b.width, b.height));
    const box = [b.x - pad, b.y - pad, b.width + 2 * pad, b.height + 2 * pad].map(r2);
    root.setAttribute('viewBox', box.join(' '));
    root.setAttribute('width', String(box[2]));
    root.setAttribute('height', String(box[3]));
    return root.outerHTML + '\n';
  } catch {
    return svg;
  } finally {
    host.remove();
  }
}
