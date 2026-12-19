<script lang="ts">
  // Review › Feedback (admin): the font page's feedback, as an Inbox or a Table (View). Inbox: messages on the left,
  // newest first; the one you open on the right with its pictures (from the private bucket), its sender and details,
  // and what you fill in: its glossary row (feedback.glossary_id: the row's id, r7kq2m), an example drawn in the font
  // chosen (Examples in), comments for the update email, its status, ticket link and your note. Opening a new message
  // marks it Read. Table (FeedbackTable.svelte): the same messages a row each, the columns you choose, filled in in place.
  // From + Email them an update writes one person an HTML email on their messages (FeedbackMail.svelte).
  // Find looks for a message by its id (#a1b2c3d4, for "dup of …" notes) or its words.
  import * as I from '$lib/icons';
  import { pushState } from '$app/navigation';
  import { page } from '$app/state';
  import { tick } from 'svelte';
  import { hosted } from '$lib/hosted.svelte';
  import { day, hhmm, pilot } from '$lib/pilot.svelte';
  import { aboutOf, allFeedback, hasTableColumns, KIND_LABEL, OPEN, otherDetails, pictureBlobs, senderOf, senders, shortId, STATUSES, STATUS_LABEL, STATUS_PILL, updateFeedback, type Feedback, type FeedbackKind, type FeedbackPatch, type FeedbackStatus } from '$lib/feedback';
  import { fontChoices, loadFont, nextFontOf, STABLE, type FontChoice } from '$lib/feedbackFonts';
  import { rowChoices, rowNamed, rowOfLink, rowUrl } from '$lib/feedbackRows';
  import { draftRow, isDraftId } from '$lib/glossaryDrafts';
  import { app } from '$lib/state.svelte';
  import FeedbackAlso from './FeedbackAlso.svelte';
  import FeedbackMail from './FeedbackMail.svelte';
  import FeedbackTable from './FeedbackTable.svelte';
  import SearchPick from './SearchPick.svelte';

  /** `focus`: a message to open, by its id or short id (the admins' email links to it: ?tab=feedback&id=<short id>). */
  let { focus = null, oncount }: { focus?: string | null; oncount?: (n: number) => void } = $props();

  let list = $state<Feedback[] | null>(null);
  let err = $state<string | null>(null);
  /** Show: the statuses ticked (any number), or all of them. Open (New, Read, Need info) to start with. */
  let show = $state<FeedbackStatus[] | 'all'>([...OPEN]);
  let kind = $state<'all' | FeedbackKind>('all');
  let openId = $state<string | null>(null);
  /** Inbox or Table, as you last left it. */
  const VIEW_KEY = 'jzp.feedback.view';
  let view = $state<'inbox' | 'table'>((() => { try { return localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'inbox'; } catch { return 'inbox'; } })());
  $effect(() => { try { localStorage.setItem(VIEW_KEY, view); } catch { /* this visit only */ } });
  const byStatus = (f: Feedback, v: typeof show) => v === 'all' || v.includes(f.status);
  const same = (a: FeedbackStatus[], b: FeedbackStatus[]) => a.length === b.length && a.every((x) => b.includes(x));
  /** The Show button's words: All, Open, the one status, two of them, or how many. */
  let showLabel = $derived(show === 'all' ? 'All' : same(show, OPEN) ? 'Open' : !show.length ? 'None'
    : show.length <= 2 ? show.map((x) => STATUS_LABEL[x]).join(', ') : `${show.length} statuses`);
  /** Tick or untick a status (from All: every status but that one). */
  function tickStatus(st: FeedbackStatus, on: boolean) {
    const now = show === 'all' ? [...showable] : show;
    const next = on ? [...new Set([...now, st])] : now.filter((x) => x !== st);
    show = showable.every((x) => next.includes(x)) ? 'all' : next;
  }
  let showing = $state(false);
  let showMenu = $state<HTMLDivElement | null>(null);
  $effect(() => {
    if (!showing) return;
    const away = (e: PointerEvent) => { if (showMenu && !showMenu.contains(e.target as Node)) showing = false; };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') showing = false; };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  });
  const byKind = (f: Feedback, v: typeof kind) => v === 'all' || f.kind === v;
  /** Glossary ID: linked to a row of the glossary, or not. */
  let linkedTo = $state<'all' | 'linked' | 'unlinked'>('all');
  const byLinked = (f: Feedback, v: typeof linkedTo) => v === 'all' || (v === 'linked') === !!f.glossary_id;
  /** Find: an id (with or without its #) or words from the message, its sender or what it's about. */
  let q = $state('');
  const byText = (f: Feedback) => {
    const t = q.trim().replace(/^#/, '').toLowerCase();
    return !t || f.id.startsWith(t) || [f.message, f.name, f.email, aboutOf(f), f.note, f.comments, f.example, f.glossary_id].some((x) => (x ?? '').toLowerCase().includes(t));
  };
  /** From: one sender's messages (their email, else their name: senderOf), to see what they sent and write them an update. */
  let from = $state('all');
  const byFrom = (f: Feedback, v: string) => v === 'all' || senderOf(f) === v;
  let shown = $derived((list ?? []).filter((f) => byStatus(f, show) && byKind(f, kind) && byLinked(f, linkedTo) && byFrom(f, from) && byText(f)));
  /** How many each choice would show, given the other menus' choices (the Show counts are for the chosen kind). */
  const nStatus = (v: typeof show) => (list ?? []).filter((f) => byStatus(f, v) && byKind(f, kind) && byLinked(f, linkedTo) && byFrom(f, from)).length;
  const nKind = (v: typeof kind) => (list ?? []).filter((f) => byStatus(f, show) && byKind(f, v) && byLinked(f, linkedTo) && byFrom(f, from)).length;
  const nLinked = (v: typeof linkedTo) => (list ?? []).filter((f) => byStatus(f, show) && byKind(f, kind) && byLinked(f, v) && byFrom(f, from)).length;
  /** The From menu: everyone, counted with the other menus' choices; the chosen one stays listed even when they show none. */
  let fromChoices = $derived.by(() => {
    const all = senders(list ?? []), n = new Map(senders((list ?? []).filter((f) => byStatus(f, show) && byKind(f, kind) && byLinked(f, linkedTo))).map((x) => [x.key, x.n]));
    return all.map((x) => ({ ...x, n: n.get(x.key) ?? 0 })).filter((x) => x.n || x.key === from);
  });
  /** Write the chosen sender an update on the messages listed (all of theirs, unless the other menus narrow it). */
  let mailing = $state(false);
  let canMail = $derived(from !== 'all' && shown.some((f) => (f.email ?? '').trim()));
  // the Table's ticked rows (kept while the menus change; only the ones shown go in an email)
  let picked = $state<string[]>([]);
  let pickedShown = $derived(view === 'table' ? shown.filter((f) => picked.includes(f.id)) : []);
  let mailList = $derived(pickedShown.length ? pickedShown : shown);
  /** The statuses to offer: the menu's, and an old one (ticket) while any message still has it. */
  let showable = $derived([...STATUSES, ...[...new Set((list ?? []).map((f) => f.status))].filter((s) => !STATUSES.includes(s))]);
  let current = $derived(list?.find((f) => f.id === openId) ?? null);
  /** supabase/012 not run yet: no glossary ID, example or comments to fill in. */
  let ready = $derived(hasTableColumns(list ?? []));

  const ICON = { new: I.Info, read: I.Check, need_info: I.Help, wip: I.Draft, ticket: I.Link, next: I.NextRelease, done: I.Check, wont_do: I.Close };

  $effect(() => { if (list === null && hosted.client) void load(); });
  $effect(() => { if (list) oncount?.(list.filter((f) => f.status === 'new').length); });
  async function load() {
    err = null;
    try { list = await allFeedback(hosted.client!); } catch (e) { err = (e as Error).message; list = []; }
    try { fonts = await fontChoices(hosted.client, hosted.config?.supabase_url); } catch { fonts = [STABLE]; }
  }

  // ---- the font the examples are drawn in
  let fonts = $state<FontChoice[]>([STABLE]);
  const FONT_KEY = 'jzp.feedback.font';
  let fontKey = $state((() => { try { return localStorage.getItem(FONT_KEY) ?? 'stable'; } catch { return 'stable'; } })());
  let font = $derived(fonts.find((f) => f.key === fontKey) ?? fonts[0]);
  let family = $state<string | null>(null);
  let fontErr = $state<string | null>(null);
  $effect(() => {
    const f = font;
    try { localStorage.setItem(FONT_KEY, f.key); } catch { /* this visit only */ }
    family = null;
    fontErr = null;
    loadFont(f).then((fam) => { if (font === f) family = fam; }, (e) => { if (font === f) fontErr = (e as Error).message; });
  });
  // a message In next release has its example drawn in the next release's font (nextFontOf: the newest candidate when
  // Stable is chosen above)
  let nextFont = $derived(nextFontOf(font, fonts));
  let nextFamily = $state<string | null>(null);
  $effect(() => {
    const nf = nextFont;
    nextFamily = null;
    if (!((list ?? []).some((f) => f.status === 'next') || status === 'next')) return;
    loadFont(nf).then((fam) => { if (nextFont === nf) nextFamily = fam; }, (e) => { if (nextFont === nf) fontErr = (e as Error).message; });
  });

  // ---- the glossary's rows, to link a message to
  const sectionTitle = (sid: string) => app.glossarySections.find((x) => x.id === sid)?.title || sid;
  let rows = $derived(rowChoices(app.glossary, app.typing, sectionTitle));

  let givingIds = $state(false);
  async function giveIds() {
    givingIds = true;
    try { if (await app.giveRowIds()) pilot.say('Every glossary row has its id now.'); } finally { givingIds = false; }
  }

  async function copyId(id: string) {
    try { await navigator.clipboard.writeText(shortId(id)); pilot.say(`Copied #${shortId(id)}.`); } catch { /* the id is on screen to copy by hand */ }
  }
  /** Save a change to a message (the table's cells, the inbox's form) and show it. */
  async function saveRow(id: string, patch: FeedbackPatch) {
    try {
      const row = await updateFeedback(hosted.client!, id, patch);
      list = list!.map((f) => (f.id === row.id ? { ...f, ...row, kind: row.kind ?? f.kind, pictures: row.pictures ?? f.pictures } : f));
    } catch (e) {
      err = (e as Error).message;
      throw e;
    }
  }
  // A message opened from the Table (its ID, or a link to another message under a Glossary ID): Back to the table, or
  // the browser's Back, returns to the table at that row. A history entry of its own, with the same address.
  let fromTable = $state<string | null>(null);
  const inHistory = () => !!(page.state as { feedbackInbox?: boolean }).feedbackInbox;
  /** Open message `id` from the table's row `row` (the same message, or one linked under its Glossary ID). */
  function openFromTable(id: string, row: string) {
    const f = list?.find((x) => x.id === id);
    if (!f) return;
    view = 'inbox';
    void open(f);
    if (!inHistory()) pushState('', { feedbackInbox: true });
    fromTable = row;
  }
  async function backToTable() {
    const row = fromTable;
    fromTable = null;
    view = 'table';
    if (inHistory()) history.back();
    await tick();
    if (row) document.getElementById(`fbt-${row}`)?.scrollIntoView({ block: 'center' });
  }
  /** Inbox or Table, from the switch: Table after a message opened from it goes back to its row. */
  const chooseView = (v: 'inbox' | 'table') => (v === 'table' && fromTable ? void backToTable() : (view = v));
  // the browser's Back from a message opened from the table
  $effect(() => { if (fromTable && view === 'inbox' && !inHistory()) void backToTable(); });
  // A message sent from a glossary row of the font page names that row in its link (#rmpgt2): it's linked to the row
  // as Feedback opens (saved, once each), so Glossary ID starts filled in.
  const linking = new Set<string>();
  $effect(() => {
    if (!list || !ready) return;
    const todo = list.map((f) => ({ f, id: rowOfLink(f) })).filter((x) => x.id && !linking.has(x.f.id));
    if (!todo.length) return;
    todo.forEach((x) => linking.add(x.f.id));
    void (async () => {
      let n = 0;
      for (const { f, id } of todo) { try { await saveRow(f.id, { glossary_id: id }); n++; } catch { /* err says why */ } }
      if (n) pilot.say(`Linked ${n} ${n === 1 ? 'message' : 'messages'} sent from a glossary row to ${n === 1 ? 'its row' : 'their rows'}.`);
    })();
  });
  let focused = '';
  $effect(() => {
    // the full id (the email's link), or the short one from a note (6 characters or more)
    const f = focus && list?.find((x) => x.id === focus || (focus.length >= 6 && x.id.startsWith(focus.replace(/^#/, ''))));
    if (!f || focused === f.id) return;
    focused = f.id;
    if (!shown.includes(f)) { show = 'all'; kind = 'all'; linkedTo = 'all'; from = 'all'; q = ''; }
    view = 'inbox';
    void open(f);
  });

  // the open message's form
  let status = $state<FeedbackStatus>('new');
  let ticket = $state('');
  let note = $state('');
  let glossaryId = $state('');
  let example = $state('');
  let comments = $state('');
  let pics = $state<Record<string, string>>({});
  let picErr = $state<string | null>(null);
  let saving = $state(false);
  let dirty = $derived(!!current && (status !== current.status || ticket.trim() !== (current.ticket ?? '') || note.trim() !== (current.note ?? '')
    || glossaryId !== (current.glossary_id ?? '') || example.trim() !== (current.example ?? '') || comments.trim() !== (current.comments ?? '')));
  let linkedRow = $derived(rowNamed(app.glossary, app.typing, glossaryId));

  async function open(f: Feedback) {
    openId = f.id;
    status = f.status === 'new' ? 'read' : f.status;
    ticket = f.ticket ?? '';
    note = f.note ?? '';
    // a comment on a draft row of the page names the draft (g-…): its glossary row, to keep with Save
    glossaryId = f.glossary_id ?? (isDraftId(f.upcoming_id) ? draftRow(f.upcoming_id!, app.glossary)?.row.id ?? '' : '');
    example = f.example ?? '';
    comments = f.comments ?? '';
    for (const u of Object.values(pics)) URL.revokeObjectURL(u);
    pics = {};
    picErr = null;
    if (f.pictures.length) pictureBlobs(hosted.client!, f.pictures).then((u) => { if (openId === f.id) pics = u; else for (const x of Object.values(u)) URL.revokeObjectURL(x); }, (e) => (picErr = (e as Error).message));
    if (f.status === 'new') await save({ status: 'read' }, true);
  }
  const form = (): FeedbackPatch => ({ status, ticket: ticket.trim() || null, note: note.trim() || null,
    ...(ready ? { glossary_id: glossaryId || null, example: example.trim() || null, comments: comments.trim() || null } : {}) });
  async function save(patch: FeedbackPatch = form(), quiet = false) {
    if (!current) return;
    saving = true;
    try {
      await saveRow(current.id, patch);
      if (!quiet) pilot.say('Saved.');
    } catch {
      /* err says why */
    } finally {
      saving = false;
    }
  }
</script>

<div class="bar">
  <span class="views" role="group" aria-label="View">
    <button class="chip sm" aria-pressed={view === 'inbox'} onclick={() => chooseView('inbox')}>Inbox</button>
    <button class="chip sm" aria-pressed={view === 'table'} onclick={() => chooseView('table')}>Table</button>
  </span>
  <div class="showpick muted small" bind:this={showMenu}>Show
    <button id="fb-show" class="sm face" onclick={() => (showing = !showing)} aria-haspopup="true" aria-expanded={showing}>
      {showLabel} ({nStatus(show)}) <I.Dropdown size={14} /></button>
    {#if showing}
      <div class="float showmenu" role="group" aria-label="Statuses to show">
        <div class="quick">
          <button class="chip sm" aria-pressed={show !== 'all' && same(show, OPEN)} onclick={() => (show = [...OPEN])}>Open: New, Read, Need info ({nStatus([...OPEN])})</button>
          <button class="chip sm" aria-pressed={show === 'all'} onclick={() => (show = 'all')}>All ({nStatus('all')})</button>
        </div>
        {#each showable as st (st)}
          <label><input type="checkbox" checked={show === 'all' || show.includes(st)} onchange={(e) => tickStatus(st, e.currentTarget.checked)} />
            {STATUS_LABEL[st]} <span class="muted">({nStatus([st])})</span></label>
        {/each}
      </div>
    {/if}
  </div>
  <label class="muted small">Kind
    <select id="fb-kind" bind:value={kind}>
      <option value="all">All kinds ({nKind('all')})</option>
      {#each Object.entries(KIND_LABEL) as [k, label]}<option value={k}>{label} ({nKind(k as FeedbackKind)})</option>{/each}
    </select>
  </label>
  <label class="muted small">Glossary ID
    <select id="fb-linked" bind:value={linkedTo}>
      <option value="all">Any ({nLinked('all')})</option>
      <option value="linked">Linked to a row ({nLinked('linked')})</option>
      <option value="unlinked">Not linked ({nLinked('unlinked')})</option>
    </select>
  </label>
  <label class="muted small">From
    <select id="fb-from" bind:value={from}>
      <option value="all">Anyone ({nLinked(linkedTo)})</option>
      {#each fromChoices as x (x.key)}<option value={x.key}>{x.label} ({x.n})</option>{/each}
    </select>
  </label>
  {#if pickedShown.length}<button class="sm" id="fb-mail" onclick={() => (mailing = true)} data-tip="An email on the rows ticked in the table: where each stands, its example drawn, its glossary row and your comments"><I.Mail size={14} /> Email the {pickedShown.length} selected…</button>
  {:else if canMail}<button class="sm" id="fb-mail" onclick={() => (mailing = true)} data-tip="An email to them on these {shown.length}: where each stands, its example drawn, its glossary row and your comments"><I.Mail size={14} /> Email them an update…</button>{/if}
  <label class="muted small">Find <input id="fb-find" type="search" placeholder="#a1b2c3d4, or words" bind:value={q} /></label>
  <label class="muted small">Examples in
    <select id="fb-font" bind:value={fontKey}>
      {#each fonts as f (f.key)}<option value={f.key}>{f.label}</option>{/each}
    </select>
  </label>
  <span class="spacer"></span>
  <button class="quiet sm" onclick={() => { list = null; }} data-tip="Load the messages again" aria-label="Reload"><I.Refresh /></button>
</div>
{#if fontErr}<div class="banner danger"><span class="ic"><I.Problem /></span><span>{fontErr}</span></div>{/if}
{#if list && !ready}<div class="banner info"><span class="ic"><I.Info /></span><span>Glossary ID, Example and Comments need three new columns in Supabase: run <code>supabase/012_feedback_table.sql</code> in its SQL editor, then reload.</span></div>{/if}
{#if mailing}<FeedbackMail list={mailList} picked={pickedShown.length > 0} {font} {nextFont} {family} onsave={saveRow} onclose={() => (mailing = false)} />{/if}

{#if app.rowsWithoutId}
  <div class="banner info"><span class="ic"><I.Info /></span><span>{app.rowsWithoutId} glossary {app.rowsWithoutId === 1 ? 'row has' : 'rows have'} no id yet, so Glossary ID can't list {app.rowsWithoutId === 1 ? 'it' : 'them'}: a row gets its id when the glossary is saved.{app.dirty ? ' Save or undo your other changes first.' : ''}</span>
    <button class="sm" onclick={giveIds} disabled={givingIds || app.dirty || app.saving}>{givingIds ? 'Saving…' : 'Give every row an id'}</button></div>
{/if}
{#if err}<div class="banner danger"><span class="ic"><I.Problem /></span><span>{err}</span></div>{/if}

{#if list === null}
  <p class="muted">Loading feedback…</p>
{:else if !shown.length}
  <p class="muted">{q.trim() ? `Nothing matches "${q.trim()}" here.${show !== 'all' || kind !== 'all' || from !== 'all' ? ' Try Show: All, All kinds and From: Anyone.' : ''}` : from !== 'all' ? 'Nothing from them with these choices: try Show: All.' : show !== 'all' && same(show, OPEN) ? 'Nothing open: no message is New, Read or Need info.' : show !== 'all' && !show.length ? 'No status ticked in Show.' : 'None.'}</p>
{:else if view === 'table'}
  <FeedbackTable list={shown} all={list} bind:picked {rows} {family} {nextFamily} page={font.page} onsave={saveRow} onopen={openFromTable} />
{:else}
  <div class="inbox">
    <ul class="msgs" aria-label="Messages">
      {#each shown as f (f.id)}
        {@const Ic = ICON[f.status]}
        <li>
          <button class="msg" class:on={f.id === openId} class:unread={f.status === 'new'} onclick={() => open(f)}>
            <span class="top">
              <span class="tag">{KIND_LABEL[f.kind]}</span>
              {#if aboutOf(f)}<span class="about">{aboutOf(f)}</span>{/if}
              <span class="spacer"></span>
              <span class="when muted small">{day(f.created_at)}</span>
            </span>
            <span class="text">{f.message}</span>
            <span class="foot">
              <span class="pill {STATUS_PILL[f.status]} sm"><Ic size={12} />{STATUS_LABEL[f.status]}</span>
              <span class="muted small">{f.name || 'no name'}</span>
              {#if f.pictures.length}<span class="muted small"><I.Preview size={12} /> {f.pictures.length}</span>{/if}
              {#if f.note}<span class="muted small"><I.Description size={12} /> note</span>{/if}
              {#if f.ticket}<span class="muted small"><I.Link size={12} /> ticket</span>{/if}
            </span>
          </button>
        </li>
      {/each}
    </ul>

    <section class="detail" aria-label="Message">
      {#if !current}
        <p class="muted">Open a message to read it, see its pictures and set its status.</p>
      {:else}
        {#if fromTable}
          <button class="quiet sm back" onclick={backToTable}><I.Back size={14} /> Back to the table</button>
        {/if}
        <div class="head">
          <span class="tag">{KIND_LABEL[current.kind]}</span>
          <span class="muted small">{day(current.created_at)} {hhmm(current.created_at)}</span>
          <span class="spacer"></span>
          <code class="fid" title={current.id}>#{shortId(current.id)}</code>
          <button class="quiet sm" onclick={() => copyId(current!.id)} data-tip="Copy its id, for a note like “dup of feedback #{shortId(current.id)}”" aria-label="Copy its id">Copy</button>
        </div>
        {#if aboutOf(current)}<h3 class="cjk-about">{aboutOf(current)}</h3>{/if}
        <p class="body">{current.message}</p>

        <dl class="facts">
          <dt>From</dt>
          <dd>{current.name || 'No name given'}{#if current.email}{' · '}<a href={`mailto:${current.email}`}>{current.email}</a>{/if}</dd>
          {#if current.link}<dt>On the page</dt><dd><a href={current.link} target="_blank" rel="noopener">{current.link.replace(/^https?:\/\//, '')} <I.Opens size={12} /></a></dd>{/if}
          {#each otherDetails(current) as [k, v]}<dt>{k}</dt><dd>{v}</dd>{/each}
        </dl>

        {#if current.pictures.length}
          <div class="pics">
            {#each current.pictures as p (p)}
              {#if pics[p]}
                <a href={pics[p]} target="_blank" rel="noopener" data-tip="Open full size"><img src={pics[p]} alt={`Picture ${p.split('/').pop()}`} /></a>
              {:else}
                <span class="pic-wait muted small">{picErr ? 'Picture not loaded' : 'Loading…'}</span>
              {/if}
            {/each}
          </div>
          {#if picErr}<p class="muted small">Couldn't load the pictures: {picErr}</p>{/if}
        {/if}

        <section class="ghost" aria-label="Glossary">
          <div class="ghead">
            <h4>Glossary</h4>
            <span class="muted small">The row it's about or became; its example and your comments go in the update email.</span>
          </div>
          {#if ready}
            <div class="linkrow">
              <SearchPick id="fb-link" bind:value={glossaryId} choices={rows} label="Glossary row" placeholder="Choose its row…" search="Search by 中文, pinyin, spelling, id or section" />
              {#if glossaryId}
                <span class="muted small"><code>{glossaryId}</code>{linkedRow ? ` · in ${sectionTitle(linkedRow.section)}` : ' · not in the glossary (removed?)'}</span>
                {#if linkedRow}<a class="btnlink sm" href={rowUrl(font.page, glossaryId)} target="_blank" rel="noopener"><I.Opens size={14} /> On the font page</a>{/if}
                <button class="quiet sm" onclick={() => (glossaryId = '')}>Clear</button>
              {/if}
            </div>
            {#if glossaryId}
              <FeedbackAlso all={list ?? []} f={current} {glossaryId} onsave={saveRow} onopen={(id) => { const x = list?.find((m) => m.id === id); if (x) void open(x); }}
                onthis={async (p) => { status = p.status ?? status; note = p.note ?? note; await save(); }} />
            {/if}
            <p class="muted small">A row gets its id when the glossary is saved: one added since isn't listed yet. Working on a new character? Add its row in Glyphs › Glossary (a <code>*</code> for its glyph until it's drawn), save, then choose it here.</p>
            <label class="small">Example <span class="muted">(what to type, in ASCII, 中文 or both: k3 勾三)</span>
              <input id="fb-example" class="mono" bind:value={example} placeholder="k3 勾三" />
            </label>
            {#if example.trim()}
              {@const exFont = status === 'next' ? nextFont : font}
              {@const exFam = status === 'next' ? nextFamily : family}
              <span class="ex-out" style:font-family={exFam ? `"${exFam}"` : undefined} aria-label="The example in {exFont.label}">{exFam ? example.trim() : `Loading ${exFont.label}…`}</span>
            {/if}
            <label class="small">Comments <span class="muted">(for the update email)</span>
              <textarea id="fb-comments" rows="3" bind:value={comments}></textarea>
            </label>
          {/if}
          {#if current.upcoming_id && isDraftId(current.upcoming_id)}
            <p class="muted small">A comment on the draft of a glossary row on the page (<code>{current.upcoming_id}</code>){!current.glossary_id && glossaryId ? ': its row is chosen above, and Save keeps it' : ''}.</p>
          {:else if current.upcoming_id}
            <p class="muted small">An old link to a coming character: <code>{current.upcoming_id}</code>. Coming characters are retired: link it to its glossary row above.
              <button class="link" onclick={() => save({ upcoming_id: null })}>Remove the old link</button></p>
          {/if}
        </section>

        <div class="form">
          <label>Status
            <select id="fb-status" bind:value={status}>
              {#each STATUSES as s}<option value={s}>{STATUS_LABEL[s]}</option>{/each}
              {#if !STATUSES.includes(current.status)}<option value={current.status}>{STATUS_LABEL[current.status]}</option>{/if}
            </select>
          </label>
          <label>Ticket <span class="muted small">(a link, if it became one)</span>
            <span class="ticket"><input id="fb-ticket" type="url" placeholder="https://github.com/…/issues/…" bind:value={ticket} />
              {#if current.ticket}<a href={current.ticket} target="_blank" rel="noopener" data-tip="Open the ticket" aria-label="Open the ticket"><I.Opens /></a>{/if}</span>
          </label>
          <label>Your note <span class="muted small">(only admins see it)</span>
            <textarea id="fb-note" rows="3" bind:value={note}></textarea>
          </label>
          <div class="row">
            <span class="spacer"></span>
            {#if dirty}<span class="pill draft sm"><I.Unsaved size={12} />Not saved</span>{/if}
            <button class="primary" onclick={() => save()} disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      {/if}
    </section>
  </div>
{/if}

<style>
  .views { display: inline-flex; gap: var(--space-1); }
  .showpick { position: relative; display: inline-flex; align-items: center; gap: var(--space-2); }
  .showpick .face { display: inline-flex; align-items: center; gap: var(--space-2); font-weight: 400; color: var(--ink); }
  .showmenu { position: absolute; z-index: 30; top: calc(100% + 4px); left: 0; min-width: 16rem; padding: var(--space-3) var(--space-4); display: flex; flex-direction: column; gap: var(--space-2); color: var(--ink); }
  .showmenu .quick { display: flex; flex-wrap: wrap; gap: var(--space-2); padding-bottom: var(--space-2); border-bottom: 1px solid var(--border); }
  .showmenu label { display: flex; align-items: center; gap: var(--space-2); }
  .ex-out { font-size: 2.5rem; line-height: 1.2; }
  .ghost label { display: flex; flex-direction: column; gap: var(--space-2); }
  .bar { display: flex; gap: var(--space-5); align-items: center; flex-wrap: wrap; }
  .spacer { flex: 1; }
  .inbox { display: grid; grid-template-columns: minmax(280px, 400px) 1fr; gap: var(--space-6); align-items: start; }
  .msgs { list-style: none; margin: 0; padding: 0; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--bg-panel); max-height: 70vh; overflow: auto; }
  .msgs li + li { border-top: 1px solid var(--border); }
  .msg { display: flex; flex-direction: column; align-items: stretch; justify-content: flex-start; gap: var(--space-2); width: 100%; height: auto; padding: var(--space-4) var(--space-5); border: 0; border-radius: 0; background: transparent; text-align: left; font-weight: 400; }
  .msg:hover { background: var(--bg-hover); }
  .msg.on { background: var(--sel-bg); box-shadow: inset 3px 0 0 var(--sel-border); }
  .msg.unread .text { font-weight: 600; color: var(--ink); }
  .top, .foot { display: flex; gap: var(--space-3); align-items: center; min-width: 0; }
  .top .tag, .foot .pill, .when { flex-shrink: 0; }
  .about { font-family: var(--font-serif); color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .text { color: var(--ink-muted); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .pill.sm { height: 20px; padding: 0 var(--space-3); font-size: var(--t-caption); }
  .detail { border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--bg-panel); padding: var(--space-6); display: flex; flex-direction: column; gap: var(--space-4); min-height: 240px; }
  .back { align-self: flex-start; }
  .head { display: flex; gap: var(--space-3); align-items: center; }
  .cjk-about { margin: 0; font-family: var(--font-serif); font-size: var(--t-heading); font-weight: 600; }
  .body { margin: 0; white-space: pre-wrap; font-size: var(--t-body); }
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: var(--space-2) var(--space-5); margin: 0; font-size: var(--t-small); }
  .facts dt { color: var(--ink-muted); }
  .facts dd { margin: 0; overflow-wrap: anywhere; }
  .pics { display: flex; flex-wrap: wrap; gap: var(--space-4); }
  .pics img { display: block; max-width: 220px; max-height: 220px; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-field); object-fit: contain; }
  .pic-wait { display: grid; place-items: center; width: 160px; height: 120px; border: 1px dashed var(--border); border-radius: var(--radius-md); }
  .form { display: flex; flex-direction: column; gap: var(--space-4); border-top: 1px solid var(--border); padding-top: var(--space-5); }
  .form label { display: flex; flex-direction: column; gap: var(--space-2); font-size: var(--t-small); }
  .form select { max-width: 220px; }
  .fid { font-family: var(--font-mono); font-size: var(--t-small); color: var(--ink-muted); }
  .ghost { display: flex; flex-direction: column; gap: var(--space-3); border-top: 1px solid var(--border); padding-top: var(--space-5); }
  .ghead { display: flex; gap: var(--space-3); align-items: center; flex-wrap: wrap; }
  .ghead h4 { margin: 0; font-size: var(--t-panel); }
  .linkrow { display: flex; gap: var(--space-3); align-items: center; flex-wrap: wrap; }
  .ghost p { margin: 0; }
  .ticket { display: flex; gap: var(--space-3); align-items: center; }
  .ticket input { flex: 1; }
  .row { display: flex; gap: var(--space-4); align-items: center; }
  .link { border: 0; background: none; color: var(--link); padding: 0; height: auto; font-weight: 400; }
  @media (max-width: 759.98px) { .inbox { grid-template-columns: 1fr; } }
  /* On the font page: a link that looks like a small button */
  .btnlink { display: inline-flex; gap: var(--space-2); align-items: center; height: var(--control-sm); padding: 0 var(--space-4); border: 1px solid var(--border-strong); border-radius: var(--radius-md);
    background: var(--bg-field); color: inherit; font-weight: 600; font-size: var(--t-small); text-decoration: none; white-space: nowrap; }
  .btnlink:hover { background: var(--bg-hover); }
</style>
