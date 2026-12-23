// The font page's feedback (supabase/006–009): one row per message in the `feedback` table, its
// pictures in the private `feedback` bucket. Admins read and update them from Review › Feedback;
// messages come in only through the feedback Edge Function.
import type { SupabaseClient } from '@supabase/supabase-js';

export type FeedbackStatus = 'new' | 'read' | 'wip' | 'need_info' | 'ticket' | 'wont_do' | 'next' | 'done';
export type FeedbackKind = 'row' | 'page' | 'contact' | 'request' | 'comment';
export type Feedback = {
  id: string; created_at: string; updated_at: string; status: FeedbackStatus; kind: FeedbackKind;
  glossary_row: string | null; link: string | null; message: string; name: string | null; email: string | null;
  pictures: string[]; ticket: string | null; note: string | null;
  upcoming_id: string | null; details: Record<string, unknown> | null;
  /** Filled in by an admin (supabase/012): the glossary row it's about or became (its id, r7kq2m), what to type to
   *  write it (k3 勾三), and words for the sender in the update email (the note stays the admins' own). */
  glossary_id: string | null; example: string | null; comments: string | null;
};

export const TABLE = 'feedback';
export const BUCKET = 'feedback';

/** In the order the status menu lists them. A ticket is a link of its own, whatever the status: `ticket`
 *  stays in the database's list (006) for messages set to it before, but the menu doesn't offer it. */
export const STATUSES: FeedbackStatus[] = ['new', 'read', 'need_info', 'wip', 'next', 'done', 'wont_do'];
export const STATUS_LABEL: Record<FeedbackStatus, string> = {
  new: 'New', read: 'Read', need_info: 'Need info', wip: 'WIP', ticket: 'Ticket (old status)', next: 'In next release', done: 'Done', wont_do: "Won't do"
};
/** The pill each status shows (app.css .pill.*): colour + icon + word. */
export const STATUS_PILL: Record<FeedbackStatus, 'info' | 'draft' | 'saved' | ''> = {
  new: 'info', read: '', need_info: 'draft', wip: 'draft', ticket: 'saved', next: 'info', done: 'saved', wont_do: ''
};
/** Still yours to deal with: the Show menu's first choice, Open. */
export const OPEN: FeedbackStatus[] = ['new', 'read', 'need_info'];
export const KIND_LABEL: Record<FeedbackKind, string> = {
  row: 'Glossary row', page: 'The page', contact: 'Contact me', request: 'Character request', comment: 'Comment on a draft'
};
/** The Table view's Type column. */
export const TYPE_LABEL: Record<FeedbackKind, string> = {
  row: 'Glossary row feedback', request: 'New request', page: 'Page feedback', contact: 'Contact', comment: 'Comment on a draft'
};

const detail = (f: Pick<Feedback, 'details'>, k: string) => { const d = f.details ?? {}; return typeof d[k] === 'string' ? (d[k] as string).trim() : ''; };
/** A glossary row's message names it as the page wrote it: "n · 中文 · ASCII · pinyin (section)". */
const rowPart = (f: Pick<Feedback, 'glossary_row'>, i: number) => (f.glossary_row ?? '').split(' · ')[i]?.trim() ?? '';
/** The character a message is about, in 中文: a request's, a glossary row's, a comment's. */
export function zhOfMessage(f: Pick<Feedback, 'kind' | 'details' | 'glossary_row'>): string {
  if (f.kind === 'request') return detail(f, 'zh');
  if (f.kind === 'row') return rowPart(f, 1);
  if (f.kind === 'comment') return detail(f, 'about').split(' · ')[0];
  return '';
}
/** Its pinyin, where the message has one. */
export function pinyinOfMessage(f: Pick<Feedback, 'kind' | 'details' | 'glossary_row'>): string {
  if (f.kind === 'request') return detail(f, 'pinyin');
  if (f.kind === 'row') return rowPart(f, 3).replace(/\s*\(.*\)$/, '');
  return '';
}
/** Where the sender saw it (a request's "seen"). */
export const sourceOf = (f: Pick<Feedback, 'details'>) => detail(f, 'seen');

/** A message's id as you'd write it in a note ("dup of feedback #a1b2c3d4"): its first 8 characters. */
export const shortId = (id: string) => id.slice(0, 8);

/** What a message is about, in one line. */
export function aboutOf(f: Pick<Feedback, 'kind' | 'glossary_row' | 'details' | 'upcoming_id'>): string {
  const d = f.details ?? {};
  const s = (k: string) => (typeof d[k] === 'string' ? (d[k] as string).trim() : '');
  if (f.kind === 'row') return f.glossary_row ?? '';
  if (f.kind === 'request') return [s('zh'), s('pinyin')].filter(Boolean).join(' · ');
  if (f.kind === 'comment') return s('about') || f.upcoming_id || '';
  return '';
}

/** Who sent a message, as the From menu lists them: their email (lower case), else the name they gave, else nobody (''). */
export function senderOf(f: Pick<Feedback, 'email' | 'name'>): string {
  const email = (f.email ?? '').trim().toLowerCase();
  return email || (f.name ?? '').trim();
}

/** Everyone who sent a message, most messages first (then by name): the From menu's choices. `label`: email, or name. */
export function senders(list: Pick<Feedback, 'email' | 'name'>[]): { key: string; label: string; n: number }[] {
  const by = new Map<string, { key: string; label: string; n: number }>();
  for (const f of list) {
    const key = senderOf(f);
    if (!key) continue;
    const s = by.get(key) ?? { key, label: (f.email ?? '').trim() || key, n: 0 };
    s.n++;
    by.set(key, s);
  }
  return [...by.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
}

/** Where a message stands, in an update to the person who sent it (the inbox's own words are for admins). */
export const STATUS_FOR_SENDER: Record<FeedbackStatus, string> = {
  new: 'received', read: 'received', need_info: 'I need a little more from you', wip: 'in progress', ticket: 'in progress',
  next: 'in the next release of the font', done: 'done', wont_do: "not something I'll change"
};

/** A mailto: link to write a sender an update on their messages: each one, oldest first, with what it was about and where
 *  it stands. Null when they left no email. */
export const UPDATE_SUBJECT = 'Updates on your JianZiPu Font feedback';
export const UPDATE_INTRO = 'Thank you for your feedback on the JianZiPu font. Here are some updates to your requests.';
export const UPDATE_THANKS = 'Thank you again for your help with the font. Let me know if you have any questions or comments.';
export const UPDATE_SIGN_OFF = ['Best,', 'Nancy'];
/** Who an update is from, and who gets a copy, until you change them (the address replies go to is the From). */
export const UPDATE_FROM = 'hi@jianzipufont.com';
export const UPDATE_BCC = 'hi@jianzipufont.com';
/** The domain verified in Resend: it sends only from addresses there. */
export const MAIL_DOMAIN = 'jianzipufont.com';
/** The address in "Name <a@b.c>" or "a@b.c", or null when it isn't one. */
export function addressIn(s: string): string | null {
  const m = s.trim().match(/^(?:[^<>]*<\s*([^<>\s]+@[^<>\s]+\.[^<>\s]+)\s*>|([^<>\s]+@[^<>\s]+\.[^<>\s]+))$/);
  return m ? (m[1] ?? m[2]) : null;
}
/** Whether Resend can send from it: an address at MAIL_DOMAIN. */
export const fromOurDomain = (from: string) => (addressIn(from) ?? '').toLowerCase().endsWith('@' + MAIL_DOMAIN);
/** A comma- or space-separated list of addresses: the ones that are addresses, and the words that aren't. */
export function addressList(s: string): { ok: string[]; bad: string[] } {
  const parts = s.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
  return { ok: parts.filter((x) => addressIn(x)), bad: parts.filter((x) => !addressIn(x)) };
}
/** The address an update goes to: the first email among the messages; null when they left none. */
export const recipientOf = (list: Pick<Feedback, 'email'>[]) => list.find((f) => (f.email ?? '').trim())?.email?.trim() ?? null;
/** Everyone the messages are from, by email (case aside), in the order they come. */
export const recipientsOf = (list: Pick<Feedback, 'email'>[]) => {
  const out = new Map<string, string>();
  for (const f of list) { const e = (f.email ?? '').trim(); if (e && !out.has(e.toLowerCase())) out.set(e.toLowerCase(), e); }
  return [...out.values()];
};
const nameOf = (list: Pick<Feedback, 'name'>[]) => list.find((f) => (f.name ?? '').trim())?.name?.trim() ?? '';
export const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const oldestFirst = <T extends Pick<Feedback, 'created_at'>>(list: T[]) => [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));
const aboutLine = (f: Pick<Feedback, 'kind' | 'glossary_row' | 'details' | 'upcoming_id' | 'message'>) => aboutOf(f) || f.message.trim().split('\n')[0].slice(0, 80);

/** What the update email shows for a message's glossary row and example: the row's name and its link on the font page,
 *  and the example drawn (a PNG on the web, with its size in CSS pixels). */
export type MailExtras = {
  /** A message's glossary row: its name and link (a message in the next release: on /vnext). */
  row?: (id: string, f: Feedback) => { label: string; url: string } | null;
  /** A message's example drawn (in the font for its status). */
  image?: (example: string, f: Feedback) => { src: string; width: number; height: number } | null;
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** The update email: to the sender, a card per message (oldest first) with what they sent, where it stands, its example
 *  drawn, its glossary row and your comments; as HTML (styles inline, for email apps) and as plain text. */
export function updateEmail(list: Feedback[], extras: MailExtras = {}): { to: string | null; subject: string; html: string; text: string } {
  const name = nameOf(list), ink = '#2b2724', muted = '#5c5650', faint = '#78716a', line = '#ddd8d1';
  const cards: string[] = [], texts: string[] = [];
  for (const f of oldestFirst(list)) {
    const zh = zhOfMessage(f), py = pinyinOfMessage(f);
    const title = [zh, py].filter(Boolean).join(' · ') || aboutLine(f);
    const what = f.kind === 'request' ? 'your request' : f.kind === 'row' ? 'your note on its glossary row' : 'your message';
    const row = f.glossary_id ? extras.row?.(f.glossary_id, f) ?? null : null;
    const img = f.example?.trim() ? extras.image?.(f.example.trim(), f) ?? null : null;
    const soon = f.status === 'next';
    const said = f.message.trim().length > 240 ? f.message.trim().slice(0, 240) + '…' : f.message.trim();
    const comments = (f.comments ?? '').trim();
    cards.push([
      `<div style="border:1px solid ${line};border-radius:6px;padding:14px 18px;margin:0 0 14px">`,
      `<p style="margin:0 0 2px;font-size:18px;color:${ink}"><strong>${esc(title)}</strong></p>`,
      `<p style="margin:0 0 8px;font-size:13px;color:${faint}">${esc(what)} of ${esc(day(f.created_at))}</p>`,
      said ? `<p style="margin:0 0 10px;font-size:14px;color:${muted};font-style:italic">“${esc(said).replace(/\n/g, '<br>')}”</p>` : '',
      `<p style="margin:0 0 10px"><strong>Where it stands:</strong> ${esc(STATUS_FOR_SENDER[f.status] ?? f.status)}</p>`,
      img ? `<p style="margin:0 0 4px">${soon ? 'In the next release, type' : 'Type'} <code style="font-family:Menlo,Consolas,monospace;background:#f2efe9;padding:1px 4px;border-radius:3px">${esc(f.example!.trim())}</code> to write:</p>`
        + `<p style="margin:0 0 10px"><img src="${esc(img.src)}" width="${Math.round(img.width)}" height="${Math.round(img.height)}" alt="${esc(f.example!.trim())}" style="display:block;border:0"></p>` : '',
      row ? `<p style="margin:0 0 10px"><a href="${esc(row.url)}" style="color:#1d5fa8">${esc(row.label)} in the ${soon ? "next release's " : ''}glossary</a></p>` : '',
      comments ? `<p style="margin:0">${esc(comments).replace(/\n/g, '<br>')}</p>` : '',
      '</div>'
    ].filter(Boolean).join(''));
    texts.push([`- ${title} (${what} of ${day(f.created_at)}): ${STATUS_FOR_SENDER[f.status] ?? f.status}`,
      ...(f.example?.trim() ? [`  ${soon ? 'In the next release, type' : 'Type'} ${f.example.trim()}`] : []),
      ...(row ? [`  ${row.label} in the ${soon ? "next release's " : ''}glossary: ${row.url}`] : []),
      ...(comments ? comments.split('\n').map((l) => '  ' + l) : [])].join('\n'));
  }
  const hi = `Hi${name ? ' ' + name : ''},`;
  const html = `<div style="font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:1.5;color:${ink};max-width:620px">`
    + `<p style="margin:0 0 12px">${esc(hi)}</p><p style="margin:0 0 16px">${esc(UPDATE_INTRO)}</p>${cards.join('')}`
    + `<p style="margin:16px 0 0">${esc(UPDATE_THANKS)}</p><p style="margin:12px 0 0">${UPDATE_SIGN_OFF.map(esc).join('<br>')}</p></div>`;
  const text = [hi, '', UPDATE_INTRO, '', ...texts, '', UPDATE_THANKS, '', ...UPDATE_SIGN_OFF, ''].join('\n');
  return { to: recipientOf(list), subject: UPDATE_SUBJECT, html, text };
}


/** The messages grouped by who gets the update: by email (case aside), in the order they come; the messages with no
 *  email together at the end, under `to: null`. */
export function byRecipient<T extends Pick<Feedback, 'email'>>(list: T[]): { key: string; to: string | null; list: T[] }[] {
  const out = new Map<string, { key: string; to: string | null; list: T[] }>();
  for (const f of list) {
    const e = (f.email ?? '').trim(), key = e.toLowerCase() || '\u0000none';
    if (!out.has(key)) out.set(key, { key, to: e || null, list: [] });
    out.get(key)!.list.push(f);
  }
  const none = out.get('\u0000none');
  out.delete('\u0000none');
  return [...out.values(), ...(none ? [none] : [])];
}

/** A line added to your note: on a new line after what's there. */
export const withNoteLine = (note: string | null, line: string) => ((note ?? '').trim() ? `${(note ?? '').trim()}\n${line}` : line);
/** The line Send now adds to each message's note. */
export const emailedLine = (when: Date = new Date()) => `Emailed an update on ${day(when.toISOString())}`;
/** The line closing a message as a duplicate adds to its note. */
export const duplicateLine = (of: Pick<Feedback, 'id'>) => `Duplicate of #${shortId(of.id)}`;
/** The message a note says this one duplicates (its short id), or null. */
export const duplicateOf = (f: Pick<Feedback, 'note'>) => (f.note ?? '').match(/Duplicate of #([0-9a-f]{6,})/i)?.[1]?.toLowerCase() ?? null;
/** Closing a message as a duplicate of another: Won't do, and the line in its note. */
export const closeAsDuplicate = (f: Pick<Feedback, 'note'>, of: Pick<Feedback, 'id'>): FeedbackPatch => ({ status: 'wont_do', note: withNoteLine(f.note, duplicateLine(of)) });

const whoKey = (f: Pick<Feedback, 'email' | 'name'>) => senderOf(f).trim().toLowerCase();
/** Who else asked for a message's glossary row (`glossaryId`, by default its own): `others`, each other person (by
 *  email, else name; someone who left neither is one each) with their messages on it; `mine`, the same person's other
 *  messages on it that aren't closed as duplicates, oldest first. Empty when it has no row. */
export function alsoAsked(all: Feedback[], f: Feedback, glossaryId: string | null = f.glossary_id): { others: { who: string; list: Feedback[] }[]; mine: Feedback[] } {
  if (!glossaryId) return { others: [], mine: [] };
  const me = whoKey(f), same = all.filter((x) => x.id !== f.id && x.glossary_id === glossaryId);
  const others = new Map<string, { who: string; list: Feedback[] }>();
  for (const x of same) {
    const k = whoKey(x);
    if (k && k === me) continue;
    const key = k || x.id;
    if (!others.has(key)) others.set(key, { who: senderOf(x) || 'someone who left no email', list: [] });
    others.get(key)!.list.push(x);
  }
  const mine = me ? same.filter((x) => whoKey(x) === me && !duplicateOf(x)).sort((a, b) => a.created_at.localeCompare(b.created_at)) : [];
  return { others: [...others.values()], mine };
}

/** A request's details other than its 中文 and pinyin (where it was seen…), as label/value pairs. */
export function otherDetails(f: Pick<Feedback, 'details'>): [string, string][] {
  return Object.entries(f.details ?? {})
    .filter(([k, v]) => !['zh', 'pinyin', 'about'].includes(k) && v != null && String(v).trim())
    .map(([k, v]) => [k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), typeof v === 'string' ? v : JSON.stringify(v)]);
}

/** Every message, newest first. */
export async function allFeedback(c: SupabaseClient): Promise<Feedback[]> {
  const { data, error } = await c.from(TABLE)
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(/relation .*feedback.* does not exist/.test(error.message) ? 'Supabase has no feedback table yet: run supabase/006_feedback.sql.' : error.message);
  return ((data ?? []) as Feedback[]).map((f) => ({ ...f, kind: f.kind ?? 'page', pictures: f.pictures ?? [] }));
}

/** Whether the table has the Table view's columns (supabase/012_feedback_table.sql): read from a message, as `select *` gives them. */
export const hasTableColumns = (list: Feedback[]) => !list.length || 'glossary_id' in list[0];

export type FeedbackPatch = Partial<Pick<Feedback, 'status' | 'ticket' | 'note' | 'upcoming_id' | 'glossary_id' | 'example' | 'comments'>>;
/** Change its status, ticket link, your note, its glossary row, example or comments; returns the row as saved. */
export async function updateFeedback(c: SupabaseClient, id: string, patch: FeedbackPatch): Promise<Feedback> {
  const { data, error } = await c.from(TABLE).update(patch).eq('id', id).select().single();
  if (error) throw new Error(/glossary_id|example|comments/.test(error.message) && /column/.test(error.message)
    ? 'Supabase\'s feedback table has no glossary ID, example or comments yet: run supabase/012_feedback_table.sql.'
    : /feedback_status/.test(error.message) && patch.status === 'next' ? 'Supabase doesn\'t know the status In next release yet: run supabase/013_feedback_next.sql.' : error.message);
  return data as Feedback;
}

/** An update to send: from, to one person, a copy to `bcc`, on the messages `ids` (the function checks they are that
 *  person's). */
/** `ids`: the feedback messages it's about; or `request`: the Change Request it's about (Review's Save decisions), to its author. */
export type UpdateToSend = { from: string; to: string; bcc: string[]; subject: string; html: string; text: string; ids: string[]; request?: string };
/** The Edge Function that sends an update through Resend (supabase/functions/send-update), for admins. */
export const SEND_FUNCTION = 'send-update';
/** Send an update by email; throws with the reason it wasn't sent. */
export async function sendUpdate(c: SupabaseClient, mail: UpdateToSend): Promise<void> {
  const { error } = await c.functions.invoke(SEND_FUNCTION, { body: mail });
  if (!error) return;
  const res = (error as { context?: unknown }).context;
  if (res instanceof Response) {
    if (res.status === 404) throw new Error(`Supabase has no ${SEND_FUNCTION} function yet: deploy it (supabase functions deploy ${SEND_FUNCTION}), then send again.`);
    const why = await res.json().then((j: { error?: string }) => j.error, () => null);
    throw new Error(why ? `Not sent: ${why}` : `Not sent: the ${SEND_FUNCTION} function answered HTTP ${res.status}.`);
  }
  throw new Error(`Not sent: couldn't reach the ${SEND_FUNCTION} function (${error.message}).`);
}

/** A message's pictures as local blob: URLs, path → URL (the bucket is private, and the Builder's
 *  content policy loads images only from itself, so they come down through the Supabase client).
 *  A picture that can't be read is left out. Revoke the URLs (URL.revokeObjectURL) when done. */
export async function pictureBlobs(c: SupabaseClient, paths: string[]): Promise<Record<string, string>> {
  const got = await Promise.all(paths.map(async (p) => {
    const { data, error } = await c.storage.from(BUCKET).download(p);
    return error || !data ? null : ([p, URL.createObjectURL(data)] as const);
  }));
  if (paths.length && got.every((g) => !g)) throw new Error('none of them could be read');
  return Object.fromEntries(got.filter((g) => !!g));
}
