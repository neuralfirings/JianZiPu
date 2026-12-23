// The lines a draft can be on (docs/maintainers/releasing.md "Next"): Stable (the released font, the server's own
// files), the open release's Candidate, and Next (the line the next release is made from). The local Builder's
// Release screen puts Candidate and Next online in the public `lines` bucket (supabase/014_next.sql) after Build
// candidate and Add to Next; the online Builder reads them here, and the draft's reference font is one of them
// (BaseVersion.line). Stable comes from the server, as before.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Design } from './api';
import type { SvgMap } from './bundle';
import { day } from './pilot.svelte';
import * as T from './typing';

export type LineName = 'stable' | 'candidate' | 'next';
export const LINE_NAMES: LineName[] = ['stable', 'candidate', 'next'];
export const BUCKET = 'lines';

/** Where a line stands: `lines/<line>/latest.json` (Stable: GET /api/base). Hashed like the server's base, so a
 *  draft on one line knows when it moved. */
export type LineInfo = {
  line: LineName; commit: string | null;
  /** Stable "3.301", Candidate "3.400-rc.2"; Next has none (it's on its way to the next release). */
  version: string | null;
  date: string | null; design_hash: string; csv_hash: string;
  /** In the bucket: the line's files (`<line>/<commit>.json`) and font (`<line>/<commit>.ttf`, or none). */
  data?: string; ttf?: string | null;
  /** The glyphs drawn in the line's font (with a font): the font page tells a draft row Next's font has already
   *  ("Draft (vNext)") from one it hasn't. Only in what was put online since. */
  glyphs?: string[];
};
/** A line's files, as the app holds the font's: the design, the spellings and every drawing. */
export type LineData = { design: Design; typing: T.Typing; svgs: SvgMap };
/** What the local server gives for a line (GET /api/release/line): the files as `lines/<line>/<commit>.json` keeps them. */
export type LinePayload = {
  ref: string; commit: string; date: string; version: string | null; design: Design; design_hash: string; csv_hash: string;
  glyphs: { glyph: string; [k: string]: unknown }[]; svgs: SvgMap; font: boolean;
};

export const filesUrl = (supabaseUrl: string) => `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}/`;

/** "Stable 3.301", "Candidate 3.400-rc.2", "Next". */
export function lineTitle(l: Pick<LineInfo, 'line' | 'version'> | null | undefined): string {
  if (!l) return 'Stable';
  if (l.line === 'next') return 'Next';
  return `${l.line === 'candidate' ? 'Candidate' : 'Stable'}${l.version ? ` ${l.version}` : ''}`;
}
/** "Next · 12 Dec", for a picker row or the draft's popover. */
export const lineWithDate = (l: LineInfo | null | undefined) => [lineTitle(l), day(l?.date)].filter(Boolean).join(' · ');

/** 3.400-rc.2 → [3, 400]. */
function release(v: string | null | undefined): [number, number] | null {
  const m = /^(\d+)\.(\d{3})/.exec(v ?? '');
  return m ? [Number(m[1]), Number(m[2])] : null;
}
/** A candidate whose release is out (Stable is that version or later): nothing to try any more. */
export function candidateReleased(cand: LineInfo | null | undefined, stable: LineInfo | null | undefined): boolean {
  const c = release(cand?.version), s = release(stable?.version);
  return !!c && !!s && (s[0] > c[0] || (s[0] === c[0] && s[1] >= c[1]));
}
/** The lines to choose from: Stable, the candidate while its release isn't out (or while the draft is on it), Next. */
export function choosable(lines: Partial<Record<LineName, LineInfo>>, on: LineName): LineInfo[] {
  return LINE_NAMES.map((n) => lines[n]).filter((l): l is LineInfo =>
    !!l && (l.line !== 'candidate' || on === 'candidate' || !candidateReleased(l, lines.stable)));
}
/** What each line is, under the line picker (the update dialog, the banner's arrow menu). */
export const LINE_HELP: Record<LineName, string> = {
  stable: 'The released font, as people use it.',
  candidate: 'The release being tried out before it comes out: only fixes go in.',
  next: "Changes approved for the next release. New drafts start here, so your changes go on top of everyone else's."
};
/** A new draft starts on Next when there is one: builders contribute to the next release. */
export const newDraftLine = (lines: Partial<Record<LineName, LineInfo>>): LineName => (lines.next ? 'next' : 'stable');

type Fetch = typeof fetch;

/** A line as the bucket has it now, or null (none yet, or no bucket). */
export async function loadLineInfo(supabaseUrl: string, line: Exclude<LineName, 'stable'>, f: Fetch = fetch): Promise<LineInfo | null> {
  try {
    const r = await f(`${filesUrl(supabaseUrl)}${line}/latest.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    return j && typeof j.design_hash === 'string' && typeof j.data === 'string' ? { ...j, line } : null;
  } catch {
    return null;
  }
}

/** A line's files (they never change under one commit, so a browser may keep them). */
export async function loadLineData(supabaseUrl: string, info: LineInfo, f: Fetch = fetch): Promise<LineData> {
  const r = await f(filesUrl(supabaseUrl) + info.data);
  if (!r.ok) throw new Error(`${lineTitle(info)} couldn't be loaded (${r.status})`);
  return fromPayload(await r.json());
}
export const fromPayload = (p: Pick<LinePayload, 'design' | 'glyphs' | 'svgs'>): LineData =>
  ({ design: p.design, typing: T.fromCatalog(p.glyphs), svgs: p.svgs });

/** What `latest.json` says for a line put online from the local server's files. */
export function lineInfo(line: Exclude<LineName, 'stable'>, p: LinePayload, version: string | null, hasFont: boolean): LineInfo {
  return { line, commit: p.commit, version: line === 'next' ? null : version, date: p.date, design_hash: p.design_hash, csv_hash: p.csv_hash,
    data: `${line}/${p.commit}.json`, ttf: hasFont ? `${line}/${p.commit}.ttf` : null,
    ...(hasFont ? { glyphs: p.glyphs.filter((g) => g.svg).map((g) => g.glyph).sort() } : {}) };
}

async function put(c: SupabaseClient, path: string, body: Blob, type: string, cache = '60') {
  const { error } = await c.storage.from(BUCKET).upload(path, body, { upsert: true, contentType: type, cacheControl: cache });
  if (error) throw new Error(/bucket/i.test(error.message) ? 'Supabase has no lines bucket yet: run supabase/014_next.sql.' : `${line(path)} couldn't be put online: ${error.message}`);
}
const line = (path: string) => (path.startsWith('next/') ? 'Next' : 'The candidate');

/** Put a line online (admin, local Builder): its files and font under its commit, then `latest.json`, which the
 *  online Builder reads, last. `version`: the candidate's tag ("3.400-rc.2"). */
export async function publishLine(c: SupabaseClient, which: Exclude<LineName, 'stable'>, p: LinePayload, font: Blob | null, version: string | null = null): Promise<LineInfo> {
  const info = lineInfo(which, p, version, !!font);
  const files = JSON.stringify({ design: p.design, glyphs: p.glyphs, svgs: p.svgs });
  await put(c, info.data!, new Blob([files], { type: 'application/json' }), 'application/json', '31536000');
  if (font) await put(c, info.ttf!, font, 'font/ttf', '31536000');
  await put(c, `${which}/latest.json`, new Blob([JSON.stringify(info)], { type: 'application/json' }), 'application/json');
  return info;
}
