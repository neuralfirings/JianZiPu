<script lang="ts">
  // Above Glyphs > Glossary: where the glossary is kept and whether the font page has it.
  // The glossary is saved online, apart from the font (lib/glossaryStore.ts): an admin's Save makes a
  // new version, Review and publish shows what would go on the page and, once confirmed, puts the saved one on jianzipufont.com, History brings an older one
  // back. Everyone else's glossary changes stay in their draft until an admin keeps them in Review.
  import * as I from '$lib/icons';
  import { app } from '$lib/state.svelte';
  import { hosted } from '$lib/hosted.svelte';
  import { candidateToRefresh, listVersions, offeredCandidate, publishCandidate, previewPage, type GlossaryVersion, type Rendered } from '$lib/glossaryStore';
  import { api } from '$lib/api';
  import { publishedDrafts, type PageDraft, type Undrawn } from '$lib/glossaryDrafts';
  import { allRequests, STATUS_LABEL, type ChangeRequest } from '$lib/requests';

  let { onnotice }: { onnotice: (text: string) => void } = $props();

  let dialog = $state<null | 'publish' | 'history'>(null);
  let busy = $state(false);
  let problem = $state<string | null>(null);
  let rendered = $state<Rendered | null>(null);
  /** The waiting rows drawn as drafts for the page, and the ones that couldn't be. */
  let drafts = $state<PageDraft[]>([]);
  let undrawn = $state<Undrawn[]>([]);
  /** Each draft's badges: on the page as a draft now or
   *  new to it, and the Change Requests (still open) that hold its glyph. */
  let draftOnPage = $state<Set<string>>(new Set());
  let inRequests = $state<Record<string, { title: string; status: string }[]>>({});
  let nNew = $derived(drafts.filter((d) => !draftOnPage.has(d.id)).length);
  /** The ones that go on as Not yet available: their glyph's drawing was rejected, or its spelling. */
  let nWaits = $derived(drafts.filter((d) => d.waits).length);
  let nCr = $derived(drafts.filter((d) => inRequests[d.id]).length);
  let versions = $state<GlossaryVersion[]>([]);

  const when = (iso: string) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  let v = $derived(app.glossaryVersion);
  let live = $derived(app.glossaryPublished);
  /** The saved glossary is the one on the page. */
  let onPage = $derived(!!v && !!live && v.id === live.id);
  const title = (sid: string) => app.glossarySections.find((s) => s.id === sid)?.title || sid;

  async function openPublish() {
    dialog = 'publish'; problem = null; rendered = null; drafts = []; undrawn = [];
    if (app.glossaryDirty || !v) return;
    busy = true;
    try {
      const r = await app.renderGlossary();
      if (!r.ok) { problem = r.error ?? "The glossary couldn't be written for the page."; return; }
      // the rows the font can't type yet go on the page as drafts, drawn here
      const d = await app.glossaryDrafts({ rows: app.glossary, layout: app.glossaryLayout }, r.waiting);
      drafts = d.drafts; undrawn = d.undrawn;
      const url = hosted.config?.supabase_url;
      const [before, reqs] = url && drafts.length
        ? await Promise.all([publishedDrafts(url), hosted.client ? allRequests(hosted.client).catch(() => [] as ChangeRequest[]) : Promise.resolve([] as ChangeRequest[])])
        : [[], [] as ChangeRequest[]];
      draftOnPage = new Set(drafts.filter((d) => before.some((b) => b.id === d.id)).map((d) => d.id));
      const open = reqs.filter((r) => r.status === 'sent' || r.status === 'in_review' || r.status === 'in_next' || r.status === 'in_candidate');
      inRequests = Object.fromEntries(drafts.map((d) => [d.id, open.filter((r) => d.glyphs.some((g) => g in (r.bundle.svgs ?? {})))
        .map((r) => ({ title: r.title, status: STATUS_LABEL[r.status] }))]).filter(([, l]) => (l as unknown[]).length));
      rendered = r;
    } catch (e) { problem = `Couldn't reach the Builder: ${(e as Error).message}`; }
    finally { busy = false; }
  }
  async function saveFirst() {
    busy = true;
    try { if (await app.saveGlossaryNow()) await openPublish(); else if (!app.glossaryConflict) problem = app.error ?? "The glossary couldn't be saved."; }
    finally { busy = false; }
  }
  async function publish() {
    if (!rendered) return;
    busy = true; problem = null;
    try {
      await app.publishGlossary(rendered, drafts);
      const rc = await refreshCandidate();
      dialog = null;
      onnotice('Glossary published: jianzipufont.com shows it within a minute or so' + rc);
    } catch (e) { problem = (e as Error).message; }
    finally { busy = false; }
  }
  /** On the release branch whose last candidate the preview page (/vnext) offers: that page's glossary, written
   *  again with this branch's spellings (as Build candidate wrote it), so it shows this publish too. */
  async function refreshCandidate(): Promise<string> {
    const url = hosted.config?.supabase_url;
    if (!url || !hosted.client || !app.glossaryVersion) return '';
    const st = await api.releaseStatus().catch(() => null);      // the local Builder only
    const tag = candidateToRefresh(st?.git?.candidates, st?.git?.release ? await offeredCandidate(url) : null);
    if (!tag) return '';
    try {
      const r = await api.glossaryRender(app.glossary, app.glossaryLayout, true);
      if (!r.ok) throw new Error(r.error ?? "it couldn't be written");
      await publishCandidate(hosted.client, tag, { rows: app.glossary, layout: app.glossaryLayout }, r, app.glossaryVersion.id);
      return `, and ${previewPage().replace(/^https:\/\//, '')} (${tag}) too`;
    } catch (e) { return `. The release candidate's page (${tag}) wasn't written again: ${(e as Error).message}`; }
  }
  async function openHistory() {
    dialog = 'history'; problem = null; versions = [];
    busy = true;
    try { if (hosted.client) versions = await listVersions(hosted.client); }
    catch (e) { problem = (e as Error).message; }
    finally { busy = false; }
  }
  async function bringBack(id: number) {
    busy = true; problem = null;
    try {
      await app.restoreGlossary(id);
      dialog = null;
      onnotice(`Version ${id} is back as unsaved changes: Save keeps it, Undo takes it away`);
    } catch (e) { problem = (e as Error).message; }
    finally { busy = false; }
  }
</script>

<div class="gpub">
  {#if app.glossaryDirect}
    {#if app.glossaryDirty}
      <span class="pill draft"><I.Unsaved size={14} />Unsaved glossary changes</span>
    {:else if !v}
      <span class="pill info"><I.Draft size={14} />Not saved online yet</span>
    {:else if onPage}
      <span class="pill saved"><I.Check size={14} />On the font page</span>
    {:else}
      <span class="pill info"><I.Draft size={14} />Saved, not on the font page yet</span>
    {/if}
    <span class="muted small">
      {#if !v}This is the font files' copy of the glossary. Save puts it online as version 1; from then on it's edited here, apart from the font's releases.
      {:else}Version {v.id}{v.author ? ` by ${v.author}` : ''}, {when(v.created_at)}.
        {#if live && !onPage}The page has version {live.id}{live.published_at ? `, published ${when(live.published_at)}` : ''}.{:else if live?.published_at}Published {when(live.published_at)}.{:else if !live}Nothing is published yet: the page shows the glossary of its last release.{/if}{/if}
    </span>
    <span class="spacer"></span>
    <button onclick={openHistory} disabled={!v}>History…</button>
    <button onclick={openPublish} title={onPage && !app.glossaryDirty ? 'This version is on the page: publish it again, such as to draw its drafts again' : 'See what would go on jianzipufont.com, then publish it or cancel'}>Review and publish…</button>
  {:else if hosted.isHosted}
    <span class="pill info"><I.Draft size={14} />In your draft</span>
    <span class="muted small">Your glossary changes stay in your draft. Send them in a Change Request; an admin approves them and publishes the glossary.</span>
  {:else}
    <span class="pill info"><I.Info size={14} />The repository's copy</span>
    <span class="muted small">The glossary is kept online, apart from the font.
      {#if hosted.canSignIn}Sign in as an admin (on the Review screen) to edit and publish it. Until then, changes here go to site/glossary.json, the repository's copy, which the next release replaces with the published glossary.
      {:else}This Builder has no Supabase settings, so it shows site/glossary.json, the repository's copy, and Save writes that file.{/if}</span>
  {/if}
</div>

{#if app.glossaryDirect && app.carried && app.glossaryDirty}
  <div class="banner info carried"><span class="ic"><I.Info /></span>
    <span><strong>{app.carried.n} glossary {app.carried.n === 1 ? 'change' : 'changes'} from your draft {app.carried.n === 1 ? 'is' : 'are'} here as unsaved changes.</strong>
      The glossary used to be part of your draft; now it's saved on its own. Look them over, then <strong>Save</strong> to put them into the glossary (they stay in your draft until you do). Nothing is public until you publish.</span></div>
{/if}

{#if app.glossaryConflict}
  <div class="modal-bg" role="presentation">
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="gc-title">
      <h3 id="gc-title">The glossary was saved somewhere else</h3>
      <p>Another admin, or another tab, saved the glossary after you opened it here. Which one should stay? The other one stays in History either way.</p>
      <div class="row end">
        <button onclick={() => app.takeStoredGlossary()}>Load that version</button>
        <button class="primary" onclick={() => app.keepMyGlossary()}>Keep this one</button>
      </div>
    </div>
  </div>
{/if}

{#if dialog === 'publish'}
  <div class="modal-bg" role="presentation" onclick={(e) => { if (e.target === e.currentTarget && !busy) dialog = null; }}>
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="gp-title">
      <h3 id="gp-title">Review and publish the glossary</h3>
      {#if app.glossaryDirty || !v}
        <p>{v ? 'The glossary has unsaved changes.' : "The glossary isn't saved online yet."} Publishing puts the saved glossary on the font page, so save it first.</p>
        {#if problem}<div class="banner danger"><span class="ic"><I.Problem /></span> {problem}</div>{/if}
        <div class="row end"><button onclick={() => (dialog = null)} disabled={busy}>Cancel</button><button class="primary" onclick={saveFirst} disabled={busy}>{busy ? 'Saving…' : 'Save the glossary'}</button></div>
      {:else if busy && !rendered}
        <p class="muted">Writing the glossary as the page shows it…</p>
      {:else if rendered}
        <p>Version {v.id} goes on jianzipufont.com: <strong>{rendered.rows} rows</strong> typed in font {rendered.font}{drafts.length ? `, and ${drafts.length} more as drafts` : ''}. The page shows it within a minute or so. The font itself doesn't change.</p>
        {#if drafts.length}
          <div class="banner info"><span class="ic"><I.Info /></span>
            <div><strong>{drafts.length} {drafts.length === 1 ? 'row goes' : 'rows go'} on the next release's page as {drafts.length === 1 ? 'a draft' : 'drafts'}.</strong> The released font hasn't got their glyphs, so the page can't type them: on jianzipufont.com/vnext each shows as a faded row marked <em>Draft (not live yet)</em>, with a picture drawn from this Builder's glyphs, until a release has the glyph (jianzipufont.com itself leaves them out).
              {#if nWaits}<strong>{nWaits} of them {nWaits === 1 ? 'is' : 'are'} marked <em>Not yet available</em></strong>: you approved the row but not its glyph's drawing, or not how it's typed, so the page keeps its place and says what it waits for.{/if}
              Of these, {nNew} {nNew === 1 ? 'is' : 'are'} <strong>new</strong> to the page and {drafts.length - nNew} {drafts.length - nNew === 1 ? 'is a' : 'are'} <strong>draft{drafts.length - nNew === 1 ? '' : 's'} on the page</strong> already{nCr ? `; ${nCr} ${nCr === 1 ? 'has its glyph' : 'have their glyphs'} in a Change Request (sent, in review or in a release candidate)` : ''}.
              <details class="drafts"><summary>Show them</summary>
                <ul class="pics">{#each drafts as d (d.id)}<li>{#if d.svg}<img src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(d.svg)} alt="" />{:else}<span class="nopic" aria-hidden="true"></span>{/if}<span>{d.zh.split(' · ')[0]}<span class="muted small"> · {title(d.section)}</span><span class="badges">
                  {#if draftOnPage.has(d.id)}<span class="tag" data-tip="The page shows it as a draft already">draft on the page</span>
                  {:else}<span class="tag new" data-tip="Not on the page yet: this publish puts it there">new</span>{/if}
                  {#if d.waits}<span class="tag" data-tip={d.note}>not yet available</span>{/if}
                  {#if inRequests[d.id]}<span class="tag cr" data-tip={inRequests[d.id].map((r) => `"${r.title}" (${r.status})`).join(' · ')}>in a Change Request</span>{/if}
                </span></span></li>{/each}</ul>
              </details></div></div>
        {/if}
        {#if undrawn.length}
          <div class="banner draft"><span class="ic"><I.Warn /></span>
            <div><strong>{undrawn.length} waiting {undrawn.length === 1 ? "row can't" : "rows can't"} be drawn, so the page leaves {undrawn.length === 1 ? 'it' : 'them'} out</strong> until a release has the glyph.
              <ul class="wait">{#each undrawn as u}<li>{u.name} ({title(u.section)}): {u.why}</li>{/each}</ul></div></div>
        {/if}
        {#if rendered.problems.length}
          <div class="banner draft"><span class="ic"><I.Warn /></span>
            <div><strong>The glossary check has {rendered.problems.length === 1 ? 'a note' : `${rendered.problems.length} notes`}.</strong> You can publish all the same.
              <ul class="wait">{#each rendered.problems.slice(0, 8) as line}<li>{line}</li>{/each}{#if rendered.problems.length > 8}<li>and {rendered.problems.length - 8} more</li>{/if}</ul></div></div>
        {/if}
        {#if rendered.unlisted?.length}
          <div class="banner info"><span class="ic"><I.Info /></span>
            <div><strong>{rendered.unlisted.length} {rendered.unlisted.length === 1 ? 'glyph' : 'glyphs'} with spellings {rendered.unlisted.length === 1 ? "isn't" : "aren't"} listed</strong> (no row), such as a shorthand. That's fine: publish as usual.
              <details><summary>Show them</summary><ul class="wait">{#each rendered.unlisted as line}<li>{line}</li>{/each}</ul></details></div></div>
        {/if}
        {#if problem}<div class="banner danger"><span class="ic"><I.Problem /></span> {problem}</div>{/if}
        <div class="row end"><button onclick={() => (dialog = null)} disabled={busy}>Cancel</button><button class="primary" onclick={publish} disabled={busy}>{busy ? 'Publishing…' : 'Publish glossary'}</button></div>
      {:else}
        <div class="banner danger"><span class="ic"><I.Problem /></span> {problem ?? "The glossary couldn't be written for the page."}</div>
        <div class="row end"><button onclick={() => (dialog = null)}>Close</button></div>
      {/if}
    </div>
  </div>
{/if}

{#if dialog === 'history'}
  <div class="modal-bg" role="presentation" onclick={(e) => { if (e.target === e.currentTarget && !busy) dialog = null; }}>
    <div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="gh-title">
      <h3 id="gh-title">The glossary's history</h3>
      <p class="muted small">Every Save is a version. Bringing one back makes it your unsaved changes; nothing is lost, and Save makes it the newest version.</p>
      {#if problem}<div class="banner danger"><span class="ic"><I.Problem /></span> {problem}</div>{/if}
      {#if busy && !versions.length}<p class="muted">Loading…</p>{/if}
      <ol class="versions">
        {#each versions as x (x.id)}
          <li>
            <span class="mono">{x.id}</span>
            <span class="what">{x.note || 'saved'}<span class="muted small"> · {x.author || 'someone'}, {when(x.created_at)}</span></span>
            {#if x.id === live?.id}<span class="pill saved"><I.Check size={12} />on the page</span>{:else if x.published_at}<span class="tag">published {when(x.published_at)}</span>{/if}
            {#if x.id === v?.id}<span class="tag">now</span>{:else}<button class="sm" onclick={() => bringBack(x.id)} disabled={busy}>Bring back</button>{/if}
          </li>
        {/each}
      </ol>
      <div class="row end"><button onclick={() => (dialog = null)}>Close</button></div>
    </div>
  </div>
{/if}

<style>
  .gpub { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; padding: var(--space-3) var(--space-4); margin-bottom: var(--space-4); border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-panel); }
  .gpub .spacer { flex: 1; }
  .gpub .muted { flex: 1 1 320px; min-width: 0; }
  .carried { margin-bottom: var(--space-4); }
  .drafts summary { cursor: pointer; color: var(--link); margin-top: var(--space-2); }
  .pics { list-style: none; margin: var(--space-3) 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: var(--space-3); max-height: 40vh; overflow: auto; }
  .pics li { display: flex; align-items: center; gap: var(--space-3); min-width: 0; }
  .badges { display: flex; flex-wrap: wrap; gap: var(--space-1); margin-top: var(--space-1); }
  .tag.new { color: var(--status-saved); border-color: currentColor; }
  .tag.cr { color: var(--status-info); border-color: currentColor; }
  .pics img { height: 40px; width: auto; max-width: 64px; flex: none; }
  .nopic { width: 40px; height: 40px; flex: none; border: 1px dashed var(--border-strong); border-radius: var(--radius-sm); }
  .wait { margin: var(--space-2) 0 0; padding-left: var(--space-5); font-size: var(--t-small); }
  .modal.wide { width: min(720px, 94vw); }
  .versions { list-style: none; margin: var(--space-3) 0; padding: 0; max-height: 50vh; overflow: auto; border-top: 1px solid var(--border); }
  .versions li { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-2) 0; border-bottom: 1px solid var(--border); }
  .versions .mono { font-family: var(--font-mono); width: 3em; text-align: right; color: var(--ink-muted, inherit); }
  .versions .what { flex: 1; min-width: 0; }
  .row.end { display: flex; justify-content: flex-end; gap: var(--space-3); margin-top: var(--space-4); }
</style>
