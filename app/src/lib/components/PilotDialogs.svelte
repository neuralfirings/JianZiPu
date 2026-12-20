<script lang="ts">
  // The hosted pilot's dialogs (docs/PILOT-UX.md): welcome note, Export / Discard my draft,
  // "saved somewhere else", and bringing the font's updates into the draft.
  import * as I from '$lib/icons';
  import { goto } from '$app/navigation';
  import { hosted } from '$lib/hosted.svelte';
  import type { Item } from '$lib/merge';
  import { app } from '$lib/state.svelte';
  import { day, dismissUpdate, downloadZip, fontName, hhmm, markWelcomed, pilot } from '$lib/pilot.svelte';
  import { glossaryWhat, updateSummary } from '$lib/merge';
  import SvgText from './SvgText.svelte';
  import ReviewView from './ReviewView.svelte';
  import GlossaryRowsDiff from './GlossaryRowsDiff.svelte';
  import { metaSummary, titlesSummary } from '$lib/glossary';
  import { choosable, LINE_HELP, lineTitle, lineWithDate, type LineName } from '$lib/lines';

  const close = () => { pilot.dialog = null; pilot.line = null; seeing = false; };
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  let counts = $derived(pilot.dialog === 'discard' || pilot.dialog === 'export' ? app.draftCounts : null);
  const latest = $derived(fontName(app.line));    // "3.200", or "the font of 21 Oct": where Discard starts again

  function exportZip() {
    downloadZip(app.bundle());
    close();
  }
  async function discard() {
    close();
    await app.discardDraft();
    pilot.say(`Your draft is gone. You're starting again from ${latest}.`);
  }

  // ---- update to the font
  let items = $state<Item[]>([]);
  let keep = $state<Record<string, boolean>>({});
  let showAuto = $state(false);
  // the line the dialog brings in: the draft's own (its updates), or another one chosen above (moving the draft)
  const target = $derived<LineName>(pilot.line ?? app.lineName);
  const moving = $derived(target !== app.lineName);
  const lineChoices = $derived(hosted.isHosted ? choosable(app.lines, app.lineName) : []);
  let loading = $state(false);
  let loadError = $state<string | null>(null);
  $effect(() => {
    if (pilot.dialog !== 'update') return;
    const to = target;
    loadError = null;
    loading = !app.lineData[to];
    app.loadLine(to).then(() => {
      if (pilot.dialog !== 'update' || (pilot.line ?? app.lineName) !== to) return;
      const its = app.fontUpdate(to);
      items = its;
      keep = Object.fromEntries(its.map((i) => [i.id, !i.conflict]));   // conflicts: Keep mine
    }, (e) => {
      items = [];
      loadError = (e as Error).message;
    }).finally(() => (loading = false));
  });
  let conflicts = $derived(items.filter((i) => i.conflict));
  /** See the changes: what the line changed since the draft started, as Review shows a draft (drawings before /
   *  after, spellings in a table, areas and spacing). The same comparison as the items: the draft's base (a glyph it
   *  never touched at the line's file) beside the line now. Read-only. */
  let seeing = $state(false);
  const changes = $derived(seeing ? app.lineChanges(target) : null);
  /** The banner's See the changes: what the draft's line changed, the view alone. */
  const lineChanges = $derived(pilot.dialog === 'changes' ? app.lineChanges() : null);
  let auto = $derived(items.filter((i) => !i.conflict));
  const toTitle = $derived(lineTitle(app.lines[target] ?? { line: target, version: null }));
  async function update() {
    const to = target, label = moving ? `Move my draft to ${toTitle}` : app.bringLabel;
    if (!moving && !items.length) return close();
    close();
    const r = await app.updateToFont(items, keep, label, to);
    pilot.updateDismissed = true;
    pilot.line = null;
    const parts = [...(r.came ? [`${plural(r.came, 'change')} came in`] : []), ...(r.kept ? [`you kept yours in ${plural(r.kept, 'place')} you both changed`] : [])];
    const said = parts.join('; ');
    pilot.say(`${moving ? `Your draft is on ${toTitle} now.` : "Your draft has the font's updates now."}${said ? ` ${said[0].toUpperCase()}${said.slice(1)}.` : ''}`, { undo: true });
  }
  // "the 21 Oct font your draft started from"
  const started = $derived(`the ${app.draftBase?.version.date ? `${day(app.draftBase.version.date)} ` : ''}font your draft started from`);
  const what = (i: Item) => (i.kind === 'design' ? i.label : i.kind === 'spelling' ? `${i.key} spellings` : i.kind === 'glossary' || i.kind === 'glossary-row' ? `the glossary's ${glossaryWhat(i)}` : i.kind === 'glossary-titles' ? "the glossary's section titles" : i.kind === 'glossary-footer' ? "the glossary's footnotes" : `glyph ${i.key}`);
</script>

{#if pilot.dialog}
  <div class="modal-bg" role="presentation" onclick={close}>
    <div class="modal" class:wide={(pilot.dialog === 'update' && !!changes) || pilot.dialog === 'changes'} role="dialog" aria-modal="true" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={(e) => e.key === 'Escape' && close()}>
      {#if pilot.dialog === 'welcome'}
        <h3>Welcome, {hosted.firstName || 'and thank you'}</h3>
        <p>Thank you for testing the JianZiPu Font Builder. Three things to know:</p>
        <ol class="three">
          <li><b>This is your own draft.</b> Change anything: glyphs, how they're typed, how words are laid out. Nothing you do changes the real font or anyone else's work.</li>
          <li><b>It saves itself</b> every 30 seconds, and when you press Save. <I.Undo class="inl" aria-label="Undo" /> undoes a step.</li>
          <li><b>Tell us what you think.</b> Confusing, broken or lovely: Feedback (top right) takes a minute. To share your work itself, <I.More class="inl" aria-label="More" /> → Export my draft.</li>
        </ol>
        <p class="muted small">Good places to start: Build & test (type a few words), then Glyphs → open a glyph → Edit.</p>
        <div class="row end">
          <button onclick={() => { markWelcomed(hosted.user!.id); close(); goto('/test?view=text'); }}>Open Build & test</button>
          <button class="primary" onclick={() => { markWelcomed(hosted.user!.id); close(); }}>Start</button>
        </div>
      {:else if pilot.dialog === 'export'}
        <h3>Export your draft</h3>
        <p>One .zip with everything in your draft. Send it to Nancy, or keep it as a backup: <I.More class="inl" aria-label="More" /> → Import opens it again.</p>
        {#if counts}<p class="muted">{plural(counts.glyphs, 'glyph')} · {plural(counts.spellings, 'spelling')} · {plural(counts.design, 'design item')}, with design.json and components.csv.</p>{/if}
        {#if app.dirty}<p class="muted small">Includes unsaved edits too ({app.unsavedCount} right now), so what you download is what you see.</p>{/if}
        <div class="row end">
          <button onclick={close}>Cancel</button>
          <button class="primary" onclick={exportZip}>Download .zip</button>
        </div>
      {:else if pilot.dialog === 'discard'}
        <h3>Discard your draft?</h3>
        <p>This deletes your draft and starts you again from {latest}.
          {#if counts}You'd lose {plural(counts.glyphs, 'glyph')}, {plural(counts.spellings, 'spelling')} and {plural(counts.design, 'design change')}.{/if} It can't be undone.</p>
        <p class="muted small">Want to keep a copy? Export it first.</p>
        <div class="row end">
          <button onclick={() => (pilot.dialog = 'export')}>Export first</button>
          <button onclick={close}>Cancel</button>
          <button class="danger" onclick={discard}>Discard my draft</button>
        </div>
      {:else if pilot.dialog === 'changes'}
        <h3>What {lineTitle(app.line ?? { line: app.lineName, version: null })} changed since your draft started</h3>
        {#if lineChanges}
          <ReviewView bundle={lineChanges} mode="sent" name={lineTitle(app.line ?? { line: app.lineName, version: null })} after={lineTitle(app.line ?? { line: app.lineName, version: null })}
            empty="Nothing to show: the changes are in what your draft already has." />
        {:else}
          <p class="muted">Loading…</p>
        {/if}
        <div class="row end"><button onclick={close}>Close</button></div>
      {:else if pilot.dialog === 'update'}
        <h3>{moving ? `Move your draft to ${toTitle}` : app.lineName === 'next' ? 'Bring Next into your draft' : app.newRelease && app.line?.version ? `Bring ${app.line.version} into your draft` : "Bring the font's updates into your draft"}</h3>
        {#if lineChoices.length > 1}
          <div class="lines" role="group" aria-label="The font your draft is on">
            {#each lineChoices as l (l.line)}
              <button class="chip" aria-pressed={target === l.line} onclick={() => (pilot.line = l.line)}>
                {lineWithDate(l)}{#if l.line === app.lineName} <span class="tag">yours</span>{/if}
              </button>
            {/each}
          </div>
          <p class="muted small">{LINE_HELP[target]}</p>
        {/if}
        {#if loading}
          <p class="muted">Loading {toTitle}…</p>
        {:else if loadError}
          <div class="banner danger"><span class="ic"><I.Warn /></span><span>{loadError}</span></div>
        {:else if !items.length}
          <p>{moving ? `${toTitle} has the same font as yours: your draft moves over as it is.` : `Your draft already has everything the font changed since ${started}.`}</p>
        {:else if moving}
          <p>{toTitle} differs from {started} in {plural(items.length, 'place')}: {updateSummary(items)}.
            {auto.length} {auto.length === 1 ? 'is' : 'are'} in things you didn't change: they come in on their own.
            {#if conflicts.length}{conflicts.length} {conflicts.length === 1 ? 'is something' : 'are things'} you both changed: choose <b>Keep mine</b> or <b>Take the font's</b>.{/if}</p>
        {:else}
          <p>The font has {plural(items.length, 'change')} since {started}: {updateSummary(items)}.
            {auto.length} {auto.length === 1 ? 'is' : 'are'} in things you didn't change: they come in on their own.
            {#if conflicts.length}{conflicts.length} {conflicts.length === 1 ? 'is something' : 'are things'} you both changed: choose <b>Keep mine</b> or <b>Take the font's</b>.{/if}</p>
        {/if}
        <p class="muted">Your own changes stay in your draft. From then on, Your changes lists what your draft does differently from the font as it is now.</p>
        {#if conflicts.length}
          <div class="conflicts">
            {#each conflicts as it (it.id)}
              <div class="cf">
                <div class="row"><b>{what(it)}</b> <span class="badge">both changed</span></div>
                {#if it.kind === 'glyph'}
                  <div class="row pics">
                    <SvgText text={it.current} size={72} label="yours" />
                    <SvgText text={it.theirs} size={72} label="the font's new one" />
                    <SvgText text={it.base} size={72} label="the font's old one" />
                  </div>
                {:else if it.kind === 'spelling'}
                  <table class="cells"><tbody>
                    {#each it.fields.filter((f) => f.conflict) as f}<tr><th>{f.field}</th><td>yours: {f.current || '—'}</td><td>the font's: {f.theirs || '—'}</td></tr>{/each}
                  </tbody></table>
                {:else if it.kind === 'glossary-row'}
                  <GlossaryRowsDiff typing={app.typing} columns={[{ title: 'yours', rows: it.current ? [it.current] : [] }, { title: "the font's", rows: it.theirs ? [it.theirs] : [] }]} />
                {:else if it.kind === 'glossary'}
                  {#if it.meta}<p class="muted small">{metaSummary(it.meta.base, it.meta.theirs).join(' · ')}</p>{/if}
                  <GlossaryRowsDiff typing={app.typing} columns={[{ title: 'yours', rows: it.current }, { title: "the font's", rows: it.theirs }]} />
                {:else if it.kind === 'glossary-titles'}
                  <p class="muted small">{titlesSummary(it.base, it.theirs).join(' · ')}</p>
                {:else if it.kind === 'glossary-footer'}
                  <p class="muted small">The glossary's footnotes: yours and the font's differ.</p>
                {:else}
                  <p class="muted small">{it.summary.join(' · ')}</p>
                  {#if it.unit.type === 'layout'}<p class="muted small">A word type is one item: you keep one side whole. Export first if you want both and redo one by hand.</p>{/if}
                {/if}
                <div class="row">
                  <button class:on={!keep[it.id]} onclick={() => (keep = { ...keep, [it.id]: false })}>Keep mine</button>
                  <button class:on={keep[it.id]} onclick={() => (keep = { ...keep, [it.id]: true })}>Take the font's</button>
                </div>
              </div>
            {/each}
          </div>
        {/if}
        {#if auto.length}
          <button class="link" onclick={() => (showAuto = !showAuto)}>{#if showAuto}<I.Unfolded size={14} />{:else}<I.Folded size={14} />{/if} {plural(auto.length, 'change')} that come in on their own</button>
          {#if showAuto}<ul class="auto">{#each auto as it}<li>{what(it)}{#if it.kind === 'design'} <span class="muted">· {it.summary.join(', ')}</span>{/if}</li>{/each}</ul>{/if}
        {/if}
        {#if items.length}
          <button class="link" onclick={() => (seeing = !seeing)} aria-expanded={seeing}>{#if seeing}<I.Unfolded size={14} />{:else}<I.Folded size={14} />{/if} See the changes: each drawing before and after, the spellings in a table</button>
          {#if changes}<div class="changes"><ReviewView bundle={changes} mode="sent" name={toTitle} after={toTitle} empty="Nothing to show: the changes are in what your draft already has." /></div>{/if}
        {/if}
        <div class="row end">
          <button onclick={() => (pilot.dialog = 'export')}>Export my draft first</button>
          <button onclick={() => { if (!moving) dismissUpdate(hosted.user?.id, app.latestRelease); pilot.line = null; close(); }}>{moving ? 'Cancel' : 'Not now'}</button>
          <button class="primary" disabled={loading || !!loadError} onclick={update}>{moving ? `Move to ${toTitle}` : items.length ? 'Bring them in' : 'Done'}</button>
        </div>
      {/if}
    </div>
  </div>
{/if}

{#if app.savedElsewhere}
  <div class="modal-bg" role="presentation">
    <div class="modal" role="dialog" aria-modal="true">
      <h3>Your draft was saved somewhere else</h3>
      <p>{app.savedElsewhere === 'deleted'
        ? 'Another tab or computer discarded your draft after you opened it here. Which one should stay?'
        : `Another tab or computer saved your draft at ${hhmm(app.savedElsewhere)}, after you opened it here. Which one should stay?`}</p>
      <div class="row end">
        <button onclick={exportZip}>Export this one first</button>
        <button onclick={() => app.takeStoredDraft()}>{app.savedElsewhere === 'deleted' ? 'Start from the font' : `Load the ${hhmm(app.savedElsewhere)} version`}</button>
        <button class="primary" onclick={() => app.save(true)}>Keep this one</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .modal-bg { padding: var(--space-6); }
  .changes { border-top: 1px solid var(--border); padding-top: var(--space-4); }
  .modal { padding: var(--space-7); width: 100%; max-width: 600px; max-height: 90vh; overflow: auto; display: flex; flex-direction: column; gap: var(--space-5); }
  .modal.wide { max-width: 1000px; }
  h3 { margin: 0; font-size: var(--t-panel); font-weight: 600; }
  p { margin: 0; line-height: 1.5; }
  .three { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: var(--space-4); line-height: 1.5; }
  .end { justify-content: flex-end; flex-wrap: wrap; }
  .small { font-size: var(--t-small); }
  .conflicts { display: flex; flex-direction: column; gap: var(--space-4); }
  .cf { border: 1px solid var(--status-draft); border-radius: var(--radius-md); padding: var(--space-5); display: flex; flex-direction: column; gap: var(--space-4); }
  .pics { gap: var(--space-5); align-items: flex-start; }
  .badge { font-size: var(--t-caption); padding: 1px 6px; border-radius: 8px; background: var(--bg-hover); color: var(--status-draft); }
  button.on { background: var(--sel-bg); color: var(--ink); border-color: var(--link); }
  .cells { border-collapse: collapse; font-size: var(--t-small); }
  .cells th, .cells td { border: 1px solid var(--border); padding: 2px 8px; text-align: left; }
  .lines { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  .link { border: 0; background: none; color: var(--link); padding: 0; height: auto; text-align: left; }
  .auto { margin: 0; padding-left: 20px; font-size: var(--t-small); }
</style>
