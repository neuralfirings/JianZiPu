<script lang="ts" module>
  import type { UpcomingRow } from '$lib/upcoming';
  // the coming characters, read once for every glyph panel (and again after a link changes them)
  let cache: Promise<UpcomingRow[]> | null = null;
</script>

<script lang="ts">
  // In a glyph's panel (Glyphs), for admins: the coming character this glyph draws. A coming character is a
  // character the font page lists as on its way (made from a visitor's request in Review › Feedback, kept in
  // Review › Glossary drafts). Linking says this glyph is it: the page then shows the coming character and the
  // glyph's glossary draft as one row (the glossary's words and this drawing, under the coming character's
  // link, so its comments stay with it), Feedback counts its requests as Drafted, and releases move it on.
  import * as I from '$lib/icons';
  import { app } from '$lib/state.svelte';
  import { hosted } from '$lib/hosted.svelte';
  import { pilot } from '$lib/pilot.svelte';
  import { allUpcoming, linkPatch, stageLabel, unlinkPatch, updateUpcoming } from '$lib/upcoming';
  import { isWord } from '$lib/glossary';
  import SearchPick, { type Choice } from './SearchPick.svelte';

  let { glyph }: { glyph: string } = $props();

  let rows = $state<UpcomingRow[] | null>(null);
  let err = $state<string | null>(null);
  let picking = $state(false);
  let pick = $state('');
  let busy = $state(false);
  $effect(() => {
    if (!hosted.client || !hosted.isAdmin) return;
    cache ??= allUpcoming(hosted.client);
    cache.then((r) => (rows = r), (e) => { err = (e as Error).message; rows = []; cache = null; });
  });
  let open = $derived((rows ?? []).filter((r) => r.stage !== 'released'));
  let linked = $derived(open.filter((r) => (r.glyphs ?? []).includes(glyph)));
  const title = (sid: string | null) => (sid ? app.glossarySections.find((x) => x.id === sid)?.title || sid : 'no section yet');
  let choices = $derived<Choice[]>(open.filter((r) => !linked.includes(r)).map((r) => ({
    value: r.id, label: `${r.zh || '(no 中文)'}${r.pinyin ? ` · ${r.pinyin}` : ''}`, note: `${r.id} · ${stageLabel(r)}`,
    search: `${r.id} ${r.ascii ?? ''} ${title(r.section)}`
  })));
  /** Where the glyph's own glossary row is: the section a coming character with none takes, and the row above it. */
  function place(): { section: string; after: string | null } | null {
    for (const [section, list] of Object.entries(app.glossary)) {
      const i = list.findIndex((r) => !isWord(r) && r.glyph === glyph);
      if (i < 0) continue;
      const above = list[i - 1];
      return { section, after: above ? (isWord(above) ? above.word : app.charOf(above.glyph) || null) : null };
    }
    return null;
  }
  function refresh(saved: UpcomingRow) {
    rows = (rows ?? []).map((r) => (r.id === saved.id ? saved : r));
    cache = Promise.resolve(rows);
  }
  async function link() {
    const r = open.find((x) => x.id === pick);
    if (!r || !hosted.client) return;
    busy = true; err = null;
    try {
      const where = place();
      refresh(await updateUpcoming(hosted.client, r.id, linkPatch(r, glyph, where)));
      picking = false; pick = '';
      const zh = r.zh.split(' · ')[0];
      pilot.say(r.section || where
        ? `${glyph} draws the coming ${zh} now. Review and publish shows them on the font page as one row, with this drawing.`
        : `${glyph} draws the coming ${zh} now. Neither has a section yet: give ${glyph} a row in Glyphs › Glossary, or ${zh} a section in Review › Glossary drafts, to show it on the page.`);
    } catch (e) { err = (e as Error).message; }
    finally { busy = false; }
  }
  async function unlink(r: UpcomingRow) {
    if (!hosted.client) return;
    busy = true; err = null;
    try { refresh(await updateUpcoming(hosted.client, r.id, unlinkPatch(r, glyph))); pilot.say(`${glyph} no longer draws the coming ${r.zh.split(' · ')[0]}.`); }
    catch (e) { err = (e as Error).message; }
    finally { busy = false; }
  }
</script>

{#if hosted.isAdmin && hosted.client}
  <div class="colh gl">Coming character</div>
  <div class="coming">
    {#each linked as r (r.id)}
      <div class="row"><span>Draws the coming <strong>{r.zh.split(' · ')[0]}</strong> <span class="muted small">({r.id} · {stageLabel(r)} · {title(r.section)})</span></span>
        <button class="sm quiet" onclick={() => unlink(r)} disabled={busy}>Unlink</button></div>
    {/each}
    {#if rows === null}<span class="muted small">Loading…</span>
    {:else if picking}
      <div class="row">
        <SearchPick id="cl-{glyph}" bind:value={pick} {choices} label="Coming character this glyph draws" placeholder="Choose a coming character…" search="Search by 中文, pinyin or id" autoopen />
        <button class="sm" onclick={link} disabled={!pick || busy}>Link</button>
        <button class="sm quiet" onclick={() => { picking = false; pick = ''; }}>Cancel</button>
      </div>
      <p class="muted small">A coming character is one the font page lists as on its way, usually from a visitor's request. Linking says this glyph draws it: the page shows them as one row (the glossary's words and this drawing) once you Review and publish the glossary, its requests count as Drafted in Feedback, and releases move it on. One with no section takes this glyph's glossary section.</p>
    {:else if !linked.length}
      <button class="sm" onclick={() => (picking = true)} disabled={!open.length}><I.Link size={14} /> Link to a coming character…</button>
    {/if}
    {#if err}<p class="small bad"><I.Problem size={12} /> {err}</p>{/if}
  </div>
{/if}

<style>
  .coming { display: flex; flex-direction: column; gap: var(--space-2); align-items: flex-start; }
  .row { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; width: 100%; }
</style>
