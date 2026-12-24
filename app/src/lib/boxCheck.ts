// Is a drawing's box the size of its glyph's area? The font build takes a drawing as it is, units as units
// (jzpbuild/glyphs.py), while the Builder's previews scale it into the area's box: with a box of another size
// it looks right in the Builder and comes out too small or too big in the font.
import type { Design } from './api';
import { parseSvg } from './svg';

export type BoxSize = [number, number];
/** `k`: how big the drawing comes out in the font, against what the Builder's previews show (1 = the same). */
export type BoxOff = { area: string; label: string; want: BoxSize; box: BoxSize; k: number };

/** The size of a drawing's box, from its file. */
export function boxOf(svg: string | null | undefined): BoxSize | null {
  const g = parseSvg(svg ?? undefined);
  if (!g) return null;
  const [, , w, h] = g.viewBox.trim().split(/[\s,]+/).map(Number);
  return w > 0 && h > 0 ? [w, h] : null;
}

/** Off by more than a hair: a 350 × 351 box in a 350 × 350 area makes no difference anyone would see. */
const differs = (a: BoxSize, b: BoxSize) => a.some((v, i) => Math.abs(v - b[i]) > b[i] / 100);

/** What's wrong with the drawing's box for the glyph's area, or null: right for one of its areas, in none, or no drawing. */
export function boxOff(areas: Design['areas'], glyph: string, box: BoxSize | null): BoxOff | null {
  if (!box) return null;
  const mine = Object.entries(areas).filter(([, a]) => a.glyphs.includes(glyph));
  if (!mine.length || mine.some(([, a]) => !differs(box, a.size))) return null;
  const [area, a] = mine[0], want: BoxSize = [a.size[0], a.size[1]];
  return { area, label: a.label || area, want, box, k: Math.max(box[0] / want[0], box[1] / want[1]) };
}

const n1 = (v: number) => Math.round(v * 10) / 10;
export const sizeText = (b: BoxSize) => `${n1(b[0])} × ${n1(b[1])}`;
export const boxOffText = (o: BoxOff) => `Its box is ${sizeText(o.box)}, but its area ${o.label} is ${sizeText(o.want)}. The font doesn't scale drawings, so it comes out `
  + (Math.abs(o.k - 1) > 0.01 ? `at ${Math.round(o.k * 100)}% of the size the Builder's previews show.` : "away from where the Builder's previews show it.");
