// Change Requests (supabase/004_change_requests.sql): a tester sends chosen changes from their
// draft, with a title, notes and how they'd like to be credited; an admin approves or rejects each
// change and replies; approved changes go into a release candidate, then a release. Nothing is locked: like
// commits on a pull request, a change edited after it was sent is a new change on top of the sent one
// (stackOf, rebase), sent in a later request that shows only what changed since.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BuildInputs } from './api';
import { applySvgs, diffSvgs, fromStored, makeBundle, toJson, type Bundle, type Manifest, type SvgMap } from './bundle';
import { applyMerge, designItems, diffBundle, glossaryItems, type Current, type Item } from './merge';
import * as T from './typing';
import { glyphsOfRow, rowExampleMarked, type GlossaryLayout, type GlossaryRows } from './glossary';
import { verticalOnlyGlyphs } from './vertical';

export const TABLE = 'change_requests';

export type RequestStatus = 'sent' | 'in_review' | 'in_next' | 'in_candidate' | 'released' | 'declined' | 'withdrawn';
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
  sent: 'Sent', in_review: 'In review', in_next: 'In Next', in_candidate: 'In a release candidate',
  released: 'Released', declined: 'Declined', withdrawn: 'Withdrawn'
};
/** The pill each status shows (app.css .pill.*): colour + icon + word. */
export const STATUS_PILL: Record<RequestStatus, 'info' | 'draft' | 'saved' | 'danger' | ''> = {
  sent: 'info', in_review: 'info', in_next: 'draft', in_candidate: 'draft', released: 'saved', declined: 'danger', withdrawn: ''
};
export const OPEN: RequestStatus[] = ['sent', 'in_review'];
/** The changes with no decision saved yet. */
export const undecidedIds = (r: Pick<ChangeRequest, 'item_ids' | 'decisions'>) => r.item_ids.filter((id) => !r.decisions[id]);
/** Still to review: an open request, or one whose approved changes went on (into Next, a candidate, a release)
 *  while others in it have no decision yet: a big request reviewed in rounds. */
export const toReview = (r: Pick<ChangeRequest, 'status' | 'item_ids' | 'decisions'>) =>
  OPEN.includes(r.status) || (r.status !== 'declined' && r.status !== 'withdrawn' && undecidedIds(r).length > 0);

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

/** Where a tester's later edits start from: what their draft started from, with every change their Change
 *  Requests hold on top (each in the order sent: a later request on the same thing wins), and which request
 *  holds each item. A request holds its changes while it's Sent, and the ones not skipped once decided on,
 *  released ones included (the draft may not have brought that release in yet); withdrawn and declined hold
 *  nothing. A held change the font has changed since another way is left out: the font's version stands. */
export type Stack = { base: Current; held: Record<string, ChangeRequest>;
  /** Each request's own step, oldest first: its changes against the stack before it (Before = that, After = the request's). */
  steps: { r: ChangeRequest; items: Map<string, Item> }[] };
export function stackOf(draft: Bundle, reqs: ChangeRequest[], fontSvgs: SvgMap, opts: { glossary?: boolean } = {}): Stack {
  let base: Current = { design: draft.base.design, typing: draft.base.typing, svgs: startSvgs(draft, fontSvgs),
    ...(draft.glossary ? { glossary: draft.base.glossary ?? draft.glossary } : {}),
    ...(draft.glossaryLayout ? { glossaryLayout: draft.base.glossaryLayout ?? draft.glossaryLayout } : {}) };
  const held: Record<string, ChangeRequest> = {};
  const steps: Stack['steps'] = [];
  for (const r of [...reqs].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    if (r.status === 'withdrawn' || r.status === 'declined') continue;
    // an admin's glossary is the one online, not their draft's: their own requests' rows don't stack on it
    const ids = r.item_ids.filter((id) => r.decisions[id] !== 'skip' && (opts.glossary !== false || !isGlossaryId(id)));
    if (!ids.length) continue;
    const snap = snapshot(r.bundle, fontSvgs, ids).bundle;
    const its = throughEarlier(diffBundle(snap, base), snap, r.bundle.manifest.onTop, reqs, fontSvgs, base);
    const moved = new Set(its.filter((i) => i.conflict).map((i) => i.id));
    const m = applyMerge(its, Object.fromEntries(its.map((i) => [i.id, !i.conflict])), base);
    const svgs = { ...base.svgs, ...m.svgWrites };
    for (const n of m.svgDeletes) delete svgs[n];
    base = { design: m.design, typing: m.typing, svgs,
      ...(base.glossary || m.applied.some((i) => isGlossaryId(i.id)) ? { glossary: m.glossary, glossaryLayout: m.glossaryLayout } : {}) };
    for (const id of ids) if (!moved.has(id)) held[id] = r;
    steps.push({ r, items: new Map(its.filter((i) => !i.conflict).map((i) => [i.id, i])) });
  }
  return { base, held, steps };
}

/** A change made on top of an earlier Change Request (`manifest.onTop`) holds that request's change in it, the
 *  way a commit holds its parent's: glyph A 5 → 8 in CR1, 8 → 7 in CR2. Where `cur` is still as the earlier
 *  request started (it was declined or skipped, or isn't in yet), the later change is no clash: taking it takes
 *  both (5 → 7), and a spelling brings the fields the earlier one changed too. Where `cur` moved on some other
 *  way, it stays a clash. `b` is the later request's changes (a snapshot), `onTop` its manifest's. */
export function throughEarlier(items: Item[], b: Bundle, onTop: Manifest['onTop'], reqs: ChangeRequest[], fontSvgs: SvgMap, cur: Current, seen: string[] = []): Item[] {
  if (!onTop) return items;
  return items.map((i): Item => {
    const t = onTop[i.id];
    if (!i.conflict || !t || seen.includes(t.id)) return i;
    const r0 = reqs.find((r) => r.id === t.id);
    if (!r0 || !r0.item_ids.includes(i.id)) return i;
    // the earlier request's change against `cur` (itself on top of one before it, maybe)
    const b0 = snapshot(r0.bundle, fontSvgs, [i.id]).bundle;
    const e = throughEarlier(diffBundle(b0, cur).filter((x) => x.id === i.id), b0, r0.bundle.manifest.onTop, reqs, fontSvgs, cur, [...seen, t.id])[0];
    if (!e) return i;
    if (i.kind === 'spelling' && e.kind === 'spelling') {
      // field by field: a field clashes still unless the earlier request changed it from what `cur` has
      const ef = new Map(e.fields.map((f) => [f.field, f]));
      const mine = new Set(i.fields.map((f) => f.field));
      const fields = [...i.fields.map((f) => (f.conflict && ef.get(f.field) && !ef.get(f.field)!.conflict ? { ...f, base: f.current, conflict: false } : f)),
        ...e.fields.filter((f) => !mine.has(f.field) && !f.conflict).map((f) => ({ ...f, theirs: b.typing[i.key]?.[f.field] ?? f.theirs }))];
      return { ...i, fields, conflict: fields.some((f) => f.conflict) };
    }
    // before is then what `cur` has (5, not CR1's 8)
    return e.conflict ? i : { ...i, conflict: false, ...('current' in i ? { base: i.current } : {}) } as Item;
  });
}

/** The draft as it is, on a new base (`onto`, e.g. a Stack's): its changes are then what it changed since. A
 *  glyph an earlier request added and the draft has as it was sent is part of the new base, kept with it
 *  (the font hasn't got it), so the bundle still builds and shows it. */
export function rebase(draft: Bundle, onto: Current, fontSvgs: SvgMap): Bundle {
  const b = makeBundle({
    design: draft.design, typing: draft.typing, svgs: applySvgs(startSvgs(draft, fontSvgs), draft),
    baseDesign: onto.design, baseTyping: onto.typing, baseSvgs: onto.svgs, base: draft.manifest.base, author: draft.manifest.author,
    glossary: draft.glossary, baseGlossary: draft.glossary ? onto.glossary ?? draft.base.glossary : undefined,
    glossaryLayout: draft.glossaryLayout, baseGlossaryLayout: draft.glossaryLayout ? onto.glossaryLayout ?? draft.base.glossaryLayout : undefined,
    note: draft.manifest.note
  });
  b.manifest.updated = draft.manifest.updated;
  keepNewBaseSvgs(b, onto.svgs, fontSvgs);
  return b;
}
/** Keep in `b.base.svgs` the glyphs its base has that the font hasn't (makeBundle keeps only the ones it changes). */
function keepNewBaseSvgs(b: Bundle, baseSvgs: SvgMap, fontSvgs: SvgMap) {
  for (const [n, t] of Object.entries(baseSvgs))
    if (!(n in fontSvgs) && !(n in b.base.svgs) && !b.manifest.svgs.added.includes(n)) b.base.svgs[n] = t;
}

/** A draft on top of its requests: the Stack, and the draft rebased onto it (its changes since, what Send offers). */
export function stacked(draft: Bundle, reqs: ChangeRequest[], fontSvgs: SvgMap, opts: { glossary?: boolean } = {}): Stack & { bundle: Bundle } {
  const st = stackOf(draft, reqs, fontSvgs, opts);
  return { ...st, bundle: rebase(draft, st.base, fontSvgs) };
}
/** What Send carries: the chosen changes on top of the requests they follow, each of those named in the
 *  bundle (`manifest.onTop`), so Review and Your Change Requests can say what a change was made on. */
export function stackedSnapshot(draft: Bundle, reqs: ChangeRequest[], fontSvgs: SvgMap, chosen: string[], opts: { glossary?: boolean } = {}) {
  const st = stacked(draft, reqs, fontSvgs, opts);
  const out = snapshot(st.bundle, fontSvgs, chosen);
  const on = Object.fromEntries(out.itemIds.filter((id) => st.held[id]).map((id) => [id, { id: st.held[id].id, title: st.held[id].title }]));
  if (Object.keys(on).length) out.bundle.manifest.onTop = on;
  return out;
}

/** The request an item of a draft is in, of the ones still open (Sent, In review, In a release candidate). */
export function openRequestOf(reqs: ChangeRequest[], id: string): ChangeRequest | undefined {
  return reqs.filter((r) => !CLOSED.includes(r.status) && r.item_ids.includes(id) && r.decisions[id] !== 'skip')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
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
  // its base is where it started (`start`), so a glyph it added stays added even once the font has it
  // (a release branch with the request in): a change you made to that glyph since is then a clash, not
  // something the request's older drawing quietly comes back over
  const bundle = makeBundle({
    design: m.design, typing: m.typing, svgs, baseDesign: draft.base.design, baseTyping: draft.base.typing,
    baseSvgs: start, base: draft.manifest.base, author: draft.manifest.author,
    glossary: m.glossary, baseGlossary, glossaryLayout: m.glossaryLayout, baseGlossaryLayout: baseLayout
  });
  keepNewBaseSvgs(bundle, start, fontSvgs);      // a request on top of another: the glyphs that one added
  return { bundle, itemIds: m.applied.map((i) => i.id) };
}

/** The glyphs a request names that nothing draws: it has (or stands on) a drawing for each, but `have` hasn't got
 *  one: the drawing was rejected, or isn't decided yet. */
export const undrawn = (b: Bundle, have: SvgMap): Set<string> =>
  new Set([...Object.keys(b.svgs), ...Object.keys(b.base.svgs)].filter((g) => !(g in have)));

/** A bundle without the changes that can't be built until `lacks` are drawn, each back as the bundle started: their
 *  spellings, their places in areas, and links to them as a vertical form (the font build stops on a glyph that's
 *  named but not drawn; a spacing rule that names one does nothing). `held`: the glyphs something waits for. */
export function untilDrawn(b: Bundle, lacks: Set<string>): { bundle: Bundle; held: string[] } {
  const held = new Set<string>(), typing: T.Typing = { ...b.typing }, was = b.base.typing;
  for (const [g, s] of Object.entries(b.typing)) {
    if (lacks.has(g)) {
      if (JSON.stringify(s) === JSON.stringify(was[g])) continue;
      if (was[g]) typing[g] = was[g]; else delete typing[g];
      held.add(g);
    } else if (s.vert_variant && lacks.has(s.vert_variant) && was[g]?.vert_variant !== s.vert_variant) {
      typing[g] = { ...s, vert_variant: was[g]?.vert_variant ?? '' };
      held.add(s.vert_variant);
    }
  }
  const areas = Object.fromEntries(Object.entries(b.design.areas).map(([n, a]) => [n, { ...a, glyphs: a.glyphs.filter((g) => {
    if (!lacks.has(g) || b.base.design.areas[n]?.glyphs.includes(g)) return true;
    held.add(g);
    return false;
  }) }]));
  return held.size ? { bundle: { ...b, typing, design: { ...b.design, areas } }, held: [...held].sort() } : { bundle: b, held: [] };
}

/** What a request brings into the font files: its approved changes, but the ones that wait for a drawing (`held`).
 *  `svgs`: the drawings those files have now. */
export function approvedFor(r: Pick<ChangeRequest, 'bundle' | 'item_ids' | 'decisions'>, fontSvgs: SvgMap, svgs: SvgMap): { bundle: Bundle; held: string[] } {
  const { bundle } = snapshot(r.bundle, fontSvgs, keptIds(r));
  return untilDrawn(bundle, undrawn(r.bundle, { ...svgs, ...bundle.svgs }));
}

/** What Change Requests know of glyphs the Builder hasn't got (`names`), for the font page's drafts, the newest
 *  request first: drawings and spellings that weren't rejected; `names`, a glyph's entry whatever was decided (what
 *  to call it while it has no spelling); and the areas each request puts them in, to lay a word out. */
export type RequestGlyphs = { typing: T.Typing; svgs: SvgMap; names: T.Typing; areas: Record<string, string[]> };
export function requestGlyphs(reqs: ChangeRequest[], names: string[]): RequestGlyphs {
  const out: RequestGlyphs = { typing: {}, svgs: {}, names: {}, areas: {} };
  for (const r of reqs) {
    if (!['in_review', 'in_next', 'in_candidate', 'released'].includes(r.status)) continue;
    const stands = (id: string) => r.item_ids.includes(id) && r.decisions[id] !== 'skip', b = r.bundle;
    for (const g of names) {
      if (!out.svgs[g] && b.svgs[g] && stands(`glyph:${g}`)) out.svgs[g] = b.svgs[g];
      if (!out.typing[g] && b.typing[g] && stands(`spelling:${g}`)) out.typing[g] = b.typing[g];
      if (!out.names[g] && b.typing[g]) out.names[g] = b.typing[g];
      if (!out.areas[g]) {
        const at = Object.entries(b.design.areas).filter(([, a]) => a.glyphs.includes(g)).map(([n]) => n);
        if (at.length) out.areas[g] = at;
      }
    }
  }
  return out;
}

/** What a build of a request's changes needs (POST /api/build): the font plus only those changes. */
/** What a build of a request needs: its glyphs on top of the font it's on (`fontSvgs`: its line's), sent as what differs
 *  from the server's own files (`serverSvgs`: Stable), so a glyph only the line changed is built as the line has it. */
export function buildInputs(b: Bundle, fontSvgs: SvgMap, serverSvgs: SvgMap = fontSvgs): BuildInputs {
  // a request on top of another builds with the glyphs that one added (its base has them; the font hasn't)
  const svgs: SvgMap = { ...fontSvgs, ...Object.fromEntries(Object.entries(b.base.svgs).filter(([n]) => !(n in fontSvgs))), ...b.svgs };
  for (const n of b.manifest.svgs.deleted) delete svgs[n];
  const d = diffSvgs(serverSvgs, svgs);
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

/** Admin: where a request stands now, in the database (this page may have read it before its author withdrew it). */
export async function statusNow(c: SupabaseClient, id: string): Promise<RequestStatus> {
  const { data, error } = await c.from(TABLE).select('status').eq('id', id).single();
  if (error) throw new Error(error.message);
  return (data as { status: RequestStatus }).status;
}
/** Its author took the request back: a decision saved on it would bring it back to life (In review), so none is. */
export class WithdrawnError extends Error {
  constructor(title: string) { super(`"${title}" was withdrawn by its author, so nothing was saved or emailed.`); }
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

/** Admin: save the Approve / Reject decisions and the reply. All rejected declines the request. `inGlossary`:
 *  everything kept was a glossary change and is saved in the glossary already, so the request is done
 *  (released, with no font version): nothing of it waits for a release. A request in Next, a candidate or a release
 *  stays there while the round approves no more font changes (nor takes one back); with more, it's In review again,
 *  for the next Add to Next (after its release came out, no longer that release's). One its author withdrew, even while
 *  this was open, isn't touched (WithdrawnError). Hands back where it stands now. */
export async function saveDecisions(c: SupabaseClient, r: ChangeRequest, decisions: Record<string, Decision>, reply: string, inGlossary = false): Promise<Pick<ChangeRequest, 'status' | 'release'>> {
  const all = r.item_ids.every((id) => decisions[id] === 'skip');
  const now = new Date().toISOString();
  const font = (d: Record<string, Decision>) => r.item_ids.filter((id) => d[id] === 'keep' && !isGlossaryId(id)).join('\n');
  const stays = !OPEN.includes(r.status) && font(decisions) === font(r.decisions);
  const status: RequestStatus = all ? 'declined' : inGlossary ? 'released' : stays ? r.status : 'in_review';
  const again = r.status === 'released' && status === 'in_review';
  if (r.status === 'withdrawn') throw new WithdrawnError(r.title);
  const { data, error } = await c.from(TABLE).update({
    decisions, reply: reply.trim(), status, reviewed_at: now, ...(again ? { release: null, released_at: null } : {}),
    ...(inGlossary && !all ? { released_at: now } : {})
  }).eq('id', r.id).neq('status', 'withdrawn').select('id');
  if (error) throw new Error(error.message);
  if (!data?.length) throw new WithdrawnError(r.title);
  return { status, release: again ? null : r.release };
}

/** Admin: move requests on (into a release candidate, released). */
export async function setStatus(c: SupabaseClient, ids: string[], status: RequestStatus, release?: string) {
  if (!ids.length) return;
  const patch: Record<string, unknown> = { status };
  if (release) patch.release = release;
  if (status === 'released') patch.released_at = new Date().toISOString();
  const { error } = await c.from(TABLE).update(patch).in('id', ids);
  if (error) throw new Error(/status_check/.test(error.message) && status === 'in_next'
    ? 'Supabase doesn\'t know the status In Next yet: run supabase/014_next.sql.' : error.message);
}

/** Admin: put requests in a release (Start release, Add to this release), or take them out (null). */
export async function setRelease(c: SupabaseClient, ids: string[], release: string | null) {
  if (!ids.length) return;
  const { error } = await c.from(TABLE).update({ release }).in('id', ids);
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
