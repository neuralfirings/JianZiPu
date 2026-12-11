<script lang="ts">
  // Review › Feedback › Email them an update: the update to one person on the messages the menus leave, as an HTML email
  // (lib/feedback.ts updateEmail): a card per message with where it stands, its example drawn in the font chosen, its
  // glossary row's link and your comments. Copy email puts the examples' pictures on the web (email apps don't load the
  // font) and copies the email; paste it into a new message, which Open your email app starts, to them, with its subject.
  import * as I from '$lib/icons';
  import { hosted } from '$lib/hosted.svelte';
  import { pilot } from '$lib/pilot.svelte';
  import { recipientOf, recipientsOf, updateEmail, UPDATE_SUBJECT, type Feedback } from '$lib/feedback';
  import { drawExample, NEXT, STABLE, uploadExample, type FontChoice } from '$lib/feedbackFonts';
  import { rowNamed, rowUrl } from '$lib/feedbackRows';
  import { app } from '$lib/state.svelte';
  import { onMount } from 'svelte';

  let { list, picked = false, font, family, onclose }: { list: Feedback[]; picked?: boolean; font: FontChoice; family: string | null; onclose: () => void } = $props();

  /** Where a glossary row's link goes: the font page in the chosen font's release (a candidate's: the next release's page). */
  // svelte-ignore state_referenced_locally
  let page = $state(font.key === 'stable' ? STABLE.page : NEXT.page);   // the font chosen when it opened; yours to change
  type Pic = { blob: Blob; url: string; width: number; height: number };
  let pics = $state<Record<string, Pic>>({});
  let drawing = $state(true);
  let copying = $state(false);
  let err = $state<string | null>(null);
  let examples = $derived([...new Set(list.map((f) => f.example?.trim() ?? '').filter(Boolean))]);
  const row = (id: string) => { const r = rowNamed(app.glossary, app.typing, id); return r ? { label: r.label, url: rowUrl(page, id) } : null; };
  let preview = $derived(updateEmail(list, { row, image: (ex) => (pics[ex] ? { src: pics[ex].url, width: pics[ex].width, height: pics[ex].height } : null) }));
  let to = $derived(recipientOf(list));
  let everyone = $derived(recipientsOf(list));

  onMount(() => {
    void (async () => {
      try {
        if (family) for (const ex of examples) { const d = await drawExample(ex, family); pics = { ...pics, [ex]: { ...d, url: URL.createObjectURL(d.blob) } }; }
      } catch (e) { err = (e as Error).message; } finally { drawing = false; }
    })();
    return () => { for (const p of Object.values(pics)) URL.revokeObjectURL(p.url); };
  });

  /** Copy the email: `rich` as an email (paste it into a new message), else its HTML code. */
  async function copy(rich: boolean) {
    err = null;
    copying = true;
    try {
      const url = hosted.config?.supabase_url;
      const up: Record<string, { src: string; width: number; height: number }> = {};
      for (const [ex, p] of Object.entries(pics)) {
        if (!hosted.client || !url) throw new Error('Sign in to put the examples\' pictures on the web.');
        up[ex] = { src: await uploadExample(hosted.client, url, p.blob), width: p.width, height: p.height };
      }
      const mail = updateEmail(list, { row, image: (ex) => up[ex] ?? null });
      if (rich) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([mail.html], { type: 'text/html' }), 'text/plain': new Blob([mail.text], { type: 'text/plain' })
        })]);
        pilot.say(`Copied the email${examples.length ? ', its examples drawn' : ''}: paste it into a new message to ${to}.`);
      } else {
        await navigator.clipboard.writeText(mail.html);
        pilot.say('Copied the email\'s HTML code.');
      }
    } catch (e) {
      err = (e as Error).message;
    } finally {
      copying = false;
    }
  }
</script>

<div class="modal-bg" role="presentation" onclick={onclose}>
  <div class="modal mail" role="dialog" aria-modal="true" aria-labelledby="fbm-title" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={(e) => { if (e.key === 'Escape') onclose(); }}>
    <div class="mhead">
      <h2 id="fbm-title">Email {to ?? 'them'} an update</h2>
      <span class="spacer"></span>
      <button class="quiet sm" onclick={onclose} data-tip="Close" aria-label="Close"><I.Close /></button>
    </div>
    <p class="muted small">{list.length} {list.length === 1 ? 'message' : 'messages'}, oldest first: {picked ? 'the rows ticked in the table' : 'the ones the menus show'}. Examples are drawn in {font.label}. Fill in Example and Comments in the table, then come back here.</p>
    <label class="small">Glossary links go to
      <select id="fbm-page" bind:value={page}>
        <option value={STABLE.page}>jianzipufont.com: the released glossary</option>
        <option value={NEXT.page}>jianzipufont.com/vnext: the next release's</option>
      </select>
    </label>
    {#if everyone.length > 1}<div class="banner draft"><span class="ic"><I.Warn /></span><span>These are from {everyone.length} people ({everyone.join(', ')}), and each would read the others' messages: the email is addressed to {to} only. Tick only one person's rows for each email.</span></div>{/if}
    {#if !everyone.length}<div class="banner info"><span class="ic"><I.Info /></span><span>None of these left an email address, so there's no one to send it to.</span></div>{/if}
    {#if err}<div class="banner danger"><span class="ic"><I.Problem /></span><span>{err}</span></div>{/if}
    {#if !family && examples.length}<div class="banner info"><span class="ic"><I.Info /></span><span>The font isn't loaded, so the examples aren't drawn: choose a font above the table.</span></div>{/if}
    <div class="preview" aria-label="The email">{@html preview.html}</div>
    <div class="mfoot">
      <span class="muted small">{drawing ? 'Drawing the examples…' : 'Nothing is sent: copy it, then paste it into a new message.'}</span>
      <span class="spacer"></span>
      {#if to}<a class="btnlink" href="mailto:{encodeURIComponent(to)}?subject={encodeURIComponent(UPDATE_SUBJECT)}"><I.Mail size={14} /> Open your email app</a>{/if}
      <button onclick={() => copy(false)} disabled={drawing || copying} data-tip="The email as HTML code, for a tool that takes HTML"><I.Copy size={14} /> Copy HTML</button>
      <button class="primary" onclick={() => copy(true)} disabled={drawing || copying} data-tip="The email as you see it: paste it into a new message"><I.Copy size={14} /> {copying ? 'Copying…' : 'Copy email'}</button>
    </div>
  </div>
</div>

<style>
  .mail { width: min(720px, calc(100vw - 32px)); max-height: calc(100vh - 48px); display: flex; flex-direction: column; gap: var(--space-3); }
  .mhead, .mfoot { display: flex; align-items: center; gap: var(--space-3); }
  .mhead h2 { margin: 0; font-size: var(--t-title); }
  .spacer { flex: 1; }
  p { margin: 0; }
  label { display: flex; align-items: center; gap: var(--space-3); }
  .preview { overflow: auto; min-height: 12rem; padding: var(--space-5); border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-field); }
  .btnlink { display: inline-flex; align-items: center; gap: var(--space-2); height: var(--control-md); padding: 0 var(--space-4); border: 1px solid var(--border-strong); border-radius: var(--radius-md);
    background: var(--bg-field); color: inherit; font-weight: 600; text-decoration: none; white-space: nowrap; }
  .btnlink:hover { background: var(--bg-hover); }
</style>
