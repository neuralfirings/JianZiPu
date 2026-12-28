<script lang="ts">
  // One draft's changes, item by item (docs/PILOT-UX.md "Review"). Three uses:
  //   owner  — Nancy reviewing a tester's draft or .zip: Approve / Reject, pick conflicts, Apply
  //   import — a tester opening a .zip into their own draft: the same, into their draft
  //   mine   — a tester's "Your changes" (against what the draft started from): Undo this change
  //            puts one item, or one spacing rule, back the way the draft started (or, for a change
  //            made after it was sent, the way it was sent); what changed since each Change Request
  //            is what Send offers (requests.ts stacked)
  //   sent   — a Change Request as it was sent (read-only, against what it started from)
  //   decide — an admin's review of a Change Request: Approve / Reject each change, saved on the
  //            request (nothing is applied; approved changes go into a release candidate later)
  // Apply and each Undo make one undo step of unsaved changes (glyph files included); nothing is
  // written until Save.
  import { phone } from '$lib/phone.svelte';
  import * as I from '$lib/icons';
  import type { Bundle } from '$lib/bundle';
  import type { Area, Design, GapEntry, Layout } from '$lib/api';
  import { applyMerge, companions, diffBundle, glossarySection, glossaryWhat, itemName, gapText, hunks, lineDiff, pretty, revertItems, revertRule, ruleChanges, usesOfGlyph, type DesignItem, type GlossaryRowItem, type Item, type RuleChange } from '$lib/merge';
  import { app } from '$lib/state.svelte';
  import { hosted } from '$lib/hosted.svelte';
  import { inTheFont, releasedItems, stacked, startSvgs, throughEarlier, tryWords, undrawn, untilDrawn, type ChangeRequest } from '$lib/requests';
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { day, fontName, fontOf, hhmm, pilot } from '$lib/pilot.svelte';
  import * as T from '$lib/typing';
  import SendRequestDialog from './SendRequestDialog.svelte';
  import { sideView, SideWords } from '$lib/rowSides.svelte';
  import type { GRow } from '$lib/glossary';
  import { glossaryCard, spellingCells, type Cell, type RowCard } from '$lib/reviewCells';
  import { boxOf, boxOff, boxOffText, type BoxOff } from '$lib/boxCheck';
  import DrawingChange from './DrawingChange.svelte';
  import { drawingChange, tiny } from '$lib/drawingDiff';
  import GlossaryRowFull from './GlossaryRowFull.svelte';
  import GlossaryRowsDiff from './GlossaryRowsDiff.svelte';
  import { footerHtml, glyphsOfRow, markdown, metaSummary, sectionSummary, titlesSummary } from '$lib/glossary';
  import SvgText from './SvgText.svelte';
  import WordTester from './WordTester.svelte';
  import type { About } from '$lib/sampleWords';
  import type { DraftPick, GlyphSummary, ReviewDraft, ReviewSummary } from '$lib/reviewDrafts';
  import { api } from '$lib/api';
  import { exampleLine, fitToInk } from '$lib/exampleSvg';

  let { bundle, mode, name, requests = [], onapplied, doneLabel, sides, preview = false, onexport, empty = null, after = null, decisions = {}, saved = null, ondecide, send = false, edited = $bindable(false), choices = $bindable({}),
    notes = $bindable(null), seen = $bindable(null), examples = $bindable(null), emailed = {}, ondraft, draftState = null, draftBusy = false, unsaved = false, drafted = null, beforeTry, withdrawn = false }: {
    bundle: Bundle; mode: 'owner' | 'import' | 'mine' | 'sent' | 'decide'; name: string;
    /** decide: every Change Request, for a change made on top of an earlier one (it takes that one's change with it). */
    requests?: ChangeRequest[];
    onapplied?: (r: { count: number; message: string }) => void;
    /** owner: what the button says when nothing is kept (every conflict picked as your Builder has it); with
     *  it, that button hands back count 0 instead of staying off (Release's Copy them in goes on). */
    doneLabel?: string;
    /** owner: what a conflict's two buttons say (default: Use <name>'s / Keep your Builder's). */
    sides?: { theirs: string; mine: string };
    /** owner: only look (Release's Preview): the changes against your Builder, conflicts with what your Builder
     *  has now beside them, but no Approve / Reject, picks or Apply. */
    preview?: boolean;
    onexport?: () => void;
    /** What to say when there's nothing to show (Release's What it adds: "Nothing saved since…"). */
    empty?: string | null;
    /** The second column's title in the spelling and glossary tables (default: yours / request / draft). */
    after?: string | null;
    /** mine: open Send Change Request straight away (Continue from Your Change Requests). */
    send?: boolean;
    /** decide: the saved decisions to start from, and what Save decisions hands back. */
    decisions?: Record<string, DraftPick>;
    /** decide: the decisions saved on the request (a glyph whose picks are all saved says so in the list). */
    saved?: Record<string, 'keep' | 'skip'> | null;
    /** decide: Save decisions + email…: the ticked glyphs' changes (null = still undecided) and the email's summary. */
    ondecide?: (d: Record<string, 'keep' | 'skip' | null>, summary: ReviewSummary) => void;
    /** decide: your notes, by glyph, and for each of the Other changes by its id ('' = one on all of them, from before each had its own), for the email Save decisions writes; and the
     *  glyphs looked at. Null: no notes (the list shows no marks). */
    notes?: Record<string, string> | null;
    seen?: string[] | null;
    /** decide: per glyph, the words its email card shows as an example (the Words tester's Add example to email). */
    examples?: Record<string, string> | null;
    /** decide: what the emails sent so far said about each glyph (ReviewDraft.emailed). */
    emailed?: Record<string, string> | null;
    /** decide: Save draft (your own copy of the review so far), and what it says about it ("Draft saved 10:42"). */
    ondraft?: () => void;
    draftState?: string | null;
    draftBusy?: boolean;
    /** decide: something in the review isn't saved, the reply included (the bar says so). */
    unsaved?: boolean;
    /** decide: your draft as last saved (null: none saved): what differs from it is unsaved, and bold in the list. */
    drafted?: Pick<ReviewDraft, 'picks' | 'notes' | 'examples' | 'seen'> | null;
    /** decide: Try in Build & test leaves the page: asked first, with what goes on with it. */
    beforeTry?: (go: () => void) => void;
    /** decide: its author withdrew the request, so Save decisions is off (the page says why). */
    withdrawn?: boolean;
    /** decide: whether any change has something unsaved (isUnsaved), and the picks as Save decisions would send them. */
    edited?: boolean;
    choices?: Record<string, DraftPick>;
  } = $props();

  /** What the draft is compared with: the app now, or (mine) what the draft started from. */
  let current = $derived.by(() => {
    if (mode !== 'mine' && mode !== 'sent' && mode !== 'decide') return { design: app.design!, typing: app.typing, svgs: app.svgs, glossary: app.glossary, glossaryLayout: app.glossaryLayout };
    return { design: bundle.base.design, typing: bundle.base.typing, svgs: startSvgs(bundle, app.lineSvgs), glossary: bundle.base.glossary ?? app.mainGlossary, glossaryLayout: bundle.base.glossaryLayout ?? app.mainLayout };
  });
  /** mine: the draft on top of the tester's Change Requests; `ahead` is what changed since each (what Send offers). */
  let st = $derived(mode === 'mine' ? stacked(bundle, app.requests, app.lineSvgs, { glossary: !app.glossaryDirect }) : null);
  let ahead = $derived(st ? new Map(diffBundle(st.bundle, st.base).map((i) => [i.id, i])) : new Map<string, Item>());
  /** Every change against where the draft started; in mine, one changed since it was sent shows what changed since. */
  let items = $derived.by(() => {
    const all = diffBundle(bundle, current);
    if (!st) return all;
    const ids = new Set(all.map((i) => i.id));
    return [...all.map((i) => ahead.get(i.id) ?? i), ...[...ahead.values()].filter((i) => !ids.has(i.id))];
  });
  /** mine: the request holding an item, and whether the draft changed it since. */
  const heldBy = (it: Item) => st?.held[it.id];
  const since = (it: Item) => ahead.has(it.id) && !!heldBy(it);
  const undoFontTip = 'Back the way the font has it, in your draft only: the request keeps what you sent, and its review goes on. That makes a change on top of it, to send like any other.';
  /** Where a held change is now, for its badge: "Sent Dec 10", "Approved", "In the 3.400 candidate", "Released in 3.400". */
  function heldWhere(r: ChangeRequest, id: string): string {
    if (r.status === 'in_candidate') return r.release ? `In the ${r.release} candidate` : 'In a release candidate';
    if (r.status === 'in_next') return 'In Next';
    if (r.status === 'released') return r.release ? `Released in ${r.release}` : 'In the glossary';
    if (r.status === 'in_review') return r.decisions[id] === 'keep' ? 'Approved' : 'In review';
    return `Sent ${day(r.created_at)}`;
  }
  /** mine: the request that declined a change (skipped it, or declined it whole) when no request holds it now:
   *  it's back in the current draft, to change or send again. */
  function declinedIn(it: Item): ChangeRequest | undefined {
    if (mode !== 'mine' || heldBy(it)) return undefined;
    return app.requests.filter((r) => r.item_ids.includes(it.id) && (r.status === 'declined' || (r.status !== 'sent' && r.status !== 'withdrawn' && r.decisions[it.id] === 'skip')))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  }
  /** mine: reverting a change a request holds changes only the draft (the request keeps what was sent), so it asks first. */
  const ADMIN_EMAIL = 'hi@jianzipufont.com';
  let reverting = $state<{ id: string; r: ChangeRequest; what: string; go: () => void } | null>(null);
  function revertText(r: ChangeRequest, id: string, what: string): string {
    const kept = r.status === 'in_review' && r.decisions[id] === 'keep';
    const where = r.status === 'sent' ? `was sent ${day(r.created_at)} and is waiting for review`
      : r.status === 'in_review' ? (kept ? 'is being reviewed, and the maintainer approved this change' : 'is being reviewed')
      : r.status === 'in_next' ? 'is in Next, the line the next release is made from'
      : r.status === 'in_candidate' ? `is in the ${r.release ?? 'next'} release candidate` : `was released in ${r.release ?? 'the font'}`;
    const stop = r.status === 'released' ? '' : kept || r.status === 'in_next' || r.status === 'in_candidate' ? ' Reverting here won\'t take it out of the release.' : ' Reverting here won\'t stop its review.';
    return `This reverts ${what} in your draft only. “${r.title}” ${where}, and keeps what you sent.${stop} The revert is a change on top of it, which you can send in a new Change Request.`;
  }
  const rejectMail = (r: ChangeRequest, what: string) =>
    `mailto:${ADMIN_EMAIL}?subject=${encodeURIComponent(`Please reject a change in “${r.title}”`)}&body=${encodeURIComponent(`Please reject ${what} in my Change Request “${r.title}” (sent ${day(r.created_at)}).`)}`;
  /** sent, decide: the request a change was made on top of. */
  const onTop = (it: Item) => (mode === 'sent' || mode === 'decide' ? bundle.manifest.onTop?.[it.id] : undefined);
  type Step = { item: Item; title: string; req?: ChangeRequest; draft?: boolean };
  /** A change made in more than one step (sent in a Change Request, then changed again, or a request on top of
   *  another): a row per step, each with its own before and after. Null for a change made in one step. */
  function stepsOf(it: Item): Step[] | null {
    if (mode === 'mine') {
      if (!st || !heldBy(it)) return null;
      const rows: Step[] = st.steps.filter((s) => s.items.has(it.id)).map((s) => ({ item: s.items.get(it.id)!, title: s.r.title, req: s.r }));
      if (since(it)) rows.push({ item: ahead.get(it.id)!, title: 'Current draft', draft: true });
      return rows.length > 1 ? rows : null;
    }
    // sent, decide: a glyph changed on top of an earlier request (the font's, the earlier request's, this one's)
    const t = onTop(it);
    if (it.kind !== 'glyph' || !t) return null;
    const vs = [{ title: '', svg: app.lineSvgs[it.key] }, { title: t.title, svg: startSvgs(bundle, app.lineSvgs)[it.key] }, { title: 'This request', svg: it.theirs }];
    const same = (a?: string, b?: string) => (a ?? '').replace(/\s+$/, '') === (b ?? '').replace(/\s+$/, '');
    const kept = vs.filter((v, i) => i === 0 || !same(v.svg, vs[i - 1].svg));
    if (kept.length <= 2) return null;
    return kept.slice(1).map((v, i) => ({ title: v.title, item: { ...it, base: kept[i].svg, theirs: v.svg, status: kept[i].svg === undefined ? 'added' : v.svg === undefined ? 'deleted' : 'changed' } }));
  }
  let stepMap = $derived(new Map(items.map((i) => [i.id, stepsOf(i)])));
  const steps = (it: Item) => stepMap.get(it.id) ?? null;
  // true = take the draft's, false = keep what the Builder has, undefined = conflict not picked yet (decide: not
  // decided yet; every change starts so, unless the request or your draft of its review says)
  let picks = $state<Record<string, boolean | undefined>>({});
  /** decide: changes marked Feedback: undecided (picks undefined), with feedback to give in the email. */
  let fb = $state<Record<string, true>>({});
  let seeded = '';
  $effect(() => {
    const key = items.map((i) => i.id).join('|');
    if (key === seeded) return;
    seeded = key;
    picks = Object.fromEntries(items.map((i) => [i.id, mode === 'decide' ? (decisions[i.id] === 'keep' ? true : decisions[i.id] === 'skip' ? false : undefined)
      : i.conflict ? undefined : decisions[i.id] !== 'skip']));
    fb = mode === 'decide' ? Object.fromEntries(items.filter((i) => decisions[i.id] === 'feedback').map((i) => [i.id, true] as const)) : {};
  });
  /** decide: where a change stands: approved, rejected, feedback, or undecided. */
  type Stand = 'keep' | 'skip' | 'feedback' | 'open';
  const standOf = (id: string): Stand => (picks[id] === true ? 'keep' : picks[id] === false ? 'skip' : fb[id] ? 'feedback' : 'open');
  /** decide: the picks made so far: what your draft of the review keeps (undecided only where the request has a decision saved). */
  const madeSoFar = () => Object.fromEntries(items.flatMap((i): [string, DraftPick][] => {
    const s = standOf(i.id);
    return s !== 'open' ? [[i.id, s]] : saved?.[i.id] ? [[i.id, 'undecided']] : [];
  }));
  $effect(() => {
    if (mode !== 'decide') return;
    choices = madeSoFar();
    edited = [...byKey.keys()].some(isUnsaved);
  });
  let filter = $state<'all' | 'conflicts' | 'skipped' | 'undecided' | 'feedback'>('all');
  let open = $state<Record<string, boolean>>({});

  const readOnly = $derived(mode === 'mine' || mode === 'sent');
  const afterLabel = $derived(after ?? (readOnly ? 'yours' : mode === 'decide' || preview ? 'request' : 'draft'));
  const who = $derived(mode === 'owner' ? `${name}'s` : mode === 'mine' || mode === 'sent' ? 'Your' : 'The draft’s');
  /** decide: the request's changes your Builder has changed too since the request was sent (main, or a
   *  request you tried), compared three ways (before, the request's, your Builder now). Approve / Reject
   *  stay as they are; the Release screen's Copy them in asks which wins when the release takes them. */
  let clashes = $derived.by(() => {
    if (mode !== 'decide' || !app.design) return new Map<string, Item>();
    const cur = { design: app.design, typing: app.typing, svgs: app.svgs, glossary: app.glossary, glossaryLayout: app.glossaryLayout };
    // a change on top of an earlier request isn't a clash where your Builder is as that request started
    const now = throughEarlier(diffBundle(bundle, cur), bundle, bundle.manifest.onTop, requests, app.lineSvgs, cur);
    return new Map(now.filter((i) => i.conflict).map((i) => [i.id, i]));
  });
  /** What an item shows: in decide, its three-way version when your Builder changed it too. */
  const view = (it: Item): Item => clashes.get(it.id) ?? it;
  let conflicts = $derived(mode === 'decide' ? items.filter((i) => clashes.has(i.id)) : items.filter((i) => i.conflict));
  let unpicked = $derived(conflicts.filter((i) => picks[i.id] === undefined));
  let skipped = $derived(items.filter((i) => picks[i.id] === false));
  let keeping = $derived(items.filter((i) => picks[i.id] === true));
  let undecided = $derived(mode === 'decide' ? items.filter((i) => picks[i.id] === undefined && !fb[i.id]) : []);
  let feedback = $derived(mode === 'decide' ? items.filter((i) => fb[i.id]) : []);
  /** Your changes: the ones the font has now (released, or made the same way in the font). They
   *  fold away at the bottom until the font's updates are brought into the draft. */
  // a change since a request (even back to the font's, undoing what was sent) isn't done: it's to send, on top of that request
  let inFont = $derived.by(() => {
    if (mode !== 'mine' || !app.lineDesign) return new Set<string>();
    const s = inTheFont(items, bundle, { design: app.lineDesign, typing: app.lineTyping, svgs: app.lineSvgs, glossary: app.mainGlossary, glossaryLayout: app.mainLayout });
    for (const i of items) if (since(i)) s.delete(i.id);
    return s;
  });
  let done = $derived(items.filter((i) => inFont.has(i.id)));
  /** Sections folded away (Glyph design, Character entry, Area, Layout, Glossary). */
  let folded = $state<Record<string, boolean>>({});
  let released = $derived(mode === 'mine' ? releasedItems(app.requests) : {});
  let doneOpen = $state(false);
  /** mine: Show, which changes to list: each Change Request's (as sent), and Current draft (changes in no request, and
   *  ones changed since they were sent). `hide` holds the unticked ones, so a request sent meanwhile shows. */
  const DRAFT = 'draft';
  const groupsOf = (it: Item): string[] => {
    const r = heldBy(it);
    return r ? (since(it) ? [r.id, DRAFT] : [r.id]) : [DRAFT];
  };
  let hide = $state<string[]>([]);
  let showing = $state(false);
  let showMenu = $state<HTMLDivElement | null>(null);
  $effect(() => {
    if (!showing) return;
    const away = (e: PointerEvent) => { if (showMenu && !showMenu.contains(e.target as Node)) showing = false; };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') showing = false; };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  });
  /** The choices, oldest request first, each with how many changes it shows. */
  let showChoices = $derived.by(() => {
    if (mode !== 'mine') return [];
    const open = items.filter((i) => !inFont.has(i.id));
    const n = (k: string) => open.filter((i) => groupsOf(i).includes(k)).length;
    const reqs = [...new Map(open.map((i) => heldBy(i)).filter((r) => !!r).map((r) => [r!.id, r!])).values()]
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    return [...reqs.map((r) => ({ key: r.id, label: r.title, sub: `sent ${day(r.created_at)}`, n: n(r.id) })),
      { key: DRAFT, label: 'Current draft', sub: 'not in a request yet, or changed since', n: n(DRAFT) }];
  });
  const tickShow = (k: string, on: boolean) => (hide = on ? hide.filter((x) => x !== k) : [...hide, k]);
  let showLabel = $derived.by(() => {
    const on = showChoices.filter((c) => !hide.includes(c.key));
    return on.length === showChoices.length ? 'All' : !on.length ? 'None' : on.length === 1 ? on[0].label : `${on.length} of ${showChoices.length}`;
  });
  const showsIt = (it: Item) => mode !== 'mine' || groupsOf(it).some((k) => !hide.includes(k));
  let shown = $derived(items.filter((i) => !inFont.has(i.id) && showsIt(i) && (filter === 'all' || (grouped && mode === 'decide') || (filter === 'conflicts' ? conflicts.includes(i) : filter === 'undecided' ? standOf(i.id) === 'open' : filter === 'feedback' ? !!fb[i.id] : picks[i.id] === false))));
  const isMembership = (i: DesignItem) => i.unit.type === 'member' || (i.unit.type === 'area' && i.status !== 'changed');
  const sectionsOf = (list: Item[]) => [
    { title: 'Glyph design', items: list.filter((i) => i.kind === 'glyph') },
    { title: 'Character entry', items: list.filter((i) => i.kind === 'spelling') },
    // which glyphs are in which area (and an area added or taken out); everything else in design.json (word types, box sizes, page center…)
    { title: 'Area: edit character assigned to areas', items: list.filter((i) => i.kind === 'design' && isMembership(i)) },
    { title: 'Layout', items: list.filter((i) => i.kind === 'design' && !isMembership(i)) },
    { title: 'Glossary', items: list.filter((i) => i.kind === 'glossary' || i.kind === 'glossary-row' || i.kind === 'glossary-titles' || i.kind === 'glossary-footer') }
  ];
  let sections = $derived(sectionsOf(shown));

  // By glyph: everything about one glyph together (its drawing, its spellings, its place in an area, its glossary
  // row), a glyph at a time, with words drawn the way the changes you keep would draw them. By kind: the sections above.
  /** The glyph a change to its drawing, spellings or area is about. */
  function ownGlyph(it: Item): string | null {
    if (it.kind === 'glyph' || it.kind === 'spelling') return it.key;
    if (it.kind === 'design' && it.unit.type === 'member') return it.unit.glyph ?? null;
    return null;
  }
  /** The glyphs with a change of their own here (and any your draft of the review has a note on), and the new ones. */
  const noted = untrack(() => Object.entries(notes ?? {}).filter(([g, v]) => g && !/^glossary-|:/.test(g) && v.trim()).map(([g]) => g));   // not a note on one of the Other changes (its id)
  let changedGlyphs = $derived(new Set([...noted, ...items.map(ownGlyph).filter((g): g is string => !!g)]));
  let newGlyphs = $derived(new Set(items.filter((i) => i.kind === 'glyph' && i.status === 'added').map((i) => i.key)));
  /** The glyphs a change is shown under; none for one about no glyph here (a word type, an area's box, a subtitle, a
   *  glossary row whose glyph doesn't change otherwise): those are Other changes. A glossary row goes with its glyph,
   *  and one written with several glyphs (定丙) with each new one among them: one change, shown under each. */
  function glyphsOf(it: Item): string[] {
    const own = ownGlyph(it);
    if (own) return [own];
    if (it.kind !== 'glossary-row') return [];
    if (it.row.startsWith('g:')) return changedGlyphs.has(it.row.slice(2)) ? [it.row.slice(2)] : [];
    const row = it.theirs ?? it.base;
    return row ? [...new Set(glyphsOfRow(row))].filter((g) => newGlyphs.has(g)) : [];
  }
  const PART: Record<string, number> = { glyph: 0, spelling: 1, design: 2, 'glossary-row': 3 };
  /** A part's title in a glyph's view: Drawing, Character entry, Area · Character, Glossary row · Left hand (its subtitle; the word of one written with several glyphs). */
  function partTitle(it: Item): string {
    if (it.kind === 'glyph') return 'Drawing';
    if (it.kind === 'spelling') return 'Character entry';
    if (it.kind === 'design') return it.label.replace(/ · [^·]*$/, '');
    if (it.kind === 'glossary-row') return `Glossary row · ${it.row.startsWith('g:') ? glossarySection(it) : glossaryWhat(it)}`;
    return nameOf(it);
  }
  const BY_KEY = 'jzp-review-by';
  let by = $state<'glyph' | 'kind'>(((): 'glyph' | 'kind' => { try { return localStorage.getItem(BY_KEY) === 'kind' ? 'kind' : 'glyph'; } catch { return 'glyph'; } })());
  $effect(() => { const b = by; try { localStorage.setItem(BY_KEY, b); } catch {} });
  /** The glyph list's width, dragged by its right edge or moved with the arrow keys (Home: back to 280); kept in this browser. */
  const LIST_KEY = 'jzp-review-list', LIST_W = [200, 640] as const, LIST_DEFAULT = 280;
  const clampW = (w: number) => Math.round(Math.min(LIST_W[1], Math.max(LIST_W[0], w || LIST_DEFAULT)));
  let listW = $state(((): number => { try { return clampW(Number(localStorage.getItem(LIST_KEY))); } catch { return LIST_DEFAULT; } })());
  $effect(() => { const w = String(listW); try { localStorage.setItem(LIST_KEY, w); } catch {} });
  function resizeList(e: PointerEvent) {
    e.preventDefault();
    // from the width shown, which a narrow window holds to half
    const start = e.clientX, from = (e.currentTarget as HTMLElement).parentElement?.querySelector('.glist')?.getBoundingClientRect().width || listW;
    const move = (m: PointerEvent) => { listW = clampW(from + m.clientX - start); };
    const up = () => {
      for (const t of ['pointerup', 'pointercancel'] as const) window.removeEventListener(t, up);
      window.removeEventListener('pointermove', move); document.body.classList.remove('resizing');
    };
    document.body.classList.add('resizing');
    window.addEventListener('pointermove', move);
    for (const t of ['pointerup', 'pointercancel'] as const) window.addEventListener(t, up);
  }
  function resizeListKey(e: KeyboardEvent) {
    const d = { ArrowLeft: -16, ArrowRight: 16 }[e.key];
    if (d === undefined && e.key !== 'Home') return;
    e.preventDefault();
    listW = d === undefined ? LIST_DEFAULT : clampW(listW + d);
  }
  /** The list ends where the bar at the bottom of the window begins, so its last rows are never under it: as tall as from
   *  its top (or the window's, once scrolled) down to the bar. Null: not measured yet. */
  let bgEl = $state<HTMLElement | null>(null), barEl = $state<HTMLElement | null>(null);
  let listH = $state<number | null>(null);
  $effect(() => {
    const bg = bgEl, bar = barEl;
    let box = bg?.parentElement ?? null;
    while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    if (!bg || !box || typeof ResizeObserver === 'undefined') return;
    const el = box;
    const fit = () => {
      const r = el.getBoundingClientRect(), gap = 12;
      listH = Math.max(240, Math.floor(r.bottom - (bar?.offsetHeight ?? 0) - gap - Math.max(r.top, bg.getBoundingClientRect().top)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    for (const x of [el, bg, ...(bar ? [bar] : [])]) ro.observe(x);
    el.addEventListener('scroll', fit, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener('scroll', fit); };
  });
  /** A phone keeps the sections: the list and a glyph side by side need a computer's width. */
  let canGroup = $derived(!phone.on && items.some((i) => glyphsOf(i).length));
  let grouped = $derived(canGroup && by === 'glyph');
  function byGlyph(list: Item[]) {
    const m = new Map<string, Item[]>();
    for (const it of list) for (const g of glyphsOf(it)) m.set(g, [...(m.get(g) ?? []), it]);
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([glyph, its]) => ({ glyph, items: its.sort((a, b) => (PART[a.kind] ?? 9) - (PART[b.kind] ?? 9)) }));
  }
  let glyphGroups = $derived(byGlyph(shown));
  let looked = $derived(seen ? glyphGroups.filter((g) => seen!.includes(g.glyph)).length : 0);
  const noteOf = (g: string) => notes?.[g] ?? '';
  function setNote(g: string, v: string) { if (notes) notes = { ...notes, [g]: v }; }
  /** Everything your notes say at a place in the list: a glyph's note, or the ones on each of the Other changes. */
  const notesAt = (k: string, m: Record<string, string> | null | undefined = notes): string => k !== OTHER ? (m?.[k]?.trim() ?? '')
    : [m?.['']?.trim() ?? '', ...(byKey.get(k) ?? []).flatMap((i) => (m?.[i.id]?.trim() ? [`${i.id}: ${m[i.id].trim()}`] : []))].filter(Boolean).join('\n');
  /** decide: the glyphs ticked for the next Save decisions + email ('' = the other changes); none ticked = all of them. */
  let ticked = $state<string[]>([]);
  function tick(g: string, on: boolean) { ticked = on ? [...new Set([...ticked, g])] : ticked.filter((x) => x !== g); }
  /** Where the list shows a change: under its glyphs, or Other changes. */
  const keysOf = (it: Item): string[] => { const g = glyphsOf(it); return g.length ? g : [OTHER]; };
  const coveredBy = (cover: Set<string>, it: Item) => keysOf(it).some((k) => cover.has(k));
  /** What Save decisions + email… covers: the ticked glyphs, or (none ticked, or By kind) everything. */
  const covers = (): Set<string> => new Set(grouped && ticked.length ? ticked : items.flatMap(keysOf));
  /** decide: something about a glyph ('' = the other changes) isn't saved: a pick, its note or its example differs from
   *  your saved draft (or, for a pick the draft hasn't got, from the request), or it's marked unread since. Opening a
   *  glyph is no change. */
  function isUnsaved(k: string): boolean {
    const was = (i: Item): Stand => { const d = drafted?.picks[i.id] ?? saved?.[i.id]; return !d || d === 'undecided' ? 'open' : d; };
    const text = (m: Record<string, string> | null | undefined) => m?.[k]?.trim() ?? '';
    return (byKey.get(k) ?? []).some((i) => standOf(i.id) !== was(i)) || notesAt(k) !== notesAt(k, drafted?.notes) || text(examples) !== text(drafted?.examples)
      || (!!seen && !seen.includes(k) && !!drafted?.seen.includes(k));
  }
  /** What the list says under a glyph: unsaved changes, an email has told the requester what's here now (Feedback
   *  included), or everything approved or rejected but not emailed yet. Otherwise nothing: what's left is beside it. */
  type Saved = 'unsaved' | 'emailed' | 'decided' | '';
  function savedState(k: string): Saved {
    const its = byKey.get(k) ?? [];
    if (isUnsaved(k)) return 'unsaved';
    if (wasEmailed(k)) return 'emailed';
    return its.length && its.every((i) => picks[i.id] !== undefined) ? 'decided' : '';
  }
  /** What Save decisions + email… covers, a glyph at a time, for the email (whatever the filters show). */
  function summary(cover: Set<string> = covers(), says: Map<string, Says> = new Map()): ReviewSummary {
    const kept = (it: Item) => picks[it.id] === true, open = (it: Item) => picks[it.id] === undefined;
    const area = (it: Item) => (it.kind === 'design' && it.unit.type === 'member' ? { area: partTitle(it).replace(/^Area · /, ''), ...(it.status === 'deleted' ? { gone: true } : {}) } : {});
    const part = (it: Item, title: string) => ({ title, kept: kept(it), ...area(it), ...(open(it) ? { open: true } : {}), ...(fb[it.id] ? { feedback: true } : {}),
      ...(says.has(it.id) ? { ...says.get(it.id), ...(it.status === 'deleted' ? { gone: true } : {}) } : {}) });
    const glyphs: GlyphSummary[] = byGlyph(items).filter((g) => cover.has(g.glyph)).map(({ glyph, items: its }) => {
      const gi = its.find((i) => i.kind === 'glyph');
      const status = gi ? gi.status as GlyphSummary['status'] : 'changed';
      const svg = thumbOf({ glyph, items: its }) ?? null;           // its drawing, even when only its spelling changed
      return { glyph, typed: typedAs(glyph), status, svg, parts: its.map((i) => part(i, i.kind === 'glossary-row' && i.row.startsWith('g:') ? 'Glossary row' : partTitle(i))), note: noteOf(glyph),
        example: examples?.[glyph]?.trim() || undefined };
    });
    const other = cover.has(OTHER);
    const others = other ? items.filter((i) => !glyphsOf(i).length).map((i) => ({ ...part(i, i.kind === 'glossary-row' ? `Glossary row · ${nameOf(i)}` : itemName(i)), ...(noteOf(i.id).trim() ? { note: noteOf(i.id) } : {}) })) : [];
    const covered = items.filter((i) => coveredBy(cover, i));
    // undecided once this is saved: the covered ones still open, and the rest with nothing saved yet
    const rest = items.filter((i) => (coveredBy(cover, i) ? open(i) : !saved?.[i.id])).length;
    return { glyphs, others, otherNote: other ? noteOf(OTHER) : '', kept: covered.filter(kept).length, total: items.length, rest,
      emailed: Object.fromEntries([...byKey.keys()].filter((k) => said(k) && (cover.has(k) || wasEmailed(k))).map((k) => [k, said(k)])) };
  }
  let others = $derived(shown.filter((i) => !glyphsOf(i).length));
  /** Glyphs: Find, by name or by how it's typed. */
  let find = $state('');
  /** decide: how much of a changed drawing there is to see, worked out one after another once the request is open:
   *  'same' (only the file differs) or 'tiny' (easy to miss); others aren't in it. */
  let slight = $state<Record<string, 'same' | 'tiny'>>({});
  $effect(() => {
    if (mode !== 'decide') return;
    const drawn = items.flatMap((i) => (i.kind === 'glyph' && i.status === 'changed' && (i.base ?? i.current) && i.theirs ? [[i.key, (i.base ?? i.current)!, i.theirs] as const] : []));
    let gone = false;
    void (async () => {
      const found: typeof slight = {};
      for (const [g, was, now] of drawn) {
        const c = await drawingChange(was, now);
        if (gone) return;
        if (c && (c.kind === 'same' || tiny(c))) { found[g] = c.kind === 'same' ? 'same' : 'tiny'; slight = { ...slight, [g]: found[g] }; }
      }
      slight = found;
    })();
    return () => { gone = true; };
  });
  /** Drawings here whose box isn't their area's size, by glyph: the area as these changes have it, else as it is now. */
  let offBoxes = $derived.by(() => {
    const out: Record<string, BoxOff> = {};
    for (const i of items) if (i.kind === 'glyph' && i.theirs) {
      const has = (a: Design['areas'] | undefined) => !!a && Object.values(a).some((x) => x.glyphs.includes(i.key));
      const areas = has(bundle.design?.areas) ? bundle.design!.areas : current.design?.areas;
      const o = areas && boxOff(areas, i.key, boxOf(i.theirs));
      if (o) out[i.key] = o;
    }
    return out;
  });
  const LACKS = "It's approved, but its vertical form is a new glyph in this request that isn't";
  /** decide: the list's filters. Ones of a kind widen the list (Approved or Rejected), different kinds narrow it
   *  (Approved, and Emailed). A glyph is under each decision any part of it has. */
  const FILTERS = [
    { id: 'unread', kind: 'unread', label: 'Unread', tip: 'Not opened yet, or marked as unread', is: (k: string) => unread(k) },
    { id: 'open', kind: 'stand', label: 'Undecided', tip: 'Some or all of it is undecided', is: (k: string) => stands(k, 'open') },
    { id: 'keep', kind: 'stand', label: 'Approved', tip: 'Some or all of it is approved', is: (k: string) => stands(k, 'keep') },
    { id: 'skip', kind: 'stand', label: 'Rejected', tip: 'Some or all of it is rejected', is: (k: string) => stands(k, 'skip') },
    { id: 'feedback', kind: 'stand', label: 'Feedback', tip: 'Some or all of it is marked Feedback', is: (k: string) => stands(k, 'feedback') },
    { id: 'unsaved', kind: 'saved', label: 'Unsaved', tip: 'Has changes that aren\'t saved', is: (k: string) => isUnsaved(k) },
    { id: 'saved', kind: 'saved', label: 'Saved, not emailed', tip: 'Has a decision, Feedback, a note or an example, all saved, that no email has told the requester about yet', is: (k: string) => !!said(k) && !wasEmailed(k) && !isUnsaved(k) },
    { id: 'emailed', kind: 'saved', label: 'Emailed', tip: 'An email has told the requester what you have here now', is: (k: string) => wasEmailed(k) && !isUnsaved(k) },
    { id: 'note', kind: 'note', label: 'With a note', tip: 'You wrote a note on it', is: (k: string) => !!notesAt(k) },
    { id: 'clash', kind: 'clash', label: 'Conflicts', tip: 'Your Builder has changed some of it too since the request was sent', is: (k: string) => (byKey.get(k) ?? []).some(clashed) },
    { id: 'lacks', kind: 'lacks', label: 'Needs another glyph', tip: LACKS, is: (k: string) => !!lacks(k) },
    { id: 'box', kind: 'box', label: 'Wrong box size', tip: "Its drawing's box isn't its area's size, so it comes out too big or too small in words", is: (k: string) => !!offBoxes[k] },
    { id: 'tiny', kind: 'slight', label: 'Tiny drawing change', tip: "Its drawing changed so little it's easy to miss: open it for what changed", is: (k: string) => slight[k] === 'tiny' },
    { id: 'same', kind: 'slight', label: 'No visible change', tip: 'Its drawing looks the same: only the file is different', is: (k: string) => slight[k] === 'same' }
  ];
  const stands = (k: string, s: Stand) => (byKey.get(k) ?? []).some((i) => standOf(i.id) === s);
  let filters = $state<string[]>([]);
  const passes = (k: string) => [...new Set(FILTERS.filter((f) => filters.includes(f.id)).map((f) => f.kind))]
    .every((kind) => FILTERS.some((f) => f.kind === kind && filters.includes(f.id) && f.is(k)));
  /** The filters, with how many glyphs each has. */
  let offered = $derived(mode === 'decide' ? FILTERS.map((f) => ({ ...f, n: glyphGroups.filter((g) => f.is(g.glyph)).length })) : []);
  let filterNames = $derived(FILTERS.filter((f) => filters.includes(f.id)).map((f) => f.label).join(', '));
  /** The open glyph stays in a filtered list until you open another: opening it makes it read, deciding it takes it
   *  out of Undecided, and Next goes on from it. */
  let staying = $state<string | null>(null);
  function setFilters(next: string[]) {
    filters = next;
    staying = selected && passes(selected.glyph) ? selected.glyph : null;
  }
  function openRow(g: string) { staying = g; sel = g; markRead(g); }
  let listed = $derived(glyphGroups.filter((g) => (!find.trim() || `${g.glyph} ${typedAs(g.glyph)}`.toLowerCase().includes(find.trim().toLowerCase()))
    && (!filters.length || g.glyph === staying || passes(g.glyph))));
  /** The glyph open on the right ('' = Other changes); null = the first one. */
  const OTHER = '';
  /** Select all: what the list shows, and Other changes unless Find or a filter leaves them out. */
  let selectable = $derived([...listed.map((g) => g.glyph), ...(others.length && !find.trim() && passes(OTHER) ? [OTHER] : [])]);
  /** Ticked ones Find or a filter hides: still taken by Save decisions + email…, so the count says so. */
  let tickedHidden = $derived(ticked.filter((k) => !selectable.includes(k)).length);
  /** Every change by the glyph it's about ('' = the other changes), whatever the filters show. */
  let byKey = $derived.by(() => { const m = new Map<string, Item[]>(); for (const i of items) for (const k of keysOf(i)) m.set(k, [...(m.get(k) ?? []), i]); return m; });
  /** Something about this glyph itself is decided: a glossary row it shares with another, decided there, doesn't make it reviewed. */
  const decidedOwn = (its: Item[]) => its.some((i) => glyphsOf(i).length < 2 && standOf(i.id) !== 'open');
  /** What the email would say about a glyph: where its changes stand, its note, its example ('' = nothing yet, so not reviewed). */
  function said(k: string): string {
    const d = (byKey.get(k) ?? []).filter((i) => standOf(i.id) !== 'open').map((i) => `${i.id}=${standOf(i.id)}`);
    const note = notesAt(k), example = k === OTHER ? '' : (examples?.[k]?.trim() ?? '');
    return decidedOwn(byKey.get(k) ?? []) || note || example ? JSON.stringify([d, note, example]) : '';
  }
  /** Its email has gone, and said what's here now. A review emailed before that was kept (null): what's saved on the request. */
  const wasEmailed = (k: string) => (emailed ? !!said(k) && emailed[k] === said(k) : !!byKey.get(k)?.every((i) => saved?.[i.id] && standOf(i.id) === saved[i.id]));
  let osv = $derived(mode === 'decide' ? savedState(OTHER) : '');
  /** Not opened yet, or marked as unread (the blue dot): to come back to, so not reviewed. */
  const unread = (k: string) => k !== OTHER && !!seen && !seen.includes(k);
  /** Reviewed, not emailed: of what Select all takes, the ones the email has something new to say about. */
  let reviewed = $derived(selectable.filter((k) => said(k) && !wasEmailed(k) && !unread(k)));
  /** Mark as unread: only the blue dot comes back (decisions, notes and examples stay), as in an inbox. */
  function markUnread(keys: string[]) { if (seen) seen = seen.filter((x) => !keys.includes(x)); }
  function markRead(g: string) { if (seen && !seen.includes(g)) seen = [...seen, g]; }
  let sel = $state<string | null>(null);
  let selected = $derived(sel === OTHER ? null : (glyphGroups.find((g) => g.glyph === sel) ?? (sel === null || !others.length ? glyphGroups[0] : null) ?? null));
  let openGlyph = $derived(selected?.glyph);
  /** decide: a glyph opened in By glyph counts as looked at. */
  $effect(() => {
    const g = openGlyph;
    // on opening it only: one marked unread while it's open stays so until it's opened again. The first glyph, open
    // by itself when you come back to a review, stays unread if you marked it so
    untrack(() => { if (g && (sel !== null || !seen?.length)) markRead(g); });
  });
  let selAt = $derived(selected ? listed.findIndex((g) => g.glyph === selected!.glyph) : -1);
  let listEl = $state<HTMLElement | null>(null);
  function go(step: number) {
    const i = selAt + step;
    if (i < 0 || i >= listed.length) return;
    openRow(listed[i].glyph);
    queueMicrotask(() => listEl?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' }));
  }
  const clashed = (it: Item) => (mode === 'decide' ? clashes.has(it.id) : it.conflict);
  const SAVED = {
    emailed: { text: 'Emailed', tip: 'An email has told the requester what you have here now' },
    decided: { text: 'Decided', tip: "All of it is approved or rejected, and saved. No email has told the requester yet: Save decisions + email… does" },
    unsaved: { text: 'Unsaved', tip: 'Has changes that aren\'t saved: Save draft keeps them, Save decisions + email… puts decisions on the request' }
  };
  /** Why a glyph's line in the list says Conflict, under what's decided. */
  let conflictTip = $derived(mode === 'decide' ? 'Your Builder has changed some of it too since the request was sent' : preview ? 'Your Builder has changed some of it too' : 'Your Builder has changed some of it too: pick a side');
  /** A glyph's line in the list: what's decided for its parts. */
  function groupState(its: Item[]): { cls: string; text: string; tip: string } {
    const n = its.length, parts = `${n} change${n === 1 ? '' : 's'}`;
    if (readOnly || preview) return { cls: '', text: parts, tip: '' };
    const kept = its.filter((i) => picks[i.id] === true).length, fbn = its.filter((i) => fb[i.id]).length;
    const open = its.filter((i) => picks[i.id] === undefined && !fb[i.id]).length;
    if (open === n) return { cls: 'open', text: `Undecided · ${n}`, tip: `Nothing decided yet: ${parts}` };
    if (fbn === n) return { cls: 'fb', text: `Feedback · ${n}`, tip: `Feedback to give on all ${parts}` };
    if (open) return { cls: 'info', text: `${n - open} of ${n} decided`, tip: `${open} still undecided` };
    if (fbn) return { cls: 'fb', text: `Feedback ${fbn} of ${n}`, tip: 'Feedback to give on some of it' };
    if (kept === n) return { cls: 'saved', text: `Approved · ${n}`, tip: `Approving all ${parts}` };
    if (!kept) return { cls: 'danger', text: `Rejected · ${n}`, tip: `Rejecting all ${parts}` };
    return { cls: 'info', text: `Approved ${kept} of ${n}`, tip: 'Approving some of it' };
  }
  /** A pick: Approve (true) or Reject (false); decide also has Feedback and Undecided. */
  type V = boolean | 'feedback' | null;
  function setPicks(ids: string[], v: V) {
    const next = { ...picks }, f = { ...fb };
    for (const id of ids) {
      next[id] = typeof v === 'boolean' ? v : undefined;
      if (v === 'feedback') f[id] = true; else delete f[id];
    }
    picks = next; fb = f;
  }
  /** Approve or Reject all of a glyph (a conflict waits for its own pick). */
  function pickGroup(its: Item[], v: V) { setPicks(its.filter((it) => !it.conflict).map((it) => it.id), v); }
  /** decide: what all of a glyph is, if it's all one thing. */
  const allAre = (its: Item[]): Stand | null => { const s = new Set(its.filter((i) => !i.conflict).map((i) => standOf(i.id))); return s.size === 1 ? [...s][0] : null; };
  /** decide: what an approved change waits for when its new glyph isn't approved with it. A spelling or a place in an
   *  area can't go into a font without the drawing (requests.ts untilDrawn); a glossary row shows on the next
   *  release's page as Not yet available. */
  function waitsFor(it: Item): string | null {
    if (mode !== 'decide' || picks[it.id] !== true) return null;
    const isNew = (g: string) => items.find((i) => i.id === `glyph:${g}`)?.status === 'added', list = (gs: string[]) => gs.join(', ');
    if (it.kind === 'spelling' || (it.kind === 'design' && it.unit.type === 'member' && it.status === 'added')) {
      const g = it.kind === 'spelling' ? it.key : it.unit.glyph!;
      return isNew(g) && picks[`glyph:${g}`] !== true ? `Waits for its drawing: this goes into the font once a drawing of ${g} is approved, here or in a later Change Request.` : null;
    }
    if (it.kind !== 'glossary-row' || !it.theirs) return null;
    const news = glyphsOf(it).filter(isNew), noDrawing = news.filter((g) => picks[`glyph:${g}`] === false);
    if (noDrawing.length) return `Shows as “Not yet available” on jianzipufont.com/vnext, without the rejected drawing, until a drawing of ${list(noDrawing)} is approved.`;
    const untyped = news.filter((g) => picks[`spelling:${g}`] === false);
    return untyped.length ? `Shows as “Not yet available” on jianzipufont.com/vnext until there's an approved way to type ${list(untyped)}.` : null;
  }
  /** decide: the new glyph an entry links to as its vertical form, and what of it isn't approved: its drawing (the link
   *  is left out of the font until there is one: requests.ts untilDrawn) or its place in an area (it can't be placed). */
  type Need = { g: string; drawing: boolean; place: boolean; now: Stand | null };
  function needOf(it: Item): Need | null {
    if (mode !== 'decide' || it.kind !== 'spelling') return null;
    const g = it.fields.find((f) => f.field === 'vert_variant')?.theirs, gi = g ? items.find((i) => i.id === `glyph:${g}`) : undefined;
    if (!g || gi?.status !== 'added') return null;
    const places = items.filter((i) => i.kind === 'design' && i.unit.type === 'member' && i.unit.glyph === g && i.status === 'added');
    return { g, drawing: picks[gi.id] === true, place: places.every((i) => picks[i.id] === true), now: allAre([gi, ...places]) };
  }
  const met = (n: Need) => n.drawing && n.place;
  /** The other way round: the glyphs whose entries, in this request, link to a new glyph as their vertical form. */
  const linkedFrom = (it: Item): string[] => (mode !== 'decide' || it.kind !== 'glyph' || it.status !== 'added' ? []
    : items.flatMap((i) => (i.kind === 'spelling' && needOf(i)?.g === it.key ? [i.key] : [])));
  /** The glyph an approved entry of this one needs, that isn't approved (null: none). */
  const lacks = (k: string): string | null => {
    for (const i of byKey.get(k) ?? []) { const n = picks[i.id] === true ? needOf(i) : null; if (n && !met(n)) return n.g; }
    return null;
  };
  let lacking = $derived(mode === 'decide' ? glyphGroups.filter((g) => lacks(g.glyph)).map((g) => g.glyph) : []);
  const STANDS: Record<Stand, string> = { keep: 'approved', skip: 'rejected', feedback: 'marked Feedback', open: 'undecided' };
  /** A glyph's thumbnail: its new drawing, else the one it has. */
  function thumbOf(g: { glyph: string; items: Item[] }): string | undefined {
    const gi = g.items.find((i) => i.kind === 'glyph');
    if (gi?.kind === 'glyph') return gi.theirs ?? gi.base ?? gi.current;
    return current.svgs[g.glyph] ?? app.svgs[g.glyph];
  }
  /** The request: every change it makes, whatever you decide (a rejected glyph still shows as it was sent, for the
   *  note on why): its spellings and drawings, which the Builder hasn't got (the server shapes with the rows and the
   *  drawings it lacks). Try in Build & test is where the decisions are tried together. */
  const newOnly = (svgs: Record<string, string>) => Object.fromEntries(Object.entries(svgs).filter(([n]) => !(n in app.serverSvgs)));
  let afterView = $derived.by(() => {
    if (!current.design) return null;
    const m = applyMerge(items, Object.fromEntries(items.map((i) => [i.id, true])), current);
    const after: Record<string, string> = { ...current.svgs, ...m.svgWrites };
    for (const d of m.svgDeletes) delete after[d];
    return { m, design: m.design, typed: { rows: T.toRecords(m.typing), svgs: newOnly(after) }, svgs: after };
  });
  /** A glossary row's sides, each read and drawn with its own spellings, design and drawings: what the request
   *  started from, the request with everything in it, and (a conflict) your Builder now. */
  let rowViews = $derived.by(() => {
    const b = bundle.base;
    if (!app.design || !afterView) return null;
    return { before: sideView(b.design, b.typing, startSvgs(bundle, app.lineSvgs), b.glossaryLayout ?? current.glossaryLayout),
      now: sideView(app.design, app.typing, app.svgs, app.glossaryLayout),
      after: sideView(afterView.design, afterView.m.typing, afterView.svgs, bundle.glossaryLayout ?? current.glossaryLayout) };
  });
  const rowWords = { before: new SideWords(), after: new SideWords(), now: new SideWords() };
  /** The glossary changes shown as whole rows: a row, or a new or removed subtitle's. */
  let rowItems = $derived(items.map(view).flatMap((i) => (i.kind === 'glossary-row'
    ? [{ section: i.section, base: i.base ? [i.base] : [], theirs: i.theirs ? [i.theirs] : [], current: i.current ? [i.current] : [], conflict: i.conflict }]
    : i.kind === 'glossary' && i.whole ? [{ section: i.key, base: i.base, theirs: i.theirs, current: i.current, conflict: i.conflict }] : [])));
  $effect(() => {
    const v = rowViews, of = (k: 'base' | 'theirs' | 'current') => rowItems.filter((i) => k !== 'current' || i.conflict).flatMap((i) => i[k].map((row) => ({ section: i.section, row })));
    if (!v || !rowItems.length) return;
    for (const [side, k] of [['before', 'base'], ['after', 'theirs'], ['now', 'current']] as const) void rowWords[side].load(v[side], of(k), newOnly(v[side].svgs));
  });
  /** The glyph's words, drawn before and after. */
  let tester = $derived.by(() => {
    if (!grouped || !selected || !current.design || !afterView) return null;
    const { m } = afterView, g = selected.glyph, sp = m.typing[g] ?? bundle.typing[g] ?? current.typing[g];
    const s = T.main(sp?.latin) || T.main(sp?.common) || T.main(sp?.simplified) || T.main(sp?.traditional);
    return { glyph: g, words: examples?.[g] ?? (s ? `${s} shang,${s},xia` : null), before: current.design, design: afterView.design,
      typedBefore: { rows: T.toRecords(current.typing), svgs: newOnly(current.svgs) }, typed: afterView.typed,
      drawingsBefore: current.svgs, drawings: afterView.svgs };
  });
  function setExample(g: string, words: string | null) {
    if (!examples) return;
    const { [g]: _, ...rest } = examples;
    examples = words ? { ...rest, [g]: words } : rest;
  }
  /** An example's words drawn as the request has them, as one SVG (null: nothing drew). */
  async function drawExample(words: string): Promise<string | null> {
    const v = afterView;
    if (!v) return null;
    const r = await api.words(v.design, words.split(/\s+/).filter(Boolean), v.typed);
    const svg = r.ok ? exampleLine(r.words, v.svgs) : null;
    return svg ? fitToInk(svg) : null;
  }
  type Says = { cells?: Cell[]; row?: RowCard };
  /** What the character entries and glossary rows say, for their cards in the email, the rows' words laid out. */
  async function saysOf(its: Item[]): Promise<Map<string, Says>> {
    const out = new Map<string, Says>(), v = rowViews, rows: GlossaryRowItem[] = [];
    for (const it of its) if (it.kind === 'spelling') out.set(it.id, { cells: spellingCells(it) }); else if (it.kind === 'glossary-row') rows.push(it);
    if (!v || !rows.length) return out;
    const before = new SideWords(), after = new SideWords(), of = (k: 'base' | 'theirs') => rows.flatMap((i) => (i[k] ? [{ section: i.section, row: i[k]! }] : []));
    await Promise.all([before.load(v.before, of('base'), newOnly(v.before.svgs)), after.load(v.after, of('theirs'), newOnly(v.after.svgs))]);
    for (const it of rows) {
      const row = glossaryCard(it, { view: v.before, words: before.words }, { view: v.after, words: after.words }, app.control);
      if (row) out.set(it.id, { row });
    }
    return out;
  }
  /** Save decisions + email…: the covered changes as they stand (null: undecided), and the email's summary, examples drawn. */
  let writing = $state(false);                           // its words are being laid out: a few seconds on a big request
  async function decideNow() {
    if (writing) return;
    writing = true;
    try { await writeEmail(); } finally { writing = false; }
  }
  async function writeEmail() {
    const cover = covers(), s = summary(cover, await saysOf(items.filter((i) => coveredBy(cover, i))));
    const d = Object.fromEntries(items.filter((i) => coveredBy(cover, i)).map((i) => [i.id, picks[i.id] === undefined ? null : picks[i.id] ? 'keep' : 'skip'] as const));
    for (const g of s.glyphs) if (g.example) { try { g.exampleSvg = await drawExample(g.example); } catch { g.exampleSvg = null; } }
    ondecide?.(d, s);
  }

  function setAll(v: boolean) { picks = Object.fromEntries(items.map((i) => [i.id, v])); fb = {}; }
  /** A new glyph, its spelling row and its place in an area travel together. */
  function pick(it: Item, v: V) {
    const ids = [it.id];
    if (it.kind === 'glyph' && it.status === 'added') for (const id of companions(items, it.key)) if (!items.find((i) => i.id === id)?.conflict) ids.push(id);
    setPicks(ids, v);
  }

  function commitMessage(applied: Item[]): string {
    const g = applied.filter((i) => i.kind === 'glyph').map((i) => i.key);
    const sp = applied.filter((i) => i.kind === 'spelling').length;
    const d = applied.filter((i) => i.kind === 'design').map((i) => (i.kind === 'design' ? i.label.replace(/^Area · |^Word type · /, '') : ''));
    const gl = applied.filter((i) => i.kind === 'glossary' || i.kind === 'glossary-row' || i.kind === 'glossary-titles' || i.kind === 'glossary-footer').length;
    const parts = [
      ...(g.length > 3 ? [`${g.length} glyphs`] : g),
      ...(sp ? [`${sp} spelling${sp === 1 ? '' : 's'}`] : []),
      ...(d.length > 3 ? [`${d.length} design items`] : d),
      ...(gl ? [`${gl} glossary item${gl === 1 ? '' : 's'}`] : [])
    ];
    return `Apply ${name}'s draft: ${parts.join(', ')}`;
  }

  function apply() {
    if (unpicked.length) return;
    if (!keeping.length) {
      if (doneLabel) onapplied?.({ count: 0, message: '' });            // nothing to bring in: what's here stays
      return;
    }
    const keep = Object.fromEntries(items.map((i) => [i.id, picks[i.id] === true]));
    const m = applyMerge(items, keep, current);
    const label = mode === 'owner' ? `From ${name}: ${m.applied.length} change${m.applied.length === 1 ? '' : 's'}` : `Import ${name}: ${m.applied.length} change${m.applied.length === 1 ? '' : 's'}`;
    app.applyChanges(label, m);
    onapplied?.({ count: m.applied.length, message: commitMessage(m.applied) });
  }

  /** decide: try the request before deciding. The changes approved (and the undecided ones) come into the Builder as unsaved
   *  changes (one undo step), compared with the Builder as it is now: a change it already has is left
   *  alone, and one that clashes with it (main, or another request tried, changed the same thing) comes
   *  in as the request has it, since that's what you want to see. Build & test opens on its words.
   *  Nothing is saved; Undo puts the Builder back. */
  function tryIt() {
    if (!app.design) return;
    const cur = { design: app.design, typing: app.typing, svgs: app.svgs, glossary: app.glossary, glossaryLayout: app.glossaryLayout };
    const ids = new Set(items.filter((i) => picks[i.id] !== false).map((i) => i.id));
    // an approved spelling whose drawing you rejected stays out, as it would of the font (it couldn't be built)
    const drawn = Object.fromEntries(Object.entries(bundle.svgs).filter(([g]) => ids.has(`glyph:${g}`)));
    const its = diffBundle(untilDrawn(bundle, undrawn(bundle, { ...app.svgs, ...drawn })).bundle, cur);
    const clash = its.filter((i) => ids.has(i.id) && i.conflict);
    const m = applyMerge(its, Object.fromEntries(its.map((i) => [i.id, ids.has(i.id)])), cur);
    if (!m.applied.length) { pilot.say('Nothing to try: your Builder already has these changes.'); return; }
    app.applyChanges(`Try: ${name}`, m);
    pilot.say(`Trying ${m.applied.length} change${m.applied.length === 1 ? '' : 's'} from "${name}"${clash.length ? `; ${clash.length === 1 ? 'this one replaces' : 'these replace'} what your Builder had (changed there too, so the request's version is shown): ${clash.map((i) => itemName(i)).join(', ')}` : ''}. ${hosted.isHosted ? 'Test the design shows them. This site saves your own draft as you go, so they stay in it until you Undo them.' : 'Test the design shows them; Build would save them to your files. Undo takes them back out.'}`, { undo: true });
    void goto(`/test?view=words&words=${encodeURIComponent(tryWords(bundle).join(' '))}`);
  }

  /** Your changes: what changed since each Change Request (all of it, for a change in none), and not in the font yet. */
  let sendable = $derived(mode === 'mine' ? items.filter((i) => ahead.has(i.id) && !inFont.has(i.id)) : []);
  let canSend = $derived(sendable.length > 0);
  let onTopTitles = $derived(Object.fromEntries(sendable.filter((i) => heldBy(i)).map((i) => [i.id, heldBy(i)!.title])));
  /** The ones that take out what you sent: the draft has them as the font has them (it was discarded, say, or an import
   *  went over it), so sending them asks for what the request brings to be removed. Send warns about them. */
  let takenOut = $derived.by(() => {
    if (!st) return [];
    const own = new Set(diffBundle(bundle, current).map((i) => i.id));
    return sendable.filter((i) => heldBy(i) && !own.has(i.id));
  });
  /** Put those back in the draft the way they were sent (one undo step). */
  function putBack() {
    if (!app.design || !takenOut.length) return;
    const n = takenOut.length;
    app.applyChanges(`Put back ${n} sent change${n === 1 ? '' : 's'}`, revertItems(takenOut, { design: app.design, typing: app.typing, svgs: app.svgs, glossary: app.glossary, glossaryLayout: app.glossaryLayout }));
    pilot.say(`${n === 1 ? 'That change is' : `Those ${n} changes are`} back in your draft the way you sent ${n === 1 ? 'it' : 'them'}.`, { undo: true });
    if (!sendable.length) sending = false;
  }
  let sending = $state(false);
  /** Open Send Change Request with the requests as they are now: one kept, skipped or withdrawn
   *  elsewhere (Review, another tab) changes what the draft's changes are on top of. */
  async function openSend() {
    await app.refreshRequests().catch(() => {});
    sending = true;
  }
  $effect(() => { if (send && mode === 'mine') void openSend(); });
  const nameOf = (it: Item) => (it.kind === 'design' ? it.label : it.kind === 'glossary' || it.kind === 'glossary-row' ? glossaryWhat(it) : it.kind === 'glossary-footer' ? 'Footnotes' : it.key);
  /** A new glyph that spellings or areas still use: its id while "undo all of it?" is showing. */
  let asking = $state<string | null>(null);
  /** What "Undo all of it" undoes: the item and where it goes back to (a glyph step's Undo passes its own). */
  let askingUndo: { it: Item; to?: 'font' | 'sent' } | null = null;
  function usesText(g: string) {
    const u = usesOfGlyph(g, app.design!, app.typing);
    return [...(u.spellings ? ['its spellings'] : []), ...u.areas.map((a) => `the area ${app.areaLabel(a)}`)].join(' and ');
  }
  /** Your changes: put one item back the way the draft started (one undo step). */
  /** `to`: where it goes back to, for the message (default: as sent for a change since, else the font's). */
  function undoItem(it: Item, to?: 'font' | 'sent') {
    if (!app.design) return;
    let these = [it];
    const newGlyph = it.kind === 'glyph' && it.status === 'added';
    if (newGlyph) {
      if (usesText(it.key) && asking !== it.id) { asking = it.id; askingUndo = { it, to }; return; }
      const sp = items.find((i) => i.id === `spelling:${it.key}`);
      if (sp) these = [it, sp];
    }
    asking = null;
    const m = revertItems(these, { design: app.design, typing: app.typing, svgs: app.svgs, glossary: app.glossary, glossaryLayout: app.glossaryLayout });
    if (newGlyph) for (const a of Object.values(m.design.areas)) a.glyphs = a.glyphs.filter((g) => g !== it.key);
    app.applyChanges(`Undo: ${nameOf(it)}`, m);
    pilot.say(`${nameOf(it)} is back the way ${(to ?? (since(it) ? 'sent' : 'font')) === 'sent' ? 'you sent it' : 'the font has it'}.`, { undo: true });
  }
  function undoRule(it: DesignItem, r: RuleChange, to?: 'font' | 'sent') {
    const base = it.base as Layout;
    app.edit(`Undo: ${it.label} · ${r.label}`, (d) => {
      const i = d.layouts.findIndex((l) => l.name === it.unit.name);
      if (i >= 0) d.layouts[i] = revertRule(d.layouts[i], base, r.key);
    });
    pilot.say(`That spacing rule of ${it.label.replace(/^Word type · /, '')} is back the way ${(to ?? (since(it) ? 'sent' : 'font')) === 'sent' ? 'you sent it' : 'the font has it'}.`, { undo: true });
  }
  /** The spacing rules a changed word type differs in. */
  const rulesOf = (it: Item) => (it.kind === 'design' && it.unit.type === 'layout' && it.status === 'changed'
    ? ruleChanges(it.base as Layout, it.theirs as Layout) : []);

  /** The design with only this item applied (for "after" sample words). */
  function designWith(it: Item) {
    return applyMerge([it], { [it.id]: true }, current).design;
  }
  /** What's drawn: each item, or each step of one made in steps, under its own key (sample words, rules and JSON open apart). */
  let entries = $derived(shown.flatMap((it): [string, Item][] => { const ss = steps(it); return ss ? ss.map((x, i) => [`${it.id}#${i}`, x.item]) : [[it.id, view(it)]]; }));
  /** Sample words open: each entry's design before and after, made once (a new object each time would redraw the words). */
  let wordDesigns = $derived(new Map(entries.filter((e): e is [string, DesignItem] => e[1].kind === 'design' && open[e[0] + ':w'])
    .map(([k, i]) => [k, { before: i.base ? beforeDesign(i) : current.design, after: designWith(i) }])));
  /** The sample words a design change should start with: ones that use what it changed (a spacing rule's glyphs, an area's members). */
  function aboutOf(it: Item): About | null {
    if (it.kind !== 'design') return null;
    const u = it.unit;
    if (u.type === 'member' && u.glyph) return { glyphs: [u.glyph] };
    if (u.type === 'area') return { glyphs: [...new Set([...((it.theirs as Area | undefined)?.glyphs ?? []), ...((it.base as Area | undefined)?.glyphs ?? [])])].slice(0, 12) };
    if (u.type !== 'layout') return null;
    const rs = rulesOf(it), whens = (e: GapEntry) => [...(e.when_base ?? []), ...(e.when_elem ?? [])];
    const glyphs = new Set<string>(), parts = new Set<string>();
    for (const r of rs) {
      const rel = (r.theirs ?? r.base)!;
      for (const x of [rel.elem, rel.base]) if (x) parts.add(x);
      const now = Array.isArray(r.theirs?.gap) ? r.theirs.gap : [], was = Array.isArray(r.base?.gap) ? r.base.gap : [];
      // the glyphs of the gaps that changed (all of them for a rule added or taken out)
      const moved = r.status === 'changed' ? [...now.filter((e) => !was.some((w) => JSON.stringify(w) === JSON.stringify(e))), ...was.filter((w) => !now.some((e) => JSON.stringify(w) === JSON.stringify(e)))] : [...now, ...was];
      for (const e of moved) for (const g of whens(e)) glyphs.add(g);
    }
    return { glyphs: [...glyphs], layout: u.name, parts: [...parts] };
  }
  /** How a glyph is typed (the draft's spellings): "ji · 急". */
  function typedAs(g: string): string {
    const t = { ...current.typing, ...bundle.typing }[g];
    return T.allSpells(t, ['latin', 'latin_alt', 'common', 'simplified', 'traditional']).join(' · ');
  }
  /** The design as this item had it before ("before" sample words): for a change made after it was sent, as sent. */
  function beforeDesign(it: DesignItem) {
    return applyMerge([{ ...it, theirs: it.base }], { [it.id]: true }, current).design;
  }
  const FIELD = T.LABEL as Record<string, string>;
  const svgOf = (t: string | undefined) => t ?? null;
  function diffLines(it: Item) {
    if (it.kind !== 'design') return [];
    return hunks(lineDiff(pretty(it.conflict ? it.current : it.base), pretty(it.theirs)), 2);
  }
  const m = $derived(bundle.manifest);
</script>

{#snippet fullRows(section: string, base: GRow[], theirs: GRow[], now: GRow[] | null)}
  {#if rowViews}
    <GlossaryRowFull {section} sides={[{ title: 'before', rows: base, view: rowViews.before, words: rowWords.before }, { title: afterLabel, rows: theirs, view: rowViews.after, words: rowWords.after },
      ...(now ? [{ title: 'your Builder now', rows: now, view: rowViews.now, words: rowWords.now }] : [])]} />
  {/if}
{/snippet}

{#snippet heldPill(r: ChangeRequest, id: string)}
  <a class="pill info" href="/requests#{r.id}" data-tip="In your Change Request “{r.title}”: {heldWhere(r, id)}. Your draft can go on changing it; the request keeps what you sent."><I.Send size={14} /><span class="t">{heldWhere(r, id)} · {r.title}</span></a>
{/snippet}
{#snippet sincePill(r: ChangeRequest)}
  <a class="pill draft" href="/requests#{r.id}" data-tip="Changed since you sent it in “{r.title}”: Before is what you sent. Send it in a new Change Request, on top of that one."><I.Unsaved size={14} /><span class="t">Changed since “{r.title}”</span></a>
{/snippet}

{#snippet body(v: Item, key: string, undoTo?: 'font' | 'sent')}
          {#if v.kind === 'glyph'}
            {@const beside = [svgOf(v.base ?? v.current), svgOf(v.theirs), ...(v.conflict && !readOnly ? [svgOf(v.current)] : [])]}
            <div class="views">
              {#if v.conflict && !readOnly}
                <SvgText {beside} text={svgOf(v.base)} tone="before" label="Before{m.base.date ? ` (${day(m.base.date)})` : ''}" />
                <SvgText {beside} text={svgOf(v.theirs)} tone="after" label={mode === 'decide' || preview ? 'The request' : `${who} draft`} />
                <SvgText {beside} text={svgOf(v.current)} label="Your Builder now" />
              {:else}
                <SvgText {beside} text={svgOf(v.base ?? v.current)} tone="before" label="Before" />
                <SvgText {beside} text={svgOf(v.theirs)} tone="after" label="After" />
                {#if v.status === 'changed'}<SvgText {beside} text={svgOf(v.theirs)} ghost={svgOf(v.base ?? v.current)} label="Before / After" />{/if}
              {/if}
            </div>
            {#if v.status === 'changed' && svgOf(v.base ?? v.current) && svgOf(v.theirs)}<DrawingChange before={svgOf(v.base ?? v.current)!} after={svgOf(v.theirs)!} />{/if}
            {#if v.theirs && offBoxes[v.key]}<p class="banner draft offbox"><span class="ic"><I.Warn /></span><span>{boxOffText(offBoxes[v.key])} <strong>Scale to {offBoxes[v.key].want[0]} × {offBoxes[v.key].want[1]}</strong> in the glyph editor fixes it.</span></p>{/if}
          {:else if v.kind === 'spelling'}
            <table class="cells">
              <thead><tr><th></th><th>before</th><th>{afterLabel}</th>{#if v.conflict && !readOnly}<th>your Builder now</th>{/if}</tr></thead>
              <tbody>
                {#each v.fields as f}
                  <tr class:cf={f.conflict && !readOnly}><th>{FIELD[f.field] ?? f.field}</th><td>{f.base || '—'}</td><td class="new">{f.theirs || '—'}</td>{#if v.conflict && !readOnly}<td>{f.current || '—'}</td>{/if}</tr>
                {/each}
              </tbody>
            </table>
          {:else if v.kind === 'glossary-row'}
            <p class="muted small rowsay">{v.status === 'added' ? 'A new row' : v.status === 'deleted' ? 'Taken out' : 'Changed; the cells that differ are marked'}. Approved or rejected on its own{v.status === 'added' ? '; it goes in between the same rows as in the draft' : ''}.</p>
            {@render fullRows(v.section, v.base ? [v.base] : [], v.theirs ? [v.theirs] : [], v.conflict && !readOnly ? (v.current ? [v.current] : []) : null)}
          {:else if v.kind === 'glossary'}
            <p class="muted small">{[...(v.meta ? metaSummary(v.meta.base, v.meta.theirs) : []), ...(v.whole ? sectionSummary(v.base, v.theirs) : v.order ? ['rows in a new order'] : [])].join(' · ')}. {v.whole ? 'A new or removed subtitle is one item: its rows, title and description go together.' : 'Its rows, added or taken out, are items of their own.'}</p>
            {#if v.meta?.theirs?.description && v.meta.theirs.description !== v.meta.base?.description}
              <div class="desc">{@html markdown(v.meta.theirs.description)}</div>
            {/if}
            {#if v.whole}{@render fullRows(v.key, v.base, v.theirs, v.conflict && !readOnly ? v.current : null)}
            {:else}<GlossaryRowsDiff typing={{ ...current.typing, ...bundle.typing }} columns={[{ title: 'before', rows: v.base }, { title: afterLabel, rows: v.theirs },
              ...(v.conflict && !readOnly ? [{ title: 'your Builder now', rows: v.current }] : [])]} />{/if}
          {:else if v.kind === 'glossary-footer'}
            <p class="muted small">The footnotes at the foot of the page, one item, approved whole.</p>
            <div class="footdiff">
              <div><span class="muted small">before</span>{#if v.base}<div class="desc">{@html footerHtml(v.base)}</div>{:else}<p class="muted small">none</p>{/if}</div>
              <div><span class="muted small">{afterLabel}</span>{#if v.theirs}<div class="desc">{@html footerHtml(v.theirs)}</div>{:else}<p class="muted small">none</p>{/if}</div>
            </div>
          {:else if v.kind === 'glossary-titles'}
            <p class="muted small">{titlesSummary(v.base, v.theirs).join(' · ')}. The section titles are one item, approved whole.</p>
            <ul class="small">{#each v.theirs as g (g.id)}<li><b>{g.title}</b>{#if g.sections.length} · {g.sections.join(', ')}{/if}{#if g.description}<div class="desc">{@html markdown(g.description)}</div>{/if}</li>{/each}</ul>
          {:else}
            <div class="more">
              <button class="link" onclick={() => (open = { ...open, [key + ':w']: !open[key + ':w'] })}>{open[key + ':w'] ? 'Hide' : 'Show'} sample words, before and after</button>
              {#if rulesOf(v).length}
                <button class="link" onclick={() => (open = { ...open, [key + ':r']: !open[key + ':r'] })}>{open[key + ':r'] ? 'Hide' : 'Show'} the {rulesOf(v).length} spacing rule{rulesOf(v).length === 1 ? '' : 's'}</button>
              {/if}
              {#if !(v.kind === 'design' && v.unit.type === 'member')}<button class="link" onclick={() => (open = { ...open, [key]: !open[key] })}>{open[key] ? 'Hide' : 'Show'} JSON changes ({diffLines(v).filter((l) => l.op === '+' || l.op === '-').length} lines)</button>{/if}
            </div>
            {#if open[key + ':r'] && v.kind === 'design'}
              <ul class="rules">
                {#each rulesOf(v) as r (r.key)}
                  <li>
                    <span class="tag {r.status}">{r.status}</span>
                    <span>{r.label}</span>
                    {#if r.status === 'changed' && r.base}<span class="muted">was {gapText(r.base)}</span>{/if}
                    <span class="spacer"></span>
                    {#if mode === 'mine'}
                      {@const hr = heldBy(v)}
                      {#if hr && (undoTo ?? (since(v) ? 'sent' : 'font')) === 'font'}
                        <button class="sm" onclick={() => (reverting = { id: v.id, r: hr, what: `${v.label} · ${r.label}`, go: () => undoRule(v, r, undoTo) })}><I.Undo size={14} /> Revert in my draft…</button>
                      {:else}
                        <button class="sm" onclick={() => undoRule(v, r, undoTo)}><I.Undo size={14} /> Undo</button>
                      {/if}
                    {/if}
                  </li>
                {/each}
              </ul>
            {/if}
            {#if open[key + ':w']}
              {@const ds = wordDesigns.get(key)}
              {#if ds}<WordTester before={ds.before} design={ds.after} about={aboutOf(v)} size={40} />{/if}
            {/if}
            {#if open[key]}
              <pre class="diff">{#each diffLines(v) as l}<span class="op{l.op === '+' ? 'add' : l.op === '-' ? 'del' : l.op === '…' ? 'gap' : ''}">{l.op === '…' ? `  … ${l.text}` : `${l.op} ${l.text}`}
</span>{/each}</pre>
            {/if}
          {/if}
{/snippet}
{#snippet stepBadge(s: Step, it: Item, to: 'font' | 'sent')}
  <span class="steptitle">
    {#if s.req}{@render heldPill(s.req, it.id)}{:else}{@render sincePill(heldBy(it)!)}{/if}
    {#if s.req && to === 'font'}
      <button class="sm" onclick={() => (reverting = { id: it.id, r: s.req!, what: nameOf(it), go: () => undoItem(s.item, to) })} data-tip={undoFontTip}><I.Undo size={14} /> Revert in my draft…</button>
    {:else}
      <button class="sm" onclick={() => undoItem(s.item, to)} data-tip="Back the way you sent it"><I.Undo size={14} /> Undo</button>
    {/if}
  </span>
{/snippet}

{#snippet card(it: Item, title: string | null = null)}
        {@const v = view(it)}
        <div class="item" class:skip={picks[it.id] === false && !readOnly && !preview} class:conflict={it.conflict && !readOnly && !preview}>
          <div class="ihead">
            {#if title}<b class="part">{title}</b>{:else}<b class="key">{nameOf(it)}</b>{/if}
            <span class="tag {it.status}">{it.status}</span>
            {#if it.conflict && preview}<span class="pill info" data-tip="Changed here after the request was sent: below, before, the request's version, and your Builder's now"><I.Info size={14} />changed here since</span>
            {:else if it.conflict && !readOnly}<span class="pill danger"><I.Problem size={14} />Conflict</span>{/if}
            {#if clashes.has(it.id)}<span class="pill draft" data-tip="Your Builder has changed this too since the request was sent (on main, or by a request you tried). Below: before, the request's version, and yours. Approve or Reject as usual; when the release adds approved changes, you pick which one wins."><I.Warn size={14} />Changed in your Builder too</span>{/if}
            {#if it.kind === 'design'}<span class="muted sum">{it.summary.join(' · ')}</span>{/if}
            {#if !title && (it.kind === 'glyph' || (it.kind === 'design' && it.unit.type === 'member')) && typedAs(it.kind === 'glyph' ? it.key : it.unit.glyph ?? '')}
              <span class="muted sum typed" data-tip="How it's typed (Latin, symbol, 简体, 繁體)">typed <span class="mono">{typedAs(it.kind === 'glyph' ? it.key : it.unit.glyph ?? '')}</span></span>
            {/if}
            {#if it.kind === 'glossary-row'}<span class="muted sum">in {glossarySection(it)}</span>{/if}
            <span class="spacer"></span>
            {#if it.kind === 'design' && (it.unit.type === 'area' || it.unit.type === 'member') && !readOnly}<a href="/layouts?area={it.unit.name}{it.unit.glyph ? `&g=${it.unit.glyph}` : ''}">Open in Layouts</a>{/if}
            {#if onTop(it)}
              {@const t = onTop(it)!}
              {@const r0 = requests.find((r) => r.id === t.id)}
              {@const notTaken = !!r0 && (r0.status === 'declined' || r0.status === 'withdrawn' || r0.decisions[it.id] === 'skip')}
              <a class="pill info" href={mode === 'decide' ? `/review?request=${t.id}` : `/requests#${t.id}`} data-tip="Made after the request “{t.title}” was sent: Before is that request's version, and this change takes it along. Approve this and that change comes too, even if you reject it there.">On top of “{t.title}”{#if notTaken} · not taken there{/if}</a>
            {/if}
            {#if mode === 'mine'}
              {@const r = heldBy(it)}
              {#if declinedIn(it)}
                {@const dr = declinedIn(it)!}
                <a class="pill danger" href="/requests#{dr.id}" data-tip="The maintainer didn't take this change from “{dr.title}”. It's back in your current draft: change it, or send it again in a new Change Request."><I.Problem size={14} /><span class="t">Declined in “{dr.title}”</span></a>
              {/if}
              <!-- a change shown a row per step carries its badges on the rows -->
              {#if r && !steps(it)}
                {#if since(it)}{@render sincePill(r)}{:else}{@render heldPill(r, it.id)}{/if}
              {/if}
              {#if !steps(it)}
                {#if r && !since(it)}
                  <button class="sm" onclick={() => (reverting = { id: it.id, r, what: nameOf(it), go: () => undoItem(it) })} data-tip={undoFontTip}><I.Undo size={14} /> Revert in my draft…</button>
                {:else}
                  <button class="sm" onclick={() => undoItem(it)} data-tip={r ? 'Back the way you sent it' : undefined}><I.Undo size={14} /> Undo this change</button>
                {/if}
              {/if}
            {/if}
            {#if !readOnly && !preview && !it.conflict}
              <div class="seg">
                <button class:on={picks[it.id] === true} onclick={() => pick(it, true)}>Approve</button>
                <button class:on={picks[it.id] === false} class:rej={picks[it.id] === false} onclick={() => pick(it, false)}>Reject</button>
                {#if mode === 'decide'}
                  <button class:on={!!fb[it.id]} class:fbk={!!fb[it.id]} onclick={() => pick(it, 'feedback')} data-tip="Not decided yet: you'll give feedback on it in the email">Feedback</button>
                  <button class:on={standOf(it.id) === 'open'} onclick={() => pick(it, null)} data-tip="Not decided yet">Undecided</button>
                {/if}
              </div>
            {/if}
          </div>
          {#if title && glyphsOf(it).length > 1}
            <p class="muted small sharedrow"><I.Info size={14} /> Contains multiple new characters: {#each glyphsOf(it) as g, i (g)}{#if i}{', '}{/if}{#if g === selected?.glyph}<b class="mono">{g}</b>{:else}<button class="link mono" onclick={() => { sel = g; staying = null; }}>{g}</button>{/if}{/each}. It's one change: what you set here applies under each of them.</p>
          {/if}
          {#if waitsFor(it)}<p class="muted small sharedrow"><I.Info size={14} /> {waitsFor(it)}</p>{/if}
          {#if needOf(it)}
            {@const n = needOf(it)!}
            {#if picks[it.id] === true && !met(n)}
              <div class="banner draft needs"><span class="ic"><I.Warn /></span>
                <span>Needs {@render glyphLink(n.g)}, a new glyph in this request: {n.drawing ? "its place in an area isn't approved, so the font can't place it." : "its drawing isn't approved. Until it is, this link is left out of the font."}</span>
                <button class="sm" onclick={() => pick(items.find((i) => i.id === `glyph:${n.g}`)!, true)} data-tip="Approve its drawing, its Character entry, its place in an area and its glossary row">Approve {n.g} too</button></div>
            {:else}
              <p class="muted small sharedrow"><I.Info size={14} /> Depends on {@render glyphLink(n.g)}, a new glyph in this request ({n.now ? STANDS[n.now] : 'partly approved'}).</p>
            {/if}
          {/if}
          {#each linkedFrom(it) as from (from)}
            {@const s = standOf(`spelling:${from}`)}
            <p class="muted small sharedrow"><I.Info size={14} /> The vertical form of {@render glyphLink(from)}, whose Character entry links to it ({STANDS[s]}).{#if s !== 'keep' && picks[it.id] === true}{' '}The font uses it as that once the entry is approved too.{/if}</p>
          {/each}
          {#if reverting?.id === it.id}
            {@const rv = reverting!}
            <div class="banner draft" role="alert">
              <span class="ic"><I.Warn /></span>
              <span>{revertText(rv.r, it.id, rv.what)}
                {#if rv.r.status !== 'released'}To have the maintainer reject it, email <a href={rejectMail(rv.r, rv.what)}>{ADMIN_EMAIL}</a>{#if rv.r.status === 'sent'}, or withdraw the whole request in <a href="/requests#{rv.r.id}">Your Change Requests</a>{/if}.{/if}</span>
              <span class="spacer"></span>
              <button class="sm" onclick={() => (reverting = null)}>Cancel</button>
              <button class="sm" onclick={() => { const go = rv.go; reverting = null; go(); }}><I.Undo size={14} /> Revert in my draft</button>
            </div>
          {/if}
          {#if asking === it.id}
            <div class="banner draft" role="alert">
              <span class="ic"><I.Warn /></span>
              <span>{it.key} is still used by {usesText(it.key)}. Undoing the glyph takes those out too.</span>
              <span class="spacer"></span>
              <button class="sm" onclick={() => { asking = null; askingUndo = null; }}>Cancel</button>
              <button class="sm danger" onclick={() => (askingUndo ? undoItem(askingUndo.it, askingUndo.to) : undoItem(it))}>Undo all of it</button>
            </div>
          {/if}

          {#if steps(it)}
            <div class="steps">
              {#each steps(it)! as s, i (i)}
                <!-- Your changes: each step's badge and Undo, on the right (a glyph's level with its glyphs, others above);
                     elsewhere its title above it -->
                {@const badge = s.req || (s.draft && heldBy(it))}
                {@const to = s.draft || i > 0 ? 'sent' : 'font'}
                <div class="step" class:badged={badge} class:glyphstep={badge && it.kind === 'glyph'}>
                  {#if !badge}<span class="muted small steptitle">{s.title}</span>{/if}
                  {#if badge && it.kind !== 'glyph'}{@render stepBadge(s, it, to)}{/if}
                  <div class="stepbody">{@render body(s.item, `${it.id}#${i}`, to)}</div>
                  {#if badge && it.kind === 'glyph'}{@render stepBadge(s, it, to)}{/if}
                </div>
              {/each}
            </div>
          {:else}
            {@render body(v, it.id)}
          {/if}

          {#if it.conflict && !readOnly && !preview}
            <div class="pickrow">
              <span class="muted">{picks[it.id] === undefined ? 'pick one to apply' : ''}</span>
              <span class="spacer"></span>
              <button class:on={picks[it.id] === true} onclick={() => pick(it, true)}>{sides?.theirs ?? `Use ${mode === 'owner' ? `${name}'s` : 'the draft’s'}`}</button>
              <button class:on={picks[it.id] === false} onclick={() => pick(it, false)}>{sides?.mine ?? "Keep your Builder's"}</button>
            </div>
          {/if}
          {#if notes && !glyphsOf(it).length}{@render itemNote(it)}{/if}
        </div>
{/snippet}
{#snippet noteBox(g: string)}
  <label class="note">
    <span class="nlabel"><I.Note size={14} /> Your note {g ? `on ${g}` : 'on all the other changes'} <span class="muted small">for the email Save decisions writes: what to change, why it isn't taken. Only you see it until then.</span></span>
    <textarea rows="2" maxlength="4000" value={noteOf(g)} oninput={(e) => setNote(g, e.currentTarget.value)}
      placeholder={g ? `e.g. The strokes are too thin next to 上: thicken them and send it again.` : 'e.g. The spacing change is approved.'}></textarea>
  </label>
{/snippet}
<!-- one of the Other changes has a note of its own (a glyph has one for all its parts) -->
{#snippet itemNote(it: Item)}
  <label class="note own">
    <span class="nlabel"><I.Note size={14} /> Your note <span class="muted small">goes with it in the email</span></span>
    <textarea rows="2" maxlength="4000" value={noteOf(it.id)} oninput={(e) => setNote(it.id, e.currentTarget.value)} aria-label="Your note on {itemName(it)}"
      placeholder="What to change, or why it isn't taken"></textarea>
  </label>
{/snippet}
{#snippet sectionList(secs: { title: string; items: Item[] }[])}
  {#each secs as sec}
    <!-- By kind: every section shows, changes or not, so it's clear where each kind would be (By glyph's Other changes: only the ones with changes) -->
      <h3><button class="link fold" aria-expanded={!folded[sec.title]} onclick={() => (folded = { ...folded, [sec.title]: !folded[sec.title] })}>
        {#if folded[sec.title]}<I.Folded size={14} />{:else}<I.Unfolded size={14} />{/if}
        {sec.title} <span class="muted">{sec.items.length}</span>
      </button></h3>
      {#if !folded[sec.title]}
      {#if sec.title === 'Glossary' && mode === 'mine' && app.glossaryDirect}
        <!-- an admin's glossary edits are saved online as versions, never in the draft (state.svelte.ts bundle()) -->
        <div class="banner info">
          <span class="ic"><I.Info /></span>
          <span>As an admin, your glossary edits aren't in your draft, so they aren't listed here or sent in a Change Request.
            {app.glossaryDirty ? 'You have glossary edits not saved yet: Save keeps them as a new version of the glossary online.' : 'Save keeps each edit as a new version of the glossary online.'}
            <strong>Review and publish…</strong> in <a href="/glyphs?view=glossary">Glyphs › Glossary</a> puts it on the font page; <strong>History…</strong> there lists the versions.</span>
        </div>
      {/if}
      {#if !sec.items.length}<p class="muted small none">No changes{mode === 'mine' && hide.length ? ' shown' : ''}.</p>{/if}
      {#each sec.items as it (it.id)}{@render card(it)}{/each}{/if}
  {/each}
{/snippet}

{#if sending}<SendRequestDialog items={sendable} onTop={onTopTitles} takenOut={takenOut.map((i) => i.id)} onputback={putBack} onclose={() => (sending = false)} />{/if}

<div class="review" class:wide={grouped}>
  {#if mode !== 'sent'}
  <div class="head">
    <div>
      <h2>{mode === 'mine' ? 'Your changes' : mode === 'import' ? `Import ${name}` : mode === 'decide' || preview ? 'The changes' : `${name}'s draft`}</h2>
      <p class="muted">
        saved {day(m.updated)} {hhmm(m.updated)}
        {#if m.base.version || m.base.date}· compared with {fontOf(m.base)}{/if}
        {#if mode === 'owner' && app.line?.date}· your Builder is on {day(app.line.date)}{/if}
        {#if m.note}<br />“{m.note}”{/if}
      </p>
    </div>
    <span class="spacer"></span>
    {#if canGroup}
      <div class="seg" role="group" aria-label="Show the changes">
        <button class:on={by === 'glyph'} aria-pressed={by === 'glyph'} onclick={() => (by = 'glyph')} data-tip="A glyph at a time: its drawing, typing, area and glossary row together">By glyph</button>
        <button class:on={by === 'kind'} aria-pressed={by === 'kind'} onclick={() => (by = 'kind')} data-tip="Every drawing, then every spelling, every area change, layout and glossary">By kind</button>
      </div>
    {/if}
    {#if readOnly}
      {#if mode === 'mine' && showChoices.length > 1}
        <div class="showpick muted small" bind:this={showMenu}>Show
          <button id="mine-show" class="sm face" onclick={() => (showing = !showing)} aria-haspopup="true" aria-expanded={showing}>
            <span class="t">{showLabel}</span> <I.Dropdown size={14} /></button>
          {#if showing}
            <div class="float showmenu" role="group" aria-label="Changes to show">
              <div class="quick">
                <button class="quiet sm" onclick={() => (hide = [])} disabled={!hide.length}>Select all</button>
                <button class="quiet sm" onclick={() => (hide = showChoices.map((c) => c.key))} disabled={hide.length === showChoices.length}>Clear all</button>
              </div>
              {#each showChoices as c (c.key)}
                <label><input type="checkbox" checked={!hide.includes(c.key)} onchange={(e) => tickShow(c.key, e.currentTarget.checked)} />
                  <span>{c.label} <span class="muted">({c.n})</span><br /><span class="muted small">{c.sub}</span></span></label>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
      {#if mode === 'mine'}<a class="btnlink" href="/requests">Your Change Requests</a>{/if}
      {#if onexport}<button onclick={onexport}>Export…</button>{/if}
      {#if mode === 'mine' && !phone.on}
        <button class="primary" onclick={openSend} disabled={!canSend}
          title={canSend ? '' : items.length > done.length ? 'Every change is already in a Change Request. Change one again and what changed since can be sent.' : 'No changes to send yet'}><I.Send size={14} /> Send Change Request…</button>
      {/if}
    {:else}
      {#if !(grouped && mode === 'decide')}<div class="seg" role="tablist">
        <button class:on={filter === 'all'} onclick={() => (filter = 'all')}>All {items.length}</button>
        <button class:on={filter === 'conflicts'} onclick={() => (filter = 'conflicts')}>{preview ? 'Changed here since' : 'Conflicts'} {conflicts.length}</button>
        {#if mode === 'decide'}<button class:on={filter === 'feedback'} onclick={() => (filter = 'feedback')}>Feedback {feedback.length}</button><button class:on={filter === 'undecided'} onclick={() => (filter = 'undecided')}>Undecided {undecided.length}</button>{/if}
        {#if !preview}<button class:on={filter === 'skipped'} onclick={() => (filter = 'skipped')}>Rejected {skipped.length}</button>{/if}
      </div>{/if}
      {#if !preview}
        <button onclick={() => setAll(true)}>Approve all{grouped && filters.length ? ` ${items.length}` : ''}</button>
        <button onclick={() => setAll(false)}>Reject all{grouped && filters.length ? ` ${items.length}` : ''}</button>
      {/if}
    {/if}
  </div>
  {/if}

  {#if mode === 'mine' && showChoices.length > 1 && !shown.length && items.length > done.length}
    <p class="empty">Nothing to show: tick a Change Request or Current draft in Show.</p>
  {/if}
  {#if mode === 'mine' && items.length && items.length === done.length}
    <p class="empty">Nothing new: everything in your draft is in the font now.</p>
  {/if}
  {#if !items.length}
    <p class="empty">{empty ?? (mode === 'sent' ? 'Everything in this request is already in the font.' : mode === 'mine' ? 'No changes yet: your draft is the same as the font.' : 'Nothing to apply: the Builder already has every change in this draft.')}</p>
  {/if}

  {#if grouped}
    <div class="bg" bind:this={bgEl} style:--list-w="min({listW}px, 50%)" style:--list-h={listH ? `${listH}px` : undefined}>
      <div class="vresize" role="separator" aria-orientation="vertical" aria-label="Resize the glyph list" aria-valuenow={listW} aria-valuemin={LIST_W[0]} aria-valuemax={LIST_W[1]} tabindex="0"
        data-tip="Drag to resize · arrow keys · Home resets" data-tip-side="right" onpointerdown={resizeList} onkeydown={resizeListKey}></div>
      <div class="glist" class:menuopen={mode === 'decide' && showing}>
        <div class="gfind"><input type="search" bind:value={find} placeholder="Find a glyph" aria-label="Find a glyph" spellcheck="false" />
          {#if offered.length}
            <div class="showpick" bind:this={showMenu}>
              <button class="face filterface" class:on={filters.length > 0} onclick={() => (showing = !showing)} aria-haspopup="true" aria-expanded={showing} data-tip={filters.length && !showing ? `Showing: ${filterNames}` : undefined}>
                Filter{filters.length ? ` · ${filters.length}` : ''} <I.Dropdown size={14} /></button>
              {#if showing}
                <div class="float showmenu filtermenu" role="group" aria-label="Glyphs to show">
                  {#each offered as f, i (f.id)}
                    <label class:first={i > 0 && offered[i - 1].kind !== f.kind} data-tip={f.tip} data-tip-side="right"><input type="checkbox" checked={filters.includes(f.id)} onchange={(e) => setFilters(e.currentTarget.checked ? [...filters, f.id] : filters.filter((x) => x !== f.id))} />
                      <span class="t">{f.label}</span> <span class="muted small">{f.n}</span></label>
                  {/each}
                  <div class="quickend"><button class="quiet sm" onclick={() => setFilters([])} disabled={!filters.length}>Clear filters</button></div>
                </div>
              {/if}
            </div>
          {/if}
          <span class="muted small">{listed.length < glyphGroups.length ? `${listed.length} of ` : ''}{glyphGroups.length} glyph{glyphGroups.length === 1 ? '' : 's'}{seen ? ` · ${glyphGroups.length - looked} unread` : ''}</span></div>
        {#if mode === 'decide'}
          {@const all = selectable.length > 0 && selectable.every((k) => ticked.includes(k))}
          <div class="tickall"><label><input type="checkbox" checked={all} indeterminate={!all && ticked.length > 0}
            onchange={(e) => { const on = e.currentTarget.checked, ks = selectable; ticked = on ? [...new Set([...ticked, ...ks])] : ticked.filter((x) => !ks.includes(x)); }} /> Select all</label>
            <button class="sm" disabled={!reviewed.length} onclick={() => (ticked = [...ticked.filter((x) => !selectable.includes(x)), ...reviewed])} data-tip="Select the ones with a decision, Feedback, a note or an example that no email has told the requester about yet">Reviewed, not emailed</button>
            {#if ticked.length}
            {#if seen}<button class="sm" disabled={!ticked.some((k) => seen!.includes(k))} onclick={() => { markUnread(ticked); ticked = []; }} data-tip="Put the blue dot back on the selected, to come back to them. Their decisions, notes and examples stay">Mark as unread</button>{/if}
            <button class="quiet sm" onclick={() => (ticked = [])}>Clear</button>{/if}
            <span class="muted small">{ticked.length ? `${ticked.length} selected${tickedHidden ? `, ${tickedHidden} not shown` : ''}` : `none selected: Save decisions + email… takes all of them${filters.length || find.trim() ? ', shown or not' : ''}`}</span></div>
        {/if}
        <ul bind:this={listEl} aria-label="Glyphs">
          {#each listed as g (g.glyph)}
            {@const st = groupState(g.items)}
            {@const sv = mode === 'decide' ? savedState(g.glyph) : ''}
            <li class:ticks={mode === 'decide'}>{#if mode === 'decide'}<label class="tick" data-tip="Select to save and email it with Save decisions + email…"><input type="checkbox" checked={ticked.includes(g.glyph)} onchange={(e) => tick(g.glyph, e.currentTarget.checked)} aria-label="Select {g.glyph}" /></label>{/if}<button class="gli" aria-current={selected?.glyph === g.glyph} onclick={() => openRow(g.glyph)}>
              <span class="th"><SvgText text={thumbOf(g)} size={40} within /></span>
              <span class="gname" class:pending={sv === 'unsaved'}><span class="key">{#if seen && !seen.includes(g.glyph)}<span class="unseen" data-tip="Unread: not opened yet, or marked as unread" aria-label="Unread"></span>{/if}{g.glyph}{#if noteOf(g.glyph).trim()} <span class="hasnote" data-tip="Has a note" aria-label="Has a note"><I.Note size={12} /></span>{/if}</span><span class="muted small">{(g.items.find((i) => i.kind === 'glyph') ?? g.items[0]).status}{#if typedAs(g.glyph)}{' · '}<span class="mono">{typedAs(g.glyph).split(' · ')[0]}</span>{/if}</span>{@render savedLine(sv)}</span>
              <span class="gsts"><span class="gst {st.cls}" data-tip={st.tip || undefined}>
                {#if st.cls === 'saved'}<I.Check size={12} />{:else if st.cls === 'danger'}<I.Close size={12} />{:else if st.cls === 'info'}<I.Info size={12} />{:else if st.cls === 'open'}<I.Undecided size={12} />{:else if st.cls === 'fb'}<I.Feedback size={12} />{/if}{st.text}</span>{#if g.items.some(clashed)}<span class="gst draft clash" data-tip={conflictTip}><I.Warn size={12} />Conflict</span>{/if}{#if lacks(g.glyph)}<span class="gst draft" data-tip="Approved, but its vertical form {lacks(g.glyph)} isn't"><I.Warn size={12} />Needs another</span>{/if}{#if offBoxes[g.glyph]}<span class="gst draft" data-tip={boxOffText(offBoxes[g.glyph])}><I.Warn size={12} />Wrong box size</span>{/if}{#if slight[g.glyph]}<span class="gst" data-tip={slight[g.glyph] === 'same' ? 'Its drawing looks the same: only the file is different' : "Its drawing changed so little it's easy to miss: open it for what changed"}><I.Search size={12} />{slight[g.glyph] === 'same' ? 'No visible change' : 'Tiny change'}</span>{/if}</span>
            </button></li>
          {:else}
            <li class="muted small nomatch">{glyphGroups.length ? 'No glyph matches.' : 'No glyph changes shown.'}</li>
          {/each}
        </ul>
        <div class="otherrow" class:ticks={mode === 'decide'}>{#if mode === 'decide' && others.length}<label class="tick" data-tip="Select to save and email them with Save decisions + email…"><input type="checkbox" checked={ticked.includes(OTHER)} onchange={(e) => tick(OTHER, e.currentTarget.checked)} aria-label="Select the other changes" /></label>{/if}
        <button class="gli others" aria-current={!selected} onclick={() => { sel = OTHER; staying = null; }} disabled={!others.length}>
          <span class="gname" class:pending={osv === 'unsaved'}><span class="key oth">Other changes{#if mode === 'decide' && notesAt(OTHER)} <span class="hasnote" data-tip="Has a note" aria-label="Has a note"><I.Note size={12} /></span>{/if}</span><span class="muted small">{others.length ? sectionsOf(others).filter((x) => x.items.length).map((x) => `${x.title.replace(/:.*/, '')} ${x.items.length}`).join(' · ') : 'none'}</span>{@render savedLine(osv)}</span>
        </button></div>
      </div>
      <div class="gdetail">
        {#if selected}
          {@const st = groupState(selected.items)}
          <div class="ghead">
            <b class="key big">{selected.glyph}</b>
            {#if typedAs(selected.glyph)}<span class="muted small">typed <span class="mono">{typedAs(selected.glyph)}</span></span>{/if}
            <span class="muted small">{selAt < 0 ? 'not in the list shown' : `${selAt + 1} of ${listed.length}`}</span>
            <span class="spacer"></span>
            {#if seen && mode === 'decide'}
              {@const read = seen.includes(selected.glyph)}
              <button class="sm" onclick={() => (read ? markUnread([selected!.glyph]) : markRead(selected!.glyph))} data-tip={read ? 'Put the blue dot back on it in the list, to come back to it. Its decisions and note stay' : 'Take its blue dot off'}>{read ? 'Mark as unread' : 'Mark as read'}</button>
            {/if}
            <button class="sm" onclick={() => go(-1)} disabled={selAt <= 0}><I.Prev size={14} /> Previous</button>
            <button class="sm" onclick={() => go(1)} disabled={selAt >= listed.length - 1}>Next <I.Next size={14} /></button>
            {#if !readOnly && !preview}
              <div class="seg" role="group" aria-label="All of {selected.glyph}">
                <button class:on={st.cls === 'saved'} onclick={() => pickGroup(selected!.items, true)} data-tip="Approve all of {selected.glyph}">Approve</button>
                <button class:on={st.cls === 'danger'} class:rej={st.cls === 'danger'} onclick={() => pickGroup(selected!.items, false)} data-tip="Reject all of {selected.glyph}">Reject</button>
                {#if mode === 'decide'}
                  {@const all = allAre(selected.items)}
                  <button class:on={all === 'feedback'} class:fbk={all === 'feedback'} onclick={() => pickGroup(selected!.items, 'feedback')} data-tip="Feedback on all of {selected.glyph}: not decided yet, with your note in the email">Feedback</button>
                  <button class:on={all === 'open'} onclick={() => pickGroup(selected!.items, null)} data-tip="All of {selected.glyph} undecided">Undecided</button>
                {/if}
              </div>
            {/if}
          </div>
          {#if notes}{@render noteBox(selected.glyph)}{/if}
          {#each selected.items as it (it.id)}{@render card(it, partTitle(it))}{/each}
          {#if tester}
            <div class="item words">
              <div class="ihead"><b class="part">Words</b><span class="muted small">before, and as the request has them (your decisions don't change them: try those in Build & test)</span></div>
              {#key tester.glyph}
                <WordTester glyph={tester.glyph} words={tester.words} before={tester.before} design={tester.design} typed={tester.typed} typedBefore={tester.typedBefore}
                  drawings={tester.drawings} drawingsBefore={tester.drawingsBefore} size={72} afterTitle="The request"
                  toEmail={mode === 'decide' && examples ? (examples[tester.glyph] ?? null) : null} ontoemail={mode === 'decide' && examples ? (w) => setExample(tester!.glyph, w) : undefined} />
              {/key}
            </div>
          {/if}
        {:else}
          {#if notes && (noteOf(OTHER) || drafted?.notes[OTHER])}{@render noteBox(OTHER)}{/if}
          {@render sectionList(sectionsOf(others).filter((x) => x.items.length))}
        {/if}
      </div>
    </div>
  {:else}
    {@render sectionList(sections)}
  {/if}
  {#if done.length}
    <section class="infont">
      <h3><button class="link fold" aria-expanded={doneOpen} onclick={() => (doneOpen = !doneOpen)}>
        {#if doneOpen}<I.Unfolded size={14} />{:else}<I.Folded size={14} />{/if}
        In the font now <span class="muted">{done.length}</span>
      </button></h3>
      <div class="banner saved">
        <span class="ic"><I.Check /></span>
        <span>{done.length === 1 ? 'This change is' : 'These changes are'} in {fontName(app.line)}. Bring the font's updates into your draft and {done.length === 1 ? 'it leaves' : 'they leave'} this list.</span>
        {#if app.fontMoved}<button class="sm" onclick={() => (pilot.dialog = 'update')}>{app.bringLabel}…</button>{/if}
      </div>
      {#if doneOpen}
        <ul class="donelist">
          {#each done as it (it.id)}
            {@const r = released[it.id]}
            <li>
              <b class="key">{itemName(it)}</b>
              <span class="tag {it.status}">{it.status}</span>
              {#if it.kind === 'design'}<span class="muted sum">{it.summary.join(' · ')}</span>{/if}
              <span class="spacer"></span>
              {#if r}<a class="pill saved" href="/requests#{r.id}"><I.Check size={14} />{r.release ? `Released in v${r.release}` : 'In the glossary'} · {r.title}</a>
              {:else}<span class="pill saved"><I.Check size={14} />Same as the font</span>{/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  {#if mode === 'decide' && items.length}
    <div class="applybar" bind:this={barEl}>
      <span class="counts"><span class="c app"><I.Check size={13} /> {`Approved ${keeping.length}`}</span>{' · '}<span class="c rej"><I.Close size={13} /> {`Rejected ${skipped.length}`}</span>{' · '}<span class="c fbk"><I.Feedback size={13} /> {`Feedback ${feedback.length}`}</span>{' · '}<span class="c open"><I.Undecided size={13} /> {`Undecided ${undecided.length}`}</span></span>
      <span class="muted small grow">{#if grouped && lacking.length}<button class="link small lackbar" onclick={() => { find = ''; setFilters(['lacks']); sel = lacking[0]; staying = null; }} data-tip="{lacking.join(', ')}: {LACKS}. Show {lacking.length === 1 ? 'it' : 'them'}"><I.Warn size={13} /> {lacking.length === 1 ? '1 approved glyph needs' : `${lacking.length} approved glyphs need`} another</button><br />{/if}{grouped && ticked.length ? `Save decisions + email… saves the ${ticked.length} selected: approved and rejected go on the request, feedback and undecided stay undecided. The rest stay in your draft.` : 'Select glyphs in the list to save and email some of them; none selected takes all of them. Nothing goes into the font yet.'}</span>
      <button onclick={() => (beforeTry ? beforeTry(tryIt) : tryIt())} data-tip="Bring the changes you're approving, and the undecided ones, into your Builder as unsaved changes, and see them in Build & test. Undo takes them back out.">Try in Build & test</button>
      {#if ondraft}
        {#if draftState}<span class="small" class:muted={!unsaved} class:dirty={unsaved}>{#if unsaved}<I.Draft size={12} /> {/if}{draftState}</span>{/if}
        <button onclick={ondraft} disabled={draftBusy} data-tip="Your own copy of the review so far: Approve / Reject, your notes, the glyphs you've read and your reply. The requester doesn't see it. Nothing is saved until you press it.">Save draft</button>
      {/if}
      {#if withdrawn}<span class="small warned"><I.Warn size={13} /> Withdrawn by its author</span>{/if}
      <button class="primary" onclick={() => void decideNow()} disabled={writing || withdrawn} aria-busy={writing} data-tip="Write the email to the requester about the selected glyphs (none selected: all of them) from your notes, then send it and save their decisions on the request">{writing ? 'Writing the email…' : 'Save decisions + email…'}</button>
    </div>
  {:else if mode === 'mine' && phone.on && items.length}
    <!-- a phone: Send stays in reach at the bottom while the list scrolls -->
    {@const sent = items.filter((i) => heldBy(i) && !since(i)).length}
    <div class="applybar" bind:this={barEl}>
      <span>{sendable.length} ready to send{#if sent} · {sent} sent{/if}</span>
      <span class="spacer"></span>
      <button class="primary" onclick={openSend} disabled={!canSend}><I.Send size={14} /> Send Change Request…</button>
    </div>
  {:else if !readOnly && !preview && items.length}
    <div class="applybar" bind:this={barEl}>
      <span>Approved {keeping.length} of {items.length}{#if unpicked.length} · <b class="warn">{unpicked.length} conflict{unpicked.length === 1 ? '' : 's'} to pick</b>{/if}</span>
      <span class="muted small">{mode === 'owner' ? 'Applied changes become unsaved changes in your Builder. Nothing is written until you Save.' : 'Applied changes go into your draft as unsaved changes.'}</span>
      <span class="spacer"></span>
      <button class="primary" onclick={apply} disabled={!!unpicked.length || (!keeping.length && !doneLabel)}
        title={unpicked.length ? `Pick ${unpicked.length} conflict${unpicked.length === 1 ? '' : 's'} first` : ''}>{!keeping.length && doneLabel ? doneLabel : `Apply ${keeping.length} change${keeping.length === 1 ? '' : 's'}`}</button>
    </div>
  {/if}
</div>

{#snippet glyphLink(g: string)}
  {#if grouped && g !== selected?.glyph}<button class="link mono" onclick={() => { sel = g; staying = null; }}>{g}</button>{:else}<b class="mono">{g}</b>{/if}
{/snippet}

{#snippet savedLine(sv: Saved)}
  {#if sv}<span class="sv {sv}" data-tip={SAVED[sv].tip}>{#if sv === 'emailed'}<I.Mail size={11} />{:else if sv === 'decided'}<I.Check size={11} />{:else}<I.Draft size={11} />{/if} {SAVED[sv].text}</span>{/if}
{/snippet}

<style>
  .review { display: flex; flex-direction: column; gap: var(--space-5); max-width: 980px; }
  /* By glyph: the glyphs listed on the left, the one picked on the right */
  .review.wide { max-width: 1400px; }
  .bg { position: relative; display: grid; grid-template-columns: var(--list-w) minmax(0, 1fr); border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--bg-panel); align-items: start; }
  .vresize { position: absolute; top: 0; bottom: 0; left: calc(var(--list-w) - 3px); width: 6px; cursor: col-resize; z-index: 2; touch-action: none; }
  .vresize:hover, .vresize:focus-visible { background: var(--sel-bg); outline: none; }
  :global(body.resizing) { user-select: none; }
  .glist { position: sticky; top: 0; display: flex; flex-direction: column; max-height: var(--list-h, calc(100vh - 120px)); border-right: 1px solid var(--border); background: var(--bg-app); border-radius: var(--radius-lg) 0 0 var(--radius-lg); min-height: 0; }
  .gfind { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-4); padding: var(--space-4); border-bottom: 1px solid var(--hairline); }
  .gfind input[type='search'] { flex: 1; min-width: 8rem; }
  .glist.menuopen { z-index: 3; }
  .filterface { white-space: nowrap; }
  .filterface.on { background: var(--sel-bg); border-color: var(--sel-border); }
  .showmenu.filtermenu { min-width: 14rem; gap: 0; padding: var(--space-2) 0; }
  .showmenu.filtermenu label { align-items: center; padding: var(--space-2) var(--space-4); cursor: pointer; }
  .filtermenu label:hover { background: var(--bg-hover); }
  .filtermenu label.first { border-top: 1px solid var(--hairline); }
  .filtermenu .t { flex: 1; white-space: nowrap; }
  .quickend { padding: var(--space-2) var(--space-2) 0; border-top: 1px solid var(--border); }
  .glist ul { list-style: none; margin: 0; padding: 0; overflow-y: auto; flex: 1; min-height: 0; }
  .gli { display: grid; grid-template-columns: 42px minmax(0, 1fr) auto; gap: var(--space-4); align-items: center; width: 100%; height: auto; padding: var(--space-3) var(--space-4); border: 0; border-bottom: 1px solid var(--hairline); border-radius: 0; background: none; text-align: left; font-weight: 400; }
  .gli:hover { background: var(--bg-hover); }
  .gli[aria-current='true'] { background: var(--sel-bg); box-shadow: inset 3px 0 0 var(--sel-border); }
  .gli.others { grid-template-columns: minmax(0, 1fr); border-top: 1px solid var(--border); border-bottom: 0; border-radius: 0 0 0 var(--radius-lg); }
  .gli .th :global(figure) { pointer-events: none; }
  .gname { display: flex; flex-direction: column; min-width: 0; }
  .gname > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sharedrow { margin: 0; }
  .needs { align-items: center; }
  .needs > span:not(.ic) { flex: 1; }
  .applybar .lackbar { color: var(--status-draft); white-space: nowrap; }
  .lackbar :global(svg) { vertical-align: -2px; }
  .sharedrow :global(svg) { vertical-align: -2px; }
  .gsts { display: flex; flex-direction: column; align-items: flex-end; gap: var(--space-1); }
  .gst { display: inline-flex; align-items: center; gap: var(--space-1); font-size: var(--t-caption); white-space: nowrap; color: var(--ink-muted); }
  .gst.saved { color: var(--status-saved); }
  .gst.danger { color: var(--status-danger); }
  .gst.draft { color: var(--status-draft); }
  .gst.info { color: var(--status-info); }
  .gst.fb { color: var(--link); }
  .gst.open { color: var(--ink-muted); }
  .glist li.ticks, .otherrow.ticks { display: flex; align-items: stretch; }
  .glist li.ticks .gli, .otherrow.ticks .gli { flex: 1; min-width: 0; }
  .otherrow { border-top: 1px solid var(--border); }
  .otherrow .gli.others { border-top: 0; }
  .tick { display: flex; align-items: center; padding: 0 0 0 var(--space-4); border-bottom: 1px solid var(--hairline); cursor: pointer; }
  .tickall { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; padding: var(--space-2) var(--space-4); border-bottom: 1px solid var(--border); font-size: var(--t-small); }
  .tickall label { display: inline-flex; align-items: center; gap: var(--space-2); }
  .sv { display: inline-flex; align-items: center; gap: 2px; font-size: var(--t-caption); }
  .sv.emailed { color: var(--status-saved); }
  .gname.pending .key { font-weight: 700; }
  .sv.decided { color: var(--ink-muted); }
  .key.oth { font-family: inherit; }
  .dirty { display: inline-flex; align-items: center; gap: 3px; color: var(--status-draft); }
  .sv.unsaved { color: var(--status-draft); }
  .counts .c { display: inline-flex; align-items: center; gap: 3px; font-weight: 600; white-space: nowrap; }
  .counts .c.app { color: var(--status-saved); }
  .counts .c.rej { color: var(--status-danger); }
  .counts .c.open { color: var(--ink-muted); }
  .counts .c.fbk { color: var(--link); }
  .seg button.on.fbk { background: var(--sel-bg); border-color: var(--sel-border); color: var(--link); }
  .seg button.on.rej { background: var(--status-danger-bg); border-color: var(--status-danger); color: var(--status-danger); }
  .nomatch { padding: var(--space-5); }
  .gdetail { display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-5); min-width: 0; }
  .ghead { display: flex; align-items: center; gap: var(--space-4); flex-wrap: wrap; }
  .key.big { font-size: var(--t-panel); }
  .part { font-family: var(--font-display); font-weight: 500; font-size: var(--t-panel); }
  .gdetail .item { padding: var(--space-4) var(--space-5); }
  .unseen { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--link); margin-right: var(--space-2); vertical-align: middle; }
  .hasnote { margin-left: var(--space-2); color: var(--ink-muted); vertical-align: -1px; }
  .note { display: flex; flex-direction: column; gap: var(--space-2); }
  .warned { color: var(--status-draft); font-weight: 600; }
  .note.own { margin-top: var(--space-4); }
  .nlabel { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; font-weight: 600; }
  .nlabel .muted { font-weight: 400; }
  .note textarea { width: 100%; resize: vertical; font: inherit; }
  .ihead .pill { max-width: 100%; min-width: 0; }
  .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .showpick { position: relative; display: inline-flex; align-items: center; gap: var(--space-2); align-self: center; }
  .showpick .face { display: inline-flex; align-items: center; gap: var(--space-2); font-weight: 400; color: var(--ink); max-width: 18rem; }
  .showmenu { position: absolute; z-index: 30; top: calc(100% + 4px); right: 0; min-width: 18rem; max-width: 28rem; padding: var(--space-3) var(--space-4); display: flex; flex-direction: column; gap: var(--space-2); color: var(--ink); }
  .showmenu .quick { display: flex; gap: var(--space-2); padding-bottom: var(--space-2); border-bottom: 1px solid var(--border); }
  .showmenu label { display: flex; align-items: flex-start; gap: var(--space-2); }
  .head { display: flex; align-items: flex-start; gap: var(--space-4); flex-wrap: wrap; }
  h2 { margin: 0; }
  h3 { margin: var(--space-5) 0 0; }
  .head p { margin: 2px 0 0; }
  .spacer { flex: 1; }
  .seg { display: inline-flex; }
  .seg button { border-radius: 0; margin-left: -1px; }
  .seg button:first-child { border-radius: var(--radius-md) 0 0 var(--radius-md); margin-left: 0; }
  .seg button:last-child { border-radius: 0 var(--radius-md) var(--radius-md) 0; }
  button.on { background: var(--sel-bg); color: var(--ink); border-color: var(--link); position: relative; }
  .item { border: 1px solid var(--border); border-radius: var(--radius-lg); padding: var(--space-5); display: flex; flex-direction: column; gap: var(--space-4); background: var(--bg-panel); }
  .item.skip > :global(:not(.note)) { opacity: .55; }      /* the note on a rejected change is still to write */
  .item.conflict { border-color: var(--status-danger); }
  .ihead { display: flex; align-items: center; gap: var(--space-4); flex-wrap: wrap; }
  .key { font-family: var(--font-mono); font-size: var(--t-label); }
  .sum { font-size: var(--t-small); }
  .tag.added { color: var(--status-saved); border-color: currentColor; }
  .tag.deleted { color: var(--status-danger); border-color: currentColor; }
  .views { display: flex; gap: var(--space-5); flex-wrap: wrap; }
  .steps { display: flex; flex-direction: column; gap: var(--space-4); flex: 1 1 100%; min-width: 0; }
  .step { display: flex; flex-direction: column; gap: var(--space-2); }
  /* wrap-reverse: on a narrow screen the badge goes above the glyphs; with it, flex-end is the top */
  .step.badged.glyphstep { flex-direction: row; flex-wrap: wrap-reverse; justify-content: space-between; align-items: flex-end; gap: var(--space-4); }
  .steptitle { font-weight: 600; display: flex; align-items: center; gap: var(--space-4); min-width: 0; }
  .steptitle .pill { max-width: 100%; }
  .step + .step { border-top: 1px solid var(--hairline); padding-top: var(--space-4); }
  .step.badged:not(.glyphstep) { flex-direction: column; align-items: stretch; }
  .step.badged:not(.glyphstep) > .steptitle { justify-content: flex-end; flex-wrap: wrap; }
  .stepbody { display: flex; flex-direction: column; gap: var(--space-4); min-width: 0; }
  .step.badged:not(.glyphstep) .stepbody { flex: 1 1 100%; }
  .mono { font-family: var(--font-mono); }
  .none { margin: 0; }
  .cells { border-collapse: collapse; font-size: var(--t-small); }
  .cells th, .cells td { border-bottom: 1px solid var(--hairline); padding: var(--space-2) var(--space-4); text-align: left; }
  .cells thead th { font-weight: 600; border-bottom-color: var(--border-strong); }
  .cells td { font-family: var(--font-mono); }
  .cells .new { color: var(--link); }
  .cells tr.cf td { background: var(--status-danger-bg); }
  .more { display: flex; gap: var(--space-5); flex-wrap: wrap; }
  .link { border: 0; background: none; color: var(--link); padding: 0; height: auto; }
  .diff { margin: 0; max-height: 320px; overflow: auto; font-family: var(--font-mono); font-size: var(--t-caption); background: var(--bg-sunken); border-radius: var(--radius-sm); padding: var(--space-4); }
  .opadd { color: var(--status-saved); }
  .opdel { color: var(--status-danger); }
  .opgap { color: var(--ink-muted); }
  .btnlink { align-self: center; }
  a.pill { text-decoration: none; }
  .rules { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-2); font-size: var(--t-small); }
  .rules li { display: flex; align-items: center; gap: var(--space-4); padding: var(--space-2) 0; border-bottom: 1px solid var(--hairline); }
  .banner .spacer { flex: 1; }
  .pickrow { display: flex; gap: var(--space-4); align-items: center; }
  .applybar { position: sticky; bottom: 0; display: flex; gap: var(--space-5); align-items: center; flex-wrap: wrap; padding: var(--space-5); border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--bg-panel); box-shadow: var(--shadow-float); }
  .warn { color: var(--status-draft); }
  .applybar .grow { flex: 1 1 12rem; min-width: 0; }
  .small { font-size: var(--t-small); }
  .empty { color: var(--ink-muted); }
  .infont { display: flex; flex-direction: column; gap: var(--space-4); }
  .fold { display: inline-flex; align-items: center; gap: var(--space-2); color: var(--ink); font: inherit; }
  .donelist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--bg-panel); }
  .donelist li { display: flex; align-items: center; gap: var(--space-4); flex-wrap: wrap; padding: var(--space-4) var(--space-5); border-bottom: 1px solid var(--hairline); }
  .donelist li:last-child { border-bottom: 0; }
  .desc { font-size: var(--t-small); color: var(--ink-muted); border-left: 2px solid var(--border); padding-left: var(--space-3); margin: var(--space-2) 0; }
  .rowsay { margin: 0; }
  .footdiff { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-4); }
  .desc :global(ol) { padding-left: var(--space-6); margin: 0; }
  .desc :global(text) { font-family: var(--font-mono); background: var(--bg-sunken); padding: 0 3px; border-radius: 3px; }
</style>
