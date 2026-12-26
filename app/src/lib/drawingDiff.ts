// What changed between two versions of a glyph's drawing, in words and as spots to zoom in on (Review's Show changes).
// Both are drawn as pictures of the same area, finer than the screen shows them, and compared pixel by pixel; a move or
// a change of size is measured on the outlines themselves, so one of a tenth of a unit is still named.
import { frameWithInk } from './exampleSvg';
import { parseSvg } from './svg';

/** x, y, width, height, in the drawing's units. */
export type Box = [number, number, number, number];
/** A picture of the ink: 0 (none) to 255 a pixel. */
export type Ink = { w: number; h: number; a: Uint8Array };
/** `at`: a point where the two do differ (the middle of a thin edge's box may not). */
export type Spot = { x: number; y: number; w: number; h: number; added: number; taken: number; at: [number, number]; hole?: 'filled' | 'opened' };

const SEEN = 64, PAPER = 192, CELL = 8;

/** The gaps in the ink that nothing outside reaches (the inside of 口, a stray hole), a number a pixel (0: not in one),
 *  and how many there are. */
export function holes({ w, h, a }: Ink): { of: Int32Array; n: number } {
  const of = new Int32Array(w * h), todo: number[] = [];
  const fill = (from: number, id: number) => {
    of[from] = id; todo.push(from);
    while (todo.length) {
      const p = todo.pop()!, x = p % w;
      for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < of.length && !of[q] && a[q] < PAPER) { of[q] = id; todo.push(q); }
    }
  };
  for (let x = 0; x < w; x++) for (const p of [x, (h - 1) * w + x]) if (!of[p] && a[p] < PAPER) fill(p, -1);
  for (let y = 0; y < h; y++) for (const p of [y * w, y * w + w - 1]) if (!of[p] && a[p] < PAPER) fill(p, -1);
  let n = 0;
  for (let p = 0; p < of.length; p++) if (!of[p] && a[p] < PAPER) fill(p, ++n);
  for (let p = 0; p < of.length; p++) if (of[p] < 0) of[p] = 0;
  return { of, n };
}

/** The places two pictures differ, the biggest first; ones close together are one spot. */
export function spots(before: Ink, after: Ink): Spot[] {
  const { w, h } = before, cw = Math.ceil(w / CELL), ch = Math.ceil(h / CELL), on = new Uint8Array(cw * ch), diff = new Uint8Array(w * h);
  for (let p = 0; p < diff.length; p++) if (Math.abs(before.a[p] - after.a[p]) >= SEEN) { diff[p] = 1; on[Math.floor(Math.floor(p / w) / CELL) * cw + Math.floor((p % w) / CELL)] = 1; }
  const id = new Int32Array(cw * ch).fill(-1), found: (Spot & { x1: number; y1: number; most: number })[] = [];
  for (let c = 0; c < on.length; c++) {
    if (!on[c] || id[c] >= 0) continue;
    const todo = [c]; id[c] = found.length;
    while (todo.length) {
      const k = todo.pop()!, x = k % cw, y = Math.floor(k / cw);
      for (let j = Math.max(0, y - 1); j <= Math.min(ch - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(cw - 1, x + 1); i++) {
        const q = j * cw + i;
        if (on[q] && id[q] < 0) { id[q] = found.length; todo.push(q); }
      }
    }
    found.push({ x: w, y: h, x1: -1, y1: -1, w: 0, h: 0, added: 0, taken: 0, at: [0, 0], most: 0 });
  }
  if (!found.length) return [];
  const at = (p: number) => found[id[Math.floor(Math.floor(p / w) / CELL) * cw + Math.floor((p % w) / CELL)]];
  for (let p = 0; p < diff.length; p++) if (diff[p]) {
    const s = at(p), x = p % w, y = Math.floor(p / w), d = after.a[p] - before.a[p];
    s.x = Math.min(s.x, x); s.y = Math.min(s.y, y); s.x1 = Math.max(s.x1, x); s.y1 = Math.max(s.y1, y);
    if (Math.abs(d) > s.most) { s.most = Math.abs(d); s.at = [x, y]; }
    if (d > 0) s.added += d / 255; else s.taken -= d / 255;
  }
  // a hole of one version that is all ink in the other
  const gone = (from: Ink, to: Ink, hole: 'filled' | 'opened') => {
    const { of, n } = holes(from), open = new Uint8Array(n + 1), where = new Int32Array(n + 1).fill(-1);
    for (let p = 0; p < of.length; p++) if (of[p]) { if (to.a[p] < PAPER) open[of[p]] = 1; else if (diff[p]) where[of[p]] = p; }
    for (let k = 1; k <= n; k++) if (!open[k] && where[k] >= 0) at(where[k]).hole = hole;
  };
  gone(before, after, 'filled'); gone(after, before, 'opened');
  return found.map(({ x1, y1, most: _, ...s }) => ({ ...s, w: x1 - s.x + 1, h: y1 - s.y + 1 })).sort((a, b) => b.added + b.taken - a.added - a.taken);
}

export type Change = {
  /** The area compared: both frames, grown to both drawings' ink. */
  area: Box;
  /** same: nothing anyone could see; moved / resized: the whole drawing, its shape as it was; else redrawn in `spots`. */
  kind: 'same' | 'moved' | 'resized' | 'redrawn';
  dx: number; dy: number; sx: number; sy: number;
  /** moved / resized: its shape changed a little too. */
  nearly?: boolean;
  /** In the drawing's units, the biggest first. */
  spots: Spot[];
  /** Ink added less ink taken away, as a part of what was there. */
  ink: number;
  /** The points in each file's outlines, and each frame's size. */
  points: [number, number]; frames: [Box, Box];
};

const n1 = (n: number) => String(Math.abs(n) < 0.95 ? Math.max(0.1, Math.round(Math.abs(n) * 10) / 10) : Math.round(Math.abs(n) * 10) / 10);
/** A spot's size: whole units from 3 up (it's measured in pixels). */
const size = (n: number) => (n >= 3 ? String(Math.round(n)) : n1(n));
const units = (s: string) => `${s} unit${s === '1' ? '' : 's'}`;
const pc = (n: number) => `${n1(n * 100)}%`;

/** The box of all the ink, for saying where a spot is. */
function whereIn(s: Spot, [x, y, w, h]: Box): string {
  const third = (n: number) => Math.min(2, Math.max(0, Math.floor(n * 3)));
  const v = ['top', '', 'bottom'][third((s.y + s.h / 2 - y) / h)], u = ['left', '', 'right'][third((s.x + s.w / 2 - x) / w)];
  return [v, u].filter(Boolean).join(' ') || 'middle';
}
/** One spot, for its picture's caption. */
export function spotText(s: Spot, area: Box): string {
  const what = s.hole ? `Hole ${s.hole}` : s.taken < 0.15 * s.added ? 'Ink added' : s.added < 0.15 * s.taken ? 'Ink taken away' : 'Redrawn';
  return `${what}, ${whereIn(s, area)}, ${size(s.w)} × ${units(size(s.h))}`;
}
/** Too small to see at the size Review draws it. */
export function tiny(c: Change): boolean {
  const near = 0.015 * Math.max(c.frames[0][2], c.frames[0][3]);
  if (c.kind === 'moved') return Math.hypot(c.dx, c.dy) <= near;
  if (c.kind === 'resized') return Math.max(Math.abs(c.sx - 1), Math.abs(c.sy - 1)) <= 0.015;
  return c.kind === 'redrawn' && c.spots.length <= 6 && c.spots.every((s) => Math.min(s.w, s.h) <= near && Math.max(s.w, s.h) <= 4 * near);
}
/** Most of the drawing is different: no use ringing it. */
export const allOver = (c: Change): boolean => c.spots.length > 12 || c.spots.some((s) => s.w * s.h > 0.35 * c.area[2] * c.area[3]);

/** A close-up of a change with no spots to ring (a move, a change of size, one all over): at an edge that differs. */
export function closeUp(c: Change): Box {
  const [x, y] = c.spots[0].at, big = Math.max(c.frames[0][2], c.frames[0][3]);
  const side = c.kind === 'moved' ? Math.min(0.5 * big, Math.max(0.04 * big, 6 * Math.hypot(c.dx, c.dy))) : 0.15 * big;
  return [x - side / 2, y - side / 2, side, side];
}

/** What changed, in a line. */
export function changeText(c: Change): string {
  const [a, b] = c.points, [f, g] = c.frames;
  const frame = f[2] !== g[2] || f[3] !== g[3] ? ` Its box went from ${n1(f[2])} × ${n1(f[3])} to ${n1(g[2])} × ${n1(g[3])}.` : '';
  if (c.kind === 'same') return `Looks the same: no difference big enough to see, only in the file${a === b ? '' : ` (${b > a ? b - a : a - b} ${b > a ? 'more' : 'fewer'} point${Math.abs(b - a) === 1 ? '' : 's'} in its outline)`}.${frame}`;
  if (c.kind === 'moved') return `Moved ${[c.dx && `${units(n1(c.dx))} ${c.dx > 0 ? 'right' : 'left'}`, c.dy && `${units(n1(c.dy))} ${c.dy > 0 ? 'down' : 'up'}`].filter(Boolean).join(' and ')}, ${c.nearly ? 'nearly ' : ''}the same shape.${frame}`;
  const both = Math.abs(c.sx - c.sy) < 0.01 * c.sx, s = (c.sx + c.sy) / 2;
  if (c.kind === 'resized' && both) return `${c.nearly ? 'Nearly the' : 'The'} same shape, ${s >= 1.5 || s <= 0.67 ? `${n1(s)} times the size` : `${pc(s - 1)} ${s > 1 ? 'bigger' : 'smaller'}`} in the font.${frame}`;
  if (c.kind === 'resized') return `${c.nearly ? 'Nearly the' : 'The'} same shape, ${[c.sx !== 1 && `${pc(c.sx - 1)} ${c.sx > 1 ? 'wider' : 'narrower'}`, c.sy !== 1 && `${pc(c.sy - 1)} ${c.sy > 1 ? 'taller' : 'shorter'}`].filter(Boolean).join(' and ')}.${frame}`;
  const ink = Math.abs(c.ink) >= 0.01 ? `, ${pc(c.ink)} ${c.ink > 0 ? 'more' : 'less'} ink` : '';
  if (allOver(c)) return `Changed all over${ink}.${frame}`;
  if (c.spots.length === 1) return `${spotText(c.spots[0], c.area)}.${frame}`;
  const n = (h: 'filled' | 'opened') => c.spots.filter((s) => s.hole === h).length, count = (k: number, h: string) => (k ? `${k} hole${k === 1 ? '' : 's'} ${h}` : '');
  const holesText = [count(n('filled'), 'filled'), count(n('opened'), 'opened')].filter(Boolean).join(' and ');
  return `Changed in ${c.spots.length} spots${holesText ? ` (${holesText})` : ''}${ink}.${frame}`;
}

// ---------------------------------------------------------------- in a browser

export const canCompare = () => typeof OffscreenCanvas !== 'undefined' && typeof Image !== 'undefined';

const boxOf = (viewBox: string) => viewBox.split(/[\s,]+/).map(Number) as Box;
/** A drawing's shapes beside one in the frame `to`, where the font puts them: at their own size (the font doesn't scale a
 *  drawing), the frames' bottom left corners together (builder/jzpbuild/glyphs.py measures up from the bottom). */
function shapes(svg: string, to: Box): string | null {
  const g = parseSvg(svg);
  if (!g) return null;
  const f = boxOf(g.viewBox);
  return f.every((n, i) => n === to[i]) ? g.inner : `<g transform="translate(${to[0] - f[0]} ${to[1] + to[3] - f[1] - f[3]})">${g.inner}</g>`;
}
async function picture(inner: string, [x, y, w, h]: Box, k: number): Promise<Ink> {
  const pw = Math.max(1, Math.round(w * k)), ph = Math.max(1, Math.round(h * k)), img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${pw}" height="${ph}" preserveAspectRatio="none">${inner}</svg>`)}`;
  await img.decode();
  const ctx = new OffscreenCanvas(pw, ph).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, pw, ph);
  const px = ctx.getImageData(0, 0, pw, ph).data, a = new Uint8Array(pw * ph);
  for (let p = 0; p < a.length; p++) a[p] = px[p * 4 + 3];
  return { w: pw, h: ph, a };
}
/** The ink's own box, exactly (frameWithInk adds a margin). */
function inkBox(inner: string): Box | null {
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden';
  host.innerHTML = `<svg viewBox="0 0 1 1" width="1" height="1"><g>${inner}</g></svg>`;
  document.body.append(host);
  try { const b = (host.querySelector('g') as SVGGraphicsElement).getBBox(); return b.width && b.height ? [b.x, b.y, b.width, b.height] : null; } finally { host.remove(); }
}
const pointsIn = (s: string) => [...s.matchAll(/\sd="([^"]*)"/g)].reduce((n, m) => n + (m[1].match(/[a-y]/gi)?.length ?? 0), 0);

const done = new Map<string, Promise<Change | null>>();
/** What changed from `before` to `after` (null: there's nothing to compare, or no browser to do it in). */
export function drawingChange(before: string, after: string): Promise<Change | null> {
  const key = `${before}\n\n${after}`;
  if (!done.has(key)) {
    if (done.size > 400) done.clear();
    done.set(key, compare(before, after).catch(() => null));
  }
  return done.get(key)!;
}
async function compare(before: string, after: string): Promise<Change | null> {
  const pb = parseSvg(before), pa = parseSvg(after);
  if (!canCompare() || !pb || !pa) return null;
  const frame = boxOf(pb.viewBox), b = shapes(before, frame)!, a = shapes(after, frame)!, ib = inkBox(b), ia = inkBox(a);
  const fa = boxOf(pa.viewBox), w = Math.max(frame[2], fa[2]), h = Math.max(frame[3], fa[3]);
  const area = frameWithInk(frameWithInk([frame[0], frame[1] + frame[3] - h, w, h], b), a) as Box, k = 1000 / Math.max(area[2], area[3]);
  const [was, now] = await Promise.all([picture(b, area, k), picture(a, area, k)]);
  const sum = (i: Ink) => i.a.reduce((n, v) => n + v, 0) / 255;
  const found = spots(was, now), c: Change = { area, kind: 'redrawn', dx: 0, dy: 0, sx: 1, sy: 1, points: [pointsIn(before), pointsIn(after)], frames: [frame, fa],
    ink: (sum(now) - sum(was)) / Math.max(1, sum(was)), spots: found.map((s) => ({ ...s, x: area[0] + s.x / k, y: area[1] + s.y / k, w: s.w / k, h: s.h / k, at: [area[0] + s.at[0] / k, area[1] + s.at[1] / k] as [number, number] })) };
  if (ib && ia) {
    // moved or resized as a whole: the old drawing put where the new one is looks just like it
    const near = 0.0003 * Math.max(frame[2], frame[3]), r = (n: number) => (Math.abs(n) < near ? 0 : n);
    const dx = r(ia[0] - ib[0]), dy = r(ia[1] - ib[1]), sameSize = !r(ia[2] - ib[2]) && !r(ia[3] - ib[3]);
    if (!sameSize || dx || dy) {
      const sx = r(ia[2] - ib[2]) ? ia[2] / ib[2] : 1, sy = r(ia[3] - ib[3]) ? ia[3] / ib[3] : 1;
      const put = `<g transform="translate(${ia[0]} ${ia[1]}) scale(${sx} ${sy}) translate(${-ib[0]} ${-ib[1]})">${b}</g>`;
      const left = spots(await picture(put, area, k), now), much = (l: Spot[]) => l.reduce((n, s) => n + s.added + s.taken, 0);
      // what's left is little, and far less than was different: an edge drawn a hair apart, a point moved
      const nearly = left.length > 0 && !left.some((s) => s.hole) && much(left) < 0.02 * sum(now) && much(left) < much(found) / 4;
      if (!left.length || nearly) return { ...c, ...(sameSize ? { kind: 'moved', dx, dy } : { kind: 'resized', sx, sy }), ...(nearly && { nearly }) };
    }
  }
  return found.length ? c : { ...c, kind: 'same' };
}

/** Both drawings in one picture of `area`: the ink only the old one has, the ink only the new one has, and what they share. */
export async function paintDiff(canvas: HTMLCanvasElement, before: string, after: string, area: Box, px: number, colours: { before: string; after: string; both: string }): Promise<void> {
  const pb = parseSvg(before);
  if (!pb) return;
  const frame = boxOf(pb.viewBox), k = px / Math.max(area[2], area[3]);
  const [was, now] = await Promise.all([picture(shapes(before, frame)!, area, k), picture(shapes(after, frame) ?? '', area, k)]);
  const layer = (ink: (p: number) => number, colour: string) => {
    const off = new OffscreenCanvas(was.w, was.h), ctx = off.getContext('2d')!, d = ctx.createImageData(was.w, was.h);
    for (let p = 0; p < was.a.length; p++) d.data[p * 4 + 3] = ink(p);
    ctx.putImageData(d, 0, 0);
    ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = colour; ctx.fillRect(0, 0, was.w, was.h);
    return off;
  };
  canvas.width = was.w; canvas.height = was.h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(layer((p) => Math.min(was.a[p], now.a[p]), colours.both), 0, 0);
  ctx.drawImage(layer((p) => Math.max(0, was.a[p] - now.a[p]), colours.before), 0, 0);
  ctx.drawImage(layer((p) => Math.max(0, now.a[p] - was.a[p]), colours.after), 0, 0);
}
