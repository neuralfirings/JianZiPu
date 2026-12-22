<script lang="ts">
  // Release (local Builder, admin): from reviewed Change Requests to Next (the branch next, the line the
  // next release is made from) and on to a released font, in the order of docs/maintainers/releasing.md. The git steps run on this machine's web server
  // (jzpbuild/release.py, with your git sign-in); request statuses are set from here, signed in
  // as the admin, which emails the testers (supabase/functions/notify).
  import * as I from '$lib/icons';
  import { onMount } from 'svelte';
  import { api, type NextMerge, type ReleaseStatus, type ReleaseStep } from '$lib/api';
  import { hosted } from '$lib/hosted.svelte';
  import { applyMerge, type Item } from '$lib/merge';
  import { day, pilot } from '$lib/pilot.svelte';
  import { commitMessage, forNext, nextChanges, notFontFiles, forRelease, heldBack, heldFor, inNextNow, loadIn, missing, nextMessage, nextVersion, releaseNotes, saveIn, stillToAdd } from '$lib/release';
  import { allRequests, approvedFor, keptIds, setRelease, setStatus, type ChangeRequest } from '$lib/requests';
  import { app } from '$lib/state.svelte';
  import { candidatePage, offerCandidate, previewPage, publishCandidate } from '$lib/glossaryStore';
  import ReviewView from '$lib/components/ReviewView.svelte';
  import RequestStatusPill from '$lib/components/RequestStatus.svelte';
  import { fromPayload, loadLineInfo, lineWithDate, publishLine, type LineInfo } from '$lib/lines';
  import { makeBundle, type Bundle } from '$lib/bundle';

  let st = $state<ReleaseStatus | null>(null);
  let err = $state<string | null>(null);
  /** The step the last button ran (its log and error show under that button), null for the screen's other actions. */
  let here = $state<string | null>(null);
  let version = $state('');
  let requests = $state<ChangeRequest[] | null>(null);
  let notes = $state('');
  let notesFor: string | null = null;
  /** A request whose approved changes clash with what's already in: picked in Review's view. */
  let resolving = $state<{ r: ChangeRequest; bundle: ChangeRequest['bundle']; count: number } | null>(null);
  /** Requests that are in: they showed all in, or you picked through their clashes. A change that differs
   *  from theirs after that is your adjustment (Check and adjust), not one still to add. Kept in this
   *  browser per release, so a reload or a restarted Builder remembers. */
  let settled = $state<string[]>([]);
  /** A request whose approved changes are shown without copying anything (Preview). */
  let previewing = $state<ChangeRequest | null>(null);
  let previewBundle = $derived(previewing ? approvedFor(previewing, app.lineSvgs, app.svgs).bundle : null);

  const g = $derived(st?.git);
  const job = $derived(st?.job);
  const running = $derived(job?.state === 'running');
  const onRelease = $derived(!!g?.release);
  const onNext = $derived(g?.branch === 'next');
  const rel = $derived(g?.release ?? version);
  const admin = $derived(!!hosted.user && hosted.isAdmin);
  /** The requests a release takes, and the ones Add to Next takes. */
  let forRel = $derived(requests && rel ? forRelease(requests, rel) : []);
  let forNxt = $derived(requests ? forNext(requests) : []);
  /** Approved, not in this release: held for the one after (In Next, or in no line yet). */
  let held = $derived(onRelease && requests && rel ? heldBack(requests, rel) : []);
  /** Release branches here not released yet, but the one you're on. */
  let otherOpen = $derived((g?.open_releases ?? []).filter((v) => v !== g?.release));
  /** Approved in Review, not in Next yet. */
  let notInNext = $derived(forNxt.filter((r) => r.status === 'in_review'));
  /** What Add to Next commits: the files saved on next and not committed yet. */
  let nextAdds = $derived(nextChanges(g?.dirty ?? [], (n) => n in app.svgs));
  /** Off Next: what stops Switch to Next (code not committed); saved font files come along. */
  let blocksNext = $derived(notFontFiles(g?.dirty ?? []));
  /** See the changes: Next's last commit (git, through the server) beside what the Builder has now, as Review
   *  shows a draft: drawings before / after, spellings in a table, areas and spacing. Read-only. */
  let addsView = $state<Bundle | null>(null);
  let loadingAdds = $state(false);
  async function seeAdds() {
    if (addsView) { addsView = null; return; }
    loadingAdds = true; err = null; here = null;
    try {
      const p = await api.releaseLine('next');
      if (!p.ok) throw new Error(p.error ?? "Next's last commit couldn't be read");
      const was = fromPayload(p);
      addsView = makeBundle({ design: app.design!, typing: app.typing, svgs: app.svgs, baseDesign: was.design, baseTyping: was.typing, baseSvgs: was.svgs,
        base: { line: 'next', commit: p.commit, version: null, date: p.date, design_hash: p.design_hash, csv_hash: p.csv_hash }, author: { name: 'You' } });
    } catch (e) { err = `The changes can't be shown: ${(e as Error).message}`; }
    loadingAdds = false;
  }
  // what's saved moves on (a Save, Add to Next, a switch): the view shows it afresh when opened again
  $effect(() => { void g?.next?.commit; void g?.dirty?.length; void app.design; addsView = null; });
  /** The requests copied into the line you're on: Next on the branch next, else the release. */
  let taking = $derived(onNext ? forNxt : forRel);
  /** Where `settled` is remembered: this release, or Next. */
  const lineKey = $derived(onNext ? 'next' : rel);
  const cur = () => ({ design: app.design!, typing: app.typing, svgs: app.svgs, glossary: app.glossary, glossaryLayout: app.glossaryLayout });
  /** Each request's approved changes not in the Builder (as `missing` finds them). */
  let lefts = $derived(app.design ? Object.fromEntries(taking.map((r) => [r.id, missing(r, app.lineSvgs, cur(), requests ?? [])])) : {} as Record<string, Item[]>);
  let waiting = $derived(taking.filter((r) => lefts[r.id] && stillToAdd(lefts[r.id], settled.includes(r.id))));
  /** Changes you made here to a request's after it came in (they stay as you made them). */
  const adjusted = (r: ChangeRequest) => (settled.includes(r.id) ? (lefts[r.id] ?? []).filter((i) => i.conflict).length : 0);
  $effect(() => { if (lineKey) settled = loadIn(lineKey); });
  // a request all in is remembered as in
  $effect(() => {
    if (!lineKey) return;
    const now = taking.filter((r) => lefts[r.id] && !lefts[r.id].length && !settled.includes(r.id)).map((r) => r.id);
    if (now.length) { settled = [...settled, ...now]; saveIn(lineKey, settled); }
  });

  async function refresh() {
    try {
      st = await api.releaseStatus();
      if (!version) version = nextVersion(st.git.version);
      if (st.job.state === 'running') setTimeout(refresh, 1000);
    } catch (e) {
      err = (e as Error).message;
    }
  }
  async function loadRequests() {
    if (!admin) return;
    try { requests = await allRequests(hosted.client!); } catch (e) { err = (e as Error).message; }
  }
  onMount(() => { void refresh(); });
  $effect(() => { if (admin && requests === null) void loadRequests(); });
  $effect(() => {
    // the changelog entry starts from the last candidate's entry, the lines code changes queued
    // under Unreleased, and the requests in the release (edit it before building)
    const queued = g?.unreleased ?? '', previous = g?.previous_notes ?? '';
    const key = [forRel.map((r) => r.id).join('|'), queued, previous].join('\0');
    if (key !== notesFor) { notesFor = key; notes = releaseNotes(forRel, queued, previous); }
  });

  /** The page of the candidate just built (the font site with ?rc=…). */
  let candidateUrl = $state<string | null>(null);
  /** The candidate the preview page offers, once put there from this screen. */
  let offered = $state<string | null>(null);
  let offering = $state(false);

  /** The candidate's font (site/JianZiPu.ttf on the release branch) on the preview page, jianzipufont.com/vnext. */
  async function offer(tag: string) {
    const font = await fetch('/site/JianZiPu.ttf', { cache: 'no-store' });
    if (!font.ok) throw new Error(`the candidate's font wasn't found (${font.status})`);
    await offerCandidate(hosted.client!, tag, await font.blob(), g?.repo);
    offered = tag;
  }

  async function offerLast(tag: string) {
    offering = true; err = null; here = null;
    try {
      await offer(tag);
      pilot.say(`${tag} is on ${previewPage()} now, to try and download.`);
    } catch (e) { err = `${tag} wasn't put on the preview page: ${(e as Error).message}`; }
    offering = false;
  }

  // ---- the lines online (lib/lines.ts): what the online Builder's drafts are on
  /** Next as the online Builder has it (lines/next/latest.json), or null: not online yet. */
  let nextOnline = $state<LineInfo | null | undefined>(undefined);
  let puttingNext = $state(false);
  async function loadNextOnline() {
    const url = hosted.config?.supabase_url;
    nextOnline = url ? await loadLineInfo(url, 'next') : null;
  }
  $effect(() => { if (admin && nextOnline === undefined) void loadNextOnline(); });
  /** Put a line's files and font online, so builders online can move their drafts onto it. Says what it did. */
  async function putOnline(which: 'next' | 'candidate', ref: string, version: string | null = null): Promise<string> {
    if (!hosted.client) throw new Error('sign in as an admin on Review first');
    const p = await api.releaseLine(ref);
    if (!p.ok) throw new Error(p.error ?? `${ref} couldn't be read`);
    const font = await api.releaseLineFont(ref);
    const info = await publishLine(hosted.client!, which, p, font, version);
    if (which === 'next') nextOnline = info;
    return font ? '' : ` (without its font: ${which === 'next' ? 'build Next here first' : 'no font on the branch'})`;
  }
  /** Next online after it moved; a failure is the error line, not the step's. */
  async function nextOnlineNote(): Promise<string> {
    try { return ` Next is online for builders${await putOnline('next', 'next')}.`; }
    catch (e) { err = `Next moved, but it isn't online yet (Put Next online tries again): ${(e as Error).message}`; return ''; }
  }
  async function putNextOnline() {
    puttingNext = true; err = null; here = null;
    try { pilot.say(`Next is online for builders${await putOnline('next', 'next')}.`); }
    catch (e) { err = `Next isn't online: ${(e as Error).message}`; }
    puttingNext = false;
  }

  /** Run one step on the server, then follow its log until it's done. */
  async function step(s: ReleaseStep, body: Parameters<typeof api.release>[1] = {}) {
    err = null; here = s;
    const r = await api.release(s, body);
    if (!r.ok) { err = r.error; return null; }
    st = r;
    while (st.job.state === 'running') {
      await new Promise((ok) => setTimeout(ok, 800));
      st = await api.releaseStatus();
    }
    if (st.job.error) { err = st.job.error; return null; }
    // a step can change the files under the Builder (Publish switches back to main): read them again
    if (!app.dirty) await app.load();
    return st.job.result;
  }

  async function switchToNext() {
    const along = (g?.dirty.length ?? 0) > 0;
    if (await step('next-start')) pilot.say(along ? `On Next now, with main's code merged in and your saved changes brought along: check them under What it adds, then Add to Next.`
      : `On Next now, with main's code merged in. Copy the approved changes in, Save, then Add to Next.`);
  }

  /** Commit the saved design on next and push it; the requests in it become In Next (their authors get an email). */
  async function addToNext() {
    if (app.dirty && !(await app.save())) { err = 'Save the design first.'; return; }
    const fresh = notInNext;
    const res = await step('next-add', { message: nextMessage(fresh) });
    if (!res) return;
    try {
      await setStatus(hosted.client!, fresh.map((r) => r.id), 'in_next');
      requests = null;
    } catch (e) { err = `Next was pushed (${res.commit}), but the requests weren't updated: ${(e as Error).message}`; return; }
    const n = fresh.length === 1 ? '1 request is' : `${fresh.length} requests are`;
    const online = res.added ? await nextOnlineNote() : '';
    pilot.say(res.added ? `Added to Next (${res.commit}) and pushed. ${n} In Next now, and their authors get an email.${online}`
      : `Next had these changes already: nothing new to push. ${n} In Next now.`);
  }

  /** Start release: the branch is made from Next, so the requests in Next now are this release's. */
  async function startRelease() {
    const inNext = inNextNow(requests ?? [], g?.open_releases ?? []);
    if (!(await step('start', { version }))) return;
    try {
      await setRelease(hosted.client!, inNext.map((r) => r.id), version);
      requests = null;
    } catch (e) { err = `Started release/${version}, but the requests in Next weren't put in it: ${(e as Error).message}`; return; }
    pilot.say(`Started release ${version} on the branch release/${version}, from Next${inNext.length ? `, with ${inNext.length} request${inNext.length === 1 ? '' : 's'} in it` : ''}.`);
  }

  async function switchTo(v: string) {
    if (await step('switch', { branch: `release/${v}` })) pilot.say(`On release ${v} now.`);
  }

  /** An approved request held back goes into this release after all (an important fix): Copy them in brings it. */
  async function addToRelease(rs: ChangeRequest[]) {
    err = null; here = null;
    try { await setRelease(hosted.client!, rs.map((r) => r.id), rel); requests = null; }
    catch (e) { err = `Not added to the release: ${(e as Error).message}`; }
  }
  /** Take a request added to this release back out, before its changes are in. */
  async function leaveOut(r: ChangeRequest) {
    err = null; here = null;
    try { await setRelease(hosted.client!, [r.id], null); requests = null; }
    catch (e) { err = `Not left out: ${(e as Error).message}`; }
  }

  /** What became of Next after a candidate or a release: a sentence for the message, or the clash as an error. */
  function nextNote(n: NextMerge | undefined, what: string): string {
    if (!n) return '';
    if (n.merged) return ` Next has ${what} too.`;
    if (n.clash) { err = `Next wasn't brought up to date: ${n.clash.join(', ')} changed both in ${what} and in Next. Merge them by hand (docs/maintainers/releasing.md, "When main and Next clash").`; return ''; }
    if (n.why?.includes('different ways')) err = `Next wasn't brought up to date: ${n.why}. Run git pull on the branch next, then Switch to Next.`;
    return '';
  }

  /** Bring every approved change in, request by request (oldest first); stop at the first that clashes. */
  function addKept(copied = 0) {
    previewing = null;
    for (const r of taking) {          // each afresh: one may bring the drawing a later one's changes need
      // (a request in before: what you changed here since stays, only what went back comes in again)
      const todo = missing(r, app.lineSvgs, cur(), requests ?? []).filter((i) => !settled.includes(r.id) || !i.conflict);
      if (!todo.length) continue;
      if (todo.some((i) => i.conflict)) {
        resolving = { r, bundle: approvedFor(r, app.lineSvgs, app.svgs).bundle, count: todo.filter((i) => i.conflict).length };
        return;
      }
      const m = applyMerge(todo, Object.fromEntries(todo.map((i) => [i.id, true])), cur());
      app.applyChanges(`From ${r.author_name}: ${r.title}`, m);
      copied += m.applied.length;
    }
    if (copied) pilot.say(`The changes you approved are copied in, as unsaved changes. Look them over, then Save.`, { undo: true });
    else pilot.say(`Every change you approved is in ${onNext ? "Next's" : "this release's"} files. Nothing new to save.`);
  }
  function resolved(r: { count: number }) {
    if (resolving && !settled.includes(resolving.r.id)) { settled = [...settled, resolving.r.id]; if (lineKey) saveIn(lineKey, settled); }
    resolving = null;
    addKept(r.count);
  }

  let publishing = $state(false);
  /** Publish the saved glossary from here, so the candidate takes it (rows kept for this release's glyphs). */
  async function publishGlossary() {
    publishing = true; err = null; here = null;
    try {
      const r = await app.renderGlossary();
      if (!r.ok) throw new Error(r.error ?? "the glossary couldn't be written for the page");
      // the rows this release's glyphs will bring wait for it: on the page as drafts meanwhile
      const d = await app.glossaryDrafts({ rows: app.glossary, layout: app.glossaryLayout }, r.waiting);
      await app.publishGlossary(r, d.drafts);
      pilot.say(`Glossary published${r.waiting.length ? `: ${r.waiting.length} ${r.waiting.length === 1 ? 'row waits' : 'rows wait'} for this release's font (${d.drafts.length} on the page as drafts)` : ''}.`);
    } catch (e) { err = `The glossary wasn't published: ${(e as Error).message}`; }
    finally { publishing = false; }
  }

  async function buildCandidate() {
    if (app.dirty && !(await app.save())) { err = 'Save the design first.'; return; }
    const res = await step('candidate', { notes, message: commitMessage(rel, forRel) });
    if (!res) return;
    try {
      await setStatus(hosted.client!, forRel.filter((r) => r.status !== 'in_candidate').map((r) => r.id), 'in_candidate', rel);
      requests = null;
    } catch (e) { err = `Tagged ${res.tag}, but the requests weren't updated: ${(e as Error).message}`; }
    // the preview page (jianzipufont.com/vnext) draws with the candidate's font and offers it for download;
    // the candidate's own glossary page: the saved glossary written with the candidate's spellings, drawn in its font
    let pageNote = '';
    const tag = (res.tag ?? rel).replace(/^v/, '');
    try {
      await offer(tag);
      pageNote = ` Testers can try and download it at ${previewPage()}.`;
      if (app.glossaryDirect && app.glossaryVersion) {
        const r = await api.glossaryRender(app.glossary, app.glossaryLayout, true);
        if (!r.ok) throw new Error(r.error ?? "the glossary couldn't be written");
        await publishCandidate(hosted.client!, tag, { rows: app.glossary, layout: app.glossaryLayout }, r, app.glossaryVersion.id);
        candidateUrl = candidatePage(tag);
        pageNote += ` Its glossary page is up: ${candidateUrl}`;
      }
    } catch (e) { err = `Tagged ${res.tag}, but its pages weren't put up: ${(e as Error).message}`; }
    // builders online can move their drafts onto the candidate (fixes for it), and Next has it now
    try { await putOnline('candidate', `release/${rel}`, tag); pageNote += ' Builders can move their drafts onto it.'; }
    catch (e) { err = `Tagged ${res.tag}, but the candidate isn't online for builders: ${(e as Error).message}`; }
    const said = nextNote(res.next, 'its changes');
    if (res.next?.merged) pageNote += await nextOnlineNote();
    pilot.say(`Built and tagged ${res.tag}. GitHub publishes it as a pre-release; open the pull request next.${pageNote}${said}`);
  }

  async function publish() {
    const res = await step('publish');
    if (!res) return;
    try {
      const ids = (requests ?? []).filter((r) => r.status === 'in_candidate' && r.release === res.version).map((r) => r.id);
      await setStatus(hosted.client!, ids, 'released', res.version);
      requests = null;
    } catch (e) { err = `Released ${res.tag}, but the requests weren't updated: ${(e as Error).message}`; }
    // the published glossary was written for the last font: write the same version again for this one
    let again = '';
    try {
      if (app.glossaryDirect && (await app.republishGlossary())) again = ' The published glossary was written again for the new font.';
    } catch (e) { err = `Released ${res.tag}, but the glossary wasn't published again for it (Glyphs › Glossary › Review and publish does it): ${(e as Error).message}`; }
    const said = nextNote(res.next, 'the release');
    if (res.next?.merged) again += await nextOnlineNote();
    pilot.say(`Released ${res.tag}. GitHub publishes it with the font attached, and the site updates from main.${again}${said}`);
  }
</script>

{#snippet copyIn(active: boolean)}
  {#if !admin}
    <p class="muted">Needs the admin sign-in.</p>
  {:else if requests === null}
    <p class="muted">Loading Change Requests…</p>
  {:else if !taking.length}
    <p class="muted">{#if onNext}No reviewed Change Request has approved changes waiting for Next. Review them on <a href="/review">Review</a> first.{:else}No Change Request is in this release yet.{/if}</p>
  {:else}
    <ul class="reqs">
      {#each taking as r (r.id)}
        {@const left = waiting.includes(r) ? (lefts[r.id] ?? []) : []}
        {@const toCopy = left.filter((i) => !i.conflict).length}
        {@const since = left.filter((i) => i.conflict).length}
        {@const mine = adjusted(r)}
        {@const held = app.design ? heldFor(r, app.lineSvgs, cur(), taking) : []}
        <li><RequestStatusPill status={r.status} release={r.release} /> <b>{r.title}</b> <span class="muted">· {r.author_name} · {keptIds(r).length} of {r.item_ids.length} approved · sent {day(r.created_at)}</span>
          {#if left.length}
            {#if toCopy}<span class="pill draft"><I.Draft size={14} />{toCopy} to copy in</span>{/if}
            {#if since}<span class="pill info" data-tip="Changed here after the request was sent (by you, or by an earlier request): Copy them in asks which version to keep."><I.Info size={14} />{since} changed here since: pick</span>{/if}
          {:else}<span class="pill saved"><I.Check size={14} />{onNext ? 'In Next' : 'In this release'}</span>{#if mine}<span class="muted small" data-tip="You changed these after the request came in. They stay as you saved them.">{mine} changed by you since</span>{/if}{/if}
          {#if held.length}<span class="pill info" data-tip="You approved how it's typed or where it goes, but no drawing of it. A font can't be built with a glyph that has no drawing, so that part waits, and comes in with a Change Request whose drawing you approve."><I.Info size={14} />Waits for a drawing: {held.join(', ')}</span>{/if}
          {#if lefts[r.id]?.length && !resolving}<button class="sm quiet" aria-pressed={previewing?.id === r.id} onclick={() => (previewing = previewing?.id === r.id ? null : r)} data-tip="See these changes beside your Builder's, without copying anything in">{previewing?.id === r.id ? 'Close preview' : 'Preview'}</button>{/if}
          {#if !onNext && r.status === 'in_review' && !settled.includes(r.id)}<button class="sm quiet" onclick={() => leaveOut(r)} disabled={running} data-tip="Hold it for the release after instead. Changes already copied in stay until you undo them.">Leave out</button>{/if}</li>
      {/each}
    </ul>
    {#if previewing && previewBundle && !resolving}
      <div class="banner info"><span class="ic"><I.Info /></span><span>Preview of "{previewing.title}": the changes you approved that your Builder doesn't have as the request does. Nothing is copied in.</span>
        <span class="spacer"></span><button class="sm" onclick={() => (previewing = null)}>Close preview</button></div>
      <ReviewView bundle={previewBundle} mode="owner" name={previewing.author_name ?? 'the tester'} preview />
    {/if}
    {#if resolving}
      <div class="banner draft"><span class="ic"><I.Warn /></span><span>"{resolving.r.title}" and your Builder differ on {resolving.count} change{resolving.count === 1 ? '' : 's'}: they were changed here after the request was sent (by you, or by an earlier request). For each, pick the request's version or your Builder's.</span></div>
      <ReviewView bundle={resolving.bundle} mode="owner" name={resolving.r.author_name ?? 'the tester'} onapplied={resolved} sides={{ theirs: "Use the request's", mine: "Keep your Builder's" }} doneLabel="Done: keep your Builder's" />
    {:else}
      <div class="row"><button class="primary" onclick={() => addKept()} disabled={!active || !waiting.length}>{waiting.some((r) => lefts[r.id]?.some((i) => !i.conflict)) || !waiting.length ? 'Copy them in' : 'Pick versions…'}</button>
        {#if !waiting.length}<span class="muted small">Every change you approved is in {onNext ? "Next's" : "this release's"} files.</span>{/if}</div>
    {/if}
  {/if}
{/snippet}

<div class="page">
  <div class="row top">
    <h2>Release</h2>
    <span class="spacer"></span>
    <button class="sm" onclick={refresh} disabled={running}><I.Refresh size={14} /> Refresh</button>
  </div>

  {#if hosted.isHosted}
    <p class="muted">Releases are made from the Builder on the maintainer's own computer.</p>
  {:else if !st}
    <p class="muted">{err ?? 'Reading the repository…'}</p>
  {:else}
    <p class="muted">
      On <code>{g?.branch}</code> · font version {g?.version ?? '—'}{#if g?.tags.length} · latest tags {g.tags.slice(0, 3).join(', ')}{/if}
      {#if g?.dirty.length} · <span class="warn">{g.dirty.length} file{g.dirty.length === 1 ? '' : 's'} not committed</span>{/if}
    </p>
    {#if err && !here}<div class="banner danger" role="alert"><span class="ic"><I.Problem /></span><span>{err}</span></div>{/if}
    {#if !admin}
      <div class="banner info"><span class="ic"><I.Info /></span><span>Sign in as an admin on <a href="/review">Review</a> to see the Change Requests that go into a release.</span></div>
    {/if}

    <section class="next" class:off={onRelease}>
      <h3><I.Line /> Next</h3>
      <p class="muted">Next (the branch <code>next</code>) is the line the next release is made from. Add the changes you approved in Review to it whenever you like, a few requests at a time: builders can bring Next into their drafts and build on it, and the next release starts from it. While a release is open, Next is that release plus what's held for the one after: each candidate is brought into Next when it's built, and the release when it's published.</p>
      {#if admin}
        <p class="small">Online: {#if nextOnline === undefined}…{:else if nextOnline}{lineWithDate(nextOnline)} (<code>{nextOnline.commit?.slice(0, 7)}</code>){#if g?.next?.commit && nextOnline.commit && !nextOnline.commit.startsWith(g.next.commit)} · <span class="warn">not the Next you have here</span>{/if}{:else}not yet: builders online start on Stable{/if}
          <button class="sm quiet" onclick={putNextOnline} disabled={running || puttingNext || !g?.next} data-tip="Put Next's files and font in the lines bucket, so the online Builder's drafts can be on it. Add to Next, Build candidate and Publish do it themselves.">{puttingNext ? 'Putting it online…' : 'Put Next online'}</button></p>
      {/if}
      <p class="small">{#if g?.next}Last added {day(g.next.date)}: {g.next.subject} (<code>{g.next.commit}</code>){#if g.next.ahead} · {g.next.ahead} addition{g.next.ahead === 1 ? '' : 's'} since the last release{/if}{#if g.next.unpushed} · <span class="warn">not pushed to GitHub yet</span>{/if}{:else}There's no Next yet: the first Add to Next makes it from main.{/if}</p>
      {#if onNext}
        <ol class="sub">
          <li><h4>Copy them in</h4>{@render copyIn(true)}</li>
          <li><h4>Check and Save</h4>
            <p class="muted">Look at the result in <a href="/layouts">Layouts</a> and <a href="/test">Build & test</a>, then Save.</p>
            {#if app.dirty}<div class="row"><button onclick={() => app.save()}>Save {app.unsavedCount} change{app.unsavedCount === 1 ? '' : 's'}</button></div>{/if}</li>
          <li><h4>Add to Next</h4>
            <p class="muted">Builds the font to check it, commits the saved design on <code>next</code> and pushes it. The requests become In Next, and their authors get an email.</p>
            {#if nextAdds.length || notInNext.length || app.dirty}
              <div class="adds">
                <p class="small"><strong>What it adds</strong>{#if g?.next?.commit}{' '}(since Next's last commit, <code>{g.next.commit}</code>){/if}:</p>
                <ul class="small">
                  {#each notInNext as r (r.id)}<li>Change Request: {r.title}</li>{/each}
                  {#each nextAdds as c (c.file)}<li>{#if c.glyph}<a href="/glyphs/{encodeURIComponent(c.glyph)}/edit">{c.label}</a>{:else}{c.label}{/if}</li>{/each}
                  {#if app.dirty}<li>{app.unsavedCount} unsaved change{app.unsavedCount === 1 ? '' : 's'}, saved first</li>{/if}
                </ul>
                {#if nextAdds.length || app.dirty}
                  <div class="row"><button class="sm" onclick={seeAdds} disabled={loadingAdds} aria-expanded={!!addsView}>{loadingAdds ? 'Reading Next…' : addsView ? 'Hide the changes' : 'See the changes'}</button>
                    <span class="muted small">Next's last commit beside what your Builder has now, as Review shows a draft.</span></div>
                {/if}
              </div>
              {#if addsView}
                <div class="addsview"><ReviewView bundle={addsView} mode="sent" name="Add to Next" after="now" empty="Nothing changed since Next's last commit." /></div>
              {/if}
            {:else}
              <p class="muted small">Nothing saved since Next's last commit{#if g?.next?.unpushed}, but that commit isn't on GitHub yet: Add to Next pushes it{:else}: Add to Next has nothing to add{/if}.</p>
            {/if}
            <div class="row"><button class="primary" onclick={addToNext} disabled={running || !admin || !!waiting.length}>Add to Next</button>
              {#if waiting.length}<span class="muted small">Copy in the changes you approved first.</span>{/if}</div>
            {@render stepOut(['next-start', 'next-add'])}</li>
        </ol>
      {:else}
        <div class="row">
          <button class={onRelease ? '' : 'primary'} onclick={switchToNext} disabled={running || !!blocksNext.length || app.dirty}>Switch to Next</button>
          {#each otherOpen as v (v)}<button onclick={() => switchTo(v)} disabled={running || !!g?.dirty.length}>Switch to release {v}</button>{/each}
          {#if admin && requests}<span class="muted small">{notInNext.length ? `${notInNext.length} reviewed request${notInNext.length === 1 ? '' : 's'} with approved changes not in Next yet.` : 'Every approved change is in Next.'}</span>{/if}
        </div>
        {@render stepOut(['next-start', 'switch'])}
        {#if app.dirty}<p class="muted small">Save first: Switch to Next brings saved changes along.</p>
        {:else if blocksNext.length}<p class="muted small">Commit (or put aside) {blocksNext.slice(0, 3).join(', ')}{blocksNext.length > 3 ? ` and ${blocksNext.length - 3} more` : ''} first: Switch to Next brings only font files along.</p>
        {:else if g?.dirty.length}<p class="muted small">{g.dirty.length} saved font file{g.dirty.length === 1 ? '' : 's'} not committed (changes approved in Review): Switch to Next brings {g.dirty.length === 1 ? 'it' : 'them'} along, for Add to Next.</p>{/if}
      {/if}
    </section>

    <ol class="steps">
      <li class:done={onRelease}>
        <h3>Start a release candidate</h3>
        {#if onRelease}
          <p>Working on <b>{g?.release}</b> on the branch <code>{g?.branch}</code>.</p>
        {:else}
          <p class="muted">Makes the branch <code>release/{version}</code> from Next as it is on GitHub (from main while there's no Next), with main's code merged in, so the release holds only font changes.</p>
          {#if g?.next?.unpushed}<p class="small warn">Your Next has commits GitHub doesn't: Add to Next pushes them. A release starts from GitHub's.</p>{/if}
          {#if otherOpen.length}
            <div class="row">{#each otherOpen as v (v)}<span>Release {v} is open.</span><button onclick={() => switchTo(v)} disabled={running || !!g?.dirty.length}>Switch to release {v}</button>{/each}</div>
          {/if}
          <div class="row">
            <label>Version <input id="rel-version" class="ver" bind:value={version} pattern={'\\d+\\.\\d{3}'} /></label>
            <button class={otherOpen.length ? '' : 'primary'} onclick={startRelease} disabled={running || !!g?.dirty.length || !admin}>Start release {version}</button>
          </div>
          {@render stepOut(['start', 'switch'])}
          {#if !admin}<p class="muted small">Needs the admin sign-in: the requests in Next go into the release when it starts.</p>{/if}
          {#if g?.dirty.length}<p class="muted small">Save and commit (or put aside) your changes first: a release starts from a clean copy.</p>{/if}
        {/if}
      </li>

      <li class:off={!onRelease}>
        <h3>Add the changes you approved in Review</h3>
        <p class="muted">This release holds the requests that were in Next when it started; their changes are in its files already. A request you add to it here (an important fix that can't wait) is copied in, as unsaved changes. Nothing reaches git until you Save.</p>
        {#if !onRelease}<p class="muted">{onNext ? "You're on Next now. " : ''}Start a release, or switch to one, first.</p>
        {:else}
          {@render copyIn(true)}
          {#if held.length}
            <div class="held">
              <h4>Approved, not in this release</h4>
              <p class="muted small">Held for the release after. The ones In Next stay there: Next is this release plus them. Add one here only if it can't wait.</p>
              <ul class="reqs">
                {#each held as r (r.id)}
                  <li><RequestStatusPill status={r.status} release={r.release} /> <b>{r.title}</b> <span class="muted">· {r.author_name} · {keptIds(r).length} of {r.item_ids.length} approved</span>
                    <button class="sm" onclick={() => addToRelease([r])} disabled={running || !admin}>Add to this release</button></li>
                {/each}
              </ul>
              {#if held.length > 1}<div class="row"><button class="sm quiet" onclick={() => addToRelease(held)} disabled={running || !admin}>Add all {held.length} to this release</button></div>{/if}
            </div>
          {/if}
        {/if}
      </li>

      <li class:off={!onRelease}>
        <h3>Check and adjust</h3>
        <p class="muted">Look at the result in <a href="/layouts">Layouts</a> and <a href="/test">Build & test</a>, and fix anything that doesn't sit right together. Then Save.</p>
        {#if app.dirty}<button onclick={() => app.save()}>Save {app.unsavedCount} change{app.unsavedCount === 1 ? '' : 's'}</button>{/if}
      </li>

      <li class:off={!onRelease}>
        <h3>Build the candidate</h3>
        <p class="muted">Runs the builder tests, commits the design, builds the font into <code>site/JianZiPu.ttf</code>, writes version {rel}, adds this entry to <code>CHANGELOG.md</code>, freezes the released version's page (<code>site/v…/</code>, as main has it; jianzipufont.com/v{rel} shows the live page until the next release), and tags <code>v{rel}-rc.{(g?.candidates.length ?? 0) + 1}</code>. GitHub publishes it as a pre-release, and the requests' authors get an email.</p>
        {#if app.glossaryDirect && app.glossaryVersion && app.glossaryVersion.id !== app.glossaryPublished?.id}
          <div class="banner draft"><span class="ic"><I.Warn /></span>
            <span><b>The saved glossary isn't published.</b> A candidate writes the font page's file from the published glossary{app.glossaryPublished ? ` (version ${app.glossaryPublished.id}; yours is ${app.glossaryVersion.id})` : ' (nothing is published yet, so it keeps the one in the repository)'}. Publish first if this release's new glyphs have rows that aren't published: the tests ask for a row for every glyph with a spelling.</span>
            <button onclick={publishGlossary} disabled={running || publishing}>{publishing ? 'Publishing…' : 'Publish glossary'}</button></div>
        {/if}
        <label class="notes">Changelog entry (Markdown)
          <textarea id="rel-notes" rows="6" bind:value={notes}></textarea>
        </label>
        <div class="row">
          <button class="primary" onclick={buildCandidate} disabled={!onRelease || running || !admin || !!waiting.length}>Build candidate</button>
          {#if waiting.length}<span class="muted small">Copy in the changes you approved first.</span>{/if}
        </div>
        {@render stepOut(['candidate'])}
        {#if g?.candidates.length}{@const last = g.candidates[g.candidates.length - 1].replace(/^v/, '')}
          <p class="small">The last candidate's glossary page, with its new glyphs marked: <a href={candidateUrl ?? candidatePage(last)} target="_blank" rel="noopener">{candidateUrl ?? candidatePage(last)}</a>. Send it to people who should try the candidate.</p>
          <p class="small">The preview page, <a href={previewPage()} target="_blank" rel="noopener">{previewPage()}</a>, draws with the newest candidate's font and its Download gives that font{offered === last ? `: ${last} is there now` : ''}. Each candidate is put there when it's built.
            {#if offered !== last}<button class="sm" onclick={() => offerLast(last)} disabled={running || offering || !admin || !onRelease}>{offering ? 'Putting it there…' : `Put ${last} there`}</button>{/if}</p>{/if}
        {#if g?.candidates.length}<p class="small">Candidates so far: {g.candidates.join(', ')}{#if g.repo} · <a href={`https://github.com/${g.repo}/compare/main...${g.branch}?expand=1`} target="_blank" rel="noopener">Open the pull request <I.Opens size={14} /></a>{/if}</p>{/if}
      </li>

      <li class:off={!onRelease || !g?.candidates.length}>
        <h3>Publish</h3>
        <p class="muted">When testers are happy with the last candidate, merge its pull request on GitHub. Then Publish tags main as v{rel}; GitHub publishes the release with the font attached, the site serves the new font, the hosted Builder redeploys, and the requests become Released.</p>
        <button class="primary" onclick={publish} disabled={running || !g?.candidates.length || !admin}>Publish v{rel}</button>
        {@render stepOut(['publish'])}
      </li>
    </ol>

    {#if job?.log.length && !here}
      <details open={running}>
        <summary>{running ? 'Working…' : `Last step: ${job.action}${job.error ? ' (failed)' : ''}`}</summary>
        <pre class="log">{job.log.join('\n')}</pre>
      </details>
    {/if}
  {/if}
</div>

{#snippet stepOut(steps: string[])}
  {#if here && steps.includes(here)}
    {#if err}<div class="banner danger" role="alert"><span class="ic"><I.Problem /></span><span>{err}</span></div>{/if}
    {#if job?.log.length && job.action === here}
      <details class="steplog" open>
        <summary>{running ? 'Working…' : job.error ? 'Failed: the log' : 'Done: the log'}</summary>
        <pre class="log">{job.log.join('\n')}</pre>
      </details>
    {/if}
  {/if}
{/snippet}

<style>
  .page { padding: var(--space-7) max(var(--space-6), env(safe-area-inset-left, 0px)); display: flex; flex-direction: column; gap: var(--space-5); max-width: 1020px; }
  h2 { margin: 0; font-size: var(--t-heading); font-weight: 600; }
  h3 { margin: 0; font-family: var(--font-display); font-size: var(--t-panel); }
  .top { align-items: center; }
  .spacer { flex: 1; }
  .row { display: flex; gap: var(--space-4); align-items: center; flex-wrap: wrap; }
  .adds { margin: var(--space-2) 0; }
  .steplog { margin-top: var(--space-3); }
  .adds .row { margin-top: var(--space-2); }
  .addsview { margin: var(--space-3) 0 var(--space-4); }
  .adds p, .adds ul { margin: 0; }
  .adds ul { padding-left: var(--space-6); }
  .steps { margin: 0; padding-left: var(--space-6); display: flex; flex-direction: column; gap: var(--space-5); }
  .steps > li { border: 1px solid var(--border); border-radius: var(--radius-lg); padding: var(--space-5); background: var(--bg-panel); display: flex; flex-direction: column; gap: var(--space-3); }
  .steps > li::marker { font-family: var(--font-mono); color: var(--ink-muted); }
  .steps > li.off, .next.off { opacity: .6; }
  .next { border: 1px solid var(--border); border-radius: var(--radius-lg); padding: var(--space-5); background: var(--bg-panel); display: flex; flex-direction: column; gap: var(--space-3); }
  .next h3 { display: flex; gap: var(--space-2); align-items: center; }
  .next p { margin: 0; }
  .sub { margin: 0; padding-left: var(--space-6); display: flex; flex-direction: column; gap: var(--space-4); }
  .sub > li { display: flex; flex-direction: column; gap: var(--space-2); }
  .held { display: flex; flex-direction: column; gap: var(--space-2); border-top: 1px solid var(--border); padding-top: var(--space-3); }
  h4 { margin: 0; font-size: var(--t-body); font-weight: 600; }
  .steps p { margin: 0; }
  .ver { width: 6em; font-family: var(--font-mono); }
  .reqs { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-2); }
  .reqs li { display: flex; gap: var(--space-3); align-items: center; flex-wrap: wrap; }
  .notes { display: flex; flex-direction: column; gap: var(--space-2); font-weight: 600; }
  .notes textarea { font-family: var(--font-mono); font-size: var(--t-small); font-weight: 400; }
  .log { max-height: 240px; overflow: auto; font-family: var(--font-mono); font-size: var(--t-caption); background: var(--bg-sunken); padding: var(--space-4); border-radius: var(--radius-sm); margin: 0; }
  .warn { color: var(--status-draft); }
  .small { font-size: var(--t-small); }
</style>
