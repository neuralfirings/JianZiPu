// Change Requests (supabase/004_change_requests.sql): a tester sends chosen changes from their
// draft, with a title, notes and how they'd like to be credited; an admin keeps or skips each
// change and replies; kept changes go into a release candidate, then a release. A sent change is
// locked in the tester's draft until the request is withdrawn or declined; a change the admin skips
// unlocks as soon as the decisions are saved; a released change is the font's.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BuildInputs } from './api';
import { diffSvgs, fromStored, makeBundle, toJson, type Bundle, type SvgMap } from './bundle';
import { applyMerge, designItems, diffBundle, glossaryItems, glyphOf, type Current, type Item } from './merge';
import * as T from './typing';
import { glyphsOfRow, rowExampleMarked, type GlossaryLayout, type GlossaryRows } from './glossary';
import { verticalOnlyGlyphs } from './vertical';

export const TABLE = 'change_requests';

export type RequestStatus = 'sent' | 'in_review' | 'in_candidate' | 'released' | 'declined' | 'withdrawn';
export type Decision = 'keep' | 'skip';
export type ChangeRequest = {
  id: string; author: string; title: string; notes: string; credit: string;
  bundle: Bundle; item_ids: string[]; base_commit: string | null;
  status: RequestStatus; decisions: Record<string, Decision>; reply: string; release: string | null;
  created_at: string; updated_at: string; reviewed_at: string | null; released_at: string | null;
  /** Filled in for admins (allRequests). */
  author_name?: string; author_email?: string;
};

export const STATUS_LABEL: Record<RequestStatus, string> = {
  sent: 'Sent', in_review: 'In review', in_candidate: 'In a release candidate',
  released: 'Released', declined: 'Declined', withdrawn: 'Withdrawn'
};
/** The pill each status shows (app.css .pill.*): colour + icon + word. */
export const STATUS_PILL: Record<RequestStatus, 'info' | 'draft' | 'saved' | 'danger' | ''> = {
  sent: 'info', in_review: 'info', in_candidate: 'draft', released: 'saved', declined: 'danger', withdrawn: ''
};
export const OPEN: RequestStatus[] = ['sent', 'in_review'];

/** The author can take it back until an admin keeps one of its changes. */
export function canWithdraw(r: Pick<ChangeRequest, 'status' | 'decisions'>): boolean {
  return r.status === 'sent' || (r.status === 'in_review' && !Object.values(r.decisions).includes('keep'));
}
export const keptIds = (r: Pick<ChangeRequest, 'item_ids' | 'decisions'>) => r.item_ids.filter((id) => r.decisions[id] === 'keep');

/** A Change Request written but not sent yet (kept on the drafts row, drafts.ts). `seen` is every
 *  change the form listed when it was saved, so a change made since starts ticked. */
export type RequestDraft = { title: string; notes: string; credit: string; chosen: string[]; seen: string[]; saved_at: string };

/** The ticks to start the Send form with: everything, or what a saved draft request chose (changes
 *  made since it was saved start ticked; changes that are gone drop out). */
export function startingTicks(ids: string[], d: RequestDraft | null): Record<string, boolean> {
  return Object.fromEntries(ids.map((id) => [id, !d || d.chosen.includes(id) || !d.seen.includes(id)]));
}

export type Lock = { id: string; title: string; sent: string };
/** The draft items a tester's requests hold: every change of a request not decided on yet (Sent),
 *  and the changes not skipped of one decided on (In review, In a release candidate): a skipped
 *  change is the tester's again as soon as the decisions are saved, to fix and send anew. Released,
 *  withdrawn and declined hold nothing: a released change is the font's now, and stays the tester's
 *  to change like any other part. */
export function lockedItems(reqs: ChangeRequest[]): Record<string, Lock> {
  const out: Record<string, Lock> = {};
  for (const r of [...reqs].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const ids = r.status === 'sent' ? r.item_ids
      : r.status === 'in_review' || r.status === 'in_candidate' ? r.item_ids.filter((id) => r.decisions[id] !== 'skip') : [];
    for (const id of ids) out[id] ??= { id: r.id, title: r.title, sent: r.created_at };
  }
  return out;
}

/** Changes ready to send that need a new glyph a sent Change Request holds (its spellings, its place in an
 *  area, its glossary row): sent without the glyph, the check build fails for want of it, so each waits for
 *  that request. `items` is every change in the draft, `ready` the ones not locked. Change id → the glyph
 *  and the request holding it. */
export function waitingOn(items: Item[], ready: Item[], locks: Record<string, Lock>): Record<string, { glyph: string; lock: Lock }> {
  const out: Record<string, { glyph: string; lock: Lock }> = {};
  for (const it of ready) {
    const g = glyphOf(items, it), lock = g ? locks[`glyph:${g}`] : undefined;
    if (g && lock) out[it.id] = { glyph: g, lock };
  }
  return out;
}

/** The draft items a released request put in the font, with that request (the latest wins). */
export function releasedItems(reqs: ChangeRequest[]): Record<string, ChangeRequest> {
  const out: Record<string, ChangeRequest> = {};
  for (const r of [...reqs].sort((a, b) => a.created_at.localeCompare(b.created_at)))
    if (r.status === 'released') for (const id of keptIds(r)) out[id] = r;
  return out;
}

/** Released, declined and withdrawn: nothing more happens to these. */
export const CLOSED: RequestStatus[] = ['released', 'declined', 'withdrawn'];

/** Which of a draft's changes the font has now (a released Change Request, or the same change
 *  made in the font): the draft holds them only until the font's updates are brought into the draft. */
export function inTheFont(items: Item[], draft: Bundle, font: Current): Set<string> {
  const still = new Set(diffBundle(draft, font).map((i) => i.id));
  return new Set(items.filter((i) => !still.has(i.id)).map((i) => i.id));
}

/** The outlines a draft started from (its untouched glyphs ride the font). */
export function startSvgs(draft: Bundle, fontSvgs: SvgMap): SvgMap {
  const svgs: SvgMap = { ...fontSvgs, ...draft.base.svgs };
  for (const n of draft.manifest.svgs.added) delete svgs[n];
  return svgs;
}

/** The draft's changes, item by item, against what it started from (Your changes). */
export function draftItems(draft: Bundle, fontSvgs: SvgMap): Item[] {
  // the glossary it started from too: a subtitle it has is then compared row by row, as Your changes shows it
  return diffBundle(draft, { design: draft.base.design, typing: draft.base.typing, svgs: startSvgs(draft, fontSvgs),
    ...(draft.glossary ? { glossary: draft.base.glossary ?? draft.glossary } : {}),
    ...(draft.glossaryLayout ? { glossaryLayout: draft.base.glossaryLayout ?? draft.glossaryLayout } : {}) });
}

/** A bundle with only the chosen changes of a draft, on the same base: what a request carries. */
export function snapshot(draft: Bundle, fontSvgs: SvgMap, chosen: string[]): { bundle: Bundle; itemIds: string[] } {
  const items = draftItems(draft, fontSvgs);
  const keep = Object.fromEntries(items.map((i) => [i.id, chosen.includes(i.id)]));
  const start = startSvgs(draft, fontSvgs);
  // the glossary the draft started from (a draft from before the glossary has none: nothing to carry)
  const baseGlossary = draft.glossary ? draft.base.glossary ?? draft.glossary : undefined;
  const baseLayout = draft.glossaryLayout ? draft.base.glossaryLayout ?? draft.glossaryLayout : undefined;
  const m = applyMerge(items, keep, { design: draft.base.design, typing: draft.base.typing, svgs: start,
    glossary: baseGlossary, glossaryLayout: baseLayout });
  const svgs: SvgMap = { ...start, ...m.svgWrites };
  for (const n of m.svgDeletes) delete svgs[n];
  const bundle = makeBundle({
    design: m.design, typing: m.typing, svgs, baseDesign: draft.base.design, baseTyping: draft.base.typing,
    baseSvgs: { ...fontSvgs, ...draft.base.svgs }, base: draft.manifest.base, author: draft.manifest.author,
    glossary: m.glossary, baseGlossary, glossaryLayout: m.glossaryLayout, baseGlossaryLayout: baseLayout
  });
  return { bundle, itemIds: m.applied.map((i) => i.id) };
}

/** What a build of a request's changes needs (POST /api/build): the font plus only those changes. */
export function buildInputs(b: Bundle, fontSvgs: SvgMap): BuildInputs {
  const svgs: SvgMap = { ...fontSvgs, ...b.svgs };
  for (const n of b.manifest.svgs.deleted) delete svgs[n];
  const d = diffSvgs(fontSvgs, svgs);
  return { design: b.design, rows: T.toRecords(b.typing), svgs: Object.fromEntries([...d.added, ...d.changed].map((n) => [n, svgs[n]])), deleted: d.deleted };
}

/** A request sent before an area's members were items of their own lists the area whole
 *  ("design:area:char"). Read it as today's items: the area's settings when they changed, and each
 *  glyph it added or removed, each with the decision the area had. A request sent since lists its
 *  members itself, so one that lists none of an area's members while its bundle changes them is old. */
export function upgradeItems<R extends Pick<ChangeRequest, 'bundle' | 'item_ids' | 'decisions'>>(r: R): R {
  return upgradeGlossary(upgradeAreas(r));
}

/** A request sent before a glossary row was an item of its own listed a subtitle whole ("glossary:2b").
 *  Read it as today's items: each row it added, took out or edited, and the subtitle's settings and
 *  order when they changed, each with the decision the subtitle had. A request sent since lists the
 *  rows itself, so one that lists none of a subtitle's rows while its bundle changes them is old. */
export function upgradeGlossary<R extends Pick<ChangeRequest, 'bundle' | 'item_ids' | 'decisions'>>(r: R): R {
  const secs = r.item_ids.filter((id) => id.startsWith('glossary:')).map((id) => id.slice(9));
  if (!secs.length || !(r.bundle.glossary || r.bundle.glossaryLayout)) return r;
  const items = glossaryItems(r.bundle, { glossary: r.bundle.base.glossary, glossaryLayout: r.bundle.base.glossaryLayout });
  let ids = [...r.item_ids];
  const decisions = { ...r.decisions };
  for (const k of secs) {
    const rows = items.filter((i) => i.kind === 'glossary-row' && i.section === k).map((i) => i.id);
    if (!rows.length || rows.some((x) => ids.includes(x))) continue;
    const old = `glossary:${k}`, own = items.some((i) => i.id === old), d = r.decisions[old];
    ids = ids.flatMap((id) => (id === old ? [...(own ? [old] : []), ...rows] : [id]));
    if (d) for (const x of rows) decisions[x] = d;
    if (!own) delete decisions[old];
  }
  return { ...r, item_ids: ids, decisions };
}

function upgradeAreas<R extends Pick<ChangeRequest, 'bundle' | 'item_ids' | 'decisions'>>(r: R): R {
  const areas = r.item_ids.filter((id) => id.startsWith('design:area:')).map((id) => id.slice(12));
  if (!areas.length) return r;
  const items = designItems(r.bundle.base.design, r.bundle.design, r.bundle.base.design);
  let ids = [...r.item_ids];
  const decisions = { ...r.decisions };
  for (const a of areas) {
    const members = items.filter((i) => i.unit.type === 'member' && i.unit.name === a).map((i) => i.id);
    if (!members.length || members.some((m) => ids.includes(m))) continue;
    const old = `design:area:${a}`, settings = items.some((i) => i.id === old), d = r.decisions[old];
    ids = ids.flatMap((id) => (id === old ? [...(settings ? [old] : []), ...members] : [id]));
    if (d) for (const m of members) decisions[m] = d;
    if (!settings) delete decisions[old];
  }
  return { ...r, item_ids: ids, decisions };
}

type Row = Omit<ChangeRequest, 'bundle'> & { bundle: unknown };
const fromRow = (r: Row): ChangeRequest => upgradeItems({ ...r, decisions: (r.decisions ?? {}) as ChangeRequest['decisions'], bundle: fromStored(r.bundle) });

export async function sendRequest(c: SupabaseClient, r: { title: string; notes: string; credit: string; bundle: Bundle; itemIds: string[] }): Promise<ChangeRequest> {
  const { data, error } = await c.from(TABLE).insert({
    title: r.title.trim(), notes: r.notes.trim(), credit: r.credit.trim(), bundle: JSON.parse(toJson(r.bundle)),
    item_ids: r.itemIds, base_commit: r.bundle.manifest.base.commit ?? null
  }).select().single();
  if (error) throw new Error(error.message);
  return fromRow(data as Row);
}

/** The signed-in tester's own requests, newest first. */
export async function myRequests(c: SupabaseClient, uid: string): Promise<ChangeRequest[]> {
  const { data, error } = await c.from(TABLE).select('*').eq('author', uid).order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data as Row[]).map(fromRow);
}

/** Every request with who sent it (admin only), newest first. */
export async function allRequests(c: SupabaseClient): Promise<ChangeRequest[]> {
  const { data, error } = await c.from(TABLE).select('*').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  const { data: people } = await c.from('profiles').select('id, name, email');
  const who = new Map((people ?? []).map((p: { id: string; name: string | null; email: string | null }) => [p.id, p]));
  return (data as Row[]).map((r) => {
    const p = who.get(r.author);
    return { ...fromRow(r), author_name: p?.name || p?.email || 'someone', author_email: p?.email ?? '' };
  });
}

/** Take a request back; false when it can no longer be (an admin kept a change meanwhile). */
export async function withdraw(c: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await c.rpc('withdraw_change_request', { p_id: id });
  if (error) throw new Error(error.message);
  return data === true;
}

/** A glossary change (a row, a subtitle, the section titles): it goes into the glossary, kept online, not into a release. */
export const isGlossaryId = (id: string) => id === 'glossary-titles' || id === 'glossary-footer' || id.startsWith('glossary:') || id.startsWith('glossary-row:');

/** A request's kept glossary changes on top of a glossary (`cur`): the glossary with them, and how many it
 *  brought. Null when the request keeps none, or `cur` has them all already. */
export function keptGlossary(r: Pick<ChangeRequest, 'bundle'>, kept: string[], fontSvgs: SvgMap, cur: Current):
    { glossary: GlossaryRows; glossaryLayout: GlossaryLayout; n: number } | null {
  const ids = kept.filter(isGlossaryId);
  if (!ids.length || !cur.glossary || !cur.glossaryLayout) return null;
  const { bundle } = snapshot(r.bundle, fontSvgs, ids);
  const items = bundle.glossary || bundle.glossaryLayout ? glossaryItems(bundle, cur) : [];
  if (!items.length) return null;
  const m = applyMerge(items, Object.fromEntries(items.map((i) => [i.id, true])), cur);
  return { glossary: m.glossary ?? cur.glossary, glossaryLayout: m.glossaryLayout ?? cur.glossaryLayout, n: m.applied.length };
}

/** Admin: save the Keep / Skip decisions and the reply. All skipped declines the request. `inGlossary`:
 *  everything kept was a glossary change and is saved in the glossary already, so the request is done
 *  (released, with no font version): nothing of it waits for a release. */
export async function saveDecisions(c: SupabaseClient, r: ChangeRequest, decisions: Record<string, Decision>, reply: string, inGlossary = false) {
  const all = r.item_ids.every((id) => decisions[id] === 'skip');
  const now = new Date().toISOString();
  const { error } = await c.from(TABLE).update({
    decisions, reply: reply.trim(), status: all ? 'declined' : inGlossary ? 'released' : 'in_review', reviewed_at: now,
    ...(inGlossary && !all ? { released_at: now } : {})
  }).eq('id', r.id);
  if (error) throw new Error(error.message);
}

/** Admin: move requests on (into a release candidate, released). */
export async function setStatus(c: SupabaseClient, ids: string[], status: RequestStatus, release?: string) {
  if (!ids.length) return;
  const patch: Record<string, unknown> = { status };
  if (release) patch.release = release;
  if (status === 'released') patch.released_at = new Date().toISOString();
  const { error } = await c.from(TABLE).update(patch).in('id', ids);
  if (error) throw new Error(error.message);
}

export async function myCredit(c: SupabaseClient, uid: string): Promise<string> {
  const { data } = await c.from('profiles').select('credit').eq('id', uid).maybeSingle();
  return (data as { credit: string | null } | null)?.credit ?? '';
}
export async function setCredit(c: SupabaseClient, credit: string) {
  const { error } = await c.rpc('set_my_credit', { p_credit: credit });
  if (error) throw new Error(error.message);
}

/** The words to try a request with in Build & test: each new or respelled glyph's spelling, and the
 *  example words its glossary rows give (yin3, yin3shang9), in the request's order, once each. */
export function tryWords(b: Bundle): string[] {
  const out: string[] = [];
  const add = (w: string | null | undefined) => { const t = (w ?? '').trim(); if (t && !out.includes(t)) out.push(t); };
  const glyphs = [...b.manifest.svgs.added, ...b.manifest.svgs.changed, ...T.changedGlyphs(b.base.typing, b.typing)];
  const vo = verticalOnlyGlyphs(b.design), secs = b.glossaryLayout?.sections ?? {};
  for (const g of [...new Set(glyphs)]) {
    const s = b.typing[g];
    add(T.main(s?.latin || s?.latin_alt || s?.common || s?.simplified));
    for (const [sid, rows] of Object.entries(b.glossary ?? {}))
      for (const r of rows) if (glyphsOfRow(r).includes(g)) add(rowExampleMarked(r, b.typing, secs[sid]?.usage, vo)?.[1].replace(/<\/?r>/g, ''));
  }
  return out;
}
