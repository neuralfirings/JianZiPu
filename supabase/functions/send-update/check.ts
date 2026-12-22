// What the send-update function takes (index.ts): an update email an admin wrote in the Builder's Review › Feedback,
// to the person who sent the messages it's about. Pure, so deno test can check it.

export const LIMITS = { html: 400_000, text: 60_000, subject: 200, bcc: 5, ids: 100 };
const ADDRESS = /^[^<>\s@,;]+@[^<>\s@,;]+\.[^<>\s@,;]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The address in "Name <a@b.c>" or "a@b.c", or null. */
export function addressIn(s: string): string | null {
  const t = s.trim(), m = t.match(/^[^<>]*<\s*([^<>\s]+)\s*>$/);
  const a = m ? m[1] : t;
  return ADDRESS.test(a) ? a : null;
}

/** `ids`: the feedback messages it's about (Review › Feedback); `request`: else the Change Request it's about (Review's
 *  Save decisions), to its author. */
export type Update = { from: string; to: string; bcc: string[]; subject: string; html: string; text: string; ids: string[]; request?: string };
export type Parsed = { ok: true; update: Update } | { ok: false; error: string };

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** Check the request's body: who it's from and to, a copy to whom, the subject, the email, and the messages' ids. */
export function parseUpdate(body: unknown): Parsed {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Send the email as JSON.' };
  const b = body as Record<string, unknown>;
  const from = str(b.from).trim(), to = str(b.to).trim(), subject = str(b.subject).trim(), html = str(b.html), text = str(b.text);
  const bcc = Array.isArray(b.bcc) ? b.bcc.map(str).map((x) => x.trim()).filter(Boolean) : [];
  const ids = Array.isArray(b.ids) ? b.ids.map(str) : [];
  if (!addressIn(from)) return { ok: false, error: `From: “${from}” isn't an email address.` };
  if (!addressIn(to) || to.includes('<')) return { ok: false, error: `To: “${to}” isn't an email address.` };
  const badBcc = bcc.filter((x) => !addressIn(x));
  if (badBcc.length) return { ok: false, error: `BCC: “${badBcc.join('”, “')}” isn't an email address.` };
  if (bcc.length > LIMITS.bcc) return { ok: false, error: `BCC takes up to ${LIMITS.bcc} addresses.` };
  if (!subject || subject.length > LIMITS.subject) return { ok: false, error: `The subject must be 1 to ${LIMITS.subject} characters.` };
  if (!html.trim() || html.length > LIMITS.html) return { ok: false, error: 'The email is empty, or too long to send.' };
  if (text.length > LIMITS.text) return { ok: false, error: 'The email is too long to send.' };
  const request = str(b.request).trim();
  if (request) {
    if (!UUID.test(request) || ids.length) return { ok: false, error: 'Say which Change Request it is about (its id), and no messages.' };
    return { ok: true, update: { from, to, bcc, subject, html, text, ids: [], request } };
  }
  if (!ids.length || ids.length > LIMITS.ids || !ids.every((x) => UUID.test(x))) return { ok: false, error: 'Say which messages it is about (their ids).' };
  return { ok: true, update: { from, to, bcc, subject, html, text, ids: [...new Set(ids)] } };
}

/** An update goes only to the person who sent its messages: every id found, each from `to` (case aside). Null when
 *  it may go, else why not. */
export function checkRecipient(u: Pick<Update, 'to' | 'ids'>, rows: { id: string; email: string | null }[]): string | null {
  const found = new Map(rows.map((r) => [r.id, (r.email ?? '').trim().toLowerCase()]));
  const missing = u.ids.filter((id) => !found.has(id));
  if (missing.length) return `No message ${missing.map((x) => '#' + x.slice(0, 8)).join(', ')}.`;
  const other = u.ids.filter((id) => found.get(id) !== u.to.toLowerCase());
  if (other.length) return `${other.map((x) => '#' + x.slice(0, 8)).join(', ')} ${other.length === 1 ? "isn't" : "aren't"} from ${u.to}.`;
  return null;
}

/** An email about a Change Request goes only to its author: their address (profiles.email), case aside. Null when it
 *  may go, else why not. */
export function checkAuthor(u: Pick<Update, 'to'>, author: { email: string | null } | null): string | null {
  if (!author) return 'No such Change Request.';
  return (author.email ?? '').trim().toLowerCase() === u.to.toLowerCase() ? null : `The Change Request isn't from ${u.to}.`;
}

/** What Resend is asked to send: replies go to the From address. */
export const resendBody = (u: Update) => ({
  from: u.from, to: [u.to], ...(u.bcc.length ? { bcc: u.bcc } : {}), reply_to: u.from, subject: u.subject, html: u.html, text: u.text,
});
