// The glossary, kept online and apart from the font (supabase/010_glossary.sql). Every save is a row of
// glossary_versions holding the whole glossary; the newest row is the glossary, the rest its history.
// Only admins write. Publish glossary puts one version where the font page loads it from: a file in
// the public `glossary` bucket with its rows, its titles and its HTML as the page shows it.
import type { SupabaseClient } from '@supabase/supabase-js';
import { cleanLayout, cleanRows, glyphsOfRow, rowName, sansId, type GlossaryLayout, type GlossaryRows } from './glossary';

export const TABLE = 'glossary_versions';
export const BUCKET = 'glossary';
export const PUBLISHED_FILE = 'published.json';
/** Beside it: the drafts of its rows that wait for the font, with their drawings (lib/glossaryDrafts.ts). */
export const DRAFTS_FILE = 'drafts.json';

/** The glossary as the Builder holds it. */
export type GlossaryDoc = { rows: GlossaryRows; layout: GlossaryLayout };
/** One save: `id` counts up, so the newest version has the highest. */
export type GlossaryVersion = { id: number; created_at: string; author: string; note: string; published_at: string | null };
export type StoredGlossary = GlossaryVersion & GlossaryDoc;

/** A row a publish leaves off the page: the font hasn't got `glyphs` yet. */
export type Waiting = { section: string; name: string; glyphs: string[] };
/** What the server makes of a glossary with its font files (POST /api/glossary/render). `font`: the font
 *  version those files make; `fresh` (a release branch): the glyphs it has that main's font doesn't. */
export type Rendered = { ok: boolean; error?: string; html: string; nav: string; footer?: string; rows: number; waiting: Waiting[]; problems: string[]; unlisted?: string[]; font: string; new?: string[] };
/** What the font page loads (published.json, or rc/<version>.json for a release candidate). */
export type PublishedFile = GlossaryDoc & {
  id: number | null; published_at: string; font: string; html: string; nav: string; count: number;
  /** The footnotes at the foot of the page (between its `glossary footer` markers); absent in an older file. */
  footer?: string;
  /** A candidate's file: its font (a file beside it) and the glyphs new in it. */
  rc?: string; ttf?: string; fresh?: string[];
};

/** Someone saved the glossary since this tab loaded it. */
export class GlossaryConflict extends Error {
  constructor() { super('The glossary was saved somewhere else since you opened it.'); }
}
/** The project hasn't run supabase/010_glossary.sql yet: the glossary is still the font files' one. */
export class NoGlossaryTable extends Error {
  constructor() { super('The glossary table is missing: run supabase/010_glossary.sql in the Supabase SQL editor.'); }
}
const missingTable = (msg: string) => /glossary_versions|save_glossary|schema cache|does not exist/i.test(msg);

function docOf(x: unknown): GlossaryDoc | null {
  const o = (x ?? {}) as { rows?: unknown; layout?: unknown };
  const rows = cleanRows(o.rows), layout = cleanLayout(o.layout);
  return rows && layout ? { rows, layout } : null;
}

/** The newest version: the glossary. Null when none has been saved yet (the font files' one is used, and
 *  the first save makes version 1), or when the table isn't there. */
export async function loadGlossary(c: SupabaseClient): Promise<StoredGlossary | null> {
  const { data, error } = await c.from(TABLE).select('id, created_at, author, note, published_at, doc').order('id', { ascending: false }).limit(1).maybeSingle();
  if (error) {
    if (missingTable(error.message)) return null;
    throw new Error(error.message);
  }
  if (!data) return null;
  const row = data as GlossaryVersion & { doc: unknown };
  const doc = docOf(row.doc);
  if (!doc) throw new Error(`Glossary version ${row.id} can't be read: it isn't in the form the Builder saves.`);
  return { id: row.id, created_at: row.created_at, author: row.author, note: row.note, published_at: row.published_at, ...doc };
}

/** Save the glossary as a new version on top of version `expected` (null: there was none). Throws
 *  GlossaryConflict when a newer version exists. */
export async function saveGlossary(c: SupabaseClient, doc: GlossaryDoc, expected: number | null, note: string, author: string): Promise<GlossaryVersion> {
  const { data, error } = await c.rpc('save_glossary', { doc, expected, note: note.slice(0, 300), author });
  if (error) {
    if (/glossary_conflict/.test(error.message)) throw new GlossaryConflict();
    if (missingTable(error.message)) throw new NoGlossaryTable();
    throw new Error(error.message);
  }
  const v = (Array.isArray(data) ? data[0] : data) as GlossaryVersion;
  return { id: v.id, created_at: v.created_at, author: v.author, note: v.note, published_at: v.published_at };
}

/** The versions, newest first, without their contents (History). */
export async function listVersions(c: SupabaseClient, limit = 50): Promise<GlossaryVersion[]> {
  const { data, error } = await c.from(TABLE).select('id, created_at, author, note, published_at').order('id', { ascending: false }).limit(limit);
  if (error) throw new Error(missingTable(error.message) ? new NoGlossaryTable().message : error.message);
  return (data ?? []) as GlossaryVersion[];
}

export async function loadVersion(c: SupabaseClient, id: number): Promise<GlossaryDoc> {
  const { data, error } = await c.from(TABLE).select('doc').eq('id', id).single();
  if (error) throw new Error(error.message);
  const doc = docOf((data as { doc: unknown }).doc);
  if (!doc) throw new Error(`Glossary version ${id} can't be read.`);
  return doc;
}

/** The version on the page now (the last one published), or null. */
export async function publishedVersion(c: SupabaseClient): Promise<GlossaryVersion | null> {
  const { data, error } = await c.from(TABLE).select('id, created_at, author, note, published_at').not('published_at', 'is', null)
    .order('published_at', { ascending: false }).limit(1).maybeSingle();
  if (error) return null;
  return (data as GlossaryVersion | null) ?? null;
}

/** The file the page loads, from a glossary and what the server rendered of it. */
export function publishedFile(doc: GlossaryDoc, r: Rendered, id: number | null, now = new Date(), rc?: { version: string; ttf: string }): PublishedFile {
  return { id, published_at: now.toISOString(), font: rc ? rc.version : r.font, html: r.html, nav: r.nav, footer: r.footer ?? '', count: r.rows, rows: doc.rows, layout: doc.layout,
    ...(rc ? { rc: rc.version, ttf: rc.ttf, fresh: r.new ?? [] } : {}) };
}

async function put(c: SupabaseClient, path: string, body: Blob, type: string) {
  // a minute in caches: a publish shows on the page within about that
  const { error } = await c.storage.from(BUCKET).upload(path, body, { upsert: true, contentType: type, cacheControl: '60' });
  if (error) throw new Error(/bucket/i.test(error.message) ? new NoGlossaryTable().message : `The glossary couldn't be stored for the page: ${error.message}`);
}

/** Publish: store the file the page loads and the drafts of its waiting rows (and of its draft {{u}} words), then mark the version published. */
export async function publish(c: SupabaseClient, uid: string | null, doc: GlossaryDoc, r: Rendered, id: number, drafts: import('./glossaryDrafts').PageDraft[] = [],
    words: Record<string, string> = {}, hints: Record<string, string> = {}): Promise<string> {
  const file = publishedFile(doc, r, id);
  // the drafts first: the page reads them after the glossary, so it never shows a waiting row's gap without its draft;
  // `words`: the {{u}} words with a glyph or spelling the font hasn't got, drawn (word → SVG), shown on the draft tint;
  // `hints`: how to type each of them (word → "打圆 · dayuan"), for its tooltip
  await put(c, DRAFTS_FILE, new Blob([JSON.stringify({ id, published_at: file.published_at, drafts, words, hints })], { type: 'application/json' }), 'application/json');
  await put(c, PUBLISHED_FILE, new Blob([JSON.stringify(file)], { type: 'application/json' }), 'application/json');
  const { error } = await c.from(TABLE).update({ published_at: file.published_at, published_by: uid }).eq('id', id);
  if (error) throw new Error(error.message);
  return file.published_at;
}

/** A release candidate's page: the glossary written with the candidate's spellings, drawn in its font
 *  (`rc/<version>.ttf`, put up first by `offerCandidate`). */
export async function publishCandidate(c: SupabaseClient, version: string, doc: GlossaryDoc, r: Rendered, id: number | null) {
  const safe = safeTag(version);
  const file = publishedFile(doc, r, id, new Date(), { version: safe, ttf: `rc/${safe}.ttf` });
  await put(c, `rc/${safe}.json`, new Blob([JSON.stringify(file)], { type: 'application/json' }), 'application/json');
}

/** The address a candidate's page has on the font site. */
export const candidatePage = (version: string, site = 'https://jianzipufont.com') => `${site}/?rc=${encodeURIComponent(version)}#glossary`;

/** The preview page (site/vnext.html): it draws with the newest candidate's font and offers it for download. */
export const previewPage = (site = 'https://jianzipufont.com') => `${site}/vnext`;

/** Where the preview page reads which candidate to offer. */
export const LATEST_FILE = 'rc/latest.json';

/** What `rc/latest.json` holds: the newest candidate, its font in the bucket and its GitHub pre-release. */
export type CandidateFile = { version: string; tag: string; ttf: string; date: string; notes_url: string };

const safeTag = (tag: string) => tag.replace(/^v/, '').replace(/[^0-9A-Za-z.-]/g, '');

export function candidateFile(tag: string, repo = 'neuralfirings/JianZiPu', now = new Date()): CandidateFile {
  const safe = safeTag(tag);
  return { version: safe.replace(/-rc\.\d+$/, ''), tag: safe, ttf: `rc/${safe}.ttf`, date: now.toISOString(), notes_url: `https://github.com/${repo}/releases/tag/v${safe}` };
}

/** The candidate the preview page offers now (`rc/latest.json`), or null. */
export async function offeredCandidate(supabaseUrl: string, f: typeof fetch = fetch): Promise<CandidateFile | null> {
  try {
    const r = await f(`${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/${BUCKET}/${LATEST_FILE}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json() as CandidateFile;
    return j && typeof j.tag === 'string' && typeof j.ttf === 'string' ? j : null;
  } catch { return null; }
}

/** The candidate whose glossary page a Publish on this release branch writes again: the branch's last candidate,
 *  when it's the one the preview page offers (its page is written with this branch's spellings, as Build candidate does). */
export function candidateToRefresh(candidates: string[] | undefined, offered: CandidateFile | null): string | null {
  const last = candidates?.length ? safeTag(candidates[candidates.length - 1]) : null;
  return last && offered && offered.tag === last ? last : null;
}

/** Put a candidate's font in the public bucket and make it the one the preview page offers. The page
 *  goes back to its own font once the released version catches up with this one. */
export async function offerCandidate(c: SupabaseClient, tag: string, font: Blob, repo?: string | null): Promise<CandidateFile> {
  const f = candidateFile(tag, repo || undefined);
  await put(c, f.ttf, font, 'font/ttf');
  await put(c, LATEST_FILE, new Blob([JSON.stringify(f)], { type: 'application/json' }), 'application/json');
  return f;
}

/** "引 (1c) waits for yin3_md" lines, for the Publish dialog. */
export function waitingLines(w: Waiting[], title: (sid: string) => string): string[] {
  return w.map((x) => `${x.name} (${title(x.section)}) waits for ${x.glyphs.join(', ')}`);
}

/** What changed between two glossaries, in a few words for a version's note: "2 rows added, 1 edited in 2b; titles". */
export function changeNote(a: GlossaryDoc, b: GlossaryDoc): string {
  let added = 0, removed = 0, edited = 0, moved = 0;
  const secs = new Set<string>();
  for (const sid of new Set([...Object.keys(a.rows), ...Object.keys(b.rows)])) {
    const x = a.rows[sid] ?? [], y = b.rows[sid] ?? [];
    const key = (r: (typeof x)[number]) => `${rowName(r)}|${glyphsOfRow(r).join('+')}`;
    // what each row says, its id aside (a row given its id at this save isn't an edit)
    const xm = new Map(x.map((r) => [key(r), JSON.stringify(sansId(r))])), ym = new Map(y.map((r) => [key(r), JSON.stringify(sansId(r))]));
    let n = 0;
    for (const [k, v] of ym) { if (!xm.has(k)) { added++; n++; } else if (xm.get(k) !== v) { edited++; n++; } }
    for (const k of xm.keys()) if (!ym.has(k)) { removed++; n++; }
    const kept = (m: Map<string, string>, other: Map<string, string>) => [...m.keys()].filter((k) => other.has(k)).join('\n');
    if (!n && kept(xm, ym) !== kept(ym, xm)) { moved++; n++; }
    if (n) secs.add(sid);
  }
  const parts: string[] = [];
  const say = (n: number, one: string, many: string) => { if (n) parts.push(`${n} ${n === 1 ? one : many}`); };
  say(added, 'row added', 'rows added'); say(edited, 'row edited', 'rows edited'); say(removed, 'row removed', 'rows removed'); say(moved, 'subtitle reordered', 'subtitles reordered');
  let out = parts.join(', ');
  if (out && secs.size && secs.size <= 3) out += ` in ${[...secs].join(', ')}`;
  if (JSON.stringify(a.layout) !== JSON.stringify(b.layout)) out += (out ? '; ' : '') + 'titles or descriptions';
  return out || 'no changes';
}
