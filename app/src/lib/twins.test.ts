import { describe, expect, it } from 'vitest';
import { drawingOf, drawnAs, numberOf } from './twins';

describe('a number typed as a string (五弦, 5S)', () => {
  it('is drawn as its number', () => {
    expect(numberOf('md_5_str')).toBe('md_5');
    expect(numberOf('md_5')).toBeNull();
    expect(numberOf('lg_gou_str')).toBeNull();
    expect(drawnAs('md_7_str')).toBe('md_7');
    expect(drawnAs('lg_gou')).toBe('lg_gou');
    const svgs = { md_5: '<svg>5</svg>' }, preview = { md_5: '<svg>new 5</svg>' };
    expect(drawingOf('md_5_str', svgs)).toBe('<svg>5</svg>');
    expect(drawingOf('md_5_str', preview, svgs)).toBe('<svg>new 5</svg>');   // the editor's unsaved drawing first
    expect(drawingOf('md_6_str', svgs)).toBeUndefined();
  });
});
