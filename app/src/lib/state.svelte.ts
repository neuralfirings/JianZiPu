// App state: the editable design and the spellings (components.csv), with one
// undo/redo history and one browser draft for both, the glyph catalog and SVG
// sources, and save/budget status. Save writes design.json and components.csv,
// each hash-checked; a spelling clash pauses Save (the build would fail).
// Glyph files from a merge (Review → Apply) wait in `pendingSvgs` until Save too.
// Hosted (pilot) mode: everything above is the signed-in tester's draft; Save uploads it
// to Supabase (drafts.ts) instead of writing files, and saves itself every 30 s.
import { api, type BuildInputs, type Design, type GlyphRow, type Stats, type WordPiece } from './api';
import { BundleError, diffSvgs, isEmptyBundle, makeBundle, type BaseVersion, type Bundle, type SvgMap } from './bundle';
import { deleteDraft, DraftConflict, draftStamp, loadDraft, loadRequestDraft, saveDraft, saveRequestDraft } from './drafts';
import { hosted } from './hosted.svelte';
import { applyMerge, fontUpdateItems, glossaryItems, same, unitOf, type Item } from './merge';
import { day, fontOf, pilot } from './pilot.svelte';
import { allRequests, keptGlossary, myRequests, openRequestOf, requestGlyphs, stacked, type ChangeRequest, type RequestDraft, type RequestGlyphs } from './requests';
import { isNetworkError } from './net';
import { renameIn, renameProblem, type RenameImpact } from './rename';
import { BOX } from './svg';
import { drawDrafts, jzpWords, piecesGlyphs, planDrafts, trialDesign, trialTyping, type DraftPlan, type PageDraft, type Undrawn } from './glossaryDrafts';
import { exampleSvg, fitToInk } from './exampleSvg';
import { drawingOf, drawnAs } from './twins';
import { changeNote, GlossaryConflict, loadGlossary, loadVersion, publish as publishGlossaryFile, publishedVersion, saveGlossary, type GlossaryDoc, type GlossaryVersion, type Rendered, type Waiting } from './glossaryStore';
import { changedLayout, changedSections, cleanLayout, cleanRows, emptyLayout, isRowId, renameInRows, rowKey, sectionList, withIds, type GlossaryLayout, type GlossaryRows, type GRow, type Section } from './glossary';
import * as T from './typing';
import { candidateReleased, loadLineData, loadLineInfo, newDraftLine, lineTitle, type LineInfo, type LineName } from './lines';
import { spellingIndex, spellingTable, typeHint } from './spellOut';
import { verticalOnlyGlyphs } from './vertical';

const DRAFT_KEY = 'jzp-builder-draft';
export const AUTOSAVE_MS = 30_000;

/** Unsaved glyph files: text to write, or null to delete. */
export type PendingSvgs = Record<string, string | null>;
/** What a merge puts into the unsaved changes (merge.ts applyMerge). */
export type Changes = { design: Design; typing: T.Typing; svgWrites: SvgMap; svgDeletes: string[]; glossary: GlossaryRows; glossaryLayout: GlossaryLayout };
/** The font version a hosted draft started from, and the originals a merge needs. */
/** A line's files as the app holds them (`commit`: the one they're from, for Candidate and Next). */
export type LineFiles = { design: Design | null; typing: T.Typing; svgs: SvgMap; commit?: string | null };
export type DraftBase = { version: BaseVersion; design: Design; typing: T.Typing; svgs: SvgMap; glossary?: GlossaryRows; glossaryLayout?: GlossaryLayout };
/** Unsaved edits as this browser keeps them. `base`: what the draft had started from then (hosted). */
type Buffer = { hash?: string; stamp?: string | null; base?: DraftBase; design: Design; changes: string[]; csvHash?: string; typing?: T.Typing; svgs?: PendingSvgs; glossaryHash?: string; glossaryVersion?: number | null; glossary?: GlossaryRows; glossaryLayout?: GlossaryLayout };
/** An undo step. `svgs`: the unsaved glyph files then; `all`: every glyph file then, kept by a step that moves the
 *  draft's base (bringing in the font's updates, or moving to another line), which Save may write before an undo. */
type Step = { label: string; json: string; typing: string; svgs: string; glossary?: string; layout?: string; base?: string; all?: string };

export function withPending(saved: SvgMap, pending: PendingSvgs): SvgMap {
  const out = { ...saved };
  for (const [n, t] of Object.entries(pending)) if (t == null) delete out[n]; else out[n] = t;
  return out;
}

export type ErrorFix = 'load' | 'save' | 'check' | 'undo' | 'reload' | 'feedback' | null;

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

class DesignState {
  design = $state<Design | null>(null);
  diskHash = $state('');
  savedJson = $state('');
  warnings = $state<string[]>([]);
  stats = $state<Stats | null>(null);
  error = $state<string | null>(null);
  /** What the error banner's button does: load again, save again, check again, undo the edit
   *  that broke the design, reload the page (a newer app), or send feedback (nothing to retry). */
  errorFix = $state<ErrorFix>(null);
  loading = $state(true);
  saving = $state(false);
  conflict = $state<string | null>(null);
  lastSaved = $state<Date | null>(null);
  draftRestored = $state(false);

  undoStack: Step[] = $state([]);
  redoStack: Step[] = $state([]);
  changes = $state<string[]>([]);

  /** Spellings by glyph (components.csv), the saved copy, and the file's hash/order on disk. */
  typing = $state<T.Typing>({});
  savedTypingJson = $state('{}');
  /** The glossary's rows by section (site/glossary.json, Glyphs > Glossary): now, as saved, its file's hash, and main's. */
  glossary = $state<GlossaryRows>({});
  savedGlossaryJson = $state('{}');
  glossaryHash = $state('');
  mainGlossary = $state<GlossaryRows>({});
  /** Its section titles and subtitles, with their titles and descriptions (Glyphs > Glossary): now, as saved, and main's. */
  glossaryLayout = $state<GlossaryLayout>(emptyLayout());
  savedLayoutJson = $state(JSON.stringify(emptyLayout()));
  mainLayout = $state<GlossaryLayout>(emptyLayout());
  /** The glossary kept online (supabase/010_glossary.sql): the version this Builder loaded (null: none saved yet,
   *  the font files' glossary is shown), and the one on the font page now. */
  glossaryVersion = $state<GlossaryVersion | null>(null);
  glossaryPublished = $state<GlossaryVersion | null>(null);
  /** An admin's Save found a newer version of the glossary than the one it started from. */
  glossaryConflict = $state(false);
  /** Signed in as an admin, with the online glossary in reach: Glyphs > Glossary saves there (a new version),
   *  not into a draft or site/glossary.json. Everyone else's glossary changes stay in their draft. */
  get glossaryDirect() {
    return !!hosted.client && !!hosted.user && hosted.isAdmin;
  }
  csvHash = $state('');
  csvOrder = $state<string[]>([]);
  /** Set when Save was refused because spellings clash or are malformed. */
  paused = $state<T.Issue[] | null>(null);
  /** Which file a hash conflict is about. */
  conflictFile = $state<'design.json' | 'components.csv' | 'site/glossary.json'>('design.json');

  glyphs = $state<GlyphRow[]>([]);
  /** Built-in glyphs typed by symbols (blank, blank_colon…): never need a spelling. */
  control = $state<string[]>([]);
  /** Glyphs the font sets vertically without their colon (only a vertical word can hold them: shang = :shang),
   *  from the design being edited, so a glyph just put in a vertical-only area drops its colon at once. */
  verticalOnly = $derived(verticalOnlyGlyphs(this.design));
  /** The glossary's subtitles on the font page (site/glossary.json), in page order; empty where the server has no site/. */
  get glossarySections(): (Section & { description?: string })[] {
    return sectionList(this.glossaryLayout);
  }
  /** Every glyph outline as the app shows it: saved files plus `pendingSvgs`. */
  svgs = $state<Record<string, string>>({});
  /** The saved outlines (local: the files; hosted: the font plus the saved draft). */
  savedSvgs = $state<SvgMap>({});
  pendingSvgs = $state<PendingSvgs>({});
  /** Unsaved outlines from the glyph editor, shown in place of the file wherever glyphs render. */
  preview = $state<Record<string, string>>({});

  // ---- the line the draft is on (lib/lines.ts)
  /** Each line's files as loaded: Stable is the server's own (local: the files on disk), Candidate and Next come from
   *  the `lines` bucket when a draft is on them (or one is chosen). */
  lineData = $state<Partial<Record<LineName, LineFiles>>>({});
  /** Where each line stands (hosted): Stable from the server, Candidate and Next from the bucket. */
  lines = $state<Partial<Record<LineName, LineInfo>>>({});
  /** The draft's line couldn't be loaded: it's shown against Stable meanwhile. */
  lineError = $state<string | null>(null);
  /** The line the draft is on: Stable for a draft from before lines, and locally. */
  get lineName(): LineName {
    return this.draftBase?.version.line ?? 'stable';
  }
  private held(n: LineName = this.lineName): LineFiles {
    return this.lineData[n] ?? this.lineData.stable ?? { design: null, typing: {}, svgs: {} };
  }
  private setHeld(patch: Partial<LineFiles>) {
    this.lineData = { ...this.lineData, [this.lineName]: { ...this.held(), ...patch } };
  }
  /** The font's own outlines on the draft's line (a glyph the draft never touched shows as the line has it). */
  get lineSvgs(): SvgMap { return this.held().svgs; }
  set lineSvgs(v: SvgMap) { this.setHeld({ svgs: v }); }
  /** The line's design and spellings. */
  get lineDesign(): Design | null { return this.held().design; }
  set lineDesign(v: Design | null) { this.setHeld({ design: v }); }
  get lineTyping(): T.Typing { return this.held().typing; }
  set lineTyping(v: T.Typing) { this.setHeld({ typing: v }); }
  /** Where the draft's line stands now (hosted; null locally): its version, date and hashes. */
  get line(): LineInfo | null {
    return this.lines[this.lineName] ?? null;
  }
  /** The outlines the server has (Stable): a hosted build sends what the draft has differently from these. */
  get serverSvgs(): SvgMap {
    return this.lineData.stable?.svgs ?? {};
  }
  /** Load a line's files if they aren't here yet (Stable always is). */
  async loadLine(n: LineName): Promise<void> {
    if (this.lineData[n] || n === 'stable') return;
    const info = this.lines[n], url = hosted.config?.supabase_url;
    if (!info || !url) throw new Error(`${n === 'next' ? 'Next' : 'The release candidate'} isn't online yet`);
    const d = await loadLineData(url, info);
    this.lineData = { ...this.lineData, [n]: { ...d, commit: info.commit } };
  }
  /** Hosted: look again at where Next and the candidate are (their latest.json, a small public file), so a draft
   *  open in a tab hears that its line moved without a reload: the update banner then offers it. Stable moves only
   *  with a deploy, which reloads the app. Quiet on failure: the next look tries again. */
  async refreshLines(): Promise<boolean> {
    const url = hosted.config?.supabase_url;
    if (!hosted.isHosted || !url || this.loading) return false;
    try {
      const [candidate, next] = await Promise.all([loadLineInfo(url, 'candidate'), loadLineInfo(url, 'next')]);
      // a line that didn't answer (null) is left as it was: a failed fetch isn't a line taken down
      const now = { candidate, next } as const;
      const moved = (['candidate', 'next'] as const).filter((n) => now[n] && now[n]!.commit !== this.lines[n]?.commit);
      if (!moved.length) return false;
      this.lines = { ...this.lines, ...Object.fromEntries(moved.map((n) => [n, now[n]!])) };
      for (const n of moved) if (this.lineData[n]) { const { [n]: _, ...rest } = this.lineData; this.lineData = rest; }
      if (moved.includes(this.lineName as 'next')) await this.loadLine(this.lineName);
      return true;
    } catch { return false; }
  }
  /** What the draft started from; null until loaded (and in local mode). */
  draftBase = $state<DraftBase | null>(null);
  /** The one the draft had when it was last loaded or saved: Discard goes back to it, with the rest. */
  private savedBase: DraftBase | null = null;
  /** The stored draft's updated_at as last loaded or saved here (null: no draft yet). */
  draftStamp = $state<string | null>(null);
  /** Save could not reach Supabase: the edits wait in this browser. */
  offline = $state(false);
  /** Hosted: the last draft save got an answer that said no (a storage rule, a size limit…). */
  saveRefused = $state<string | null>(null);
  /** Someone saved the draft elsewhere after it was loaded here: their timestamp. */
  savedElsewhere = $state<string | null>(null);
  /** The tester's Change Requests (hosted); an edit after one was sent is a change on top of it (requests.ts stacked). */
  requests = $state<ChangeRequest[]>([]);
  /** A Change Request written but not sent yet (hosted), kept with the draft. */
  requestDraft = $state<RequestDraft | null>(null);

  /** The draft on top of the tester's Change Requests (requests.ts stacked): what Send offers is what changed since. */
  stacked(): ReturnType<typeof stacked> {
    return stacked(this.bundle(), this.requests, this.lineSvgs, { glossary: !this.glossaryDirect });
  }
  /** A Change Request went out. The draft stays editable: an edit from now on is a change on top of it. */
  requestSent(r: ChangeRequest) {
    this.requests = [r, ...this.requests.filter((x) => x.id !== r.id)];
  }
  /** Keep the Change Request being written (null: drop it), with the draft in Supabase. */
  async keepRequestDraft(d: RequestDraft | null) {
    const c = hosted.client, uid = hosted.user?.id;
    if (!c || !uid) throw new Error('Sign in again to save.');
    await saveRequestDraft(c, uid, d);
    this.requestDraft = d;
  }
  /** Load the tester's requests again (a status may have moved on). */
  async refreshRequests() {
    const c = hosted.client, uid = hosted.user?.id;
    if (c && uid) this.requests = await myRequests(c, uid);
  }
  get designDirty() {
    return this.design !== null && JSON.stringify(this.design) !== this.savedJson;
  }
  get typingDirty() {
    return JSON.stringify(this.typing) !== this.savedTypingJson;
  }
  /** Glossary rows with no id yet (a row gets one when the glossary is saved): Review › Feedback can't link to them. */
  get rowsWithoutId() {
    return Object.values(this.glossary).flat().filter((r) => !isRowId(r.id)).length;
  }
  /** Give every glossary row its id and save the glossary (an admin's: a new version online), when nothing else is
   *  unsaved. */
  async giveRowIds(): Promise<boolean> {
    if (this.dirty || !this.rowsWithoutId) return false;
    this.glossary = withIds(this.glossary, JSON.parse(this.savedGlossaryJson));
    if (this.glossaryDirect) this.glossaryNote = 'Gave every row its id';   // the version's note in History (the local file has none)
    const ok = await this.save();
    if (!ok) this.glossaryNote = null;
    return ok;
  }
  get glossaryDirty() {
    return JSON.stringify(this.glossary) !== this.savedGlossaryJson || JSON.stringify(this.glossaryLayout) !== this.savedLayoutJson;
  }
  get svgsDirty() {
    return Object.keys(this.pendingSvgs).length > 0;
  }
  get dirty() {
    return this.designDirty || this.typingDirty || this.svgsDirty || this.glossaryDirty;
  }
  /** Something a draft save writes. An admin's glossary changes aren't: they wait for Save (each one is a
   *  version in the glossary's history, so autosave leaves them alone). */
  get draftDirty() {
    return this.designDirty || this.typingDirty || this.svgsDirty || (this.glossaryDirty && !this.glossaryDirect);
  }
  /** Number of unsaved edits for the header chip. */
  get unsavedCount() {
    return Math.max(this.changes.length, this.dirty ? 1 : 0);
  }
  /** Glyphs the app has that the server's font files don't (draft-added): the server's spelling
   *  checks need their names. */
  get extraGlyphs(): string[] {
    return Object.keys(this.svgs).filter((n) => !(n in this.serverSvgs));
  }
  /** What words are typed with in the live previews (api.words): the spellings as they are now and
   *  the new glyphs' drawings. */
  get typedWith(): { rows: Record<string, string>[]; svgs: Record<string, string> } {
    return { rows: T.toRecords(this.typing), svgs: this.extraSvgs };
  }
  /** Their drawings, so a preview can draw them in when the last build hasn't got them. */
  get extraSvgs(): Record<string, string> {
    return Object.fromEntries(this.extraGlyphs.map((n) => [n, this.svgs[n]]));
  }
  /** Hosted: the font the draft started from, which Your changes compare it with: "the font of
   *  21 Oct (3.200)". The date tells it apart from a later font with the same release number. */
  get referenceFont(): string {
    return fontOf(this.draftBase?.version);
  }
  /** The font on the server now, the same way: "the font of 12 Nov (3.200)". */
  get latestFont(): string {
    return fontOf(this.line);
  }
  /** The update button: "Bring 3.300 into my draft" for a new release, else "Bring the font's
   *  updates into my draft". */
  get bringLabel(): string {
    if (this.lineName === 'next') return 'Bring Next into my draft';
    return this.newRelease && this.line?.version ? `Bring ${this.line.version} into my draft` : "Bring the font's updates into my draft";
  }
  /** The update banner's title: "JianZiPu 3.300 is out", "3.400-rc.2 is out", "Next has moved", "The font was updated on 12 Nov". */
  get updateTitle(): string {
    if (this.lineName === 'next') return `Next has moved${this.line?.date ? ` (${day(this.line.date)})` : ''}`;
    if (this.newRelease && this.line?.version) return this.lineName === 'candidate' ? `${this.line.version} is out` : `JianZiPu ${this.line.version} is out`;
    return `The font was updated${this.line?.date ? ` on ${day(this.line.date)}` : ''}`;
  }
  /** The same, in a few words beside "Your draft": "3.300 is out", "Next moved", "font updated". */
  get movedShort(): string {
    if (this.lineName === 'next') return 'Next moved';
    return this.newRelease && this.line?.version ? `${this.line.version} is out` : 'font updated';
  }
  /** The draft is on a release candidate whose release is out: time to move to Stable or Next. */
  get lineEnded(): boolean {
    return this.lineName === 'candidate' && candidateReleased(this.line, this.lines.stable);
  }
  /** A newer release is out than the font the draft started from (hosted): the banner says
   *  "JianZiPu 3.300 is out". The font's files can also move without a release (a new CSV column,
   *  say); then the banner says "The font was updated on 12 Nov". */
  get newRelease(): boolean {
    if (!this.fontMoved || this.lineName === 'next') return false;
    const have = this.draftBase?.version.version, now = this.line?.version;
    return !have || !now || have !== now;
  }
  /** The font the update banner is about, for remembering a Not now: its release and the date its
   *  files last changed, so a later change under the same number shows the banner again. */
  get latestRelease(): string {
    return [this.lineName === 'stable' ? '' : this.lineName, this.line?.version, this.line?.date].filter(Boolean).join(' · ');
  }
  /** The font has moved since the draft started (hosted). */
  get fontMoved(): boolean {
    const b = this.draftBase, m = this.line;
    if (!b || !m) return false;
    if (b.version.design_hash !== m.design_hash || b.version.csv_hash !== m.csv_hash) return true;
    return Object.entries(b.svgs).some(([n, t]) => (this.lineSvgs[n] ?? null) !== t);
  }
  get savedTyping(): T.Typing {
    return JSON.parse(this.savedTypingJson);
  }
  /** Every glyph that exists: SVG files and design area members. */
  get known(): Set<string> {
    const k = new Set(this.glyphs.map((g) => g.glyph));
    for (const a of Object.values(this.design?.areas ?? {})) for (const g of a.glyphs) k.add(g);
    return k;
  }
  /** Spelling problems that pause Save. */
  get typingErrors(): T.Issue[] {
    return T.issues(this.typing, this.known);
  }
  /** The 简体 (else 繁體) of a glyph, for messages. */
  charOf(g: string): string {
    const s = this.typing[g];
    return T.main(s?.simplified || s?.traditional);
  }

  private get draftKey() {
    return hosted.isHosted ? `${DRAFT_KEY}:${hosted.user?.id ?? 'anon'}` : DRAFT_KEY;
  }

  async load() {
    this.loading = true;
    try {
      const [d, g, svgs] = await Promise.all([api.design(), api.glyphs(), api.svgs()]);
      this.diskHash = d.hash;
      this.warnings = d.warnings;
      this.stats = d.stats;
      this.glyphs = g.glyphs.map((r) => ({ glyph: r.glyph, svg: r.svg, areas: r.areas, row: r.row }));
      const typing = T.fromCatalog(g.glyphs);
      this.csvHash = g.hash;
      this.csvOrder = g.order;
      this.control = g.control;
      // the server's files are Stable (locally: whatever branch the files are on); Next and Candidate stay as loaded
      this.lineData = { ...this.lineData, stable: { design: d.design, typing, svgs } };
      this.mainGlossary = cleanRows(Object.fromEntries((g.glossary_sections ?? []).map((s) => [s.id, s.rows ?? []]))) ?? {};
      // a server from before section titles: every subtitle under one untitled one
      this.mainLayout = cleanLayout({ groups: g.glossary_groups ?? [{ id: 'glossary', title: '', sections: (g.glossary_sections ?? []).map((s) => s.id) }],
        sections: Object.fromEntries((g.glossary_sections ?? []).map((s) => [s.id, s])), footer: g.glossary_footer }) ?? emptyLayout();
      this.glossaryHash = g.glossary_hash ?? '';
      await this.loadOnlineGlossary();
      this.savedElsewhere = null;
      this.offline = false;
      this.saveRefused = null;
      if (hosted.isHosted) {
        const base = await api.base();
        const url = hosted.config?.supabase_url;
        const [candidate, next] = url ? await Promise.all([loadLineInfo(url, 'candidate'), loadLineInfo(url, 'next')]) : [null, null];
        this.lines = { stable: { line: 'stable', commit: base.commit, version: base.version ?? null, date: base.date, design_hash: base.design_hash, csv_hash: base.csv_hash },
          ...(candidate ? { candidate } : {}), ...(next ? { next } : {}) };
        // a line moved on: its new files load when the draft is on it
        for (const n of ['candidate', 'next'] as const) if (this.lineData[n] && this.lines[n]?.commit !== this.lineData[n]!.commit) { const { [n]: _, ...rest } = this.lineData; this.lineData = rest; }
        await this.loadDraft();
      } else {
        this.lines = {};
        this.draftBase = this.savedBase = null;
        this.setSaved(d.design, typing, svgs);
      }
      this.restoreBuffer();
      this.syncGlyphRows();
      this.fail(null);
      // the stats (rules, skipped shapes, size) came with the files; a draft or restored edits
      // are a different design, so count again
      if (JSON.stringify(this.design) !== JSON.stringify(d.design)) this.recheck();
    } catch (e) {
      const msg = (e as Error).message;
      if (e instanceof BundleError && e.newer)
        this.fail('Your draft was saved by a newer version of the Builder than this page. Reload the page to get it.', 'reload');
      else if (e instanceof BundleError)
        this.fail(`Your saved draft can't be opened: ${msg} It is still stored and nothing has been changed. Send feedback so it can be recovered.`, 'feedback');
      else if (hosted.isHosted)
        this.fail(`The Builder is taking a break: we can't reach it right now. Your saved draft is safe. (${msg})`, 'load');
      else this.fail(`Can't reach the web server. Run: cd builder && python3 -m jzpbuild.webserver  (${msg})`, 'load');
    } finally {
      this.loading = false;
    }
  }

  /** The glossary kept online, when someone is signed in: it replaces the font files' copy as "the font's"
   *  glossary (what a draft starts from, what an admin edits). None saved yet, or the table not made: the
   *  files' copy stays, and an admin's first Save makes version 1 from it. */
  private async loadOnlineGlossary() {
    this.glossaryVersion = null;
    this.glossaryPublished = null;
    this.glossaryConflict = false;
    const c = hosted.client;
    if (!c || !hosted.user) return;
    try {
      const g = await loadGlossary(c);
      if (!g) return;
      this.mainGlossary = g.rows;
      this.mainLayout = g.layout;
      this.glossaryVersion = { id: g.id, created_at: g.created_at, author: g.author, note: g.note, published_at: g.published_at };
      // the last one published, which may be an older version published again after this one
      this.glossaryPublished = (await publishedVersion(c)) ?? (g.published_at ? this.glossaryVersion : null);
    } catch (e) {
      console.warn('the online glossary could not be loaded', e);
    }
  }

  /** An admin's Save: the glossary as a new version online. False (with a message, or glossaryConflict) when it
   *  didn't save. `force`: on top of whatever the newest version is now. */
  private async saveGlossaryOnline(force: boolean): Promise<boolean> {
    const c = hosted.client;
    if (!c) return false;
    const before: GlossaryDoc = { rows: JSON.parse(this.savedGlossaryJson), layout: JSON.parse(this.savedLayoutJson) };
    this.glossary = withIds(this.glossary, before.rows);      // every row with its id, the ones it had kept
    const doc: GlossaryDoc = { rows: this.glossary, layout: this.glossaryLayout };
    try {
      let expected = this.glossaryVersion?.id ?? null;
      if (force) expected = (await loadGlossary(c))?.id ?? null;
      const note = this.glossaryNote ?? changeNote(before, doc);
      const v = await saveGlossary(c, doc, expected, note, hosted.user?.name || hosted.firstName || '');
      this.glossaryVersion = v;
      this.glossaryNote = null;
      this.glossaryConflict = false;
      this.savedGlossaryJson = JSON.stringify(this.glossary);
      this.savedLayoutJson = JSON.stringify(this.glossaryLayout);
      this.mainGlossary = clone(this.glossary);
      this.mainLayout = clone(this.glossaryLayout);
      if (this.draftBase) this.draftBase = { ...this.draftBase, glossary: clone(this.glossary), glossaryLayout: clone(this.glossaryLayout) };
      this.carried = null;
      return true;
    } catch (e) {
      if (e instanceof GlossaryConflict) { this.glossaryConflict = true; return false; }
      this.fail(`The glossary wasn't saved: ${(e as Error).message} Your changes are kept in this browser.`, 'save');
      return false;
    }
  }
  /** An admin's draft held glossary changes when it loaded (from before the glossary was kept online): they are
   *  the unsaved glossary changes now, and the stored draft keeps them until Save has put them online. */
  carried = $state<{ glossary?: GlossaryRows; glossaryLayout?: GlossaryLayout; baseGlossary?: GlossaryRows; baseGlossaryLayout?: GlossaryLayout; n: number } | null>(null);
  /** What the next glossary version's note says, when something other than an edit made it (a kept Change Request). */
  glossaryNote: string | null = null;

  /** Save the glossary online now, changed or not (its first version; before Publish). */
  async saveGlossaryNow(): Promise<boolean> {
    if (!this.glossaryDirect || this.saving) return false;
    if (!this.glossaryDirty && this.glossaryVersion) return true;
    this.saving = true;
    try {
      if (!this.glossaryNote && !this.glossaryVersion) this.glossaryNote = "The glossary as the font files had it";
      const ok = await this.saveGlossaryOnline(false);
      if (ok) this.persistDraft();
      return ok;
    } finally { this.saving = false; }
  }
  /** Review, Save decisions: a Change Request's kept glossary changes go into the glossary online, now (a new
   *  version; Publish glossary puts it on the page). Returns how many came in; throws when it couldn't save. */
  async keepGlossaryFrom(r: ChangeRequest, kept: string[]): Promise<number> {
    if (!this.design || !this.glossaryDirect) return 0;
    const got = keptGlossary(r, kept, this.lineSvgs, { design: this.design, typing: this.typing, svgs: this.svgs, glossary: this.glossary, glossaryLayout: this.glossaryLayout });
    if (!got) return 0;
    this.glossary = got.glossary;
    this.glossaryLayout = got.glossaryLayout;
    this.glossaryNote = `Change Request: ${r.title}`;
    if (!(await this.saveGlossaryNow()))
      throw new Error(this.glossaryConflict ? 'The glossary was saved somewhere else meanwhile: choose which one stays, then save the decisions again.'
        : `The glossary couldn't be saved, so the decisions weren't either. ${this.error ?? ''}`.trim());
    // Undo goes back to steps from before these rows came in: they're saved, so each step has them too (undoing an
    // earlier edit would otherwise take them out again, and the next Save would remove them)
    const withRows = (s: Step): Step => {
      if (!s.glossary || !s.layout) return s;
      const g = keptGlossary(r, kept, this.lineSvgs, { design: this.design!, typing: this.typing, svgs: this.svgs, glossary: JSON.parse(s.glossary), glossaryLayout: JSON.parse(s.layout) });
      return g ? { ...s, glossary: JSON.stringify(withIds(g.glossary, this.glossary)), layout: JSON.stringify(g.glossaryLayout) } : s;
    };
    this.undoStack = this.undoStack.map(withRows);
    this.redoStack = this.redoStack.map(withRows);
    return got.n;
  }
  private forceGlossary = false;
  /** The glossary was saved elsewhere: save this one on top of that version all the same. */
  async keepMyGlossary() {
    this.forceGlossary = true;
    this.glossaryConflict = false;
    return this.save();
  }
  /** The glossary was saved elsewhere: take that version and drop the glossary changes here. */
  async takeStoredGlossary() {
    await this.loadOnlineGlossary();
    this.glossary = clone(this.mainGlossary);
    this.glossaryLayout = clone(this.mainLayout);
    this.savedGlossaryJson = JSON.stringify(this.glossary);
    this.savedLayoutJson = JSON.stringify(this.glossaryLayout);
    if (this.draftBase) this.draftBase = { ...this.draftBase, glossary: clone(this.glossary), glossaryLayout: clone(this.glossaryLayout) };
    this.persistDraft();
  }

  /** Publish glossary: what the font page would show of the saved glossary (the server writes it with its font
   *  files), for the dialog to confirm. */
  async renderGlossary(): Promise<Rendered> {
    return api.glossaryRender(this.glossary, this.glossaryLayout);
  }
  /** The rows a publish leaves out because the font lacks a glyph, drawn as drafts for the page: each one's
   *  example laid out by the design here, from the drawings here (a draft's included), so any Builder draws them alike:
   *  a glyph that's only in a kept Change Request is laid out from that request's file, in the areas it puts it in. A row whose
   *  glyph was rejected goes as not yet available, never with the rejected drawing. `undrawn`: the rows that stay off the page. */
  async glossaryDrafts(doc: GlossaryDoc, waiting: Waiting[]): Promise<{ drafts: PageDraft[]; undrawn: Undrawn[] }> {
    if (!this.design || !waiting.length) return { drafts: [], undrawn: [] };
    const extra = await this.keptGlyphs(waiting.flatMap((w) => w.glyphs).filter((g) => !this.typing[g] || !this.svgs[g]));
    const { plans, undrawn } = planDrafts(waiting, doc.rows, doc.layout, this.typing, this.svgs, verticalOnlyGlyphs(trialDesign(this.design, extra)), extra);
    const words = [...new Set(plans.filter((p) => !p.trial).map((p) => p.word).filter(Boolean))];
    const laid: Record<string, WordPiece[]> = {};
    if (words.length) {
      const res = await api.words(this.design, words, { rows: T.toRecords(this.typing), svgs: this.buildInputs()?.svgs ?? {} });
      if (res.ok === false) throw new Error(res.error ?? "the drafts' examples couldn't be laid out");
      words.forEach((w, i) => { if (res.words[i]) laid[w] = res.words[i].pieces; });
    }
    const drawn = drawDrafts(plans, laid, this.svgs, extra.svgs, this.control, fitToInk, await this.trialWords(plans.filter((p) => p.trial), extra));
    return { drafts: drawn.drafts, undrawn: [...undrawn, ...drawn.undrawn] };
  }
  /** The drafts' words that use a glyph this Builder hasn't got, laid out with it in the areas its request puts it in
   *  (an empty box for one with no drawing that stands). Nothing here changes; {} when they can't be. */
  private async trialWords(plans: DraftPlan[], extra: RequestGlyphs): Promise<Record<string, WordPiece[]>> {
    const words = [...new Set(plans.map((p) => p.word).filter(Boolean))];
    if (!this.design || !words.length) return {};
    const names = [...new Set([...Object.keys(extra.names), ...Object.keys(extra.typing)])];
    const design = trialDesign(this.design, extra), boxes = [...new Set(plans.flatMap((p) => p.boxes ?? []))];
    try {
      const res = await api.words(design, words, { rows: T.toRecords(trialTyping(this.typing, extra, names)),
        svgs: { ...(this.buildInputs()?.svgs ?? {}), ...extra.svgs, ...Object.fromEntries(boxes.map((g) => [g, BOX])) } });
      return res.ok === false ? {} : Object.fromEntries(words.flatMap((w, i) => (res.words[i] ? [[w, res.words[i].pieces]] : [])));
    } catch (e) { console.warn("the drafts' words with a Change Request's glyph couldn't be laid out", e); return {}; }
  }
  /** {{u}} words the font page's font can't write: those that use a glyph it hasn't got (one drawn here but not in
   *  the server's files: a draft's or a kept Change Request's new glyph) or a spelling it hasn't got (one the server's
   *  spellings type differently, such as a new alternative spelling), each drawn as the design here lays it out: word → SVG. A word the page's font types is left out.
   *  Kept until the spellings or drawings change. */
  async drawnWords(words: string[]): Promise<Record<string, string>> {
    if (!this.design || !words.length) return {};
    const stamp = JSON.stringify(this.typing);
    if (stamp !== this.wordStamp) { this.wordCache.clear(); this.wordStamp = stamp; }
    // a word drawn before stands while each drawing it used is the same
    const kept = (w: string) => { const c = this.wordCache.get(w); return !!c && Object.entries(c.drew).every(([g, v]) => drawingOf(g, this.svgs) === v); };
    const want = [...new Set(words)].filter((w) => !kept(w));
    if (want.length) {
      // the page's font: on a release branch, the released one (origin/main's), not the next font's files here
      const rel = await this.releasedFont();
      const [res, font] = await Promise.all([
        api.words(this.design, want, this.typedWith),                     // the spellings here, and the drawings the server hasn't got
        api.words(this.held('stable').design ?? this.design, want, { rows: rel?.rows ?? T.toRecords(this.held('stable').typing), svgs: {} })   // as the font's own spellings type it
      ]);
      if (res.ok === false || font.ok === false) throw new Error("the glossary's words couldn't be laid out");
      const fontHas = (g: string) => (rel?.glyphs ? rel.glyphs.has(g) : drawnAs(g) in this.serverSvgs);
      want.forEach((w, i) => {
        const pieces = res.words[i]?.pieces ?? [], used = piecesGlyphs(pieces, this.control).filter((g) => !!drawingOf(g, this.svgs));
        const draft = used.some((g) => !fontHas(g))                      // a glyph drawn here, not in the page's font
          || (res.words[i]?.glyphs ?? []).join(' ') !== (font.words[i]?.glyphs ?? []).join(' ');   // or a spelling the font hasn't got
        const svg = draft ? exampleSvg(pieces, this.svgs, [], this.control) : null;
        this.wordCache.set(w, { svg: svg ? fitToInk(svg) : null, drew: Object.fromEntries(used.map((g) => [g, drawingOf(g, this.svgs) ?? ''])) });
      });
    }
    return Object.fromEntries(words.flatMap((w) => { const svg = this.wordCache.get(w)?.svg; return svg ? [[w, svg]] : []; }));
  }
  private wordCache = new Map<string, { svg: string | null; drew: Record<string, string> }>();
  /** On Next or a release branch (the local Builder): the released font's spellings and glyph names, which the font page
   *  types with; null elsewhere, where the server's files are the released ones. Asked each time: Start release
   *  changes the branch while the Builder is open. */
  private async releasedFont(): Promise<{ rows: Record<string, string>[]; glyphs: Set<string> | null } | null> {
    if (hosted.isHosted) return null;
    try {
      const r = await api.released();
      return r.ok && r.release && r.rows ? { rows: r.rows, glyphs: r.glyphs ? new Set(r.glyphs) : null } : null;
    } catch {
      return null;
    }
  }
  private wordStamp = '';
  /** How to type each {{u}} word, for its tooltip: its main 简体 spelling, then its main ASCII one ("打圆 · dayuan"),
   *  from the spellings here. Kept until the spellings change. */
  async wordHints(words: string[]): Promise<Record<string, string>> {
    if (!this.design || !words.length) return {};
    const stamp = JSON.stringify(this.typing);
    if (stamp !== this.hintStamp) { this.hintCache.clear(); this.hintStamp = stamp; }
    const want = [...new Set(words)].filter((w) => !this.hintCache.has(w));
    if (want.length) {
      const res = await api.typingPreview({ design: this.design, rows: T.toRecords(this.typing), words: want, roundtrip: false,
        svg_names: this.extraGlyphs, svgs: this.extraSvgs });
      const table = spellingTable(this.typing), index = spellingIndex(this.typing);
      want.forEach((w, i) => this.hintCache.set(w, typeHint(w, res.words?.[i] ?? null, table, index)));
    }
    return Object.fromEntries(words.flatMap((w) => { const h = this.hintCache.get(w); return h ? [[w, h]] : []; }));
  }
  private hintCache = new Map<string, string>();
  private hintStamp = '';
  /** The glyphs glossary rows name that this font hasn't got (approved, on their way into a release), to show the
   *  rows with: from Next as it is online, else (admins) from the Change Requests, never a rejected drawing or
   *  spelling. Only to look at: nothing goes into the draft. */
  async waitingGlyphs(names: string[]): Promise<RequestGlyphs> {
    const out: RequestGlyphs = { typing: {}, svgs: {}, names: {}, areas: {} };
    if (!names.length) return out;
    if (this.lines.next) await this.loadLine('next').catch((e) => console.warn("Next's glyphs could not be read", e));
    const next = this.lineData.next;
    if (next) {
      const partner = T.partners(next.typing);
      for (const n of names) {
        if (!next.svgs[n]) continue;
        // with its other form: a vertical form is typed by its partner's spellings
        for (const g of [n, partner[n], next.typing[n]?.vert_variant]) {
          if (!g || g in this.typing || g in this.svgs) continue;
          if (next.typing[g]) out.typing[g] = next.typing[g];
          if (next.svgs[g]) out.svgs[g] = next.svgs[g];
          out.areas![g] = Object.entries(next.design?.areas ?? {}).filter(([, a]) => a.glyphs.includes(g)).map(([a]) => a);
        }
      }
    }
    const kept = await this.keptGlyphs(names.filter((n) => !out.svgs[n]));
    return { typing: { ...kept.typing, ...out.typing }, svgs: { ...kept.svgs, ...out.svgs }, names: kept.names, areas: { ...kept.areas, ...out.areas } };
  }
  /** What the Change Requests know of glyphs this Builder hasn't got (admins), a rejected drawing or spelling left out. */
  private async keptGlyphs(names: string[]): Promise<RequestGlyphs> {
    const c = hosted.client;
    try { return requestGlyphs(names.length && c && hosted.isAdmin ? await allRequests(c) : [], names); }
    catch (e) { console.warn("kept Change Requests' glyphs could not be read", e); return requestGlyphs([], []); }
  }
  /** Put the saved glossary on the font page, with the drafts of its waiting rows. Returns when it was published. */
  async publishGlossary(r: Rendered, drafts: PageDraft[] = []): Promise<string> {
    const c = hosted.client, v = this.glossaryVersion;
    if (!c || !v) throw new Error('Save the glossary first.');
    const doc = { rows: this.glossary, layout: this.glossaryLayout };
    // {{u}} words with a glyph or spelling the font hasn't got: drawn, for the page to show as drafts
    const words = await this.drawnWords(jzpWords(doc)).catch(() => ({} as Record<string, string>));
    // and how to type them, for their tooltip (the page works out its own words' from its font)
    const hints = await this.wordHints(Object.keys(words)).catch(() => ({}));
    const at = await publishGlossaryFile(c, hosted.user?.id ?? null, doc, r, v.id, drafts, words, hints);
    this.glossaryVersion = { ...v, published_at: at };
    this.glossaryPublished = this.glossaryVersion;
    return at;
  }
  /** After a release: the version on the page, written again with the new font's spellings (the page uses a
   *  published glossary only when it was written for the font it serves). False when nothing was published. */
  async republishGlossary(): Promise<boolean> {
    const c = hosted.client, v = this.glossaryPublished ?? (c ? await publishedVersion(c) : null);
    if (!c || !v) return false;
    const doc = await loadVersion(c, v.id);
    const r = await api.glossaryRender(doc.rows, doc.layout);
    if (!r.ok) throw new Error(r.error ?? "the glossary couldn't be written for the page");
    // the rows that still wait keep their drafts (the ones this release brought are typed now)
    const { drafts } = await this.glossaryDrafts(doc, r.waiting).catch(() => ({ drafts: [] as PageDraft[] }));
    const words = await this.drawnWords(jzpWords(doc)).catch(() => ({} as Record<string, string>));
    // and how to type them, for their tooltip (the page works out its own words' from its font)
    const hints = await this.wordHints(Object.keys(words)).catch(() => ({}));
    const at = await publishGlossaryFile(c, hosted.user?.id ?? null, doc, r, v.id, drafts, words, hints);
    this.glossaryPublished = { ...v, published_at: at };
    if (this.glossaryVersion?.id === v.id) this.glossaryVersion = { ...this.glossaryVersion, published_at: at };
    return true;
  }
  /** History: bring an older version back as unsaved changes (one undo step); Save makes it the newest. */
  async restoreGlossary(id: number) {
    const c = hosted.client;
    if (!c) return;
    const doc = await loadVersion(c, id);
    this.applyChanges(`Glossary: version ${id} brought back`, { glossary: doc.rows, glossaryLayout: doc.layout });
    this.glossaryNote = `Version ${id} brought back`;
  }

  /** Show (or clear, with null) the error banner, and what its button does. */
  private fail(text: string | null, fix: ErrorFix = null) {
    this.error = text;
    this.errorFix = text ? fix : null;
  }

  /** Make (design, typing, svgs, glossary) the saved state and the current one, with no history. */
  private setSaved(design: Design, typing: T.Typing, svgs: SvgMap, glossary: GlossaryRows = this.mainGlossary, layout: GlossaryLayout = this.mainLayout) {
    this.savedJson = JSON.stringify(design);
    this.savedTypingJson = JSON.stringify(typing);
    this.savedGlossaryJson = JSON.stringify(glossary);
    this.glossary = clone(glossary);
    this.savedLayoutJson = JSON.stringify(layout);
    this.glossaryLayout = clone(layout);
    this.savedSvgs = svgs;
    this.design = clone(design);
    this.typing = clone(typing);
    this.svgs = svgs;
    this.pendingSvgs = {};
    this.changes = [];
    this.undoStack = [];
    this.redoStack = [];
    this.paused = null;
  }

  /** Hosted: the tester's draft on top of the font, or the font itself if there is no draft yet. */
  private async loadDraft() {
    const c = hosted.client, uid = hosted.user?.id;
    this.requests = c && uid ? await myRequests(c, uid).catch(() => []) : [];
    this.requestDraft = c && uid ? await loadRequestDraft(c, uid) : null;
    const got = c && uid ? await loadDraft(c, uid) : null;
    // edits this browser kept, made on top of this very draft (or of none yet), with what the draft started from then:
    // compared with anything newer, whatever the font or the glossary gained since would read as taken out by them
    const kept = this.readBuffer(), base = kept && (kept.stamp ?? null) === (got?.stamp ?? null) && this.editsDraft(kept) ? kept.base! : null;
    // the draft's line (a draft from before lines is on Stable), or Next for a new one
    let on: LineName = got ? got.bundle.manifest.base.line ?? 'stable' : base ? base.version.line ?? 'stable' : newDraftLine(this.lines);
    this.lineError = null;
    try {
      await this.loadLine(on);
      if (base) await this.loadLine(base.version.line ?? 'stable');
    } catch (e) {
      // a draft stays on its line (its own glyphs and the rest are in it); one not started yet starts on Stable
      this.lineError = `${lineTitle(this.lines[on] ?? { line: on, version: null })} couldn't be loaded (${(e as Error).message}). ${got || base ? 'Your draft is shown against Stable until it can be.' : 'Your draft starts on Stable.'}`;
      if (!got && !base) on = 'stable';
    }
    if (!got && base) {
      this.draftBase = base;
      this.savedBase = clone(base);
      this.draftStamp = null;
      const own = !this.glossaryDirect;
      this.setSaved(base.design, base.typing, this.lineSvgs, (own && base.glossary) || this.mainGlossary, (own && base.glossaryLayout) || this.mainLayout);
      return;
    }
    if (!got) {
      const info = this.lines[on], files = this.held(on);
      this.draftBase = {
        version: { line: on, commit: info?.commit ?? null, version: info?.version ?? null, date: info?.date ?? null, design_hash: info?.design_hash ?? this.diskHash, csv_hash: info?.csv_hash ?? this.csvHash },
        design: clone(files.design!), typing: clone(files.typing), svgs: {}, glossary: clone(this.mainGlossary), glossaryLayout: clone(this.mainLayout)
      };
      this.savedBase = clone(this.draftBase);
      this.draftStamp = null;
      this.setSaved(files.design!, files.typing, files.svgs);
      return;
    }
    const b = got.bundle;
    // a draft from before the glossary was its own file takes the font's, as its own and as what it started from
    // an admin's glossary is the one online, never the draft's
    const own = !this.glossaryDirect;
    this.draftBase = { version: b.manifest.base, design: b.base.design, typing: b.base.typing, svgs: b.base.svgs,
      glossary: (own && b.base.glossary) || clone(this.mainGlossary), glossaryLayout: (own && b.base.glossaryLayout) || clone(this.mainLayout) };
    this.savedBase = clone(this.draftBase);
    this.draftStamp = got.stamp;
    const svgs = { ...this.lineSvgs, ...b.svgs };
    for (const n of b.manifest.svgs.deleted) delete svgs[n];
    this.setSaved(b.design, b.typing, svgs, (own && b.glossary) || this.mainGlossary, (own && b.glossaryLayout) || this.mainLayout);
    // edits kept from an update that wasn't saved: they're on top of the font it brought in
    if (base) this.draftBase = base;
    // an admin's draft from before the glossary was kept online may hold glossary changes: bring them onto the
    // glossary as unsaved changes (Save puts them online), and keep them in the stored draft until then
    this.carried = null;
    if (!own && (b.glossary || b.glossaryLayout)) {
      const cur = { design: b.design, typing: b.typing, svgs, glossary: this.mainGlossary, glossaryLayout: this.mainLayout };
      const items = glossaryItems(b, cur);
      if (items.length) {
        const m = applyMerge(items, Object.fromEntries(items.map((i) => [i.id, true])), cur);
        this.glossary = m.glossary ?? this.glossary;
        this.glossaryLayout = m.glossaryLayout ?? this.glossaryLayout;
        if (this.glossaryDirty) {
          this.carried = { glossary: b.glossary, glossaryLayout: b.glossaryLayout, baseGlossary: b.base.glossary, baseGlossaryLayout: b.base.glossaryLayout, n: m.applied.length };
          this.glossaryNote = `${m.applied.length} glossary ${m.applied.length === 1 ? 'change' : 'changes'} from ${hosted.user?.name || hosted.firstName || 'an admin'}'s draft`;
          this.changes = [`Glossary: ${m.applied.length} ${m.applied.length === 1 ? 'change' : 'changes'} from your draft`];
        }
      }
    }
  }

  private readBuffer(): Buffer | null {
    try {
      const raw = localStorage.getItem(this.draftKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
  /** (Hosted) kept edits that go in the draft, and so need what it started from. Only an admin's glossary changes
   *  don't: those go online by themselves. */
  private editsDraft(buf: Buffer): boolean {
    const b = buf.base;
    if (!b?.design || !b.typing || !b.version) return false;
    return !!buf.stamp || !same(buf.design, b.design) || (!!buf.typing && !same(buf.typing, b.typing)) || Object.keys(buf.svgs ?? {}).length > 0
      || (!this.glossaryDirect && (!same(buf.glossary, b.glossary) || !same(buf.glossaryLayout, b.glossaryLayout)));
  }

  /** Edits that never reached the files or the draft (crash, offline, closed tab). */
  private restoreBuffer() {
    const buf = this.readBuffer();
    if (!buf) return;
    // local: on top of the same files; hosted: on top of the same saved draft
    const same = hosted.isHosted ? (buf.stamp ?? null) === this.draftStamp : buf.hash === this.diskHash;
    if (!same) return;
    // only an admin's glossary was edited: the design and spellings stay the font's as it is now
    if (hosted.isHosted && buf.base && !this.editsDraft(buf)) { buf.design = this.design!; buf.typing = this.typing; }
    const typing = buf.typing && (hosted.isHosted || buf.csvHash === this.csvHash) ? buf.typing : null;
    // an admin's unsaved glossary changes: on top of the same online version; else as the draft or the file
    const sameGlossary = this.glossaryDirect ? (buf.glossaryVersion ?? null) === (this.glossaryVersion?.id ?? null)
      : hosted.isHosted || buf.glossaryHash === this.glossaryHash;
    const glossary = buf.glossary && !Array.isArray(buf.glossary) && sameGlossary ? buf.glossary : null;
    const layout = sameGlossary ? cleanLayout(buf.glossaryLayout) ?? null : null;
    const svgs = buf.svgs ?? {};
    const differs = JSON.stringify(buf.design) !== this.savedJson
      || (typing && JSON.stringify(typing) !== this.savedTypingJson) || Object.keys(svgs).length > 0
      || (glossary && JSON.stringify(glossary) !== this.savedGlossaryJson)
      || (layout && JSON.stringify(layout) !== this.savedLayoutJson);
    if (!differs) return;
    this.design = buf.design;
    if (typing) this.typing = typing;
    if (glossary) this.glossary = glossary;
    if (layout) this.glossaryLayout = layout;
    this.pendingSvgs = svgs;
    this.svgs = withPending(this.savedSvgs, svgs);
    this.changes = buf.changes ?? [];
    this.draftRestored = true;
  }

  /** Catalog rows for glyph files that exist only in the draft or a pending merge, and not for deleted ones. */
  syncGlyphRows() {
    const have = new Set(this.glyphs.map((g) => g.glyph));
    const inArea = new Set(Object.values(this.design?.areas ?? {}).flatMap((a) => a.glyphs));
    let rows = this.glyphs.map((g) => (!!this.svgs[g.glyph] === g.svg ? g : { ...g, svg: !!this.svgs[g.glyph] }));
    rows = rows.filter((g) => g.svg || g.row || inArea.has(g.glyph));
    for (const n of Object.keys(this.svgs)) if (!have.has(n)) rows.push({ glyph: n, svg: true, areas: [] });
    this.glyphs = rows;
    this.syncCatalog();
  }

  /** Apply an edit: `fn` mutates a working copy; one undo step. */
  edit(label: string, fn: (d: Design) => void) {
    if (!this.design) return;
    const before = JSON.stringify(this.design);
    const next = clone(this.design);
    fn(next);
    const after = JSON.stringify(next);
    if (after === before) return;
    this.undoStack = [...this.undoStack.slice(-199), { label, json: before, typing: JSON.stringify(this.typing), svgs: JSON.stringify(this.pendingSvgs) }];
    this.redoStack = [];
    this.design = next;
    this.changes = [...this.changes, label];
    this.persistDraft();
    this.recheck();
  }

  /** Apply a spelling edit: `fn` mutates a working copy of the spellings; one undo step. */
  editTyping(label: string, fn: (t: T.Typing) => void) {
    if (!this.design) return;
    const before = JSON.stringify(this.typing);
    const next: T.Typing = JSON.parse(before);
    fn(next);
    for (const [g, sp] of Object.entries(next)) if (T.isEmpty(sp)) delete next[g];
    if (JSON.stringify(next) === before) return;
    this.undoStack = [...this.undoStack.slice(-199), { label, json: JSON.stringify(this.design), typing: before, svgs: JSON.stringify(this.pendingSvgs) }];
    this.redoStack = [];
    this.typing = next;
    this.changes = [...this.changes, label];
    this.paused = null;
    this.persistDraft();
  }

  /** Set one spelling field (one undo step). */
  setSpelling(g: string, f: T.SpellField, value: string) {
    // several spellings in one field are separated by one space (an ideographic space typed in Chinese too)
    const v = f === 'pinyin' ? value.trim() : value.trim().replace(/\s+/g, ' ');
    const old = T.get(this.typing, g)[f];
    if (v === old) return;
    this.editTyping(`${g} · ${T.LABEL[f]} ${old || '—'} → ${v || '—'}`, (t) => { (t[g] ??= T.empty())[f] = v; });
  }

  /** One undo step that replaces design, spellings and glyph files at once (Review → Apply,
   *  Set reference font, the hosted glyph editor). Glyph files wait for Save like the rest. */
  applyChanges(label: string, c: Partial<Changes> & { draftBase?: DraftBase }) {
    if (!this.design) return;
    this.undoStack = [...this.undoStack.slice(-199), this.snapshot(label, !!c.draftBase)];
    this.redoStack = [];
    if (c.draftBase) this.draftBase = clone(c.draftBase);
    if (c.design) this.design = clone(c.design);
    if (c.glossary) this.glossary = clone(c.glossary);
    if (c.glossaryLayout) this.glossaryLayout = clone(c.glossaryLayout);
    if (c.typing) {
      const t = clone(c.typing);
      for (const [g, sp] of Object.entries(t)) if (T.isEmpty(sp)) delete t[g];
      this.typing = t;
    }
    const pending = { ...this.pendingSvgs };
    const set = (n: string, t: string | null) => {
      const saved = this.savedSvgs[n] ?? null;
      if (t === saved) delete pending[n]; else pending[n] = t;
    };
    for (const [n, t] of Object.entries(c.svgWrites ?? {})) set(n, t);
    for (const n of c.svgDeletes ?? []) set(n, null);
    this.setPending(pending);
    this.changes = [...this.changes, label];
    this.paused = null;
    this.persistDraft();
    this.recheck();
  }

  /** Why `from` can't be renamed (to `to`, when given), or null. Online only a glyph the draft
   *  added: renaming one the font has would read as one glyph deleted and another added. */
  renameRefusal(from: string, to?: string): string | null {
    if (hosted.isHosted && (from in this.lineSvgs || from in this.serverSvgs)) return "Online you can rename only glyphs your draft added. The font's own glyphs are renamed on the Builder on your own computer.";
    // a glyph a request still open adds keeps its name: renamed, the request would hold a glyph the draft hasn't got
    const r = openRequestOf(this.requests, `glyph:${from}`);
    if (r) return `${from} is in your Change Request "${r.title}", sent ${day(r.created_at)}, so its name stays until that request is released or declined (or you withdraw it).`;
    if (to === undefined) return null;
    return renameProblem(from, to, new Set([...this.known, ...Object.keys(this.typing), ...Object.keys(this.svgs)]));
  }
  /** What renaming `from` would change, for the confirmation (rename.ts). */
  renameImpact(from: string): RenameImpact & { drawing: boolean; glossary: string[] } {
    const d = this.design ?? { areas: {}, layouts: [], center: {} } as unknown as Design;
    return { ...renameIn(d, this.typing, from, `${from}\u0000`).impact, drawing: from in this.svgs,
      glossary: renameInRows(this.glossary, from, `${from}\u0000`).changed };
  }
  /** Change the glossary's section titles and subtitles (and, with them, rows) as one undo step. */
  editGlossaryLayout(label: string, fn: (layout: GlossaryLayout, rows: GlossaryRows) => { layout: GlossaryLayout; rows?: GlossaryRows }) {
    const r = fn(clone(this.glossaryLayout), clone(this.glossary));
    this.applyChanges(label, { glossaryLayout: r.layout, ...(r.rows ? { glossary: r.rows } : {}) });
  }
  /** Change the glossary's rows (Glyphs > Glossary) as one undo step. */
  editGlossary(label: string, fn: (rows: GlossaryRows) => GlossaryRows) {
    this.applyChanges(label, { glossary: fn(clone(this.glossary)) });
  }
  /** Rename a glyph everywhere it's used, as one undo step: its drawing, its spellings row, other
   *  glyphs' Vertical form links, its areas and the spacing rules that name it. The drawing moves
   *  when you Save (online: into the draft). Returns why not, or null when done. */
  renameGlyph(from: string, to: string): string | null {
    if (!this.design) return 'Nothing loaded yet.';
    const n = to.trim();
    const why = this.renameRefusal(from, n);
    if (why) return why;
    const r = renameIn(this.design, this.typing, from, n);
    const svg = this.svgs[from];
    this.applyChanges(`Rename ${from} to ${n}`, {
      design: r.design, typing: r.typing, glossary: renameInRows(this.glossary, from, n).rows,
      ...(svg != null ? { svgWrites: { [n]: svg }, svgDeletes: [from] } : {})
    });
    return null;
  }
  /** New glyphs from drawings (New glyph → Several SVG files), as one undo step: each file, and
   *  each name in `area` when one is given. The files are written when you Save (online: into the
   *  draft). Names are checked by the dialog (rename.ts renameProblem). */
  addGlyphs(items: { name: string; svg: string }[], area: string | null) {
    if (!this.design || !items.length) return;
    const names = items.map((i) => i.name);
    let design: Design | undefined;
    if (area && this.design.areas[area]) {
      design = clone(this.design);
      const a = design.areas[area];
      a.glyphs = [...a.glyphs, ...names.filter((n) => !a.glyphs.includes(n))];
    }
    this.applyChanges(`Add ${items.length} glyph${items.length === 1 ? '' : 's'}`, {
      ...(design ? { design } : {}), svgWrites: Object.fromEntries(items.map((i) => [i.name, i.svg]))
    });
  }
  /** The glyph editor wrote this drawing itself (on your own computer): it's saved, so no change
   *  waiting for Save (a rename, a Review Apply) may write an older one over it. */
  noteSvgSaved(name: string, text: string) {
    this.savedSvgs = { ...this.savedSvgs, [name]: text };
    if (name in this.pendingSvgs) {
      const { [name]: _, ...rest } = this.pendingSvgs;
      this.setPending(rest);
    } else this.svgs = { ...this.svgs, [name]: text };
  }

  /** `withBase`: the step also changes the draft's reference font (Set reference font). */
  private snapshot(label: string, withBase = false): Step {
    return {
      label, json: JSON.stringify(this.design), typing: JSON.stringify(this.typing), svgs: JSON.stringify(this.pendingSvgs),
      glossary: JSON.stringify(this.glossary), layout: JSON.stringify(this.glossaryLayout),
      ...(withBase ? { base: JSON.stringify(this.draftBase), all: JSON.stringify(this.svgs) } : {})
    };
  }
  private restore(step: Step) {
    if (step.base) this.draftBase = JSON.parse(step.base);
    this.design = JSON.parse(step.json);
    this.typing = JSON.parse(step.typing);
    if (step.glossary) this.glossary = JSON.parse(step.glossary);
    if (step.layout) this.glossaryLayout = JSON.parse(step.layout);
    if (step.all) {
      // the glyph files as they were, as unsaved changes on top of what's saved now
      const all = JSON.parse(step.all) as SvgMap, pending: PendingSvgs = {};
      for (const n of new Set([...Object.keys(all), ...Object.keys(this.savedSvgs)])) if ((all[n] ?? null) !== (this.savedSvgs[n] ?? null)) pending[n] = all[n] ?? null;
      this.setPending(pending);
    } else this.setPending(JSON.parse(step.svgs ?? '{}'));
  }
  private setPending(p: PendingSvgs) {
    const changed = JSON.stringify(p) !== JSON.stringify(this.pendingSvgs);
    this.pendingSvgs = p;
    if (changed) {
      this.svgs = withPending(this.savedSvgs, p);
      this.syncGlyphRows();
    }
  }

  undo() {
    const step = this.undoStack.at(-1);
    if (!step || !this.design) return;
    this.undoStack = this.undoStack.slice(0, -1);
    this.redoStack = [...this.redoStack, this.snapshot(step.label, !!step.base)];
    this.restore(step);
    this.changes = this.changes.slice(0, -1);
    this.paused = null;
    this.persistDraft();
    this.recheck();
  }

  redo() {
    const step = this.redoStack.at(-1);
    if (!step || !this.design) return;
    this.redoStack = this.redoStack.slice(0, -1);
    this.undoStack = [...this.undoStack, this.snapshot(step.label, !!step.base)];
    this.restore(step);
    this.changes = [...this.changes, step.label];
    this.persistDraft();
    this.recheck();
  }

  discard() {
    if (this.savedBase) this.draftBase = clone(this.savedBase);
    this.design = JSON.parse(this.savedJson);
    this.typing = JSON.parse(this.savedTypingJson);
    this.glossary = JSON.parse(this.savedGlossaryJson);
    this.glossaryLayout = JSON.parse(this.savedLayoutJson);
    this.setPending({});
    this.paused = null;
    this.changes = [];
    this.undoStack = [];
    this.redoStack = [];
    this.persistDraft();
    this.recheck();
  }

  persistDraft() {
    try {
      if (this.dirty) {
        const buf = {
          hash: this.diskHash, stamp: this.draftStamp, design: this.design, changes: this.changes,
          csvHash: this.csvHash, typing: this.typing, svgs: this.pendingSvgs, glossaryHash: this.glossaryHash,
          glossaryVersion: this.glossaryVersion?.id ?? null, glossary: this.glossary,
          glossaryLayout: this.glossaryLayout
        };
        try {
          localStorage.setItem(this.draftKey, JSON.stringify(hosted.isHosted && this.draftBase ? { ...buf, base: this.draftBase } : buf));
        } catch {
          localStorage.setItem(this.draftKey, JSON.stringify(buf));      // no room for both: the edits matter most
        }
      } else {
        localStorage.removeItem(this.draftKey);
      }
    } catch {
      /* private mode etc. */
    }
    this.scheduleAutosave();
  }

  private autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Hosted: save the draft ~30 s after an edit (and retry while offline). */
  scheduleAutosave(ms = AUTOSAVE_MS) {
    if (!hosted.isHosted) return;
    if (this.autosaveTimer) clearTimeout(this.autosaveTimer);
    if (!this.draftDirty) return;
    this.autosaveTimer = setTimeout(() => { this.autosaveTimer = null; void this.save(false, true); }, ms);
  }
  /** Save now if there is anything to save (screen change, tab hidden). */
  flush() {
    if (hosted.isHosted && this.draftDirty && !this.saving) void this.save(false, true);
  }

  private checkTimer: ReturnType<typeof setTimeout> | null = null;
  recheck() {
    if (this.checkTimer) clearTimeout(this.checkTimer);
    this.checkTimer = setTimeout(async () => {
      if (!this.design) return;
      try {
        const r = await api.check(this.design);
        if (r.ok) {
          this.warnings = r.warnings ?? [];
          this.stats = r.stats ?? this.stats;
          if (this.errorFix === 'check' || this.errorFix === 'undo') this.fail(null);   // not a save's error
        } else {
          this.fail(`The font can't be built from this design: ${r.error ?? 'invalid design'}`, 'undo');
        }
      } catch (e) {
        this.fail(`Couldn't check the design: ${(e as Error).message}`, 'check');
      }
    }, 300);
  }

  /** Write design.json, components.csv and pending glyph files (whichever changed). A spelling
   *  clash pauses Save: the font build would fail on it. `force` overwrites a file that changed on
   *  disk. Hosted: saves the draft instead (`force` keeps this one over one saved elsewhere). */
  async save(force = false, auto = false): Promise<boolean> {
    if (!this.design || this.saving) return false;
    if (this.typingDirty) {
      const errs = this.typingErrors;
      if (errs.length) { this.paused = errs; return false; }
    }
    // an admin's glossary goes online, as a new version (never on an autosave: each save is in its history)
    if (this.glossaryDirect && this.glossaryDirty && !auto) {
      this.saving = true;
      let ok = false;
      try { ok = await this.saveGlossaryOnline(this.forceGlossary); } finally { this.saving = false; this.forceGlossary = false; }
      if (!ok) return false;
      // (hosted) the stored draft is written again all the same: it may still hold glossary changes that are online now
      if (!this.draftDirty && !(hosted.isHosted && this.draftStamp)) { this.changes = []; this.lastSaved = new Date(); this.persistDraft(); return true; }
    }
    if (hosted.isHosted) return this.saveDraft(force);
    this.saving = true;
    try {
      // glyph files first: the design and spellings checks look for them
      for (const [n, t] of Object.entries(this.pendingSvgs)) {
        const r = t == null ? await api.deleteSvg(n) : await api.saveSvg(n, t, null, true);
        if (!r.ok) { this.fail(`Not saved: ${n}.svg: ${r.error ?? 'save failed'}`, 'save'); return false; }
        const { [n]: _, ...rest } = this.pendingSvgs;
        this.pendingSvgs = rest;
        const saved = { ...this.savedSvgs };
        if (t == null) delete saved[n]; else saved[n] = t;
        this.savedSvgs = saved;
        this.lineData = { ...this.lineData, stable: { ...this.held('stable'), svgs: saved } };
      }
      if (this.designDirty) {
        const r = await api.saveDesign(this.design, force ? '' : this.diskHash);
        if (!r.ok) {
          if (r.conflict) { this.conflictFile = 'design.json'; this.conflict = r.error ?? 'conflict'; return false; }
          this.fail(`Not saved: ${r.error ?? 'save failed'}`, 'save');
          return false;
        }
        this.diskHash = r.hash ?? this.diskHash;
        this.savedJson = JSON.stringify(this.design);
        this.warnings = r.warnings ?? [];
        this.stats = r.stats ?? this.stats;
      }
      if (this.typingDirty) {
        const r = await api.saveGlyphs(T.toRecords(this.typing), force ? '' : this.csvHash, this.design);
        if (!r.ok) {
          if (r.conflict) { this.conflictFile = 'components.csv'; this.conflict = r.error ?? 'conflict'; return false; }
          if (r.errors?.length) { this.paused = r.errors; return false; }
          this.fail(`Not saved: ${r.error ?? 'save failed'}`, 'save');
          return false;
        }
        this.csvHash = r.hash ?? this.csvHash;
        this.savedTypingJson = JSON.stringify(this.typing);
        this.csvOrder = [...this.csvOrder, ...Object.keys(this.typing).filter((g) => !this.csvOrder.includes(g))];
      }
      if (this.glossaryDirty && !this.glossaryDirect) {
        this.glossary = withIds(this.glossary, JSON.parse(this.savedGlossaryJson));   // every row with its id
        const r = await api.saveGlossary(this.glossary, force ? '' : this.glossaryHash, this.glossaryLayout);
        if (!r.ok) {
          if (r.conflict) { this.conflictFile = 'site/glossary.json'; this.conflict = r.error ?? 'conflict'; return false; }
          this.fail(`Not saved: site/glossary.json: ${r.error ?? 'save failed'}`, 'save');
          return false;
        }
        this.glossaryHash = r.hash ?? this.glossaryHash;
        this.savedGlossaryJson = JSON.stringify(this.glossary);
        this.mainGlossary = clone(this.glossary);
        this.savedLayoutJson = JSON.stringify(this.glossaryLayout);
        this.mainLayout = clone(this.glossaryLayout);
      }
      this.changes = [];
      this.lastSaved = new Date();
      this.conflict = null;
      this.paused = null;
      if (this.errorFix === 'save') this.fail(null);
      this.persistDraft();
      return true;
    } catch (e) {
      this.fail(`Not saved: can't reach the web server (${(e as Error).message}). Your changes are kept in this browser.`, 'save');
      return false;
    } finally {
      this.saving = false;
    }
  }

  /** The draft as a bundle (also what Export downloads): unsaved edits included. */
  bundle(note?: string): Bundle {
    const b = this.draftBase ?? {
      version: { commit: null, design_hash: this.diskHash, csv_hash: this.csvHash },
      design: JSON.parse(this.savedJson), typing: this.savedTyping, svgs: {}, glossary: JSON.parse(this.savedGlossaryJson) as GlossaryRows,
      glossaryLayout: JSON.parse(this.savedLayoutJson) as GlossaryLayout
    };
    return makeBundle({
      design: this.design!, typing: this.typing, svgs: this.svgs,
      baseDesign: b.design, baseTyping: b.typing,
      // an admin's glossary isn't in the draft: it's saved online (glossary changes an older draft held stay in
      // it, as they were, until Save has put them online: `carried`)
      glossary: this.carried ? this.carried.glossary : this.glossaryDirect ? this.mainGlossary : this.glossary,
      baseGlossary: this.carried ? this.carried.baseGlossary : this.glossaryDirect ? this.mainGlossary : b.glossary ?? this.mainGlossary,
      glossaryLayout: this.carried ? this.carried.glossaryLayout : this.glossaryDirect ? this.mainLayout : this.glossaryLayout,
      baseGlossaryLayout: this.carried ? this.carried.baseGlossaryLayout : this.glossaryDirect ? this.mainLayout : b.glossaryLayout ?? this.mainLayout,
      // glyphs the draft never touched ride the font: their base is the font's current file
      baseSvgs: { ...this.lineSvgs, ...b.svgs }, base: b.version,
      author: hosted.user ? { id: hosted.user.id, name: hosted.user.name || hosted.firstName } : {}, note
    });
  }

  /** Counts for "Your changes" (popover, Discard): against what the draft started from. */
  get draftCounts() {
    if (!this.design) return { glyphs: 0, spellings: 0, design: 0, glossary: 0 };
    const b = this.bundle(), s = b.manifest.svgs;
    const units = (d: Design) => ({ center: d.center, glyph_weight: d.glyph_weight, test_sets: d.test_sets, ...Object.fromEntries(Object.entries(d.areas).map(([k, v]) => ['area:' + k, v])), ...Object.fromEntries(d.layouts.map((l) => ['layout:' + l.name, l])) } as Record<string, unknown>);
    const a = units(b.base.design), c = units(b.design);
    const design = [...new Set([...Object.keys(a), ...Object.keys(c)])].filter((k) => !same(a[k], c[k])).length;
    return { glyphs: s.added.length + s.changed.length + s.deleted.length, spellings: T.changedGlyphs(b.base.typing, b.typing).length, design,
      glossary: new Set([...(b.glossary ? changedSections(b.base.glossary ?? {}, b.glossary) : []),
        ...(b.glossaryLayout ? changedLayout(b.base.glossaryLayout ?? b.glossaryLayout, b.glossaryLayout) : [])]).size };
  }

  private async saveDraft(force: boolean): Promise<boolean> {
    const c = hosted.client, uid = hosted.user?.id;
    if (!c || !uid || hosted.signedOut) return false;
    this.saving = true;
    try {
      const b = this.bundle();
      if (!(isEmptyBundle(b) && !this.draftStamp && !force)) {
        // "Keep this one" (force) writes over whatever is stored now
        const expected = force ? await draftStamp(c, uid) : this.draftStamp;
        try {
          this.draftStamp = await saveDraft(c, uid, b, expected);
        } catch (e) {
          if (!(e instanceof DraftConflict)) throw e;
          this.savedElsewhere = (await draftStamp(c, uid)) ?? 'deleted';
          return false;
        }
      }
      this.savedJson = JSON.stringify(this.design);
      this.savedTypingJson = JSON.stringify(this.typing);
      if (!this.glossaryDirect) {
        this.savedGlossaryJson = JSON.stringify(this.glossary);
        this.savedLayoutJson = JSON.stringify(this.glossaryLayout);
      }
      this.savedSvgs = this.svgs;
      this.savedBase = this.draftBase && clone(this.draftBase);
      this.pendingSvgs = {};
      this.changes = [];
      this.lastSaved = new Date();
      this.offline = false;
      this.saveRefused = null;
      this.savedElsewhere = null;
      this.paused = null;
      this.persistDraft();
      return true;
    } catch (e) {
      // offline: it saves when the connection is back; refused: the storage said no, and saying
      // "we can't reach the server" would have the tester wait for nothing
      const net = isNetworkError(e);
      this.offline = net;
      this.saveRefused = net ? null : (e as Error).message || 'no reason given';
      console.warn('draft save failed', e);
      this.persistDraft();
      return false;
    } finally {
      this.saving = false;
    }
  }

  /** "Saved elsewhere" → Load that version: drop the edits here, take the stored draft. */
  async takeStoredDraft() {
    this.savedElsewhere = null;
    try { localStorage.removeItem(this.draftKey); } catch {}
    await this.load();
  }

  /** Hosted: delete the stored draft and start again from the font. */
  async discardDraft() {
    const c = hosted.client, uid = hosted.user?.id;
    if (c && uid) await deleteDraft(c, uid).catch(() => {});
    try { localStorage.removeItem(this.draftKey); } catch {}
    this.draftStamp = null;
    await this.load();
  }

  /** What a line (`to`: the draft's own by default) changed since the draft started, as items for bringing it into
   *  the draft (merge.ts). Another line works the same way, in any direction: from Next back to Stable takes out what
   *  only Next had. Its files must be loaded (loadLine). */
  fontUpdate(to: LineName = this.lineName): Item[] {
    const t = this.lineData[to];
    if (!this.design || !t?.design) return [];
    const b = this.bundle();
    return fontUpdateItems(
      // a glyph the draft never touched isn't in its base: it's the draft line's own file (what it shows), so moving to
      // another line brings that line's in without asking
      { design: b.base.design, typing: b.base.typing, svgs: { ...this.lineSvgs, ...b.base.svgs }, glossary: b.base.glossary ?? this.mainGlossary, glossaryLayout: b.base.glossaryLayout ?? this.mainLayout },
      { design: t.design, typing: t.typing, svgs: t.svgs, glossary: this.mainGlossary, glossaryLayout: this.mainLayout },
      { design: this.design, typing: this.typing, svgs: this.svgs, glossary: this.glossary, glossaryLayout: this.glossaryLayout }
    );
  }

  /** What a line changed since the draft started, as a bundle for ReviewView (the update dialog's See the changes):
   *  the same comparison as fontUpdate, the draft's base (a glyph it never touched at the line's file) beside the line
   *  now. Null until the line's files are loaded. */
  lineChanges(to: LineName = this.lineName): Bundle | null {
    const t = this.lineData[to], info = this.lines[to];
    if (!this.design || !t?.design || !info) return null;
    const b = this.bundle();
    return makeBundle({ design: t.design, typing: t.typing, svgs: t.svgs, baseDesign: b.base.design, baseTyping: b.base.typing,
      baseSvgs: { ...this.lineSvgs, ...b.base.svgs },
      base: { line: to, commit: info.commit, version: info.version ?? null, date: info.date, design_hash: info.design_hash, csv_hash: info.csv_hash },
      author: { name: lineTitle(info) } });
  }

  /** Bring the font's changes into the draft (kept items), rebase it on the font now, and save.
   *  One undo step. Returns how many of the font's changes came in and how many of mine were kept. */
  async updateToFont(items: Item[], keep: Record<string, boolean>, label: string, to: LineName = this.lineName) {
    const info = this.lines[to], t = this.lineData[to];
    if (!this.design || !t?.design || !info) return { came: 0, kept: 0 };
    const m = applyMerge(items, keep, { design: this.design, typing: this.typing, svgs: this.svgs, glossary: this.glossary, glossaryLayout: this.glossaryLayout });
    // the draft is on `to` from now on: Your changes compares it with that line as it is now
    this.applyChanges(label, {
      ...m,
      draftBase: {
        version: { line: to, commit: info.commit, version: info.version ?? null, date: info.date, design_hash: info.design_hash, csv_hash: info.csv_hash },
        design: t.design, typing: t.typing, svgs: {}, glossary: clone(this.mainGlossary), glossaryLayout: clone(this.mainLayout)
      }
    });
    await this.save();
    return { came: m.applied.length, kept: items.filter((i) => i.conflict && !keep[i.id]).length };
  }

  /** What a build needs to make the draft's font (hosted), or nothing (local: the files). */
  buildInputs(): BuildInputs | undefined {
    if (!hosted.isHosted || !this.design) return undefined;
    // against what the server has (Stable), not the draft's line: a glyph only Next changed is sent too
    const d = diffSvgs(this.serverSvgs, this.svgs);
    return {
      design: this.design, rows: T.toRecords(this.typing),
      svgs: Object.fromEntries([...d.added, ...d.changed].map((n) => [n, this.svgs[n]])), deleted: d.deleted
    };
  }

  async reloadFromDisk() {
    this.undoStack = [];
    this.redoStack = [];
    try { localStorage.removeItem(this.draftKey); } catch {}
    await this.load();
    this.draftRestored = false;
  }

  /** Import a design file: becomes unsaved changes. */
  importDesign(d: Design, label = 'Import design file') {
    this.edit(label, (cur) => {
      cur.center = d.center;
      cur.areas = d.areas;
      cur.layouts = d.layouts;
      if (d.test_sets) cur.test_sets = d.test_sets;
    });
  }

  areaLabel(area: string) {
    return this.design?.areas[area]?.label || area;
  }

  /** How many spacing exception rows name this glyph (any word type). */
  referenced(g: string): number {
    let n = 0;
    for (const l of this.design?.layouts ?? [])
      for (const r of l.relationships)
        if (Array.isArray(r.gap)) for (const e of r.gap) if (e.when_base?.includes(g) || e.when_elem?.includes(g)) n++;
    return n;
  }

  /** Recompute the glyph catalog's area membership from the design. */
  syncCatalog() {
    const map: Record<string, string[]> = {};
    for (const [n, a] of Object.entries(this.design?.areas ?? {})) for (const g of a.glyphs) (map[g] ??= []).push(n);
    this.glyphs = this.glyphs.map((r) => ({ ...r, areas: map[r.glyph] ?? [] }));
  }

  addToArea(area: string, glyphs: string[]) {
    const add = glyphs.filter((g) => !this.design?.areas[area]?.glyphs.includes(g));
    if (!add.length) return;
    this.edit(`Area ${area}: add ${add.length === 1 ? add[0] : add.length + ' glyphs'}`, (d) => { for (const g of add) d.areas[area].glyphs.push(g); });
    this.syncCatalog();
  }

  /** Remove a glyph from an area; returns false if the user declined. */
  removeFromArea(area: string, g: string): boolean {
    const n = this.referenced(g);
    if (n && !confirm(`${g} is named in ${n} spacing exception rows. Remove it from "${area}" anyway? Those rows keep the name but will never match.`)) return false;
    this.edit(`Area ${area}: remove ${g}`, (d) => { d.areas[area].glyphs = d.areas[area].glyphs.filter((x) => x !== g); });
    this.syncCatalog();
    return true;
  }
}

export const app = new DesignState();

/** Area label for a slot/element name in a layout ("string_top" -> String). */
export function elementArea(layout: { slots: { alternatives: string[][] }[] }, el: string): string | null {
  for (const s of layout.slots)
    for (const alt of s.alternatives)
      for (const t of alt) {
        const [name, area] = t.includes(':') ? t.split(':') : [t, t];
        if (name === el) return area;
      }
  return null;
}

export function parseElement(t: string): { name: string; area: string } {
  if (t.includes(':')) {
    const [name, area] = t.split(':');
    return { name: name.trim(), area: area.trim() };
  }
  return { name: t, area: t };
}
