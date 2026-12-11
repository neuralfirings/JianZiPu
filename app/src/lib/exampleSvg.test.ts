import { describe, expect, it } from 'vitest';
import { exampleSvg } from './exampleSvg';

const SVG = '<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="M0 0h9v9z"/></svg>';

describe('an example word drawn', () => {
  it('puts each glyph in its part, the marked in red, the colon and glyphs without a drawing left out', () => {
    const el = (glyph: string, x: number, y: number) => ({ name: glyph, area: 'a', glyph, x, y, size: [350, 350] as [number, number] });
    const svg = exampleSvg([{ glyphs: [], layout: 'v', pen: 0, elements: [el('yin3_md', 0, 700), el('md_shang', 0, 350), el('blank_colon', 0, 0), el('nodrawing', 0, 0)] }],
      { yin3_md: SVG, md_shang: SVG.replace('fill="black"', ''), blank_colon: SVG }, ['yin3_md'], ['blank_colon'])!;
    expect(svg.match(/<g transform=/g)?.length).toBe(2);                    // the colon and a glyph with no drawing left out
    expect(svg).toContain('color="#a3352b"');                               // the row's glyph in red
    expect(svg).toContain('translate(0 -1050) scale(1)');                    // its drawing in its part's box, as a group (the ink can be measured)
    expect(svg).toContain('viewBox="-70 -1120 490 840"');                     // the word's box, padded a tenth
    expect(exampleSvg([], {}, [])).toBe(null);
  });
});
