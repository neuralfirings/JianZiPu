<script lang="ts">
  // Send Change Request (Your changes, hosted): pick which of the draft's changes go, say what
  // you changed and why, and how you'd like to be credited. Before it goes: the draft is saved,
  // the chosen spellings mustn't clash, and a font built from just those changes must build.
  // Nothing is locked once sent: a change made after it is a new change on top of it (requests.ts stacked), for a
  // later request, which carries only what changed since (stackedSnapshot).
  // Save as draft keeps the form (ticks, title, notes, credit) with the tester's draft in Supabase,
  // to finish later, here or on another computer; it opens again from where it was.
  import * as I from '$lib/icons';
  import { api } from '$lib/api';
  import { hosted } from '$lib/hosted.svelte';
  import { companions, glyphOf, itemName, type Item } from '$lib/merge';
  import { pilot } from '$lib/pilot.svelte';
  import { buildInputs, myCredit, sendRequest, setCredit, stackedSnapshot, startingTicks } from '$lib/requests';
  import { app } from '$lib/state.svelte';
  import * as T from '$lib/typing';

  // `onTop`: the changes made after they were sent, with the request each follows
  // `takenOut`: the ones of those that take out what was sent (the draft hasn't got it any more), by id; `onputback`
  // puts them back in the draft
  let { items, onTop = {}, takenOut = [], onputback, onclose }: { items: Item[]; onTop?: Record<string, string>; takenOut?: string[]; onputback?: () => void; onclose: () => void } = $props();

  // everything ticked to start with but what takes out something sent, or where a saved draft request left off (the
  // list doesn't change while the dialog is open, but for Put them back)
  const saved = () => app.requestDraft;
  const ticks = () => ({ ...startingTicks(items.map((i) => i.id), saved()), ...Object.fromEntries(takenOut.map((id) => [id, !!saved()?.chosen.includes(id)])) });
  let chosen = $state<Record<string, boolean>>(ticks());
  let title = $state(saved()?.title ?? '');
  let notes = $state(saved()?.notes ?? '');
  let credit = $state(saved()?.credit ?? '');
  let keeping = $state(false);
  let savedCredit = '';
  let step = $state<'form' | 'checking' | 'sending'>('form');
  let problem = $state<string | null>(null);
  let log = $state<string[]>([]);

  $effect(() => {
    const c = hosted.client, uid = hosted.user?.id;
    if (c && uid) void myCredit(c, uid).then((v) => { savedCredit = v; if (!credit) credit = v; });
  });

  const nameOf = itemName;
  let picked = $derived(items.filter((i) => chosen[i.id]));
  let out = $derived(new Set(takenOut));
  let pickedOut = $derived(picked.filter((i) => out.has(i.id)));
  let from = $derived([...new Set(takenOut.map((id) => onTop[id]).filter(Boolean))].map((t) => `“${t}”`).join(', '));
  /** Send was pressed with some of those ticked: asked first. */
  let asking = $state(false);
  function leaveOut() {
    chosen = { ...chosen, ...Object.fromEntries(takenOut.map((id) => [id, false])) };
    asking = false;
  }
  /** A new glyph, its spellings and its place in an area go together (Review keeps them together too). */
  function toggle(it: Item, v: boolean) {
    const next = { ...chosen, [it.id]: v };
    if (it.kind === 'glyph' && it.status === 'added') for (const id of companions(items, it.key)) if (id in next) next[id] = v;
    const g = v ? glyphOf(items, it) : null;
    if (g && `glyph:${g}` in next) next[`glyph:${g}`] = true;
    chosen = next;
  }
  /** Tick or untick every change (a new glyph and its spellings stay together either way). */
  const setAll = (v: boolean) => (chosen = Object.fromEntries(items.map((i) => [i.id, v])));

  /** Build a font from the chosen changes only; resolves with the failure, or null. */
  async function buildCheck(inputs: ReturnType<typeof buildInputs>): Promise<string | null> {
    const r = await api.build(inputs);
    if (!r.ok) return r.error ?? 'The check build could not start.';
    let s = r.status;
    while (s.state === 'running') {
      await new Promise((ok) => setTimeout(ok, 800));
      s = await api.buildStatus();
      log = s.log.slice(-4);
    }
    return s.ok ? null : (s.log.join('\n').match(/.*Error.*/)?.[0] ?? 'The font did not build with these changes.');
  }

  /** Keep the form to finish later (the draft is saved first, so the request has a row to sit on). */
  async function saveAsDraft() {
    problem = null;
    keeping = true;
    try {
      if (app.dirty && !(await app.save())) { problem = "Your draft couldn't be saved first. Try again in a moment."; return; }
      await app.keepRequestDraft({ title, notes, credit, chosen: picked.map((i) => i.id), seen: items.map((i) => i.id), saved_at: new Date().toISOString() });
      pilot.say(`Saved "${title.trim() || 'your Change Request'}" as a draft. Finish it from Your Change Requests, or here.`);
      onclose();
    } catch (e) {
      problem = (e as Error).message;
    } finally {
      keeping = false;
    }
  }

  async function send(sure = false) {
    problem = null;
    asking = false;
    const c = hosted.client;
    if (!c || !hosted.user) { problem = 'Sign in again to send.'; return; }
    if (!title.trim()) { problem = 'Give it a title: a few words on what it changes.'; return; }
    if (!picked.length) { problem = 'Tick at least one change to send.'; return; }
    if (pickedOut.length && !sure) { asking = true; return; }
    step = 'checking';
    try {
      if (app.dirty && !(await app.save())) { problem = "Your draft couldn't be saved first. Try again in a moment."; return; }
      const { bundle, itemIds } = stackedSnapshot(app.bundle(), app.requests, app.lineSvgs, picked.map((i) => i.id), { glossary: !app.glossaryDirect });
      const clash = T.issues(bundle.typing, app.known);
      if (clash.length) { problem = `${clash.length} spelling problem${clash.length === 1 ? '' : 's'} in the chosen changes. Fix them in Glyphs → List view, or leave those spellings out.`; return; }
      const failed = await buildCheck(buildInputs(bundle, app.lineSvgs, app.serverSvgs));
      if (failed) { problem = `The font didn't build with just these changes: ${failed}`; return; }
      step = 'sending';
      if (credit.trim() !== savedCredit) await setCredit(c, credit).catch(() => {});
      const r = await sendRequest(c, { title, notes, credit, bundle, itemIds });
      app.requestSent(r);
      if (app.requestDraft) await app.keepRequestDraft(null).catch(() => {});
      pilot.say(`Sent "${r.title}". Keep working as you like: what you change from now on goes in a new request, on top of this one.`);
      onclose();
    } catch (e) {
      problem = (e as Error).message;
    } finally {
      step = 'form';
    }
  }
</script>

<div class="modal-bg" role="presentation" onclick={() => step === 'form' && onclose()}>
  <div class="modal send" role="dialog" aria-modal="true" aria-labelledby="send-h" tabindex="-1"
    onclick={(e) => e.stopPropagation()} onkeydown={(e) => e.key === 'Escape' && step === 'form' && onclose()}>
    <h3 id="send-h">Send a Change Request</h3>
    {#if app.requestDraft}<p class="muted small">Your draft from {new Date(app.requestDraft.saved_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}. Changes you made since are ticked.</p>{/if}
    <p class="muted">The font's maintainer reviews it and approves or rejects each change. You can go on changing things after it's sent: a later change goes in a new request, on top of this one, and shows only what changed since.</p>

    {#if takenOut.length}
      <div class="banner draft takeout"><span class="ic"><I.Warn /></span>
        <span><strong>{takenOut.length === items.length ? (items.length === 1 ? 'This change takes' : `All ${items.length} changes take`) : `${takenOut.length} of these changes take${takenOut.length === 1 ? 's' : ''}`} out what you already sent</strong>{from ? ` in ${from}` : ''}.
          Your draft doesn't have {takenOut.length === 1 ? 'it' : 'them'} any more, maybe because it was discarded or imported over. {takenOut.length === 1 ? "It isn't" : "They aren't"} ticked: sending {takenOut.length === 1 ? 'it' : 'them'} asks the maintainer to remove what you sent.</span>
        {#if onputback}<button class="sm" onclick={onputback} disabled={step !== 'form'} data-tip="Your draft gets {takenOut.length === 1 ? 'it' : 'them'} back the way you sent {takenOut.length === 1 ? 'it' : 'them'}">Put {takenOut.length === 1 ? 'it' : 'them'} back in my draft</button>{/if}</div>
    {/if}
    <fieldset>
      <legend>Changes to send <span class="muted">{picked.length} of {items.length}</span></legend>
      <div class="all">
        <button class="quiet sm" onclick={() => setAll(true)} disabled={step !== 'form' || picked.length === items.length}>Select all</button>
        <button class="quiet sm" onclick={() => setAll(false)} disabled={step !== 'form' || !picked.length}>Clear all</button>
      </div>
      <ul class="pick">
        {#each items as it (it.id)}
          <li><label><input type="checkbox" checked={chosen[it.id]} onchange={(e) => toggle(it, (e.target as HTMLInputElement).checked)} />
            <span class="mono">{nameOf(it)}</span> <span class="tag {it.status}">{it.status}</span>
            {#if it.kind === 'design'}<span class="muted small">{it.summary.join(' · ')}</span>{/if}
            {#if out.has(it.id)}<span class="small takes"><I.Warn size={13} /> takes out what you sent</span>
            {:else if onTop[it.id]}<span class="muted small">on top of “{onTop[it.id]}”</span>{/if}</label></li>
        {/each}
      </ul>
    </fieldset>


    <label class="field">Title
      <span class="muted small hint">Its line in the release notes.</span>
      <input id="cr-title" type="text" bind:value={title} maxlength="200" placeholder="Tighter spacing for 勾 over 七" />
    </label>
    <label class="field">What you changed and why
      <span class="muted small hint">For the reviewer only, never published.</span>
      <textarea id="cr-notes" bind:value={notes} rows="5" maxlength="20000" placeholder="Which words look better now, what you tried, anything you're unsure about."></textarea>
    </label>
    <label class="field">How would you like to be credited?
      <span class="muted small hint">After "thanks to" in the release notes; empty for none.</span>
      <input id="cr-credit" type="text" bind:value={credit} maxlength="200" placeholder="Your name here" />
    </label>

    {#if problem}<div class="banner danger" role="alert"><span class="ic"><I.Problem /></span><span>{problem}</span></div>{/if}
    {#if asking && pickedOut.length}
      <div class="banner danger takeout" role="alert"><span class="ic"><I.Problem /></span>
        <span>{pickedOut.length === 1 ? '1 ticked change takes' : `${pickedOut.length} ticked changes take`} out what you already sent. Send {pickedOut.length === 1 ? 'it' : 'them'} only if you want the maintainer to remove {pickedOut.length === 1 ? 'it' : 'them'}. To take a whole request back, use <strong>Withdraw…</strong> on <a href="/requests">Your Change Requests</a>.</span>
        <span class="row"><button class="sm" onclick={leaveOut}>Leave {pickedOut.length === 1 ? 'it' : 'them'} out</button>
          <button class="sm danger" onclick={() => void send(true)}>Send anyway</button></span></div>
    {/if}
    {#if step === 'checking'}
      <div class="banner info" role="status"><span class="ic"><I.Working /></span><span>Saving your draft and building a font with just these changes{log.length ? `: ${log.at(-1)}` : '…'}</span></div>
    {/if}

    <div class="row end">
      <button onclick={onclose} disabled={step !== 'form' || keeping}>Cancel</button>
      <button onclick={saveAsDraft} disabled={step !== 'form' || keeping}>{keeping ? 'Saving…' : 'Save as draft'}</button>
      <button class="primary" onclick={() => void send()} disabled={step !== 'form' || keeping || !picked.length}><I.Send size={14} /> {step === 'sending' ? 'Sending…' : step === 'checking' ? 'Checking…' : 'Send'}</button>
    </div>
  </div>
</div>

<style>
  .send { width: min(640px, calc(100vw - 2 * var(--space-6))); max-height: calc(100vh - 2 * var(--space-6)); overflow: auto; display: flex; flex-direction: column; gap: var(--space-5); }
  .send h3, .send p { margin: 0; }
  fieldset { border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--space-4) var(--space-5); margin: 0; }
  legend { padding: 0 var(--space-2); font-weight: 600; }
  .all { display: flex; gap: var(--space-2); margin: 0 0 var(--space-3) calc(-1 * var(--space-3)); }
  .pick { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-2); max-height: 220px; overflow: auto; }
  .pick label { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; }
  .mono { font-family: var(--font-mono); font-size: var(--t-small); }
  .small { font-size: var(--t-small); }
  .field { display: flex; flex-direction: column; gap: var(--space-2); font-weight: 600; }
  .field input, .field textarea { font: inherit; font-weight: 400; }
  .field .muted { font-weight: 400; }
  .field .hint { margin-top: calc(-1 * var(--space-1)); }   /* close under its label */
  .takes { color: var(--status-draft); display: inline-flex; align-items: center; gap: var(--space-1); }
  .takeout > span:nth-child(2) { flex: 1 1 260px; }
  .takeout .row { display: flex; gap: var(--space-3); }
  .tag.added { color: var(--status-saved); border-color: currentColor; }
  .tag.deleted { color: var(--status-danger); border-color: currentColor; }
  .row.end { display: flex; justify-content: flex-end; gap: var(--space-4); }
</style>
