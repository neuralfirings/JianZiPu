// The Release screen's helpers (routes/release): which Change Requests a release candidate takes,
// whether their approved changes are in the Builder yet, and the changelog entry they make.
import type { SvgMap } from './bundle';
import { diffBundle, type Current, type Item } from './merge';
import { keptIds, snapshot, throughEarlier, type ChangeRequest } from './requests';

/** 3.100 → 3.200: the next minor release. */
export function nextVersion(v: string | null | undefined): string {
  const m = /^(\d+)\.(\d{3})$/.exec(v ?? '');
  if (!m) return '3.200';
  const minor = Math.floor(Number(m[2]) / 100) * 100 + 100;
  return minor >= 1000 ? `${Number(m[1]) + 1}.000` : `${m[1]}.${String(minor).padStart(3, '0')}`;
}

const oldestFirst = (a: ChangeRequest, b: ChangeRequest) => a.created_at.localeCompare(b.created_at);

/** A kept request not in a candidate yet: In review, or In Next. Its `release` says which release it's in
 *  (set by Start release for what's in Next then, or by Add to this release); none: held for a later one. */
const waitingKept = (r: ChangeRequest) => keptIds(r).length > 0 && (r.status === 'in_review' || r.status === 'in_next');

/** Requests with approved changes that belong in this release: the ones in Next when it started, the ones you
 *  added to it, and the ones in its candidate. Oldest first, the order they're applied in. */
export function forRelease(reqs: ChangeRequest[], version: string): ChangeRequest[] {
  return reqs.filter((r) => r.release === version && (waitingKept(r) || r.status === 'in_candidate')).sort(oldestFirst);
}

/** Kept requests that aren't in this release: held for the one after (in Next, or not added anywhere yet). */
export function heldBack(reqs: ChangeRequest[], version: string): ChangeRequest[] {
  return reqs.filter((r) => waitingKept(r) && r.release !== version).sort(oldestFirst);
}

/** What Start release puts in the release: every request in Next (the branch is made from it), but those another
 *  open release has. */
export function inNextNow(reqs: ChangeRequest[], open: string[] = []): ChangeRequest[] {
  return reqs.filter((r) => r.status === 'in_next' && !(r.release && open.includes(r.release)));
}

/** Requests with approved changes that Add to Next takes: reviewed ones not in Next yet, and ones in it already
 *  (they show as in; a change that went back since comes in again). Not one you added to an open release:
 *  that comes into Next with its candidate. Oldest first. */
export function forNext(reqs: ChangeRequest[]): ChangeRequest[] {
  return reqs.filter((r) => keptIds(r).length && (r.status === 'in_next' || (r.status === 'in_review' && !r.release))).sort(oldestFirst);
}

/** The commit message for Add to Next: "Next: <request titles>", then a line per request as a candidate's has. */
export function nextMessage(reqs: ChangeRequest[]): string {
  const titles = reqs.map((r) => r.title.trim()).filter(Boolean);
  if (!titles.length) return 'Next: design changes';
  return [`Next: ${titles.join('; ')}`, '', ...reqs.map((r) => `- ${r.title.trim()} (${r.author_name ?? 'a tester'}, ${keptIds(r).length} of ${r.item_ids.length} approved)`)].join('\n');
}

/** A request's approved changes that the Builder doesn't have yet (empty: all in). A change made on top of an
 *  earlier request (`reqs`: every request) takes that one's change with it, kept or not: no clash. */
export function missing(r: ChangeRequest, fontSvgs: SvgMap, cur: Current, reqs: ChangeRequest[] = []): Item[] {
  const { bundle } = snapshot(r.bundle, fontSvgs, keptIds(r));
  return throughEarlier(diffBundle(bundle, cur), bundle, r.bundle.manifest.onTop, reqs, fontSvgs, cur);
}

/** Whether a request still has approved changes to bring in, given what `missing` found. Once a request is
 *  in (`wasIn`: it showed all in, or you picked through its clashes), a change that differs from both the
 *  request and its start is yours, made here since (Check and adjust: a spelling added, a gap moved): it
 *  stays as you made it. A change back as it started (Discard, Undo) still has to come in. */
export function stillToAdd(left: Item[], wasIn: boolean): boolean {
  return wasIn ? left.some((i) => !i.conflict) : left.length > 0;
}

/** The requests that are in for a release, kept in this browser so a reload remembers them. */
export const inKey = (version: string) => `jzp-release-in-${version}`;
export function loadIn(version: string): string[] {
  try { const v = JSON.parse(localStorage.getItem(inKey(version)) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function saveIn(version: string, ids: string[]) {
  try { localStorage.setItem(inKey(version), JSON.stringify(ids)); } catch { /* storage off: remembered until reload */ }
}

/** A changelog entry's lines by their `### ` heading, in order ('' for lines before any heading). */
function sections(md: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let head = '';
  for (const line of md.split('\n')) {
    const m = /^###\s+(.*)$/.exec(line);
    if (m) { head = m[1].trim(); if (!out.has(head)) out.set(head, []); continue; }
    if (!line.trim()) continue;
    if (!out.has(head)) out.set(head, []);
    out.get(head)!.push(line);
  }
  return out;
}

/** The changelog entry (Keep a Changelog) for a release: what this release's last candidate wrote
 *  (`previous`, on a second candidate), the lines code changes queued under Unreleased
 *  (`queued`), and the requests in it with their credit, each line once. */
export function releaseNotes(reqs: ChangeRequest[], queued = '', previous = ''): string {
  const lines = reqs.map((r) => `- ${r.title.trim()}${r.credit.trim() ? ` (thanks to ${r.credit.trim()})` : ''}`);
  if (!queued.trim() && !previous.trim()) return lines.length ? `### Changed\n\n${lines.join('\n')}\n` : '### Changed\n\n- ';
  const all = sections(previous);
  const add = (head: string, line: string) => {
    if ([...all.values()].some((ls) => ls.includes(line))) return;
    all.set(head, [...(all.get(head) ?? []), line]);
  };
  for (const [head, ls] of sections(queued)) ls.forEach((l) => add(head, l));
  lines.forEach((l) => add('Changed', l));
  return [...all].filter(([, ls]) => ls.length).map(([head, ls]) => (head ? `### ${head}\n\n` : '') + ls.join('\n')).join('\n\n') + '\n';
}

/** The queued changes under "## [Unreleased]" as plain lines, for Build & test. */
export function unreleasedLines(text: string | null | undefined): string[] {
  return (text ?? '').split('\n').filter((l) => /^\s*[-*]\s+/.test(l)).map((l) => l.replace(/^\s*[-*]\s+/, '').trim());
}

/** The commit message for the design changes a candidate takes. */
export function commitMessage(version: string, reqs: ChangeRequest[]): string {
  const head = `${version}: changes from ${reqs.length} Change Request${reqs.length === 1 ? '' : 's'}`;
  return [head, '', ...reqs.map((r) => `- ${r.title.trim()} (${r.author_name ?? 'a tester'}, ${keptIds(r).length} of ${r.item_ids.length} approved)`)].join('\n');
}

/** The files a release branch and Next carry (release.py's FONT_PATHS). Switch to Next brings these along when
 *  they're saved and not committed; anything else (code) has to be committed or put aside first. */
const FONT_PATHS = ['builder/inputs/', 'builder/VERSION', 'site/JianZiPu.ttf', 'site/version.json'];
export const notFontFiles = (dirty: string[]) => dirty.filter((f) => !FONT_PATHS.some((p) => f === p || (p.endsWith('/') && f.startsWith(p))));

/** What Add to Next commits: the files under builder/inputs saved but not committed (`git status`), each said as
 *  what it is: a glyph's drawing (`glyph`, its name), the spellings, the design. Anything else isn't Next's. */
export type NextChange = { file: string; label: string; glyph?: string; gone?: boolean };
export function nextChanges(dirty: string[], exists: (glyph: string) => boolean = () => true): NextChange[] {
  return dirty.filter((f) => f.startsWith('builder/inputs/')).sort().map((file) => {
    const svg = /^builder\/inputs\/svg\/(.+)\.svg$/.exec(file);
    if (svg) return exists(svg[1]) ? { file, label: `The drawing of ${svg[1]}`, glyph: svg[1] } : { file, label: `${svg[1]}'s drawing, removed`, gone: true };
    if (file.endsWith('/components.csv')) return { file, label: 'Spellings (components.csv)' };
    if (file.endsWith('/design.json')) return { file, label: 'The design: areas, word types and spacing (design.json)' };
    return { file, label: file.slice('builder/inputs/'.length) };
  });
}
