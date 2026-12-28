// An admin's review of a Change Request while it's under way, and the email that ends it
// (supabase/015_review_drafts.sql).
//   Save draft      the admins' own copy: Approve / Reject so far, a note on each glyph (and example words to draw with it),
//                   the glyphs looked at, the reply.
//                   The author never sees it. Saved only when the admin presses it (routes/review/+page.svelte).
//   Save decisions  the request itself, then the email to its author (ReviewMail.svelte): written here from the
//                   notes, editable, sent through the send-update function. It replaces the notify function's
//                   automatic "reviewed" email.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Decision } from './requests';
import { frameWithInk } from './exampleSvg';
import type { Bit, Cell, RowCard, RowSide } from './reviewCells';
import { parseSvg } from './svg';

const TABLE = 'review_drafts';

/** A pick in your draft of a review: a decision, feedback (undecided, with feedback to give), or undecided again
 *  (for a change whose decision is saved on the request). */
export type DraftPick = Decision | 'feedback' | 'undecided';
export type ReviewDraft = {
  picks: Record<string, DraftPick>;
  /** A note per glyph; '' = the note on the changes about no one glyph. */
  notes: Record<string, string>;
  /** Per glyph, the words its email card shows as an example (`cao shangcaoxia`), drawn as Review's After draws them. */
  examples: Record<string, string>;
  /** The glyphs looked at. */
  seen: string[];
  reply: string;
  emailed_at: string | null;
  /** What the emails sent so far said about each glyph ('' = the other changes): one whose decision, note or example has
   *  changed since counts as not emailed. null: emails went before this was kept. */
  emailed: Record<string, string> | null;
  updated_at: string | null;
};
export const emptyDraft = (): ReviewDraft => ({ picks: {}, notes: {}, examples: {}, seen: [], reply: '', emailed_at: null, emailed: {}, updated_at: null });
/** Where `emailed` is kept: in the table's picks, beside the item ids (which never start with @). */
const EMAILED = '@emailed';

const missing = (m: string) => /review_drafts|relation .* does not exist|schema cache/i.test(m)
  ? 'Supabase has no review_drafts table yet: run supabase/015_review_drafts.sql.' : m;

/** The saved draft of a request's review, or null if there's none yet. */
export async function loadReviewDraft(c: SupabaseClient, requestId: string): Promise<ReviewDraft | null> {
  const { data, error } = await c.from(TABLE).select('picks, notes, examples, seen, reply, emailed_at, updated_at').eq('request_id', requestId).maybeSingle();
  if (error) throw new Error(missing(error.message));
  if (!data) return null;
  const d = data as Partial<ReviewDraft>;
  const { [EMAILED]: emailed, ...picks } = (d.picks ?? {}) as Record<string, unknown>;
  return { ...emptyDraft(), ...d, picks: picks as ReviewDraft['picks'], emailed: (emailed as Record<string, string> | undefined) ?? (d.emailed_at ? null : {}), notes: d.notes ?? {}, examples: d.examples ?? {}, seen: d.seen ?? [] };
}

/** Save it (the whole draft); hands back when it was saved. Empty notes and examples are left out. */
export async function saveReviewDraft(c: SupabaseClient, requestId: string, d: Omit<ReviewDraft, 'updated_at'>): Promise<string> {
  const notes = Object.fromEntries(Object.entries(d.notes).filter(([, v]) => v.trim()));
  const examples = Object.fromEntries(Object.entries(d.examples ?? {}).filter(([, v]) => v.trim()));
  const { data, error } = await c.from(TABLE).upsert({ request_id: requestId, picks: d.emailed && Object.keys(d.emailed).length ? { ...d.picks, [EMAILED]: d.emailed } : d.picks, notes, examples, seen: d.seen, reply: d.reply, emailed_at: d.emailed_at },
    { onConflict: 'request_id' }).select('updated_at').single();
  if (error) throw new Error(missing(error.message));
  return (data as { updated_at: string }).updated_at;
}

// ---------------------------------------------------------------- the email

/** A part of a glyph's change (its drawing, character entry, area, glossary row): approved (kept), rejected, or not
 *  decided yet (open), with feedback to give (feedback). */
export type Part = { title: string; kept: boolean; open?: boolean; feedback?: boolean;
  /** What a character entry or a glossary row says, for its own card; `gone`: the request takes it out. */
  cells?: Cell[]; row?: RowCard; gone?: boolean;
  /** The area this part puts the glyph in, or takes it out of (gone). */
  area?: string;
  /** Your note on it: each of the Other changes has its own (a glyph has one for all its parts, GlyphSummary.note). */
  note?: string };
const detailed = (p: Part) => !!(p.cells?.length || p.row);
export type GlyphSummary = {
  glyph: string; typed: string; status: 'added' | 'changed' | 'deleted';
  /** Its drawing as the request has it (for a glyph it takes out, the one it had), whether or not the drawing changed. */
  svg: string | null; parts: Part[]; note: string;
  /** The words typed as its example, and their drawing (an SVG, as the request has them), if any. */
  example?: string; exampleSvg?: string | null;
};
/** What Save decisions + email… covers (the ticked glyphs, or all), a glyph at a time (ReviewView's By glyph), for the
 *  email: `kept` of them approved, `total` changes in the request, `rest` of those still undecided once this is saved. */
export type ReviewSummary = { glyphs: GlyphSummary[]; others: Part[]; otherNote: string; kept: number; total: number; rest?: number;
  /** What the requester has been told about each glyph once this email has gone (ReviewDraft.emailed). */
  emailed?: Record<string, string> };
/** The email's picture keys: a glyph's drawing is its name, its example's exampleKey(glyph). */
export const exampleKey = (glyph: string) => `example:${glyph}`;
export type MailImage = { src: string; width: number; height: number };
/** Every picture the email shows, once each, and how tall: the glyphs' drawings, their examples and the glossary's words. */
export function mailPictures(s: ReviewSummary): { key: string; svg: string; px: number }[] {
  const out = new Map<string, { key: string; svg: string; px: number }>();
  const add = (key: string, svg: string | null | undefined, px: number) => { if (svg && !out.has(key)) out.set(key, { key, svg, px }); };
  const words = (ps: Part[]) => { for (const b of ps.flatMap((p) => [p.row?.was, p.row?.now]).flatMap((r) => (r ? [...r.output, ...r.meaning] : []))) if (b.pic) add(b.pic.key, b.pic.svg, b.pic.px); };
  for (const g of s.glyphs) {
    add(g.glyph, g.svg, 72);
    // an example at 96 px to the em (its frame is in font units, 1000 to the em), so a stacked word stands taller
    add(exampleKey(g.glyph), g.exampleSvg, Math.min(240, Math.max(40, Math.round(Number(g.exampleSvg?.match(/viewBox="[^"]*?([\d.]+)"/)?.[1] ?? 1000) * 0.096))));
    words(g.parts);
  }
  words(s.others);
  return [...out.values()];
}
/** The email as the dialog sends it. */
export type Outgoing = { from: string; to: string; bcc: string[]; subject: string; html: string; text: string };

export const BUILDER_URL = 'https://builder.jianzipufont.com';
export const REVIEW_THANKS = 'Thank you again for your work on the font. Reply to this email if you have any questions.';
export const REVIEW_SIGN_OFF = ['Best,', 'Nancy'];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const html = (s: string) => esc(s.trim()).replace(/\n/g, '<br>');

const APPROVED = 'Approved', PARTIAL = 'Partially Approved', REJECTED = 'Rejected', FEEDBACK = 'Have Feedback', OPEN = 'Still deciding';
/** The email's heading over the glyphs with feedback (each card then says Have Feedback). */
const FEEDBACK_HEAD = 'No decision yet (have feedback)';
/** Where a glyph stands: feedback (on some of it), open (some not decided yet), approved (all of it), partial (some of it
 *  approved, the rest not), rejected (none of it approved). */
export function standing(g: Pick<GlyphSummary, 'parts'>): 'approved' | 'partial' | 'rejected' | 'feedback' | 'open' {
  if (g.parts.some((p) => p.feedback)) return 'feedback';
  if (g.parts.some((p) => p.open)) return 'open';
  return g.parts.every((p) => p.kept) ? 'approved' : g.parts.some((p) => p.kept) ? 'partial' : 'rejected';
}
const list = (ps: Part[]) => ps.map((p) => p.title.toLowerCase()).join(', ');
/** A glyph's decision in words: "Approved", "Rejected", "Have Feedback", "Still deciding",
 *  or its parts each way ("Approved: drawing. Have Feedback: character entry."). */
export function decisionText(g: GlyphSummary): string {
  const ok = g.parts.filter((p) => !p.open && p.kept), no = g.parts.filter((p) => !p.open && !p.kept);
  const fbk = g.parts.filter((p) => p.feedback), open = g.parts.filter((p) => p.open && !p.feedback);
  const n = g.parts.length;
  if (ok.length === n) return APPROVED;
  if (no.length === n) return REJECTED;
  if (fbk.length === n) return FEEDBACK;
  if (open.length === n) return OPEN;
  return [[APPROVED, ok], [REJECTED, no], [FEEDBACK, fbk], [OPEN, open]].filter(([, ps]) => (ps as Part[]).length)
    .map(([t, ps]) => `${t}: ${list(ps as Part[])}.`).join(' ');
}
const what = (g: GlyphSummary) => g.status === 'added' ? 'a new glyph' : g.status === 'deleted' ? 'taken out' : 'changed';
/** How to greet them: their name, unless it's an email address. */
const greet = (name: string | undefined) => `Hi${name && !name.includes('@') ? ' ' + name.trim() : ''},`;

export function reviewSubject(s: Pick<ReviewSummary, 'kept' | 'rest'>, title: string) {
  if (s.rest) return `An update on your Change Request: ${title}`;
  return s.kept ? `Reviewed: ${title}` : `Not taken this time: ${title}`;
}

/** The email to a request's author once decisions are saved, in five parts: Approved, Partially Approved, Rejected,
 *  No decision yet (have feedback) and Still deciding (a card each: a box for its drawing (Glyph Design), beside it one for its
 *  character entry, a field a line, and one for its areas, each with its decision; then the note, the example and a box for each glossary row, laid out as on the font page (under Rejected the rows first, then Notes:); an undecided glyph only with a note or example); then the other changes (a box each: its decision, what it says, then Notes:) and where to see it.
 *  With `rest`, it says the review goes on. */
export function reviewEmail(s: ReviewSummary, o: { name?: string; title: string; reply: string; requestId: string; image?: (key: string) => MailImage | null }): { subject: string; html: string; text: string } {
  const ink = '#2b2724', muted = '#5c5650', faint = '#78716a', line = '#ddd8d1', red = '#a3352b', green = '#2f6b3a', orange = '#b45309';
  const subject = reviewSubject(s, o.title);
  const link = `${BUILDER_URL}/requests#${o.requestId}`;
  // a glyph still undecided goes in only with something to say (a note or an example): Feedback is for the rest
  const told = (g: GlyphSummary) => standing(g) !== 'open' || !!(g.note.trim() || g.example?.trim());
  const glyphs = s.glyphs.filter(told);
  const others = s.others.some((p) => !p.open || p.feedback || p.note?.trim()) || s.otherNote.trim() ? s.others : [];
  const n = glyphs.length;
  const opening = s.rest
    ? `Thank you for your Change Request “${o.title}”. Here's where ${n ? `${n} of its glyph${n === 1 ? '' : 's'}` : 'some of its changes'} stand${n === 1 ? 's' : ''}; I'm still going through the rest.`
    : s.kept
      ? `Thank you for your Change Request “${o.title}”. I've reviewed it and approved ${s.kept} of its ${s.total} change${s.total === 1 ? '' : 's'}.`
      : `Thank you for your Change Request “${o.title}”. I've reviewed it, and won't take its changes this time. They're still in your draft, so you can keep working on them and send them again.`;
  const exampleHtml = (key: string, words: string | undefined) => {
    if (!words?.trim()) return '';
    const img = o.image?.(exampleKey(key)) ?? null;
    return `<p style="margin:12px 0 4px;font-size:13px;color:${faint}">For example, <span style="font-family:Menlo,Consolas,monospace">${esc(words.trim())}</span>:</p>`
      + (img ? `<p style="margin:0"><img src="${esc(img.src)}" width="${Math.round(img.width)}" height="${Math.round(img.height)}" alt="${esc(words.trim())}" style="display:block;border:0"></p>` : '');
  };
  const exampleText = (words: string | undefined) => words?.trim() ? [`  For example, ${words.trim()} (drawn in the HTML email)`] : [];
  const word = (p: Part) => (p.feedback ? FEEDBACK : p.open ? OPEN : p.kept ? APPROVED : REJECTED);
  const colourOf = (p: Part) => (p.feedback ? orange : p.open ? muted : p.kept ? green : red);
  const bitHtml = (b: Bit) => {
    const img = b.pic ? o.image?.(b.pic.key) ?? null : null;
    return img ? `<img src="${esc(img.src)}" width="${Math.round(img.width)}" height="${Math.round(img.height)}" alt="${esc(b.text)}" style="border:0;vertical-align:middle">` : b.html ?? esc(b.text);
  };
  const said = (bits: Bit[], sep = '') => bits.map((b) => b.text).join(sep).replace(/\s*\n\s*/g, ' ');
  /** A glossary row as the font page lays it out: 中文 with its 拼音 under it, ASCII, what to type → the glyph, Definition
   *  (left out where the row has none). One the request changes: Before, then After with what changed on the draft tint. */
  const rowHtml = (r: RowCard) => {
    const def = !!(r.now.meaning.length || r.was?.meaning.length), mono = 'font-family:Menlo,Consolas,monospace;font-size:13px';
    const nw = (x: string) => `<span style="white-space:nowrap">${esc(x)}</span>`;
    const td = (x: string, style = '', on = false) => `<td style="padding:8px 10px 8px 6px;border-bottom:1px solid ${line};${on ? 'background:#f8ebd0;' : ''}${style}">${x}</td>`;
    const tr = (c: RowSide, tint: boolean) => {
      const on = (k: RowSide['changed'][number]) => tint && c.changed.includes(k);
      return '<tr valign="top">'
        + td(c.zh.map(nw).join('<br>') + (c.pinyin ? `<div style="font-size:13px;color:${faint}">${esc(c.pinyin)}</div>` : ''), 'font-size:16px', on('zh'))
        + td(c.ascii.map(nw).join('<br>'), mono, on('ascii'))
        + td(c.input.length || c.output.length ? `<table cellpadding="0" cellspacing="0"><tr valign="middle"><td align="center" style="${mono};white-space:nowrap">${c.input.map(bitHtml).join('<br>')}</td>`
          + `<td style="padding:0 10px;color:${faint}">→</td><td align="center">${c.output.map(bitHtml).join(' ')}</td></tr></table>` : '', '', on('example'))
        + (def ? td(c.meaning.map(bitHtml).join(''), '', on('meaning')) : '') + '</tr>';
    };
    const side = (t: string) => `<tr><td colspan="${def ? 4 : 3}" style="padding:8px 6px 0;font-size:13px;color:${faint}">${t}</td></tr>`;
    return `<p style="margin:2px 0 0;font-size:13px;color:${faint}">${esc(r.section)}</p>`
      + `<table cellpadding="0" cellspacing="0" width="100%" style="margin:8px 0 0;border-collapse:collapse;font-size:14px;color:${ink}"><tr>`
      + ['中文', 'ASCII', 'Example', ...(def ? ['Definition'] : [])].map((h) => `<th align="left" style="white-space:nowrap;padding:4px 10px 4px 6px;border-bottom:1px solid ${ink}">${h}</th>`).join('') + '</tr>'
      + (r.was ? side('Before') + tr(r.was, false) + side('After') : '') + tr(r.now, !!r.was) + '</table>';
  };
  const rowText = (r: RowSide) => [[...r.zh, r.pinyin].filter(Boolean).join(' '), r.ascii.join(', '), [said(r.input, ' / '), said(r.output, ' ')].filter(Boolean).join(' → '), said(r.meaning)].filter(Boolean).join(' | ');
  const cellsHtml = (cells: Cell[]) => `<table cellpadding="0" cellspacing="0" style="margin:6px 0 0;font-size:14px;color:${ink}">` + cells.map((c) =>
    `<tr valign="top"><td style="padding:2px 14px 2px 0;color:${faint};white-space:nowrap">${esc(c.label)}</td><td style="padding:2px 0">${c.now.map(bitHtml).join('')}`
    + `${c.was ? `<div style="color:${faint}">before: ${c.was.map(bitHtml).join('')}</div>` : ''}</td></tr>`).join('') + '</table>';
  /** What the email calls a part, over its box. */
  const headOf = (p: Part) => (p.cells ? 'Character Entry' : p.row ? p.title.replace(/^Glossary row/, 'Glossary Row') : p.title);
  const say = (p: Part) => `<span style="color:${colourOf(p)}">${word(p)}</span>`;
  const box = (inner: string, margin = '0') => `<div style="border:1px solid ${line};border-radius:6px;padding:10px 14px;margin:${margin}">${inner}</div>`;
  /** Beside the drawing's box: the character entry's and the areas', which say their decision once when it's the same for all. */
  const besideOf = (g: GlyphSummary) => {
    const entry = g.parts.find((p) => p.cells), areas = g.parts.filter((p) => p.area), one = new Set(areas.map(word)).size === 1;
    const areaName = (p: Part) => p.area + (p.gone ? ' (taken out)' : g.status === 'changed' ? ' (added)' : '');
    return { used: [entry, ...areas], entry, areas, one, areaName, areaHead: `Area${areas.length === 1 ? '' : 's'}` };
  };
  const besideHtml = ({ entry, areas, one, areaName, areaHead }: ReturnType<typeof besideOf>) => [
    entry ? `<p style="margin:0"><strong>${headOf(entry)}</strong>${entry.gone ? ' (taken out)' : ''}: ${say(entry)}</p>` + cellsHtml(entry.cells!) : '',
    areas.length ? `<p style="margin:0"><strong>${areaHead}</strong>${one ? `: ${say(areas[0])}` : ''}</p>`
      + areas.map((p) => `<p style="margin:4px 0 0;font-size:14px">${esc(areaName(p))}${one ? '' : `: ${say(p)}`}</p>`).join('') : ''
  ].filter(Boolean).map((x, i) => box(x, i ? '10px 0 0' : '0')).join('');
  /** A part's own card: its name and decision, then what it says: a glossary row, or a character entry's fields. */
  const partHtml = (p: Part) => box(`<p style="margin:0"><strong>${esc(headOf(p))}</strong>${p.gone ? ' (taken out)' : ''}: ${say(p)}</p>`
    + (p.cells?.length ? cellsHtml(p.cells) : '') + (p.row ? rowHtml(p.row) : '')
    + (p.note?.trim() ? `<p style="margin:10px 0 0"><strong>Notes:</strong> ${html(p.note)}</p>` : ''), '12px 0 0');
  const partText = (p: Part) => [`  ${headOf(p)}${p.gone ? ' (taken out)' : ''}: ${word(p)}`, ...(p.cells ?? []).map((c) => `    ${c.label}: ${said(c.now)}${c.was ? ` (before: ${said(c.was)})` : ''}`),
    ...(p.row ? [`    ${p.row.section}`, ...(p.row.was ? [`    Before: ${rowText(p.row.was)}`, `    After: ${rowText(p.row.now)}`] : [`    ${rowText(p.row.now)}`])] : []),
    ...(p.note?.trim() ? `Notes: ${p.note.trim()}`.split('\n').filter(Boolean).map((l) => '    ' + l) : [])];
  const card = (g: GlyphSummary) => {
    const img = g.svg ? o.image?.(g.glyph) ?? null : null, drawing = g.parts.find((p) => p.title === 'Drawing');
    // its name and Chinese spellings; the Latin ones are the character entry's to say
    const title = [g.glyph, ...g.typed.split(' · ').filter((x) => /[^\x00-\x7f]/.test(x))].join(' · ');
    // a rejected glyph: all that was rejected first, then why
    const last = standing(g) === 'rejected', lead = last ? 'Notes:' : '';
    const beside = besideOf(g), right = besideHtml(beside);
    // a drawing the request leaves alone is in the font already: Approved, with a word that it isn't changed
    const kept = !drawing && !!g.svg && g.status === 'changed', design = drawing ?? (kept ? { title: 'Drawing', kept } : null);
    const left = box(`<p style="margin:0 0 8px"><strong>Glyph Design</strong>${design ? `: ${say(design)}` : ''}</p>`
      + (img ? `<p style="margin:0"><img src="${esc(img.src)}" width="${Math.round(img.width)}" height="${Math.round(img.height)}" alt="${esc(g.glyph)}" style="display:block;border:0"></p>` : '')
      + (drawing ? '' : `<p style="margin:10px 0 0;font-size:13px;color:${faint}">The drawing isn't changed.</p>`));
    const notes = [g.note.trim() ? `<p style="margin:12px 0 0">${lead ? `<strong>${lead}</strong> ` : ''}${html(g.note)}</p>` : '', exampleHtml(g.glyph, g.example)];
    const rows = g.parts.filter((p) => p !== drawing && !beside.used.includes(p)).map(partHtml);
    const notesText = [...(lead && g.note.trim() ? `${lead} ${g.note.trim()}` : g.note.trim()).split('\n').filter(Boolean).map((l) => '  ' + l), ...exampleText(g.example)];
    const partsText = [...(beside.entry ? partText(beside.entry) : []), ...(beside.areas.length ? [`  ${beside.areaHead}: ${beside.areas.map((p) => `${beside.areaName(p)}: ${word(p)}`).join(', ')}`] : []),
      ...g.parts.filter((p) => p !== beside.entry && detailed(p)).flatMap(partText)];
    return {
      html: [
        `<div style="border:1px solid ${line};border-radius:6px;padding:14px 18px;margin:0 0 14px">`,
        `<p style="margin:0 0 2px;font-size:18px;color:${ink}"><strong>${esc(title)}</strong></p>`,
        `<p style="margin:0 0 8px;font-size:13px;color:${faint}">${esc(what(g))}</p>`,
        `<table cellpadding="0" cellspacing="0" width="100%" style="font-size:15px;color:${ink}"><tr valign="top"><td width="150" style="width:150px;padding:0 10px 0 0">${left}</td><td>${right}</td></tr></table>`,
        ...(last ? [...rows, ...notes] : [...notes, ...rows]),
        '</div>'
      ].filter(Boolean).join(''),
      text: [`- ${title} (${what(g)}): ${decisionText(g)}`, ...(last ? [...partsText, ...notesText] : [...notesText, ...partsText])].join('\n')
    };
  };
  const heading = (t: string) => `<p style="margin:20px 0 10px;font-size:17px;color:${ink}"><strong>${esc(t)}</strong></p>`;
  const parts: string[] = [], texts: string[] = [];
  for (const [st, t] of [['approved', APPROVED], ['partial', PARTIAL], ['rejected', REJECTED], ['feedback', FEEDBACK_HEAD], ['open', OPEN]] as const) {
    const gs = glyphs.filter((g) => standing(g) === st);
    if (!gs.length) continue;
    parts.push(heading(t));
    texts.push(`${t}:`);
    for (const g of gs) { const c = card(g); parts.push(c.html); texts.push(c.text); }
  }
  if (others.length || s.otherNote.trim()) {
    parts.push([
      `<div style="border:1px solid ${line};border-radius:6px;padding:14px 18px;margin:14px 0">`,
      `<p style="margin:0 0 8px;font-size:18px;color:${ink}"><strong>Other changes</strong></p>`,
      s.otherNote.trim() ? `<p style="margin:10px 0 0">${html(s.otherNote)}</p>` : '',
      ...others.map(partHtml),
      '</div>'
    ].filter(Boolean).join(''));
    texts.push(['Other changes:', ...s.otherNote.trim().split('\n').filter(Boolean).map((l) => '  ' + l), ...others.flatMap((p) => { const [head, ...rest] = partText(p); return [`- ${head.trim()}`, ...rest]; })].join('\n'));
  }
  const next = s.kept
    ? 'The changes I approved go into the next release candidate. You can go on changing them in your draft: what you change from now on goes in a new request, on top of this one.'
    : '';
  const out = `<div style="font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:1.5;color:${ink};max-width:620px">`
    + `<p style="margin:0 0 12px">${esc(greet(o.name))}</p><p style="margin:0 0 16px">${esc(opening)}</p>`
    + (o.reply.trim() ? `<p style="margin:0 0 16px">${html(o.reply)}</p>` : '')
    + parts.join('')
    + (next ? `<p style="margin:16px 0 0">${esc(next)}</p>` : '')
    + `<p style="margin:12px 0 0"><a href="${esc(link)}" style="color:#1d5fa8">See your Change Requests</a></p>`
    + `<p style="margin:16px 0 0">${esc(REVIEW_THANKS)}</p><p style="margin:12px 0 0">${REVIEW_SIGN_OFF.map(esc).join('<br>')}</p></div>`;
  const text = [greet(o.name), '', opening, '', ...(o.reply.trim() ? [o.reply.trim(), ''] : []), ...texts.flatMap((t) => [t, '']),
    ...(next ? [next, ''] : []), `See your Change Requests: ${link}`, '', REVIEW_THANKS, '', ...REVIEW_SIGN_OFF, ''].join('\n');
  return { subject, html: out, text };
}

/** A glyph's drawing as a PNG for the email (email apps show no SVG), `px` tall (more where its strokes reach past its
 *  frame), in the email's ink. Browser only. */
export async function drawGlyph(svg: string, px = 72): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = 2, p = parseSvg(svg);
  if (!p) throw new Error("The glyph's drawing couldn't be read");
  // a fresh root in the email's ink, as SvgText draws it: the file's own root can say fill="none" (its paths use currentColor)
  const was = p.viewBox.split(/[\s,]+/).map(Number), box = frameWithInk(was, p.inner), [, , vw, vh] = box;
  const inked = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" width="${vw || 1000}" height="${vh || 1000}" color="#2b2724" fill="#2b2724">${p.inner}</svg>`;
  const url = URL.createObjectURL(new Blob([inked], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error("The glyph's drawing couldn't be read")); img.src = url; });
    const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
    const h = Math.round(px * scale * (was[3] ? vh / was[3] : 1)), w = Math.round(h * ratio);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("The glyph couldn't be drawn"))), 'image/png'));
    return { blob, width: w / scale, height: h / scale };
  } finally { URL.revokeObjectURL(url); }
}
