import { describe, expect, it } from 'vitest';
import { allOver, changeText, closeUp, holes, spots, spotText, tiny, type Change, type Ink } from './drawingDiff';

/** A picture `n` pixels a side: ink in the boxes given (x, y, w, h), none in `not`. */
function ink(n: number, boxes: number[][], not: number[][] = [], v = 255): Ink {
  const a = new Uint8Array(n * n), put = ([x, y, w, h]: number[], to: number) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) a[j * n + i] = to; };
  boxes.forEach((b) => put(b, v)); not.forEach((b) => put(b, 0));
  return { w: n, h: n, a };
}
const change = (c: Partial<Change>): Change => ({ area: [0, 0, 350, 350], kind: 'redrawn', dx: 0, dy: 0, sx: 1, sy: 1, spots: [], ink: 0, points: [20, 20], frames: [[0, 0, 350, 350], [0, 0, 350, 350]], ...c });
const spot = (o: object) => ({ x: 10, y: 10, w: 3, h: 2, added: 6, taken: 0, at: [11, 11] as [number, number], ...o });

describe('spots: where two pictures differ', () => {
  it('finds none when they are the same, or as near as an edge drawn a hair apart', () => {
    expect(spots(ink(100, [[20, 20, 60, 60]]), ink(100, [[20, 20, 60, 60]]))).toEqual([]);
    expect(spots(ink(100, [[20, 20, 60, 60]]), ink(100, [[20, 20, 60, 60]], [], 220))).toEqual([]);
  });
  it('a teeny hole filled, and one opened, each its own spot with where it is', () => {
    const was = ink(100, [[20, 20, 60, 60]], [[30, 30, 2, 2]]), now = ink(100, [[20, 20, 60, 60]], [[60, 60, 3, 3]]);
    expect(spots(was, now)).toEqual([
      { x: 60, y: 60, w: 3, h: 3, added: 0, taken: 9, at: [60, 60], hole: 'opened' },
      { x: 30, y: 30, w: 2, h: 2, added: 4, taken: 0, at: [30, 30], hole: 'filled' }]);
  });
  it('a gap that is only smaller is no hole filled; ink outside is added', () => {
    const [a, b] = spots(ink(100, [[20, 20, 60, 60]], [[40, 40, 20, 20]]), ink(100, [[20, 20, 60, 60], [90, 5, 2, 2]], [[45, 40, 15, 20]]));
    expect([a.hole, a.added, b.hole, b.added]).toEqual([undefined, 100, undefined, 4]);
  });
  it('holes: only gaps nothing outside reaches', () => {
    expect(holes(ink(50, [[10, 10, 30, 30]], [[15, 15, 4, 4], [30, 20, 10, 4]])).n).toBe(1);
  });
});

describe('what changed, in words', () => {
  it('moved, resized, or only the file', () => {
    expect(changeText(change({ kind: 'moved', dx: 1, dy: -2.04, spots: [spot({})] }))).toBe('Moved 1 unit right and 2 units up, the same shape.');
    expect(changeText(change({ kind: 'moved', dx: -0.1 }))).toBe('Moved 0.1 units left, the same shape.');
    expect(changeText(change({ kind: 'resized', sx: 1.03, sy: 0.99 }))).toBe('The same shape, 3% wider and 1% shorter.');
    expect(changeText(change({ kind: 'resized', sx: 1.886, sy: 1.886, nearly: true, frames: [[0, 0, 350, 350], [0, 0, 660, 660]] }))).toBe('Nearly the same shape, 1.9 times the size in the font. Its box went from 350 × 350 to 660 × 660.');
    expect(changeText(change({ kind: 'resized', sx: 0.95, sy: 0.95 }))).toBe('The same shape, 5% smaller in the font.');
    expect(changeText(change({ kind: 'same' }))).toBe('Looks the same: no difference big enough to see, only in the file.');
    expect(changeText(change({ kind: 'same', points: [20, 21] }))).toContain('(1 more point in its outline)');
    expect(changeText(change({ kind: 'same', frames: [[0, 0, 350, 350], [0, 0, 700, 700]] }))).toContain('Its box went from 350 × 350 to 700 × 700.');
  });
  it('a spot by itself, several, and all over', () => {
    expect(spotText(spot({ hole: 'filled' }), [0, 0, 350, 350])).toBe('Hole filled, top left, 3 × 2 units');
    expect(changeText(change({ spots: [spot({ x: 170, y: 170, taken: 6, added: 0 })] }))).toBe('Ink taken away, middle, 3 × 2 units.');
    expect(changeText(change({ ink: 0.034, spots: [spot({ hole: 'filled' }), spot({ hole: 'filled' }), spot({ added: 5, taken: 5 })] }))).toBe('Changed in 3 spots (2 holes filled), 3.4% more ink.');
    const all = change({ ink: 0.08, spots: [spot({ w: 300, h: 300 })] });
    expect(allOver(all)).toBe(true);
    expect(changeText(all)).toBe('Changed all over, 8% more ink.');
  });
  it("tiny: one you'd miss at the size Review draws it", () => {
    expect(tiny(change({ kind: 'moved', dx: 1 }))).toBe(true);
    expect(tiny(change({ kind: 'moved', dx: 10 }))).toBe(false);
    expect(tiny(change({ spots: [spot({})] }))).toBe(true);
    expect(tiny(change({ spots: [spot({ w: 60, h: 40 })] }))).toBe(false);
  });
  it('closeUp: round a point that differs', () => {
    expect(closeUp(change({ kind: 'moved', dx: 1, spots: [spot({ at: [100, 50] })] }))).toEqual([93, 43, 14, 14]);
  });
});
