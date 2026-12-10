import { describe, expect, it } from 'vitest';
import { boxPadding } from './jzpBox';

const ink = (width: number, left: number, bottom: number, right: number, top: number) =>
  ({ width, actualBoundingBoxLeft: -left, actualBoundingBoxDescent: -bottom, actualBoundingBoxRight: right, actualBoundingBoxAscent: top });

describe("a {{u}} word's box", () => {
  it('is its em while its ink fits (k: y -77…595, x 217…811 in 1000)', () => {
    expect(boxPadding(ink(1000, 217, -77, 811, 595))).toEqual([0, 0, 0, 0]);
  });
  it('grows to its ink where that goes past it (C3|4 above and below; B above and to the right)', () => {
    expect(boxPadding(ink(1500, 47, -372, 1453, 1034))).toEqual([0.234, 0, 0.172, 0]);
    expect(boxPadding(ink(1000, 375, 597, 1125, 1050))).toEqual([0.25, 0.125, 0, 0]);
  });
});
