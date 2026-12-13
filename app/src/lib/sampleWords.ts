// Sample words for a change: ones that use what it changed, so Before and After differ where they
// should (Your changes and Review's sample words). A spacing rule that only applies to some glyphs
// moves nothing in a word without them, so the default strip often shows no change at all.
import type { Design, WordPayload } from './api';
import { SAMPLE_SETS } from './words';
import * as T from './typing';

/** What the words should use: any of `glyphs` (none: any word), placed by the word type `layout`,
 *  with every part in `parts` (a spacing rule's part and the one it's measured from). */
export type About = { glyphs: string[]; layout?: string; parts?: string[] };
type Words = WordPayload['words'];
type Shape = (words: string[]) => Promise<Words | null>;

/** Whether a positioned word is about the change. */
export function fits(w: Words[number], a: About): boolean {
  const want = new Set(a.glyphs);
  return w.pieces.some((p) => (!a.layout || p.layout === a.layout)
    && (a.parts ?? []).every((x) => p.elements.some((e) => e.name === x))
    && (!want.size || p.glyphs.some((g) => want.has(g))));
}

/** Words typed in Latin with one glyph swapped for another in the same area: `\k3` (注 勾三) becomes
 *  `\u3` (注 挑三) for 挑. Only candidates: each is shaped to see whether it really holds the glyph. */
export function swaps(words: Words, want: string[], design: Design, typing: T.Typing): string[] {
  const areas = (g: string) => Object.entries(design.areas).filter(([, a]) => a.glyphs.includes(g)).map(([k]) => k);
  const spell = (g: string) => T.main(typing[g]?.latin) || T.main(typing[g]?.latin_alt);
  const out = new Set<string>();
  for (const g of want) {
    const sg = spell(g), ag = areas(g);
    if (!sg || !ag.length) continue;
    for (const w of words) for (const h of new Set(w.glyphs)) {
      if (h === g || !areas(h).some((x) => ag.includes(x))) continue;
      const sh = spell(h);
      if (sh && w.word.includes(sh)) out.add(w.word.replace(sh, sg));
    }
  }
  return [...out];
}

/** Up to `n` words about the change, each wanted glyph in one if it can be: the sample sets' words
 *  that fit, then ones made by swapping a glyph in. Empty when none fits. */
export async function wordsAbout(a: About, design: Design, typing: T.Typing, shape: Shape, n = 6): Promise<string[]> {
  const samples = [...new Set(Object.values(SAMPLE_SETS).flat())].filter((w) => !/\s/.test(w));
  const first = await shape(samples);
  if (!first) return [];
  let hits = first.filter((w) => fits(w, a));
  const missing = a.glyphs.filter((g) => !hits.some((w) => w.glyphs.includes(g)));
  if (missing.length && (hits.length < n || missing.length)) {
    const tried = new Set(samples);
    const more = swaps(first, missing, design, typing).filter((w) => !tried.has(w)).slice(0, 400);
    const second = more.length ? await shape(more) : null;
    if (second) hits = [...hits, ...second.filter((w) => fits(w, a))];
  }
  // one word for each wanted glyph first, then the rest in order
  const out: string[] = [], covered = new Set<string>();
  for (const w of hits) if (w.glyphs.some((g) => a.glyphs.includes(g) && !covered.has(g))) {
    out.push(w.word);
    for (const g of w.glyphs) covered.add(g);
  }
  for (const w of hits) if (!out.includes(w.word)) out.push(w.word);
  return out.slice(0, n);
}
