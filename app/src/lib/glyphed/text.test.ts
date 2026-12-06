import { describe, expect, it } from 'vitest';
import { defaultTextSize, missingNote, textSvg } from './text';

const ONE = { char: '名', d: 'M0 0L100 0L100 -100Z', advance: 1024 };

describe('the Text tool', () => {
  it('starts at the box height', () => {
    expect(defaultTextSize([350, 350])).toBe(350);
    expect(defaultTextSize([500, 280.4])).toBe(280);
  });

  it('scales each character to the size and sets them side by side by their advances', () => {
    const svg = textSvg({ upm: 1024, chars: [ONE, { ...ONE, char: '起' }] }, 512)!;
    expect(svg).toContain('transform="translate(0 0) scale(0.5)"');
    expect(svg).toContain('transform="translate(512 0) scale(0.5)"');
    expect(svg.match(/<path /g)).toHaveLength(2);
  });

  it('keeps the space a character without an outline takes', () => {
    const svg = textSvg({ upm: 1000, chars: [{ char: '一', d: '', advance: 1000 }, ONE] }, 100)!;
    expect(svg.match(/<path /g)).toHaveLength(1);
    expect(svg).toContain('translate(100 0)');
  });

  it('draws nothing for nothing', () => {
    expect(textSvg({ upm: 1000, chars: [] }, 350)).toBeNull();
    expect(textSvg({ upm: 1000, chars: [ONE] }, 0)).toBeNull();
  });

  it('names the characters the font lacks', () => {
    expect(missingNote([])).toBeNull();
    expect(missingNote(['这'])).toMatch(/^TW-Kai has no 这\./);
    expect(missingNote(['这', '么', '们'])).toMatch(/^TW-Kai has no 这, 么 or 们\./);
  });
});

describe('typed in the JianZiPu font', () => {
  const SQ = '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M0 0h100v100H0z" fill="black"/></svg>';
  const el = (glyph: string, x: number, y: number) => ({ name: glyph, area: 'a', glyph, x, y, size: [500, 500] as [number, number] });
  const word = (els: ReturnType<typeof el>[], advance: number) => ({ word: 'w', glyphs: els.map((e) => e.glyph), advance, pieces: [{ glyphs: [], layout: 'x', pen: 0, elements: els }] });
  it('places each glyph by the layout, words side by side, and says which glyphs have no drawing', async () => {
    const { jzpSvg, scaledSvg, jzpMissingNote } = await import('./text');
    const svgs: Record<string, string> = { lg_gou: SQ, md_7: SQ };
    const out = jzpSvg([word([el('lg_gou', 0, 0), el('md_7', 0, 500)], 1000), word([el('blank_colon', 0, 0), el('ch_zhi', 0, 0)], 1000)], (g) => svgs[g], ['blank_colon']);
    expect(out.missing).toEqual(['ch_zhi']);
    expect(out.svg).toContain('translate(0 -500) scale(5)');      // lg_gou: its box's top at y -500 (y down), 5× its 100-unit drawing
    expect(out.svg).toContain('translate(0 -1000) scale(5)');     // md_7 above it
    expect(out.svg!.match(/<g transform/g)).toHaveLength(2);
    expect(scaledSvg(out.svg!, 350)).toContain('<g fill="black" transform="scale(0.35)">');
    expect(jzpMissingNote(['ch_zhi'])).toMatch(/^Nothing to draw for ch_zhi, so it's left out/);
    expect(jzpSvg([{ ...word([el('lg_gou', 0, 0)], 0), glyphs: ['z', 'lg_gou'] }], (g) => svgs[g]).missing).toEqual(['z']);   // typed, not placed
    expect(jzpSvg([word([el('nothing', 0, 0)], 0)], () => undefined).svg).toBeNull();
  });
});
