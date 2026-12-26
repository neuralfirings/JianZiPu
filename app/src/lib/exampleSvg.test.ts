import { afterEach, describe, expect, it } from 'vitest';
import { boxSize, exampleSvg, frameWithInk, pastAll, pastBox } from './exampleSvg';

const SVG = '<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="M0 0h9v9z"/></svg>';

describe('an example word drawn', () => {
  it('puts each glyph in its part, the marked in red, the colon and glyphs without a drawing left out', () => {
    const el = (glyph: string, x: number, y: number) => ({ name: glyph, area: 'a', glyph, x, y, size: [350, 350] as [number, number] });
    const svg = exampleSvg([{ glyphs: [], layout: 'v', pen: 0, elements: [el('yin3_md', 0, 700), el('md_shang', 0, 350), el('blank_colon', 0, 0), el('nodrawing', 0, 0)] }],
      { yin3_md: SVG, md_shang: SVG.replace('fill="black"', ''), blank_colon: SVG }, ['yin3_md'], ['blank_colon'])!;
    expect(svg.match(/<g transform=/g)?.length).toBe(2);                    // the colon and a glyph with no drawing left out
    expect(svg).toContain('color="#a3352b"');                               // the row's glyph in red
    expect(svg).toContain('translate(0 -1050) scale(1)');                    // its drawing on its part's bottom left corner, unit for unit, as a group (the ink can be measured)
    expect(svg).toContain('viewBox="-70 -1120 490 840"');                     // the word's box, padded a tenth
    expect(exampleSvg([], {}, [])).toBe(null);
  });
});

describe('frameWithInk', () => {
  const at = (b: object) => { (SVGElement.prototype as unknown as { getBBox?: () => object }).getBBox = () => b; };
  afterEach(() => { delete (SVGElement.prototype as unknown as { getBBox?: unknown }).getBBox; });
  it("grows a glyph's frame where a stroke reaches past it, and only there", () => {
    at({ x: -20, y: 10, width: 130, height: 50 });
    expect(frameWithInk([0, 0, 100, 100], '<path d="M0 0"/>')).toEqual([-21, 0, 132, 100]);
    at({ x: 10, y: 10, width: 50, height: 50 });
    expect(frameWithInk([0, 0, 100, 100], '<path d="M0 0"/>')).toEqual([0, 0, 100, 100]);
  });
  it('pastBox: how far a drawing reaches past its box, as parts of it; pastAll: the room drawings side by side need', () => {
    const svg = (id: string) => `<svg viewBox="0 0 100 200"><path id="${id}" d="M0 0"/></svg>`;
    at({ x: -20, y: -48, width: 100, height: 238 });
    expect(pastBox(svg('a'))).toEqual({ l: 0.22, t: 0.25, r: 0, b: 0 });
    at({ x: 0, y: 0, width: 128, height: 200 });
    expect(pastBox(svg('b'))).toEqual({ l: 0, t: 0, r: 0.3, b: 0 });          // only touching an edge isn't past it
    const room = pastAll([svg('a'), null, svg('b')]);
    expect([room.l, room.t, room.r, room.b].map((n) => Math.round(n * 100) / 100)).toEqual([0.22, 0.25, 0.3, 0]);
    // a 350 box beside a 660 one: at its own size, so what reaches past it stays inside the bigger
    at({ x: 0, y: -70, width: 350, height: 420 });
    const small = '<svg viewBox="0 0 350 350"><path id="s" d="M0 0"/></svg>';
    expect(boxSize(small)).toBe(350);
    expect(pastBox(small).t).toBeGreaterThan(0.2);
    at({ x: 0, y: 0, width: 660, height: 660 });
    expect(pastAll([small, '<svg viewBox="0 0 660 660"><path id="t" d="M0 0"/></svg>'])).toEqual({ l: 0, t: 0, r: 0, b: 0 });
    expect(pastBox(undefined)).toEqual({ l: 0, t: 0, r: 0, b: 0 });
  });
  it('stays as it is where nothing can measure it', () => {
    expect(frameWithInk([0, 0, 100, 100], '<path d="M0 0"/>')).toEqual([0, 0, 100, 100]);
  });
});
