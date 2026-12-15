// A number marked as a string (五弦, 5S) types a string-only copy of its glyph: md_5_str for md_5
// (builder/jzpbuild/positioning/schema.py, string_twins). The copy has no file of its own; it is drawn
// as its number.

const TWIN = /^(md_\d+)_str$/;

/** The number a string-only copy stands for (md_5_str -> md_5), else null. */
export const numberOf = (g: string): string | null => TWIN.exec(g)?.[1] ?? null;

/** The glyph whose file draws `g`: its number for a string-only copy, else itself. */
export const drawnAs = (g: string): string => numberOf(g) ?? g;

/** `g`'s drawing from the first map that has it, a string-only copy's from its number's. */
export function drawingOf(g: string, ...maps: (Record<string, string> | null | undefined)[]): string | undefined {
  for (const name of [g, numberOf(g)]) {
    if (!name) continue;
    for (const m of maps) if (m?.[name]) return m[name];
  }
  return undefined;
}
