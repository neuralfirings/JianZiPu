// The published glossary's own drafts: its rows whose glyphs aren't in the released font yet. The font
// page can't type them, so at Publish the Builder draws each one (its example, laid out by the design
// here, from the drawings here) and stores the pictures beside the published glossary (drafts.json in
// the public `glossary` bucket). The page shows each as a Draft row in its place, like a coming
// character, until a release brings its glyph and the row is typed like the rest.
import * as T from './typing';
import { exampleSvg } from './upcoming';
import { glyphsOfRow, isWord, marksGlyph, rowExampleMarked, rowName, rowTemplate, type GlossaryLayout, type GlossaryRows, type GRow } from './glossary';
import type { Waiting } from './glossaryStore';
import type { WordPiece } from './api';

type SvgMap = Record<string, string>;

/** One draft row as the page gets it (the fields of a coming character's row, site/index.html ghostRow). */
export type PageDraft = {
  id: string; zh: string; pinyin: string | null; ascii: string | null; meaning: string | null;
  section: string; after: string | null; glyphs: string[];
  /** What to type for its example, [中文, ASCII], <r>…</r> round what's red. */
  example: [string, string] | null;
  /** Its drawing: the example word, or the glyph alone. */
  svg: string;
};
/** A waiting row before it's drawn: what the page will say, and what to type to draw it. */
export type DraftPlan = Omit<PageDraft, 'svg'> & {
  /** The word to lay out (its ASCII line, else its 中文), red marks taken off. */
  word: string;
  /** The glyphs drawn red in it. */
  mark: string[];
  /** A glyph known only from a kept Change Request (not in this Builder's design): drawn alone, from this file. */
  alone?: string;
};
/** A row that can't be drawn here, and why. */
export type Undrawn = { section: string; name: string; why: string };

/** A draft's id on the page (#coming-g-la4fu2-md) and for comments: letters, digits and hyphens. */
export const draftId = (r: GRow) => 'g-' + (isWord(r) ? r.glyphs : [r.glyph]).join('-').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36).replace(/-+$/, '');

const short = (r: GRow, t: T.Typing) => (isWord(r) ? r.word : t[r.glyph]?.simplified || t[r.glyph]?.traditional || '');
const zhOf = (r: GRow, t: T.Typing) => (isWord(r) ? r.word : [...new Set([t[r.glyph]?.simplified, t[r.glyph]?.traditional].filter(Boolean))].join(' · '));
const plain = (s: string) => s.replace(/<\/?r>/g, '');

/** Plan a draft for each waiting row: its words for the page, where it goes (after the nearest row above it
 *  that the page does show), and the example to draw. `typing`, `svgs`: this Builder's (a draft's included);
 *  `extra`: glyphs known only from kept Change Requests, for rows whose glyph isn't here. */
export function planDrafts(waiting: Waiting[], rows: GlossaryRows, layout: GlossaryLayout, typing: T.Typing, svgs: SvgMap, verticalOnly: Set<string>,
    extra: { typing: T.Typing; svgs: SvgMap } = { typing: {}, svgs: {} }): { plans: DraftPlan[]; undrawn: Undrawn[] } {
  const plans: DraftPlan[] = [], undrawn: Undrawn[] = [];
  const waits = new Set(waiting.map((w) => `${w.section}\0${w.name}`));
  const seen = new Set<string>();
  for (const w of waiting) {
    const list = rows[w.section] ?? [], i = list.findIndex((r) => rowName(r) === w.name);
    const row = list[i];
    if (!row) continue;
    const glyphs = glyphsOfRow(row);
    const here = glyphs.every((g) => typing[g] && svgs[g]);
    const t = here ? typing : { ...extra.typing, ...typing }, s = here ? svgs : { ...extra.svgs, ...svgs };
    const lacks = glyphs.filter((g) => !t[g] || !s[g]);
    if (lacks.length) {
      undrawn.push({ section: w.section, name: w.name, why: `this Builder has no ${lacks.some((g) => !s[g]) ? 'drawing' : 'spelling'} for ${lacks.join(', ')}` });
      continue;
    }
    const id = draftId(row);
    if (seen.has(id)) continue;                  // the same glyph in two subtitles: one draft
    seen.add(id);
    // the nearest row above that the page shows
    let before: GRow | undefined;
    for (let k = i - 1; k >= 0; k--) if (!waits.has(`${w.section}\0${rowName(list[k])}`)) { before = list[k]; break; }
    const usage = layout.sections[w.section]?.usage;
    const example = rowExampleMarked(row, t, usage, verticalOnly);
    const sp = glyphs.map((g) => T.get(t, g));
    const base = {
      id, zh: zhOf(row, t) || w.name, pinyin: sp.map((x) => x.pinyin).filter(Boolean).join(' ') || null,
      ascii: sp.every((x) => x.latin) ? sp.map((x) => x.latin).join('') : null, meaning: row.meaning || null,
      section: w.section, after: before ? short(before, t) || null : null, glyphs
    };
    if (!here && !isWord(row)) {                 // known only from a Change Request: no design for it here, so the glyph alone
      plans.push({ ...base, example: null, word: '', mark: [], alone: glyphs[0] });
      continue;
    }
    if (!here) { undrawn.push({ section: w.section, name: w.name, why: `${glyphs.filter((g) => !typing[g] || !svgs[g]).join(', ')} is only in a Change Request, so the word can't be laid out here` }); continue; }
    const word = example ? plain(example[1] || example[0]) : '';
    if (!word) { undrawn.push({ section: w.section, name: w.name, why: 'it has no spelling to type its example with' }); continue; }
    const marked = marksGlyph(rowTemplate(row, t, usage, verticalOnly));
    plans.push({ ...base, example, word, mark: marked ? glyphs.flatMap((g) => [g, T.get(t, g).vert_variant]).filter(Boolean) as string[] : [] });
  }
  return { plans, undrawn };
}

/** The drafts with their drawings: each planned word as the live preview lays it out (`laid`: word → pieces),
 *  framed by `fit` (fitToInk in a browser). A word that draws nothing goes to `undrawn`. */
export function drawDrafts(plans: DraftPlan[], laid: Record<string, WordPiece[]>, svgs: SvgMap, extraSvgs: SvgMap, control: string[], fit: (svg: string) => string = (x) => x):
    { drafts: PageDraft[]; undrawn: Undrawn[] } {
  const drafts: PageDraft[] = [], undrawn: Undrawn[] = [];
  for (const p of plans) {
    const { word, mark, alone, ...d } = p;
    const svg = alone ? (svgs[alone] ?? extraSvgs[alone] ?? null) : laid[word] ? exampleSvg(laid[word], svgs, mark, control) : null;
    if (svg) drafts.push({ ...d, svg: alone ? svg : fit(svg) });
    else undrawn.push({ section: p.section, name: p.zh, why: `its example ${word} couldn't be drawn (check it in Build & test)` });
  }
  return { drafts, undrawn };
}

/** The drafts the page shows as a coming character instead (site/index.html): one that has a drawing and is the
 *  same character (its first 中文) or draws one of the same glyphs. Published from a Change Request, it keeps its
 *  own row and comments; the glossary's draft stays in the file and takes over if that row goes. */
export function alreadyComing(drafts: Pick<PageDraft, 'id' | 'zh' | 'glyphs'>[], ghosts: { zh: string; drawing: string | null; glyphs?: string[] }[]): Set<string> {
  const taken = new Set<string>();
  for (const g of ghosts) if (g.drawing) { taken.add('zh:' + g.zh.split(' · ')[0]); for (const n of g.glyphs ?? []) taken.add(n); }
  return new Set(drafts.filter((d) => taken.has('zh:' + d.zh.split(' · ')[0]) || d.glyphs.some((n) => taken.has(n))).map((d) => d.id));
}
