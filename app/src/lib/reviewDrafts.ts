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
export type Part = { title: string; kept: boolean; open?: boolean; feedback?: boolean };
export type GlyphSummary = {
  glyph: string; typed: string; status: 'added' | 'changed' | 'deleted';
  /** The request's drawing (for a glyph it takes out, the one it had), or null when the glyph's drawing didn't change. */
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
/** The email as the dialog sends it. */
export type Outgoing = { from: string; to: string; bcc: string[]; subject: string; html: string; text: string };

export const BUILDER_URL = 'https://builder.jianzipufont.com';
export const REVIEW_THANKS = 'Thank you again for your work on the font. Reply to this email if you have any questions.';
export const REVIEW_SIGN_OFF = ['Best,', 'Nancy'];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const html = (s: string) => esc(s.trim()).replace(/\n/g, '<br>');

const APPROVED = 'Approved', REJECTED = 'Not approved this time', FEEDBACK = 'Feedback', OPEN = 'Still deciding';
/** The email's heading over the glyphs with feedback (each card then says Feedback). */
const FEEDBACK_HEAD = 'No decision yet (have feedback)';
/** Where a glyph stands: feedback (on some of it), open (some not decided yet), approved (all of it), rejected (some or
 *  all of it not approved). */
export function standing(g: Pick<GlyphSummary, 'parts'>): 'approved' | 'rejected' | 'feedback' | 'open' {
  if (g.parts.some((p) => p.feedback)) return 'feedback';
  if (g.parts.some((p) => p.open)) return 'open';
  return g.parts.every((p) => p.kept) ? 'approved' : 'rejected';
}
const list = (ps: Part[]) => ps.map((p) => p.title.toLowerCase()).join(', ');
/** A glyph's decision in words: "Approved", "Not approved this time", "Feedback", "Still deciding",
 *  or its parts each way ("Approved: drawing. Feedback: character entry."). */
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
/** The glyphs the email gives a card: a note, an example, or not simply approved. */
export const carded = (g: GlyphSummary) => !!(g.note.trim() || g.example?.trim() || standing(g) !== 'approved');
const what = (g: GlyphSummary) => g.status === 'added' ? 'a new glyph' : g.status === 'deleted' ? 'taken out' : 'changed';
/** How to greet them: their name, unless it's an email address. */
const greet = (name: string | undefined) => `Hi${name && !name.includes('@') ? ' ' + name.trim() : ''},`;

export function reviewSubject(s: Pick<ReviewSummary, 'kept' | 'rest'>, title: string) {
  if (s.rest) return `An update on your Change Request: ${title}`;
  return s.kept ? `Reviewed: ${title}` : `Not taken this time: ${title}`;
}

/** The email to a request's author once decisions are saved, in four parts: Approved (a line, and a card for one with a
 *  note or example), Not approved this time, No decision yet (have feedback) and Still deciding (a card each: its drawing, the decision, the
 *  note, the example; an undecided glyph only with a note or example); then the other changes and where to see it.
 *  With `rest`, it says the review goes on. */
export function reviewEmail(s: ReviewSummary, o: { name?: string; title: string; reply: string; requestId: string; image?: (key: string) => MailImage | null }): { subject: string; html: string; text: string } {
  const ink = '#2b2724', muted = '#5c5650', faint = '#78716a', line = '#ddd8d1', red = '#a3352b', green = '#2f6b3a';
  const subject = reviewSubject(s, o.title);
  const link = `${BUILDER_URL}/requests#${o.requestId}`;
  // a glyph still undecided goes in only with something to say (a note or an example): Feedback is for the rest
  const told = (g: GlyphSummary) => standing(g) !== 'open' || !!(g.note.trim() || g.example?.trim());
  const glyphs = s.glyphs.filter(told);
  const others = s.others.some((p) => !p.open || p.feedback) || s.otherNote.trim() ? s.others : [];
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
  const card = (g: GlyphSummary) => {
    const img = g.svg ? o.image?.(g.glyph) ?? null : null, st = standing(g);
    const title = [g.glyph, g.typed].filter(Boolean).join(' · ');
    const colour = st === 'approved' ? green : st === 'rejected' && g.parts.every((p) => !p.kept) ? red : ink;
    return {
      html: [
        `<div style="border:1px solid ${line};border-radius:6px;padding:14px 18px;margin:0 0 14px">`,
        `<p style="margin:0 0 2px;font-size:18px;color:${ink}"><strong>${esc(title)}</strong></p>`,
        `<p style="margin:0 0 8px;font-size:13px;color:${faint}">${esc(what(g))}</p>`,
        img ? `<p style="margin:0 0 10px"><img src="${esc(img.src)}" width="${Math.round(img.width)}" height="${Math.round(img.height)}" alt="${esc(g.glyph)}" style="display:block;border:0"></p>` : '',
        `<p style="margin:0 0 10px;color:${colour}"><strong>${esc(decisionText(g))}</strong></p>`,
        g.note.trim() ? `<p style="margin:0">${html(g.note)}</p>` : '',
        exampleHtml(g.glyph, g.example),
        '</div>'
      ].filter(Boolean).join(''),
      text: [`- ${title} (${what(g)}): ${decisionText(g)}`, ...g.note.trim().split('\n').filter(Boolean).map((l) => '  ' + l), ...exampleText(g.example)].join('\n')
    };
  };
  const heading = (t: string) => `<p style="margin:20px 0 10px;font-size:17px;color:${ink}"><strong>${esc(t)}</strong></p>`;
  const parts: string[] = [], texts: string[] = [];
  const approved = glyphs.filter((g) => standing(g) === 'approved');
  if (approved.length) {
    const plain = approved.filter((g) => !carded(g)).map((g) => g.typed ? `${g.glyph} (${g.typed})` : g.glyph);
    parts.push(heading(APPROVED));
    texts.push(`${APPROVED}:`);
    if (plain.length) { parts.push(`<p style="margin:0 0 14px">${esc(plain.join(', '))}</p>`); texts.push(plain.join(', ')); }
    for (const g of approved.filter(carded)) { const c = card(g); parts.push(c.html); texts.push(c.text); }
  }
  for (const [st, t] of [['rejected', REJECTED], ['feedback', FEEDBACK_HEAD], ['open', OPEN]] as const) {
    const gs = glyphs.filter((g) => standing(g) === st);
    if (!gs.length) continue;
    parts.push(heading(t));
    texts.push(`${t}:`);
    for (const g of gs) { const c = card(g); parts.push(c.html); texts.push(c.text); }
  }
  if (others.length || s.otherNote.trim()) {
    const word = (p: Part) => (p.feedback ? FEEDBACK.toLowerCase() : p.open ? OPEN.toLowerCase() : p.kept ? APPROVED.toLowerCase() : REJECTED.toLowerCase());
    const col = (p: Part) => (p.open ? muted : p.kept ? green : red);
    parts.push([
      `<div style="border:1px solid ${line};border-radius:6px;padding:14px 18px;margin:14px 0">`,
      `<p style="margin:0 0 8px;font-size:18px;color:${ink}"><strong>Other changes</strong></p>`,
      ...others.map((p) => `<p style="margin:0 0 4px;color:${muted}">${esc(p.title)}: <span style="color:${col(p)}">${word(p)}</span></p>`),
      s.otherNote.trim() ? `<p style="margin:10px 0 0">${html(s.otherNote)}</p>` : '',
      '</div>'
    ].filter(Boolean).join(''));
    texts.push(['Other changes:', ...others.map((p) => `- ${p.title}: ${word(p)}`),
      ...s.otherNote.trim().split('\n').filter(Boolean).map((l) => '  ' + l)].join('\n'));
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

/** A glyph's drawing as a PNG for the email (email apps show no SVG), `px` tall, in the email's ink. Browser only. */
export async function drawGlyph(svg: string, px = 72): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = 2, p = parseSvg(svg);
  if (!p) throw new Error("The glyph's drawing couldn't be read");
  // a fresh root in the email's ink, as SvgText draws it: the file's own root can say fill="none" (its paths use currentColor)
  const [, , vw, vh] = p.viewBox.split(/[\s,]+/).map(Number);
  const inked = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${p.viewBox}" width="${vw || 1000}" height="${vh || 1000}" color="#2b2724" fill="#2b2724">${p.inner}</svg>`;
  const url = URL.createObjectURL(new Blob([inked], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error("The glyph's drawing couldn't be read")); img.src = url; });
    const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
    const h = px * scale, w = Math.round(h * ratio);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("The glyph couldn't be drawn"))), 'image/png'));
    return { blob, width: w / scale, height: h / scale };
  } finally { URL.revokeObjectURL(url); }
}
