import { describe, expect, it } from 'vitest';
import type { Design } from './api';
import { boxOf, boxOff, boxOffText } from './boxCheck';

const areas = {
  right: { label: 'Right hand', size: [660, 660], glyphs: ['lg_a', 'both'] },
  char: { label: '', size: [350, 350], glyphs: ['md_a', 'both'] }
} as unknown as Design['areas'];
const svg = (vb: string) => `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg"><path d="M0 0h9v9z"/></svg>`;

describe('boxCheck', () => {
  it('reads the box from the file', () => {
    expect(boxOf(svg('0 0 350 351'))).toEqual([350, 351]);
    expect(boxOf(svg('0,0,660,660'))).toEqual([660, 660]);
    expect(boxOf(null)).toBeNull();
  });
  it('says when a box is not the area\'s, and how big the drawing comes out', () => {
    expect(boxOffText(boxOff(areas, 'lg_a', [350, 350])!)).toBe("Its box is 350 × 350, but its area Right hand is 660 × 660. The font doesn't scale drawings, so it comes out at 53% of the size the Builder's previews show.");
    expect(boxOffText(boxOff(areas, 'md_a', [660, 660])!)).toContain('its area char is 350 × 350. The font doesn\'t scale drawings, so it comes out at 189%');
    // as big as shown, but the preview centres what the font sits on the bottom
    expect(boxOffText(boxOff(areas, 'lg_a', [660, 350])!)).toContain("away from where the Builder's previews show it");
  });
  it('is quiet when it fits one of its areas, is a hair off, has no area or no drawing', () => {
    expect(boxOff(areas, 'both', [350, 350])).toBeNull();
    expect(boxOff(areas, 'both', [660, 660])).toBeNull();
    expect(boxOff(areas, 'md_a', [350, 351])).toBeNull();
    expect(boxOff(areas, 'md_z', [100, 100])).toBeNull();
    expect(boxOff(areas, 'md_a', null)).toBeNull();
  });
});
