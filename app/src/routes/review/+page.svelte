<script lang="ts">
  // Review (docs/PILOT-UX.md "Review"). Signed in as an admin (local, or online): testers' Change
  // Requests (Approve / Reject each change and reply; saved on the request, applied later in a release
  // candidate, see /release, which is local only), their current drafts, or a .zip, applied into your
  // unsaved changes (online: into your own draft).
  // Hosted, not an admin: a tester's Your changes (?mine) or an imported .zip (set by the ⋯ menu through `pilot.review`).
  // ?request=<id> opens one Change Request (the link in the admins' email).
  import * as I from '$lib/icons';
  import { page } from '$app/state';
  import { beforeNavigate, goto } from '$app/navigation';
  import { BundleError, fromZip } from '$lib/bundle';
  import { listDrafts, loadDraftOf, type DraftRow } from '$lib/drafts';
  import { hosted } from '$lib/hosted.svelte';
  import { diffBundle } from '$lib/merge';
  import { app } from '$lib/state.svelte';
  import { day, downloadZip, hhmm, markReviewed, pilot, reviewedMarks } from '$lib/pilot.svelte';
  import { allRequests, isGlossaryId, keptIds, saveDecisions, STATUS_LABEL, statusNow, toReview, undecidedIds, WithdrawnError, type ChangeRequest, type RequestStatus } from '$lib/requests';
  import ReviewView from '$lib/components/ReviewView.svelte';
  import RequestStatusPill from '$lib/components/RequestStatus.svelte';
  import FeedbackInbox from '$lib/components/FeedbackInbox.svelte';
  import ReviewMail from '$lib/components/ReviewMail.svelte';
  import { emptyDraft, loadReviewDraft, saveReviewDraft, type DraftPick, type Outgoing, type ReviewDraft, type ReviewSummary } from '$lib/reviewDrafts';
  import { sendUpdate } from '$lib/feedback';

  let mine = $derived(page.url.searchParams.has('mine'));
  /** The admin's three lists: ?tab=feedback, ?tab=glossary (&u=<id> opens one), else Change Requests. */
  let tab = $derived<'requests' | 'feedback'>(page.url.searchParams.get('tab') === 'feedback' ? 'feedback' : 'requests');
  let newFeedback = $state<number | null>(null);
  const toTab = (t: string, extra = '') => goto(`/review${t === 'requests' ? '' : `?tab=${t}${extra}`}`, { keepFocus: true, noScroll: true });
  let err = $state<string | null>(null);
  let fileInput = $state<HTMLInputElement | null>(null);

  // "See my changes" (hosted): the draft as it is now, unsaved edits included
  let myBundle = $derived(mine && hosted.isHosted && app.design ? app.bundle() : null);

  async function openZip(e: Event) {
    err = null;
    const f = (e.target as HTMLInputElement).files?.[0];
    (e.target as HTMLInputElement).value = '';
    if (!f) return;
    try {
      const b = fromZip(new Uint8Array(await f.arrayBuffer()));
      pilot.review = { bundle: b, source: { kind: 'zip', name: b.manifest.author.name || f.name } };
    } catch (ex) {
      err = ex instanceof BundleError
        ? (/no manifest/.test(ex.message) ? `"${f.name}" isn't a Builder draft: it has no manifest.json.` : /newer Builder/.test(ex.message) ? 'This draft was made with a newer Builder. Update this Builder first.' : ex.message)
        : (ex as Error).message;
    }
  }

  /** The admin's screen: Change Requests and testers' drafts (online too, for admins). */
  let owner = $derived(!hosted.isHosted || hosted.isAdmin);

  // ---- Change Requests (signed in as an admin)
  let requests = $state<ChangeRequest[] | null>(null);
  let reqErr = $state<string | null>(null);
  let show = $state<'open' | RequestStatus | 'all'>('open');
  let current = $state<ChangeRequest | null>(null);
  let reply = $state('');
  let shown = $derived((requests ?? []).filter((r) => show === 'all' || (show === 'open' ? toReview(r) : r.status === show)));
  $effect(() => {
    if (hosted.user && hosted.isAdmin && requests === null && app.design) void loadRequests();
  });
  async function loadRequests() {
    reqErr = null;
    try {
      requests = await allRequests(hosted.client!);
      const id = page.url.searchParams.get('request');
      if (id && !current) { const r = requests.find((x) => x.id === id); if (r) openRequest(r); }
    } catch (e) {
      reqErr = (e as Error).message;
      requests = [];
    }
  }
  // ---- your draft of a request's review (Save draft): Approve / Reject, notes, glyphs looked at, the reply
  let draft = $state<ReviewDraft | null>(null);        // as it was when the request opened (null while loading)
  let notes = $state<Record<string, string>>({});
  let seen = $state<string[]>([]);
  let examples = $state<Record<string, string>>({});
  let draftErr = $state<string | null>(null);
  /** The saved draft couldn't be read: saving would write over it, so Try again opens it again instead. */
  let notLoaded = $state(false);
  let draftBusy = $state(false);
  /** From the review below: whether a change, note, example or mark as unread isn't saved, and the picks so far. */
  let edited = $state(false);
  let choices = $state<Record<string, DraftPick>>({});
  /** The draft as last saved: what differs from it is unsaved. */
  let drafted = $state<ReviewDraft | null>(null);
  const draftOf = () => ({ picks: choices, notes, examples, seen, reply, emailed_at: draft?.emailed_at ?? null, emailed: draft ? draft.emailed : {} });
  async function openRequest(r: ChangeRequest) {
    pilot.review = null;
    current = r;
    reply = r.reply;
    void withdrawnNow(r).catch(() => false);          // the list may be from before its author withdrew it
    round = 0; edited = false; draft = null; draftErr = null; notLoaded = false; drafted = null; notes = {}; examples = {}; seen = [];
    let d: ReviewDraft | null = null;
    try { d = await loadReviewDraft(hosted.client!, r.id); } catch (e) { draftErr = (e as Error).message; notLoaded = true; }
    if (current?.id !== r.id) return;
    draft = d ?? emptyDraft();
    if (d) { reply = d.reply; notes = { ...d.notes }; examples = { ...d.examples }; seen = [...d.seen]; drafted = d; }
  }
  /** Save the draft: only when asked to (Save draft, the question on leaving, or with Save decisions). Hands back whether it saved. */
  async function saveDraft(say = false): Promise<boolean> {
    const r = current;
    if (!r || !draft || notLoaded || draftErr?.includes('015_review_drafts')) return false;
    draftBusy = true;
    const now = $state.snapshot(draftOf()) as Omit<ReviewDraft, 'updated_at'>;
    try {
      const at = await saveReviewDraft(hosted.client!, r.id, now);
      if (current?.id === r.id) drafted = { ...now, updated_at: at };
      draftErr = null;
      if (say) pilot.say(`Saved your draft of "${r.title}": only admins see it. Save decisions… sends the email.`);
      return true;
    } catch (e) { draftErr = (e as Error).message; return false; } finally { draftBusy = false; }
  }
  /** The reply as saved: in your draft, else on the request. */
  let savedReply = $derived(drafted ? drafted.reply : (current?.reply ?? ''));
  /** Something in the review isn't saved: a pick, a note, an example, one marked unread, or the reply. */
  let unsaved = $derived(!!current && !!draft && (edited || reply.trim() !== savedReply.trim()));
  let draftState = $derived(draftBusy ? 'Saving draft…' : unsaved ? 'Unsaved changes' : drafted?.updated_at && !draftErr ? `Draft saved ${day(drafted.updated_at)} ${hhmm(drafted.updated_at)}` : null);

  /** Save decisions…: the email dialog, with what was decided. */
  /** Save decisions + email…: the ticked glyphs' changes as they stand (null: still undecided), and the email's summary. */
  type Round = Record<string, 'keep' | 'skip' | null>;
  let mailing = $state<{ d: Round; summary: ReviewSummary } | null>(null);
  /** Bumped after a save that leaves changes undecided: the request opens again, ticks cleared. */
  let round = $state(0);
  async function decide(d: Round, summary: ReviewSummary) {
    const r = current;
    // no email to write for one its author took back; if this can't be read, saving asks again
    if (!r || await withdrawnNow(r).catch(() => false) || current !== r) return;
    mailing = { d, summary };
  }
  /** Whether its author has withdrawn it by now: then the page says so, and Save decisions is off. */
  async function withdrawnNow(r: ChangeRequest): Promise<boolean> {
    if (r.status !== 'withdrawn' && await statusNow(hosted.client!, r.id) === 'withdrawn') markWithdrawn(r);
    return r.status === 'withdrawn';
  }
  function markWithdrawn(r: ChangeRequest) {
    r.status = 'withdrawn';
    if (current?.id === r.id) current.status = 'withdrawn';
  }
  async function sendDecisions(m: Outgoing) {
    const r = current!, told = mailing!.summary.emailed ?? {}, d = await saveOn(current!, mailing!.d);
    try {
      await sendUpdate(hosted.client!, { ...m, ids: [], request: r.id });
    } catch (e) {
      requests = null;
      throw new Error(`The decisions are saved, but the email wasn't sent. ${(e as Error).message} Send now tries again.`);
    }
    if (draft) { draft.emailed_at = new Date().toISOString(); draft.emailed = told; }
    await saveDraft();
    done(r, d, `${r.author_name} gets your email.`);
  }
  async function saveWithoutEmail() {
    const r = current!, d = await saveOn(current!, mailing!.d);
    await saveDraft();
    done(r, d, 'No email was sent.');
  }
  /** Where to go once the decisions are saved (none: back to the list). */
  let leaveAfter: string | null | undefined;
  /** Save this round's decisions on the request, over the ones saved before (an undecided change has none). Approved
   *  glossary changes go into the glossary now. Hands back the request's decisions as saved. */
  let glossNote = '';
  async function saveOn(r: ChangeRequest, round: Round): Promise<Record<string, 'keep' | 'skip'>> {
    const d: Record<string, 'keep' | 'skip'> = { ...r.decisions };
    for (const [id, v] of Object.entries(round)) { if (v) d[id] = v; else delete d[id]; }
    // before anything is saved, its glossary rows included
    if (await withdrawnNow(r)) throw new WithdrawnError(r.title);
    // kept glossary changes go into the glossary now (it's kept apart from the font); the rest waits for a release
    const keptNow = Object.keys(round).filter((id) => round[id] === 'keep'), gloss = keptNow.filter(isGlossaryId);
    const brought = gloss.length ? await app.keepGlossaryFrom(r, gloss) : 0;
    const keptAll = Object.keys(d).filter((id) => d[id] === 'keep');
    const allDecided = r.item_ids.every((id) => d[id]);
    const onlyGlossary = app.glossaryDirect && allDecided && keptAll.length > 0 && keptAll.every(isGlossaryId);
    // where it stands now, too: the next round is saved on top of this one
    try { Object.assign(r, await saveDecisions(hosted.client!, r, d, reply, onlyGlossary)); }
    catch (e) { if (e instanceof WithdrawnError) markWithdrawn(r); throw e; }
    r.reply = reply; r.decisions = d;
    glossNote = (onlyGlossary || !keptNow.length ? '' : ' Approved font changes go into the next release candidate.')
      + (!gloss.length || !app.glossaryDirect ? '' : ` Its glossary ${gloss.length === 1 ? 'change is' : 'changes are'} saved in the glossary${brought ? '' : ' already'}: Review and publish (Glyphs › Glossary) puts ${gloss.length === 1 ? 'it' : 'them'} on the font page.`);
    return d;
  }
  function done(r: ChangeRequest, d: Record<string, 'keep' | 'skip'>, mail: string) {
    const kept = Object.values(d).filter((x) => x === 'keep').length, open = r.item_ids.filter((id) => !d[id]).length;
    mailing = null;
    if (open && !leaveAfter) {
      // some still undecided: the request stays open, ticks cleared, for the next round
      pilot.say(`Saved the decisions on "${r.title}": ${kept} approved so far, ${open} still undecided. ${mail}${glossNote}`);
      round++;
      requests = null;
      return;
    }
    pilot.say(open ? `Saved the decisions on "${r.title}": ${kept} approved so far, ${open} still undecided. ${mail}${glossNote}`
      : kept ? `Saved: approved ${kept} of ${r.item_ids.length} from "${r.title}". ${mail}${glossNote}` : `Declined "${r.title}". ${mail} Its changes stay in their draft.`);
    current = null;
    edited = false;
    requests = null;
    const to = leaveAfter;
    leaveAfter = undefined;
    if (to) { leaving = true; void goto(to).finally(() => (leaving = false)); }
  }
  // Nothing in a review saves by itself: leaving it with something unsaved asks first.
  /** What to do after the question: go to a path, back to the list of requests (null), or on with Try in Build & test. */
  let leave = $state<{ to: string | null; go?: () => void } | null>(null);
  let leaving = false;
  beforeNavigate((nav) => {
    // the app's own moves (after an Apply; Try in Build & test, which asked already)
    if (leaving || nav.type === 'goto') return;
    if (!unsaved) return;
    nav.cancel();
    if (nav.type !== 'leave' && nav.to) leave = { to: nav.to.url.pathname + nav.to.url.search };
  });
  function backToList() {
    if (unsaved) { leave = { to: null }; return; }
    current = null;
  }
  /** Try in Build & test leaves this page too. */
  function beforeTry(go: () => void) {
    if (unsaved) leave = { to: null, go }; else go();
  }
  async function saveAndLeave() {
    if (await saveDraft()) await doLeave(); else leave = null;               // the banner says why it didn't save
  }
  async function doLeave() {
    if (!leave) return;
    const { to, go } = leave;
    leave = null;
    if (go) { go(); return; }
    current = null;
    edited = false;
    if (to) { leaving = true; await goto(to); leaving = false; }
  }
  const changesText = (r: ChangeRequest) => {
    const k = keptIds(r).length, n = r.item_ids.length;
    const open = undecidedIds(r).length;
    return !Object.keys(r.decisions).length ? `${n}` : open ? `${n} · ${k} approved · ${open} undecided` : `${n} · ${k} approved`;
  };

  // ---- testers' drafts (local Builder signed in as the admin)
  type Row = DraftRow & { changes: number | null; behind: boolean; based: string | null };
  let rows = $state<Row[] | null>(null);
  let listErr = $state<string | null>(null);
  let marks = $state(reviewedMarks());
  let email = $state('');
  let sent = $state<string | null>(null);

  $effect(() => {
    if (hosted.user && hosted.isAdmin && rows === null && app.design) void loadRows();
  });
  async function loadRows() {
    listErr = null;
    try {
      const list = await listDrafts(hosted.client!);
      rows = list.map((r) => ({ ...r, changes: null, behind: false, based: null }));
      for (const r of rows) {
        const got = await loadDraftOf(hosted.client!, r.uid).catch(() => null);
        if (!got) continue;
        const b = got.bundle;
        r.changes = diffBundle(b, { design: app.design!, typing: app.typing, svgs: app.svgs, glossary: app.glossary, glossaryLayout: app.glossaryLayout }).length;
        r.behind = b.manifest.base.design_hash !== app.diskHash || b.manifest.base.csv_hash !== app.csvHash;
        r.based = b.manifest.base.date ?? null;
      }
      rows = [...rows];
    } catch (e) {
      listErr = (e as Error).message;
      rows = [];
    }
  }
  async function openDraft(r: Row, zip = false) {
    const got = await loadDraftOf(hosted.client!, r.uid).catch((e) => { err = (e as Error).message; return null; });
    if (!got) return;
    if (zip) { downloadZip(got.bundle); return; }
    pilot.review = { bundle: got.bundle, source: { kind: 'draft', name: r.name, uid: r.uid, stamp: r.stamp } };
  }
  function status(r: Row) {
    const mk = marks[r.uid];
    if (!mk) return 'new';
    return mk.stamp === r.stamp ? `reviewed ${day(mk.at)}` : 'new since you looked';
  }
  async function sendLink() {
    const r = await hosted.sendLink(email);
    sent = r === 'sent' ? `Check your email: a sign-in link went to ${email}.` : r === 'not-invited' ? `${email} isn't a user of this Supabase project.` : r;
  }

  function applied(r: { count: number; message: string }) {
    const src = pilot.review?.source;
    if (src?.kind === 'draft') { markReviewed(src.uid, src.stamp); marks = reviewedMarks(); }
    if (hosted.isHosted) pilot.say(`Applied ${r.count} change${r.count === 1 ? '' : 's'} from ${src?.name}. They're unsaved until Save (or the next autosave).`, { undo: true });
    else pilot.say(`Applied ${r.count} change${r.count === 1 ? '' : 's'} from ${src?.name}'s draft. They're unsaved: look them over, then Save and commit.`, { undo: true, copy: r.message });
    pilot.review = null;
    goto(hosted.isHosted && !owner ? '/layouts' : '/review');
  }
</script>

<div class="page">
  <input type="file" accept=".zip,application/zip" bind:this={fileInput} onchange={openZip} hidden />
  {#if err}<div class="err">{err} <button onclick={() => { err = null; fileInput?.click(); }}>Choose another file</button></div>{/if}

  {#if current}
    <div class="back"><button class="link" onclick={backToList}><I.Back size={14} /> All Change Requests</button></div>
    <div class="crhead">
      <h2>{current.title}</h2>
      <RequestStatusPill status={current.status} release={current.release} />
    </div>
    <p class="muted">From {current.author_name}{#if current.author_email && current.author_email !== current.author_name} ({current.author_email}){/if} · sent {day(current.created_at)} {hhmm(current.created_at)} · {current.credit ? `credit as ${current.credit}` : 'no credit asked for'}</p>
    {#if current.status === 'withdrawn'}<div class="banner draft" role="alert"><span class="ic"><I.Warn /></span>
      <span><strong>Withdrawn by its author.</strong> Decisions can't be saved or emailed on it: that would put it back In review. Your draft of the review stays, so you can copy your notes from it. If its author still wants the changes, they send them in a new Change Request.</span></div>{/if}
    {#if current.notes}<p class="notes">{current.notes}</p>{/if}
    <label class="replybox">Your reply <span class="muted">(they see it on Your Change Requests and in the email)</span>
      <textarea id="cr-reply" bind:value={reply} rows="3" maxlength="20000"></textarea>
    </label>
    {#if draftErr}<div class="banner {draftErr.includes('015_review_drafts') ? 'info' : 'danger'}"><span class="ic">{#if draftErr.includes('015_review_drafts')}<I.Info />{:else}<I.Problem />{/if}</span>
      <span>Your draft of this review can't be {notLoaded ? 'opened' : 'saved'}: {draftErr} Until then Approve / Reject and notes stay on this page only.</span>
      {#if !draftErr.includes('015_review_drafts')}<button class="sm" onclick={() => (notLoaded ? openRequest(current!) : saveDraft(true))}>Try again</button>{/if}</div>{/if}
    {#if draft}
      {#key current.id}
        {#key round}
        <ReviewView bundle={current.bundle} mode="decide" name={current.title} requests={requests ?? []} decisions={{ ...current.decisions, ...(round ? choices : draft.picks) }} saved={current.decisions}
          ondecide={decide} bind:edited bind:choices bind:notes bind:seen bind:examples emailed={draft.emailed} ondraft={() => saveDraft(true)} {draftState} {draftBusy} {unsaved} {drafted} {beforeTry} withdrawn={current.status === 'withdrawn'} />
        {/key}
      {/key}
    {:else}
      <p class="muted">Opening your draft of this review…</p>
    {/if}
    {#if mailing}
      <ReviewMail summary={mailing.summary} title={current.title} requestId={current.id} name={current.author_name} to={current.author_email || null} {reply}
        onsend={sendDecisions} onsaveonly={saveWithoutEmail} onclose={() => (mailing = null)} />
    {/if}
  {:else if mine && myBundle}
    <ReviewView bundle={myBundle} mode="mine" name="You" onexport={() => (pilot.dialog = 'export')} send={page.url.searchParams.has('send')} />
  {:else if pilot.review}
    <div class="back"><button class="link" onclick={() => (pilot.review = null)}><I.Back size={14} /> {owner ? 'All drafts' : 'Cancel'}</button></div>
    <ReviewView bundle={pilot.review.bundle} mode={hosted.isHosted ? 'import' : 'owner'} name={pilot.review.source.name} onapplied={applied} />
  {:else if !owner}
    <h2>Import a draft</h2>
    <p class="muted">Open a draft .zip (yours, or one someone sent you). You'll see every change before anything goes into your draft.</p>
    <button class="primary" onclick={() => fileInput?.click()}>Choose a .zip…</button>
  {:else}
    <div class="row top">
      <h2>Review</h2>
      <span class="spacer"></span>
      {#if hosted.isHosted}
        <span class="muted small">Only on your own computer</span>
        <button aria-disabled="true" onclick={(e) => e.preventDefault()} data-tip="Releases run git and push to GitHub, so they're made in the Builder on your own computer. Your decisions here are saved in Supabase; its Release screen finds them.">Release</button>
      {:else}<a href="/release">Release <I.Opens size={14} /></a>{/if}
      <button onclick={() => fileInput?.click()}>Open a .zip…</button>
    </div>
    {#if !hosted.canSignIn}
      <p class="muted">Change Requests and testers' drafts appear here when this Builder runs with the Supabase settings (SUPABASE_URL, SUPABASE_ANON_KEY). Open a .zip works without them.</p>
    {:else if !hosted.user}
      <div class="signin">
        <p>Sign in to see testers' drafts (admin emails only). Open a .zip works without signing in.</p>
        <form class="row" onsubmit={(e) => { e.preventDefault(); sendLink(); }}>
          <input type="email" placeholder="your admin email" bind:value={email} required />
          <button class="primary">Email me a sign-in link</button>
        </form>
        {#if sent}<p class="muted">{sent}</p>{/if}
      </div>
    {:else if !hosted.isAdmin}
      <p class="muted">Signed in as {hosted.user.email}, which isn't an admin: only admins see testers' drafts. <button class="link" onclick={() => hosted.signOut()}>Sign out</button></p>
    {/if}
    {#if hosted.user && hosted.isAdmin}
      <div class="tabs" role="group" aria-label="What to review">
        <button class="chip" aria-pressed={tab === 'requests'} onclick={() => toTab('requests')}>Change Requests</button>
        <button class="chip" aria-pressed={tab === 'feedback'} onclick={() => toTab('feedback')}>Feedback{#if newFeedback}<span class="count">{newFeedback} new</span>{/if}</button>
      </div>
    {/if}
    {#if !hosted.user || !hosted.isAdmin}
      <!-- not an admin: nothing more -->
    {:else if tab === 'feedback'}
      <FeedbackInbox focus={page.url.searchParams.get('id') ?? page.url.searchParams.get('f')} oncount={(n) => (newFeedback = n)} />
    {:else}
      <div class="row top">
        <h3>Change Requests</h3>
        <span class="spacer"></span>
        <label class="muted small">Show
          <select id="cr-show" bind:value={show}>
            <option value="open">To review</option>
            {#each Object.entries(STATUS_LABEL) as [k, label]}<option value={k}>{label}</option>{/each}
            <option value="all">All</option>
          </select>
        </label>
      </div>
      {#if requests === null}
        <p class="muted">Loading Change Requests…</p>
      {:else if reqErr}
        <p class="err">Couldn't list Change Requests: {reqErr} <button onclick={loadRequests}>Try again</button></p>
      {:else if !shown.length}
        <p class="muted">{show === 'open' ? 'Nothing to review: no Change Request is waiting.' : 'None.'}</p>
      {:else}
        <table class="list">
          <thead><tr><th>From</th><th>Title</th><th>Sent</th><th>Changes</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {#each shown as r (r.id)}
              <tr>
                <td><b>{r.author_name}</b></td>
                <td>{r.title}</td>
                <td>{day(r.created_at)} {hhmm(r.created_at)}</td>
                <td>{changesText(r)}</td>
                <td><RequestStatusPill status={r.status} release={r.release} /></td>
                <td class="acts"><button class={toReview(r) ? 'primary' : ''} onclick={() => openRequest(r)}>{toReview(r) ? 'Review' : 'Open'}</button></td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
      <h3>Current drafts</h3>
      <p class="muted small">What each tester is working on now, sent or not. Applying a draft directly skips the Change Request; use it for a .zip or to look ahead.{#if hosted.isHosted}{' '}Here, Apply puts the changes into your own draft.{/if}</p>
    {/if}
    {#if !hosted.canSignIn || !hosted.user || !hosted.isAdmin || tab !== 'requests'}
      <!-- signed out, or another list: nothing more -->
    {:else if rows === null}
      <p class="muted">Loading drafts…</p>
    {:else if listErr}
      <p class="err">Couldn't list drafts: {listErr} <button onclick={loadRows}>Try again</button></p>
    {:else if !rows.length}
      <p class="muted">No tester has saved a draft yet. Drafts appear here after a tester's first save. You can still open a .zip.</p>
    {:else}
      <table class="list">
        <thead><tr><th>Tester</th><th>Last saved</th><th>Based on</th><th>Changes</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {#each rows as r (r.uid)}
            <tr>
              <td><b>{r.name}</b>{#if r.email && r.email !== r.name}<br /><span class="muted small">{r.email}</span>{/if}</td>
              <td>{day(r.stamp)} {hhmm(r.stamp)}</td>
              <td>{r.based ? `the font of ${day(r.based)}` : '—'}{#if r.behind} <span class="tag">behind</span>{/if}</td>
              <td>{r.changes ?? '…'}</td>
              <td><span class:new={status(r) !== 'new' && status(r).startsWith('new')}>{status(r) === 'new' ? '' : status(r)}</span></td>
              <td class="acts"><button class="primary" onclick={() => openDraft(r)}>Review</button> <button onclick={() => openDraft(r, true)}>.zip</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
      <p class="muted small">Signed in as {hosted.user.email} · <button class="link" onclick={() => hosted.signOut()}>Sign out</button></p>
    {/if}
  {/if}
</div>

{#if leave}
  <div class="modal-bg" role="presentation">
    <div class="modal" role="dialog" aria-labelledby="leave-title" tabindex="-1">
      <h3 id="leave-title" style="margin:0">Your review isn't saved</h3>
      {#if draftErr}
        <p>Your draft of the review can't be saved ({draftErr}), so your unsaved changes on "{current?.title}" would be lost.</p>
        <div class="row"><button class="primary" onclick={() => (leave = null)}>Keep reviewing</button><button onclick={doLeave}>Leave without saving</button></div>
      {:else}
        <p>You have unsaved changes on "{current?.title}". Save draft keeps them for when you come back; only admins see it.</p>
        <div class="row"><button class="primary" onclick={saveAndLeave} disabled={draftBusy}>Save draft</button><button onclick={doLeave}>{leave.go ? 'Go on without saving' : 'Leave without saving'}</button><button class="quiet" onclick={() => (leave = null)}>Keep reviewing</button></div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .page { padding: var(--space-7) max(var(--space-6), env(safe-area-inset-left, 0px)); display: flex; flex-direction: column; gap: var(--space-5); }
  h2 { margin: 0; font-size: var(--t-heading); font-weight: 600; }
  .top { align-items: center; }
  .spacer { flex: 1; }
  button[aria-disabled='true'], button[aria-disabled='true']:hover { color: var(--ink-faint); border-color: var(--border); background: transparent; cursor: not-allowed; }
  .tabs { display: flex; gap: var(--space-3); flex-wrap: wrap; }
  .tabs .count { margin-left: var(--space-2); font-size: var(--t-caption); font-weight: 600; color: var(--status-info); }
  .tabs .count.muted { color: var(--ink-muted); }
  .err { color: var(--status-danger); display: flex; gap: var(--space-4); align-items: center; }
  .link { border: 0; background: none; color: var(--link); padding: 0; height: auto; }
  .signin { display: flex; flex-direction: column; gap: var(--space-4); max-width: 520px; }
  .signin input { height: var(--control-md); padding: 0 var(--space-4); border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-field); flex: 1; }
  .list { border-collapse: collapse; max-width: 980px; }
  .list th, .list td { text-align: left; padding: var(--space-4); border-bottom: 1px solid var(--border); vertical-align: top; }
  .list th { font-weight: 500; color: var(--ink-muted); font-size: var(--t-small); }
  .acts { white-space: nowrap; }
  h3 { margin: var(--space-5) 0 0; }
  .crhead { display: flex; gap: var(--space-4); align-items: center; flex-wrap: wrap; }
  .notes { white-space: pre-wrap; max-width: 70ch; margin: 0; border-left: 2px solid var(--border-strong); padding-left: var(--space-4); }
  .replybox { display: flex; flex-direction: column; gap: var(--space-2); max-width: 70ch; font-weight: 600; }
  .replybox textarea { font: inherit; font-weight: 400; }
  .replybox .muted { font-weight: 400; }
  .tag { font-size: var(--t-caption); padding: 1px 6px; border-radius: 8px; background: var(--bg-hover); color: var(--status-draft); }
  .new { color: var(--link); }
  .small { font-size: var(--t-small); }
</style>
