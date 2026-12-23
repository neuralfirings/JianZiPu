// The published glossary's own drafts: its rows whose glyphs aren't in the released font yet. The font
// page can't type them, so at Publish the Builder draws each one (its example, laid out by the design
// here, from the drawings here) and stores the pictures beside the published glossary (drafts.json in
// the public `glossary` bucket). The next release's page (site/vnext.html; index.html leaves them out) shows each as a faded Draft row in its place, under Coming next,
// until a release brings its glyph and the row is typed like the rest.
import * as T from './typing';
import { exampleSvg, glyphSvg } from './exampleSvg';
import { glyphsOfRow, isCustom, isWord, marksGlyph, rowExampleMarked, rowName, rowTemplate, type GlossaryLayout, type GlossaryRows, type GRow } from './glossary';
import type { Waiting } from './glossaryStore';
import type { Design, WordPiece } from './api';

type SvgMap = Record<string, string>;

/** One draft row as the page gets it (site/index.html ghostRow). */
export type PageDraft = {
  id: string; zh: string; pinyin: string | null; ascii: string | null; meaning: string | null;
  section: string; after: string | null; glyphs: string[];
  /** What to type for its example, [中文, ASCII], <r>…</r> round what's red. */
  example: [string, string] | null;
  /** Its drawing: the example word, or the glyph alone. Null: nothing to show yet (`waits`). */
  svg: string | null;
  /** Not yet available: an approved row whose glyph was rejected (or has no approved spelling). The page says so on
   *  the row, with `note` for what it waits for. */
  waits?: 'drawing' | 'spelling';
  note?: string;
  /** `svg` is a whole word though there's no `example` to show with it: sized as the page's examples are. */
  whole?: true;
};
/** A waiting row before it's drawn: what the page will say, and what to type to draw it. */
export type DraftPlan = Omit<PageDraft, 'svg'> & {
  /** The word to lay out (its ASCII line, else its 中文), red marks taken off. */
  word: string;
  /** The glyphs drawn red in it. */
  mark: string[];
  /** A glyph known only from a kept Change Request (not in this Builder's design): drawn alone, from this file, while
   *  how to type it isn't settled, or when its example can't be laid out here (`trial`). */
  alone?: string;
  /** An example with a glyph this Builder hasn't got: laid out with the requests' glyphs added (`trialTyping`), an
   *  empty box standing for each of `boxes`. */
  trial?: true;
  boxes?: string[];
};
/** Glyphs this Builder hasn't got, from the Change Requests (requests.ts requestGlyphs). */
export type Extra = { typing: T.Typing; svgs: SvgMap; names?: T.Typing; areas?: Record<string, string[]> };
/** What stands for a glyph with no approved drawing in a word's picture: an empty dashed box, as big as a part. */
export const BOX = '<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><rect x="12" y="12" width="326" height="326" rx="16" fill="none" stroke="#a39b91" stroke-width="12" stroke-dasharray="38 26"/></svg>';
/** A row that can't be drawn here, and why. */
export type Undrawn = { section: string; name: string; why: string };

/** A draft's id on the page (#coming-g-la4fu2-md) and for comments: letters, digits and hyphens. */
export const draftId = (r: GRow) => 'g-' + (isWord(r) ? r.glyphs : [r.glyph]).join('-').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36).replace(/-+$/, '');

const short = (r: GRow, t: T.Typing) => (isWord(r) ? r.word : T.main(t[r.glyph]?.simplified || t[r.glyph]?.traditional));
const zhOf = (r: GRow, t: T.Typing) => (isWord(r) ? r.word : T.allSpells(t[r.glyph], ['simplified', 'traditional']).join(' · '));
const plain = (s: string) => s.replace(/<\/?r>/g, '');

// a glyph is known by its spellings, or, a vertical form (bo1la4_md), by its partner's: it has none of its own
const spelled = (t: T.Typing, g: string) => !!t[g] || g in T.partners(t);

/** The spellings to lay a trial word out with: this Builder's, and one for each of `glyphs` it hasn't got: the
 *  request's, or a made-up one when that is typed for something else (it may be why it was rejected). Never shown. */
export function trialTyping(typing: T.Typing, extra: Extra, glyphs: string[]): T.Typing {
  const all: T.SpellField[] = ['common', 'latin', 'latin_alt', 'simplified', 'traditional'];
  const out = { ...typing }, taken = new Set(Object.values(typing).flatMap((s) => T.allSpells(s, all)));
  let n = 0;
  for (const g of glyphs) {
    if (spelled(out, g)) continue;
    let s: T.Spelling = { ...T.empty(), ...(extra.typing[g] ?? extra.names?.[g]), vert_variant: '' };
    const own = T.allSpells(s, all);
    if (!own.length || own.some((x) => taken.has(x))) { s = { ...T.empty(), latin: `zzq${String.fromCharCode(97 + Math.floor(n / 26), 97 + (n % 26))}` }; n++; }
    for (const x of T.allSpells(s, all)) taken.add(x);
    out[g] = s;
  }
  return out;
}

/** The design with the requests' glyphs put in the areas their requests put them in, to lay a trial word out. */
export function trialDesign(design: Design, extra: Extra): Design {
  const areas = { ...design.areas };
  for (const [g, at] of Object.entries(extra.areas ?? {}))
    for (const a of at) if (areas[a] && !areas[a].glyphs.includes(g)) areas[a] = { ...areas[a], glyphs: [...areas[a].glyphs, g] };
  return { ...design, areas };
}

/** What a row that isn't available yet waits for, in words: the glyphs with no approved drawing, else no spelling. */
function waitsNote(glyphs: string[], noDrawing: string[], names: T.Typing): string {
  if (!noDrawing.length) return "How to type it isn't decided yet.";
  if (glyphs.length === 1) return 'Its drawing is still being worked on.';
  const zh = noDrawing.map((g) => T.main(names[g]?.simplified || names[g]?.traditional)).filter(Boolean);
  if (zh.length < noDrawing.length) return 'Part of it is still being drawn.';
  return zh.length === 1 ? `${zh[0]}’s drawing is still being worked on.` : `The drawings of ${zh.slice(0, -1).join(', ')} and ${zh[zh.length - 1]} are still being worked on.`;
}

/** Plan a draft for each waiting row: its words for the page, where it goes (after the nearest row above it
 *  that the page does show), and the example to draw. `typing`, `svgs`: this Builder's (a draft's included);
 *  `extra`: glyphs known only from Change Requests, for rows whose glyph isn't here. A row whose glyph has no drawing or
 *  spelling that stands (rejected) is planned as not yet available (`waits`); one nothing names is `undrawn`. */
export function planDrafts(waiting: Waiting[], rows: GlossaryRows, layout: GlossaryLayout, typing: T.Typing, svgs: SvgMap, verticalOnly: Set<string>,
    extra: Extra = { typing: {}, svgs: {} }): { plans: DraftPlan[]; undrawn: Undrawn[] } {
  const plans: DraftPlan[] = [], undrawn: Undrawn[] = [];
  const waits = new Set(waiting.map((w) => `${w.section}\0${w.name}`));
  const seen = new Set<string>();
  const trial = trialTyping(typing, extra, [...new Set([...Object.keys(extra.names ?? {}), ...Object.keys(extra.typing)])]);
  for (const w of waiting) {
    const list = rows[w.section] ?? [], i = list.findIndex((r) => rowName(r) === w.name);
    const row = list[i];
    if (!row) continue;
    const glyphs = glyphsOfRow(row);
    const here = glyphs.every((g) => spelled(typing, g) && svgs[g]);
    const t = here ? typing : { ...extra.typing, ...typing }, s = here ? svgs : { ...extra.svgs, ...svgs };
    const lacks = glyphs.filter((g) => !spelled(t, g) || !s[g]);
    // called by its entry in a request, even a rejected one; how to type it is only ever what stands
    const names = here ? typing : { ...extra.names, ...t };
    if (glyphs.some((g) => !spelled(names, g))) {
      undrawn.push({ section: w.section, name: w.name, why: `this Builder has no ${lacks.some((g) => !s[g]) ? 'drawing' : 'spelling'} for ${lacks.join(', ')}` });
      continue;
    }
    const noDrawing = glyphs.filter((g) => !s[g]);
    const later: Pick<DraftPlan, 'waits' | 'note'> = lacks.length ? { waits: noDrawing.length ? 'drawing' : 'spelling', note: waitsNote(glyphs, noDrawing, names) } : {};
    const id = draftId(row);
    if (seen.has(id)) continue;                  // the same glyph in two subtitles: one draft
    seen.add(id);
    // the nearest row above that the page shows
    let before: GRow | undefined;
    for (let k = i - 1; k >= 0; k--) if (!waits.has(`${w.section}\0${rowName(list[k])}`)) { before = list[k]; break; }
    if (isCustom(row)) {           // written by hand: its own words, its Input as the example, its first Output drawn
      const c = row.custom, input = c.input ?? [];
      const word = (c.output ?? [])[0]?.replace(/<\/?r>/g, '') ?? '';
      if (!word && !later.waits) { undrawn.push({ section: w.section, name: w.name, why: 'it has no Output line to draw' }); continue; }
      plans.push({ id, zh: c.zh || w.name, pinyin: c.pinyin || null, ascii: c.ascii || null, meaning: row.meaning || null, section: w.section,
        after: before ? short(before, t) || null : null, glyphs, example: input.length ? [input[0], input[1] ?? ''] : null, word, mark: [],
        ...later, ...(here ? {} : { trial: true as const, boxes: noDrawing }) });
      continue;
    }
    const usage = layout.sections[w.section]?.usage;
    // no example to type while one of its glyphs has no spelling that stands
    const example = later.waits && glyphs.some((g) => !spelled(t, g)) ? null : rowExampleMarked(row, t, usage, verticalOnly);
    const sp = glyphs.map((g) => T.get(t, g)), called = glyphs.map((g) => T.get(names, g));
    const base = {
      id, zh: zhOf(row, names) || w.name, pinyin: called.map((x) => x.pinyin).filter(Boolean).join(' ') || null,
      ascii: sp.every((x) => x.latin) ? sp.map((x) => T.main(x.latin)).join('') : null, meaning: row.meaning || null,
      section: w.section, after: before ? short(before, t) || null : null, glyphs, ...later
    };
    if (!here && !isWord(row)) {                 // known only from a Change Request
      const typed = lacks.length ? null : rowExampleMarked(row, trial, usage, verticalOnly), word = typed ? plain(typed[1] || typed[0]) : '';
      if (word) {                                // all of it approved: its example, laid out with the request's glyph added
        plans.push({ ...base, example, word, mark: marksGlyph(rowTemplate(row, trial, usage, verticalOnly)) ? glyphs : [], trial: true, alone: glyphs[0] });
        continue;
      }
      plans.push({ ...base, example: later.waits ? example : null, word: '', mark: [], ...(noDrawing.length ? {} : { alone: glyphs[0] }) });
      continue;
    }
    if (!here) {                                 // a word: laid out with the request's glyphs added
      const typed = rowExampleMarked(row, trial, usage, verticalOnly);
      plans.push({ ...base, example, word: typed ? plain(typed[1] || typed[0]) : '', mark: [], trial: true, boxes: noDrawing });
      continue;
    }
    const word = example ? plain(example[1] || example[0]) : '';
    if (!word) { undrawn.push({ section: w.section, name: w.name, why: 'it has no spelling to type its example with' }); continue; }
    const marked = marksGlyph(rowTemplate(row, t, usage, verticalOnly));
    plans.push({ ...base, example, word, mark: marked ? glyphs.flatMap((g) => [g, T.get(t, g).vert_variant]).filter(Boolean) as string[] : [] });
  }
  return { plans, undrawn };
}

/** The drafts with their drawings: each planned word as the live preview lays it out (`laid`: word → pieces),
 *  framed by `fit` (fitToInk in a browser). A word that draws nothing goes to `undrawn`; one that isn't available
 *  yet goes without a picture. `trialLaid`: the trial words, laid out with the requests' glyphs added. */
export function drawDrafts(plans: DraftPlan[], laid: Record<string, WordPiece[]>, svgs: SvgMap, extraSvgs: SvgMap, control: string[], fit: (svg: string) => string = (x) => x,
    trialLaid: Record<string, WordPiece[]> = {}):
    { drafts: PageDraft[]; undrawn: Undrawn[] } {
  const drafts: PageDraft[] = [], undrawn: Undrawn[] = [];
  const whole = (g: string) => { const s = svgs[g] ?? extraSvgs[g]; return s ? glyphSvg(s) : null; };
  for (const p of plans) {
    const { word, mark, alone, trial, boxes = [], ...d } = p;
    if (trial || (d.waits && !alone)) {
      const pieces = trial ? trialLaid[word] : undefined, used = pieces ? piecesGlyphs(pieces, control) : [];
      // a picture only when every box is in it: a word missing a part says nothing of what's missing
      const pic = pieces && [...boxes, ...(alone ? [alone] : [])].every((g) => used.includes(g))
        ? exampleSvg(pieces, { ...extraSvgs, ...svgs, ...Object.fromEntries(boxes.map((g) => [g, BOX])) }, mark, control) : null;
      if (pic) drafts.push({ ...d, svg: fit(pic), ...(d.example ? {} : { whole: true as const }) });
      else if (alone && whole(alone)) drafts.push({ ...d, example: null, svg: whole(alone) });
      else if (d.waits) drafts.push({ ...d, svg: null });
      else undrawn.push({ section: p.section, name: p.zh, why: `${d.glyphs.filter((g) => !svgs[g]).join(', ') || 'one of its glyphs'} is only in a Change Request, and the word couldn't be laid out with it here` });
      continue;
    }
    const svg = alone ? whole(alone) : laid[word] ? exampleSvg(laid[word], svgs, mark, control) : null;
    if (svg) drafts.push({ ...d, svg: alone ? svg : fit(svg) });
    else undrawn.push({ section: p.section, name: p.zh, why: `its example ${word} couldn't be drawn (check it in Build & test)` });
  }
  return { drafts, undrawn };
}

/** A glossary draft's id (g-…): what a comment on a draft row of the page links to (feedback.upcoming_id). */
export const isDraftId = (id: string | null | undefined) => !!id && id.startsWith('g-');

/** The drafts the font page shows now (drafts.json beside the published glossary, public); [] when there
 *  are none or they can't be read. */
export async function publishedDrafts(supabaseUrl: string, f: typeof fetch = fetch): Promise<PageDraft[]> {
  try {
    const r = await f(`${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/glossary/drafts.json?t=${Date.now()}`);
    if (!r.ok) return [];
    const j = await r.json() as { drafts?: PageDraft[] };
    return Array.isArray(j.drafts) ? j.drafts.filter((d) => d && typeof d.id === 'string' && typeof d.zh === 'string') : [];
  } catch {
    return [];
  }
}

/** Where a message linked to a glossary draft stands when the page no longer has that draft: its row's glyphs
 *  were released, so the glossary row is typed on the page now (`row`), or the row is gone (null). */
export function draftRow(id: string, rows: GlossaryRows): { section: string; row: GRow } | null {
  for (const [section, list] of Object.entries(rows)) {
    const row = list.find((r) => draftId(r) === id);
    if (row) return { section, row };
  }
  return null;
}

/** {{u}}: a spelling in a description, definition or the foot of the page, drawn in the font (glossary.ts inline). */
export const JZP_WORD = /\{\{([^{}\n]+)\}\}/g;
/** A custom row's Output lines as the font is given them: their text, the red marks (<r>…</r>) left out. */
export const customOutputs = (rows: GlossaryRows): string[] =>
  Object.values(rows).flatMap((l) => l.flatMap((r) => ('custom' in r && r.custom?.output) || []))
    .map((o) => o.replace(/<\/?r>/g, '').trim()).filter(Boolean);
/** The words a glossary writes that the font draws, each once: the {{u}} in its definitions, its descriptions and its
 *  foot of the page, and its custom rows' Output lines (written by hand, so they may use spellings the font hasn't got). */
export function jzpWords(doc: { rows: GlossaryRows; layout: GlossaryLayout }): string[] {
  const texts = [
    ...Object.values(doc.rows).flatMap((l) => l.map((r) => r.meaning ?? '')),
    ...Object.values(doc.layout.sections ?? {}).map((s) => s.description ?? ''),
    ...(doc.layout.groups ?? []).map((g) => g.description ?? ''),
    doc.layout.footer ?? ''
  ];
  return [...new Set([...texts.flatMap((t) => [...t.matchAll(JZP_WORD)].map((m) => m[1])), ...customOutputs(doc.rows)])];
}
/** How a drawn word sits in its <jzp> as the font would set it: its viewBox is in font units (1000 to the em,
 *  y down), so its height and how far its bottom is below the baseline, in the jzp's em. */
export function drawnStyle(svg: string): string {
  const vb = /viewBox="([^"]+)"/.exec(svg)?.[1].split(/[\s,]+/).map(Number);
  if (!vb || vb.length !== 4 || vb.some((n) => !Number.isFinite(n))) return '';
  const em = (n: number) => `${Math.round(n) / 1000}em`;
  return `height:${em(vb[3])};width:auto;vertical-align:${em(-(vb[1] + vb[3]))}`;
}
/** A {{u}} word as the page writes it (<jzp>u</jzp>, its text escaped) with the ones drawn here (`drawn`: word →
 *  SVG, the words the page's font can't write) as their drawing, in a <jzp> of its own so it's the size the font
 *  would draw it, its tooltip saying it's a draft, as the page shows them; and each with how to type it (`hints`: word → "打圆 ·
 *  dayuan") as its tooltip (hover: the text around it is what focus and a click edit), and a space after each
 *  word's text, as the page gives it. */
export function withDrawnWords(html: string, drawn: Record<string, string>, hints: Record<string, string> = {}): string {
  const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return html.replace(/<jzp>([^<]*)<\/jzp>/g, (m, w: string) => {
    const word = unesc(w).trim(), svg = drawn[word], hint = hints[word];
    const tip = hint ? ` data-tip="${attr(hint)}"` : '';
    // a draft says so in its tooltip, on its tan box: "draft: 掐起 · c"
    if (svg) return `<span class="jzp-draft" data-tip="${attr(hint ? `draft: ${hint}` : 'draft')}"><jzp class="drawn"><img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}" alt="${w}" style="${drawnStyle(svg)}" /></jzp></span>`;
    // a space after it, as the page gives each: a word typed in Latin takes its width from the space after it
    return `<jzp${tip}>${w.trimEnd()} </jzp>`;
  });
}
/** The glyphs a laid-out word draws (its pieces' parts), control glyphs left out. */
export const piecesGlyphs = (pieces: WordPiece[], control: string[] = []) =>
  pieces.flatMap((p) => p.elements).map((e) => e.glyph).filter((g) => g && !control.includes(g));
