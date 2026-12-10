// The box a {{u}} word sits in, in running text (a definition, a description, the foot of the page): its em,
// 1000 × 1000 font units, grown to its ink where the ink goes past it (a full character's 減字 a little, a chord
// like C3|4 more). The font's ascent and descent are 1100 and 500, so a jzp at line-height 1 is 1em tall from
// 0.8em above its baseline to 0.2em below: what's outside that is padding. The ink is the browser's own,
// measured on a canvas (it shapes as the page does). The font page does the same (site/index.html fitJzp).

/** Above and below the baseline, the em box a jzp at line-height 1 draws (font units). */
export const EM_TOP = 800, EM_BOTTOM = 200;

/** A word's ink, as a canvas measures it at 1000px (TextMetrics: the left and descent count outwards). */
export type Ink = { width: number; actualBoundingBoxLeft: number; actualBoundingBoxRight: number; actualBoundingBoxAscent: number; actualBoundingBoxDescent: number };

/** The padding that grows its box to its ink: top, right, bottom, left, in its em. */
export function boxPadding(m: Ink): [number, number, number, number] {
  const em = (n: number) => Math.max(0, Math.round(n)) / 1000;
  return [em(m.actualBoundingBoxAscent - EM_TOP), em(m.actualBoundingBoxRight - m.width), em(m.actualBoundingBoxDescent - EM_BOTTOM), em(m.actualBoundingBoxLeft)];
}

const inks = new Map<string, Ink>();
let ctx: CanvasRenderingContext2D | null = null;

/** Give each jzp under `root` (but a drawing's: it grows by itself) its box, once its font has loaded. */
export async function fitJzp(root: ParentNode, sel = 'jzp:not(.drawn)') {
  if (typeof document === 'undefined') return;
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return;
  for (const el of root.querySelectorAll<HTMLElement>(sel)) {
    const text = el.textContent ?? '', family = getComputedStyle(el).fontFamily;
    if (!text.trim()) continue;
    const font = `1000px ${family}`, key = font + '\n' + text;
    if (!inks.has(key)) {
      await document.fonts?.load(font, text).catch(() => null);
      ctx.font = font;
      inks.set(key, ctx.measureText(text));
    }
    const pad = boxPadding(inks.get(key)!).map((n) => (n ? `${n}em` : '0')).join(' ');
    if (el.style.padding !== pad) el.style.padding = pad;
  }
}
