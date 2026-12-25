<script lang="ts">
  // Review › a Change Request › Save decisions…: the email to the request's author, written from your notes
  // (lib/reviewDrafts.ts reviewEmail): a card for each glyph, its drawing and the decision, beside them its
  // character entry and areas, then your note, its example and a card in it for each glossary row; the other changes; your reply at the top. From (hi@jianzipufont.com; replies
  // go to it), To (the author), BCC (a copy, to you) and Subject, and the email is yours to edit in place. Send now
  // saves the decisions on the request, then sends it through the send-update Edge Function (Resend), in place of the
  // automatic "reviewed" email; Save without an email saves them and sends nothing. Same look as FeedbackMail.svelte.
  import * as I from '$lib/icons';
  import { hosted } from '$lib/hosted.svelte';
  import { pilot } from '$lib/pilot.svelte';
  import { addressIn, addressList, fromOurDomain, MAIL_DOMAIN, UPDATE_BCC, UPDATE_FROM } from '$lib/feedback';
  import { uploadExample } from '$lib/feedbackFonts';
  import { drawGlyph, mailPictures, reviewEmail, reviewSubject, type Outgoing, type ReviewSummary } from '$lib/reviewDrafts';
  import { onMount } from 'svelte';

  let { summary, title, requestId, name, to, reply, onsend, onsaveonly, onclose }: {
    summary: ReviewSummary; title: string; requestId: string; name?: string; to: string | null; reply: string;
    /** Save the decisions, then send this. */
    onsend: (m: Outgoing) => Promise<void>;
    /** Save the decisions and send nothing. */
    onsaveonly: () => Promise<void>;
    onclose: () => void;
  } = $props();

  type Pic = { blob: Blob; url: string; width: number; height: number };
  let pics = $state<Record<string, Pic>>({});
  let drawing = $state(true);
  // svelte-ignore state_referenced_locally
  let preview = $derived(reviewEmail(summary, { name, title, reply, requestId, image: (g) => { const p = pics[g]; return p ? { src: p.url, width: p.width, height: p.height } : null; } }));
  let from = $state(UPDATE_FROM);
  let bcc = $state(UPDATE_BCC);
  // svelte-ignore state_referenced_locally
  let subject = $state(reviewSubject(summary, title));
  let edited = $state(false);
  let busy = $state<'send' | 'save' | 'copy' | null>(null);
  let err = $state<string | null>(null);
  let el = $state<HTMLDivElement | null>(null);
  $effect(() => { const h = preview.html; if (el && !edited && el.innerHTML !== h) el.innerHTML = h; });

  onMount(() => {
    void (async () => {
      try {
        // the drawings the email shows: each glyph's, its example's, and the glossary's words
        const got: Record<string, Pic> = {};
        for (const p of mailPictures(summary)) {
          // one that can't be drawn doesn't take the others with it
          try { const d = await drawGlyph(p.svg, p.px); got[p.key] = { ...d, url: URL.createObjectURL(d.blob) }; } catch (e) { err = (e as Error).message; }
        }
        pics = got;
      } finally { drawing = false; }
    })();
    return () => { for (const p of Object.values(pics)) URL.revokeObjectURL(p.url); };
  });

  /** The email as it stands, its pictures put on the web (once each) in place of the local ones. */
  const uploaded = new Map<string, string>();
  async function finished(): Promise<{ html: string; text: string }> {
    let html = el!.innerHTML;
    const text = (el!.innerText ?? el!.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim() + '\n';
    const shown = Object.entries(pics).filter(([, p]) => html.includes(p.url)), url = hosted.config?.supabase_url, c = hosted.client;
    if (shown.length && (!c || !url)) throw new Error('Sign in to put the drawings on the web.');
    // a few at a time: a long request has a drawing for every glyph
    for (let i = 0; i < shown.length; i += 6) {
      await Promise.all(shown.slice(i, i + 6).map(async ([g, p]) => { if (!uploaded.has(g)) uploaded.set(g, await uploadExample(c!, url!, p.blob)); }));
    }
    for (const [g, p] of shown) html = html.replaceAll(p.url, uploaded.get(g)!);
    return { html, text };
  }

  async function send() {
    if (!to) return;
    err = null;
    const f = from.trim(), b = addressList(bcc);
    if (!addressIn(f)) { err = `From: “${f}” isn't an email address.`; return; }
    if (b.bad.length) { err = `BCC: “${b.bad.join('”, “')}” ${b.bad.length === 1 ? "isn't an email address" : "aren't email addresses"}.`; return; }
    busy = 'send';
    try {
      const { html, text } = await finished();
      await onsend({ from: f, to, bcc: b.ok, subject: subject.trim() || preview.subject, html, text });
    } catch (e) { err = (e as Error).message; } finally { busy = null; }
  }
  async function saveOnly() {
    err = null;
    busy = 'save';
    try { await onsaveonly(); } catch (e) { err = (e as Error).message; } finally { busy = null; }
  }
  async function copy() {
    err = null;
    busy = 'copy';
    try {
      const { html, text } = await finished();
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      pilot.say(`Copied the email: paste it into a new message${to ? ` to ${to}` : ''}. The decisions aren't saved until you Send now or Save without an email.`);
    } catch (e) { err = (e as Error).message; } finally { busy = null; }
  }
  function close() {
    if (busy) return;
    if (edited && !confirm('Close it? Your changes to the email are lost (your notes stay).')) return;
    onclose();
  }
</script>

<div class="modal-bg" role="presentation" onclick={close}>
  <div class="modal mail" role="dialog" aria-modal="true" aria-labelledby="rvm-title" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={(e) => { if (e.key === 'Escape') close(); }}>
    <div class="mhead">
      <h2 id="rvm-title">{to ? `Email ${to} the decisions` : 'Save the decisions'}</h2>
      <span class="spacer"></span>
      <button class="quiet sm" onclick={close} data-tip="Close" aria-label="Close"><I.Close /></button>
    </div>
    <p class="muted small">“{title}”: {summary.glyphs.length} glyph{summary.glyphs.length === 1 ? '' : 's'}{summary.others.length ? ' and the other changes' : ''}{summary.rest ? `; ${summary.rest} change${summary.rest === 1 ? '' : 's'} still undecided after this` : ''}. Written from your notes under Approved, Partially Approved, Not approved this time, Feedback and Still deciding (an undecided glyph only with a note or example). Edit it here, or close this and change your notes. Send now saves the approved and rejected ones on the request (feedback and undecided stay undecided), then sends this in place of the automatic email.</p>
    {#if to}
      <div class="fields">
        <label for="rvm-from">From</label>
        <input id="rvm-from" type="email" bind:value={from} disabled={!!busy} />
        {#if from.trim() && !fromOurDomain(from)}
          <div class="banner draft full"><span class="ic"><I.Warn /></span><span>Resend sends only from addresses at {MAIL_DOMAIN}, the domain verified there: it might refuse this one.</span></div>
        {/if}
        <span class="lbl">To</span>
        <span class="to">{to}</span>
        <label for="rvm-bcc">BCC</label>
        <input id="rvm-bcc" bind:value={bcc} placeholder="None" disabled={!!busy} />
        <label for="rvm-subject">Subject</label>
        <input id="rvm-subject" bind:value={subject} disabled={!!busy} />
      </div>
    {:else}
      <div class="banner info"><span class="ic"><I.Info /></span><span>The requester has no email address, so there's no one to send it to: save the decisions without an email, or copy it.</span></div>
    {/if}

    <div class="preview" bind:this={el} role="textbox" aria-multiline="true" tabindex="0" aria-label="The email{to ? ` to ${to}` : ''}: edit it here"
      contenteditable={drawing || busy ? 'false' : 'true'} oninput={() => (edited = true)}></div>

    {#if err}<div class="banner danger"><span class="ic"><I.Problem /></span><span>{err}</span></div>{/if}
    <div class="mfoot">
      <span class="muted small">{drawing ? 'Drawing the glyphs…' : to ? 'Replies go to the From address.' : ''}</span>
      <span class="spacer"></span>
      <button class="quiet" onclick={saveOnly} disabled={drawing || !!busy} data-tip="Save the decisions on the request and send no email">{busy === 'save' ? 'Saving…' : 'Save without an email'}</button>
      <button onclick={copy} disabled={drawing || !!busy} data-tip="The email as you see it: paste it into a new message"><I.Copy size={14} /> {busy === 'copy' ? 'Copying…' : 'Copy email'}</button>
      {#if to}
        <button class="primary" onclick={send} disabled={drawing || !!busy} data-tip="Save the decisions on the request, then send this to {to}">
          <I.Send size={14} /> {busy === 'send' ? 'Sending…' : 'Send now'}</button>
      {/if}
    </div>
  </div>
</div>

<style>
  .mail { width: min(760px, calc(100vw - 32px)); max-height: calc(100vh - 48px); display: flex; flex-direction: column; gap: var(--space-3); }
  .mhead, .mfoot { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; }
  .mhead h2 { margin: 0; font-size: var(--t-title); }
  .spacer { flex: 1; }
  p { margin: 0; }
  .fields { display: grid; grid-template-columns: max-content 1fr; gap: var(--space-2) var(--space-4); align-items: center; font-size: var(--t-small); }
  .fields label, .fields .lbl { color: var(--ink-muted); }
  .fields .to { overflow-wrap: anywhere; }
  .fields .full { grid-column: 1 / -1; }
  .preview { overflow: auto; min-height: 12rem; flex: 1 1 auto; padding: var(--space-5); border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-field); }
  .preview[contenteditable='true']:focus { outline: 2px solid var(--sel-border); outline-offset: -1px; }
</style>
