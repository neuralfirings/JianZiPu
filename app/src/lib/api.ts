// Thin client for the Python web server (python3 -m jzpbuild.webserver).
import type { GlossaryLayout, GlossaryRows, GRow, Group } from './glossary';
import type { LinePayload } from './lines';
export type Design = {
  version: 2;
  center: { x: number; y: number };
  areas: Record<string, Area>;
  layouts: Layout[];
  test_sets?: Record<string, string[]>;
  /** Reference stroke weight in SVG/font units: the thickness every glyph should sit around (glyph editor). */
  glyph_weight?: number;
};
export type SvgCheck = { ok: boolean; error?: string; d?: string; contours?: number; points?: number; bounds?: [number, number, number, number] | null; viewBox?: [number, number, number, number] };
export type Area = { label?: string; size: [number, number]; glyphs: string[]; advance?: number };
export type Slot = {
  name: string;
  optional?: boolean;
  alternatives: string[][];
  repeat?: [number, number];
  requires?: string[];
};
export type GapEntry = { when_base?: string[]; when_elem?: string[]; value: number };
export type Relationship = {
  axis: 'x' | 'y';
  elem: string;
  base: string | null;
  base_edge?: string;
  elem_edge?: string;
  gap: number | GapEntry[];
};
export type Layout = {
  name: string;
  label?: string;
  slots: Slot[];
  requires_any?: string[];
  priority?: string[];
  relationships: Relationship[];
  center: { y?: string[] | null; x?: string[] | null; y_phantom?: string[]; x_phantom?: string[]; y_target?: number; x_target?: number };
};
export type Stats = {
  rules: number; skipped: number; pair_lookups: number; est_bytes: number;
  per_layout: Record<string, { shapes: number; rules: number; skipped: number; est_bytes: number }>;
  skipped_by_layout: Record<string, SkipGroup[]>;
};
/** Why a set of word shapes could not be positioned (from the resolver). */
export type SkipGroup = {
  kind: 'no_gap' | 'no_rule' | 'base_absent' | 'self' | 'circular' | 'other';
  elem: string | null; elems?: string[] | null; axis: 'x' | 'y' | string[] | null; base: string | null;
  count: number; base_glyphs: string[]; elem_glyphs: string[];
  examples: { names: string[]; pinned: Record<string, string>; message: string }[];
};
export type DesignPayload = { design: Design; hash: string; warnings: string[]; stats: Stats };
export type ResolvedElement = {
  name: string; el: string; area: string; slot: string; instance: number;
  size: [number, number]; x: number | null; y: number | null;
};
export type ResolvePayload = {
  ok: boolean; error: string | null; elements: ResolvedElement[];
  /** parts the resolver couldn't place on an axis (parked at 0 there), with why; empty when ok */
  unplaced?: Record<string, Partial<Record<'x' | 'y', string>>>;
  chosen: Record<string, Relationship | null>; pins: Record<string, string[]>;
};
export type WordPiece = {
  glyphs: string[]; layout: string | null; shape?: string[]; choice?: (number | number[] | null)[];
  pinned?: Record<string, string>; pen: number;
  elements: { name: string; area: string; glyph: string; x: number; y: number; size: [number, number] }[];
};
export type WordPayload = { ok: boolean; words: { word: string; glyphs: string[]; pieces: WordPiece[]; advance: number }[] };
/** A glyph the app knows about: its SVG and the areas it is in. Its spellings live in `app.typing`. */
export type GlyphRow = { glyph: string; svg: boolean; areas: string[]; row?: boolean };
/** What the server sends per glyph: the catalog row plus its components.csv spelling fields. */
export type CatalogRow = GlyphRow & Record<string, unknown>;
export type TypingIssue = import('./typing').Issue;
export type RoundTrip = { glyph: string; field: string; value: string; got: string[]; texts: string[]; message: string };
export type TypingPreview = {
  ok: boolean; error?: string; errors: TypingIssue[]; seconds?: number;
  not_built?: string[]; missing_chars?: Record<string, string[]>; roundtrip?: RoundTrip[];
  /** Glyphs the last build hasn't got, drawn into the preview from their drawings (no Build needed). */
  drawn?: string[];
  /** Chinese characters the last build lacks, copied in from the base font; `base_font`: the server has it. */
  copied?: string[]; base_font?: boolean;
  words?: (WordPayload['words'][number] & { texts: string[]; clusters?: number[] })[];
  changed?: { word: string; before: string[]; after: string[]; after_texts: string[] }[];
};
/** Builder > More > Check the glossary. `problems`: rows the page can't show, unknown sections; `unlisted`: glyphs with
 *  spellings and no row (a note: a shorthand can be typed and not listed); `typing`: examples whose
 *  spellings give different glyphs; `not_built`: glyphs with no drawing yet, whose examples wait; `drawn`: glyphs
 *  the last build hasn't got, drawn in from their files; `missing_chars`: Chinese characters only a Build adds;
 *  `tables`: each section's table as the next release writes it; `error`: what a release would stop on;
 *  `font_url`: the font the examples were typed with, to draw them in. */
export type GlossaryCheck = {
  ok: boolean; error?: string; problems?: string[]; unlisted?: string[]; typing?: string[]; not_built?: string[]; drawn?: string[]; missing_chars?: string[];
  tables?: { id: string; title: string; html: string }[]; font?: 'build' | 'released'; font_url?: string;
  /** Rows left out because these spellings lack one of their glyphs (kept from a Change Request before its release). */
  waiting?: { section: string; name: string; glyphs: string[] }[];
};
/** The font the glossary check types with when it isn't one of this server's builds. */
export const GLOSSARY_FONT = '/api/glossary/font';
/** One finished build: its exact TTF lives in a temp dir on the server while it runs. */
export type Build = { id: string; time: number; bytes: number; ok: boolean; seconds: number | null; url: string; file: string };
export type BuildStatus = {
  state: 'idle' | 'running' | 'done'; log: string[]; started: number | null; finished: number | null;
  ok: boolean | null; font_exists: boolean; font_mtime: number | null;
  build: Build | null;      // the latest finished build
  builds: Build[];          // newest first
};

/** Where the release stands (local server only, jzpbuild/release.py), and the last step's log. */
export type ReleaseStatus = {
  git: { branch: string; release: string | null; version: string | null; dirty: string[]; tags: string[]; candidates: string[]; repo: string | null; error?: string;
    /** CHANGELOG.md: the lines queued under Unreleased, and this release's entry from its last candidate */
    unreleased?: string; previous_notes?: string;
    /** The line the next release is made from (the branch next), as this copy last fetched it; null: none yet */
    next?: { commit: string; date: string; subject: string; ahead: number; unpushed: boolean } | null;
    /** Versions with a release branch here that aren't released yet */
    open_releases?: string[] };
  job: { action: ReleaseStep | null; state: 'idle' | 'running' | 'done'; log: string[]; error: string | null;
    result: { branch?: string; tag?: string; version?: string; pr_url?: string; release_url?: string; commit?: string; date?: string; added?: boolean;
      /** Build candidate and Publish: what happened to Next (release/merge_into_next) */
      next?: NextMerge } | null };
};
export type ReleaseStep = 'next-start' | 'next-add' | 'switch' | 'start' | 'candidate' | 'publish';
/** Bringing a candidate (or main, after a release) into Next: merged, nothing to do (why), or a clash (files). */
export type NextMerge = { merged: boolean; commit?: string; why?: string; clash?: string[] };

export type ServerConfig = { mode: 'local' | 'hosted'; commit: string | null; supabase_url: string | null; supabase_anon_key: string | null };
export type BaseInfo = { commit: string | null; version?: string | null; date: string | null; design_hash: string; csv_hash: string; svg_hashes: Record<string, string>;
  /** CHANGELOG.md's "## [Unreleased]" lines: what builds have that the released font doesn't */
  unreleased?: string };
/** Characters in the base font (TW-Kai), for the glyph editor's Text tool: each one's outline as SVG
 *  path data in the font's units (y down, baseline at 0), and the characters it hasn't got. */
export type BaseOutline = { ok: boolean; error?: string; upm: number; font?: string; chars: { char: string; d: string; advance: number }[]; missing: string[] };
/** A draft to build instead of the files on disk (hosted mode). */
export type BuildInputs = { design?: Design; rows?: Record<string, string>[]; svgs?: Record<string, string>; deleted?: string[] };

/** Set by hosted.svelte.ts: the signed-in tester's access token, and what to do when the server
 *  says the sign-in is gone (401). Local mode leaves both unset. */
export const session: { token: () => string | null; onSignedOut: () => void } = { token: () => null, onSignedOut: () => {} };

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body) headers['Content-Type'] = 'application/json';
  const token = session.token();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 401) session.onSignedOut();
  const data = await res.json();
  if (!res.ok && !(data && typeof data === 'object' && 'error' in data)) {
    throw new Error(`${method} ${url}: HTTP ${res.status}`);
  }
  return data as T;
}

export const api = {
  design: () => call<DesignPayload>('GET', '/api/design'),
  saveDesign: (design: Design, base_hash: string) =>
    call<{ ok: boolean; error?: string; conflict?: boolean; hash?: string; warnings?: string[]; stats?: Stats }>(
      'PUT', '/api/design', { design, base_hash }),
  check: (design: Design) => call<{ ok: boolean; error?: string; warnings?: string[]; stats?: Stats; hash?: string }>(
    'POST', '/api/design/check', { design }),
  resolve: (design: Design, layout: string, choice: (number | number[] | null)[], pinned: Record<string, string>, center = true) =>
    call<ResolvePayload>('POST', '/api/resolve', { design, layout, choice, pinned, center }),
  /** `typed`: the spellings to type the words with (unsaved too) and new glyphs' drawings (app.typedWith),
   *  so new spellings and glyphs show without a Build; without it, the last build's spellings. */
  words: (design: Design, words: string[], typed?: { rows: Record<string, string>[]; svgs: Record<string, string> }) =>
    call<WordPayload & { error?: string }>('POST', '/api/words', { design, words, ...typed }),
  glyphs: () => call<{ fields: string[]; glyphs: CatalogRow[]; control: string[]; order: string[]; hash: string; glossary_sections?: { id: string; title: string; usage?: [string, string] | null; description?: string; rows?: GRow[] }[]; glossary_groups?: Group[]; glossary_footer?: string; glossary_hash?: string; vertical_only?: string[] }>('GET', '/api/glyphs'),
  /** Write the glossary's rows into site/glossary.json (local mode), hash-checked like the spellings. */
  saveGlossary: (rows: GlossaryRows, base_hash: string, layout?: GlossaryLayout) =>
    call<{ ok: boolean; hash?: string; error?: string; conflict?: boolean }>('PUT', '/api/glossary', { rows, base_hash, layout }),
  /** Rewrite components.csv. 409 `conflict` if it changed on disk since `base_hash`; 400 `errors` on a clash. */
  saveGlyphs: (rows: Record<string, string>[], base_hash: string, design?: Design) =>
    call<{ ok: boolean; rows?: number; hash?: string; error?: string; conflict?: boolean; errors?: TypingIssue[] }>('PUT', '/api/glyphs', { rows, base_hash, design }),
  /** Unsaved spellings compiled into the last build (GSUB only): typed words, round trip, words that change. */
  typingPreview: (body: { design?: Design; rows: Record<string, string>[]; words?: string[]; base_rows?: Record<string, string>[]; compare_words?: string[]; roundtrip?: boolean; svg_names?: string[]; svgs?: Record<string, string> }) =>
    call<TypingPreview>('POST', '/api/typing/preview', body),
  /** Publish glossary: this glossary as the font page shows it with the released font's spellings (what waits for a
   *  glyph too); `candidate`: with the release branch's, for a candidate's page. */
  glossaryRender: (glossary: GlossaryRows, layout: GlossaryLayout, candidate = false) =>
    call<import('./glossaryStore').Rendered>('POST', '/api/glossary/render', { glossary, layout, ...(candidate ? { for: 'candidate' } : {}) }),
  /** The font page's glossary made from these (unsaved) spellings; the font it typed with is at `font_url`. */
  glossaryCheck: (rows: Record<string, string>[], design?: Design, svgs?: Record<string, string>, glossary?: GlossaryRows, layout?: GlossaryLayout) =>
    call<GlossaryCheck>('POST', '/api/glossary/check', { rows, design, svgs, glossary, layout }),
  svgs: () => call<Record<string, string>>('GET', '/api/svgs'),
  /** What the font build makes of an SVG: the flattened outline (`d`, SVG coordinates), counts, bounds. */
  checkSvg: (svg: string) => call<SvgCheck>('POST', '/api/svg/check', { svg }),
  /** The base font's outlines of these characters (the glyph editor's Text tool). */
  baseOutline: (text: string) => call<BaseOutline>('GET', `/api/base-font/outline?text=${encodeURIComponent(text)}`),
  /** Write inputs/svg/<name>.svg. A new file must not exist; an existing one must still match `baseHash` (else 409 conflict) unless `overwrite`. */
  saveSvg: (name: string, svg: string, baseHash: string | null, overwrite = false) =>
    call<{ ok: boolean; error?: string; exists?: boolean; conflict?: boolean; disk?: string; file?: string; bytes?: number; existed?: boolean; hash?: string; contours?: number; points?: number }>(
      'PUT', `/api/svg/${encodeURIComponent(name)}`, { svg, base_hash: baseHash, overwrite }),
  /** Delete inputs/svg/<name>.svg (local mode only). */
  deleteSvg: (name: string) => call<{ ok: boolean; error?: string }>('DELETE', `/api/svg/${encodeURIComponent(name)}`),
  /** Build the files on disk, or `inputs` (a draft) when given. */
  build: (inputs?: BuildInputs) => call<{ ok: boolean; error: string | null; status: BuildStatus }>('POST', '/api/build', inputs ?? {}),
  config: () => call<ServerConfig>('GET', '/api/config'),
  base: () => call<BaseInfo>('GET', '/api/base'),
  buildStatus: () => call<BuildStatus>('GET', '/api/build/status'),
  releaseStatus: () => call<ReleaseStatus>('GET', '/api/release/status'),
  /** A line's files (local): Next or a release branch as git has it here, for the online Builder (lib/lines.ts). */
  releaseLine: (ref: string) => call<LinePayload & { ok: boolean; error?: string }>('GET', `/api/release/line?ref=${encodeURIComponent(ref)}`),
  /** Its font, or null when none was built here. */
  releaseLineFont: async (ref: string): Promise<Blob | null> => {
    const r = await fetch(`/api/release/line.ttf?ref=${encodeURIComponent(ref)}`, { cache: 'no-store' });
    return r.ok ? r.blob() : null;
  },
  /** On a release branch (local): the released font's spellings and glyph names, what the font page types with. */
  released: () => call<{ ok: boolean; release: boolean; version?: string; rows?: Record<string, string>[]; glyphs?: string[] | null }>('GET', '/api/released'),
  /** One release step, in the background on the local server; poll releaseStatus for its log. */
  release: (step: ReleaseStep, body: { version?: string; notes?: string; message?: string; branch?: string } = {}) =>
    call<ReleaseStatus & { ok: boolean; error: string | null }>('POST', `/api/release/${step}`, body)
};
