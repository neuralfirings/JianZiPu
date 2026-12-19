<script lang="ts">
  // Review › Feedback › Email an update: an HTML email to each person the messages are from (lib/feedback.ts
  // updateEmail, byRecipient), a tab each: a card per message with where it stands, its example drawn in the font
  // chosen, its glossary row's link and your comments. Each tab has its own From (hi@jianzipufont.com to start; replies
  // go to it), To (theirs), BCC (a copy, to you) and Subject, and the email is yours to edit in place until the dialog
  // closes. Send now puts the examples' pictures on the web (email apps don't load the font) and sends it through the
  // send-update Edge Function (Resend), then adds "Emailed an update on <date>" to each message's note; Copy email
  // copies it instead, to paste into a new message.
  import * as I from '$lib/icons';
  import { hosted } from '$lib/hosted.svelte';
  import { hhmm, pilot } from '$lib/pilot.svelte';
  import { addressIn, addressList, byRecipient, emailedLine, fromOurDomain, MAIL_DOMAIN, sendUpdate, updateEmail, withNoteLine,
    UPDATE_BCC, UPDATE_FROM, UPDATE_SUBJECT, type Feedback, type FeedbackPatch } from '$lib/feedback';
  import { drawExample, fontFor, loadFont, NEXT, STABLE, uploadExample, type FontChoice } from '$lib/feedbackFonts';
  import { rowNamed, rowUrl } from '$lib/feedbackRows';
  import { app } from '$lib/state.svelte';
  import { onMount } from 'svelte';

  let { list, picked = false, font, nextFont = NEXT, family, onsave, onclose }: {
    list: Feedback[]; picked?: boolean; font: FontChoice; nextFont?: FontChoice; family: string | null;
    /** Save a change to a message: the note's "Emailed an update on …" line once an email is sent. */
    onsave: (id: string, patch: FeedbackPatch) => Promise<void>; onclose: () => void;
  } = $props();

  /** Where a glossary row's link goes: the font page in the chosen font's release (a candidate's: the next release's page). */
  // svelte-ignore state_referenced_locally
  let page = $state(font.key === 'stable' ? STABLE.page : NEXT.page);   // the font chosen when it opened; yours to change
  type Pic = { blob: Blob; url: string; width: number; height: number };
  let pics = $state<Record<string, Pic>>({});
  let drawing = $state(true);
  let err = $state<string | null>(null);
  // each example in its message's font (In next release: the next release's), a picture per font and example
  const picKey = (f: Feedback, ex: string) => `${fontFor(f.status, font, nextFont).key}\u0000${ex}`;
  let examples = $derived([...new Map(list.filter((f) => f.example?.trim()).map((f) => [picKey(f, f.example!.trim()), { ex: f.example!.trim(), fc: fontFor(f.status, font, nextFont) }])).entries()]);
  let soon = $derived(list.some((f) => f.status === 'next'));
  /** A row's link: on /vnext for a message in the next release, else where Glossary links go to says. */
  const row = (id: string, f: Feedback) => { const r = rowNamed(app.glossary, app.typing, id); return r ? { label: r.label, url: rowUrl(f.status === 'next' ? NEXT.page : page, id) } : null; };

  // ---- a tab per person
  let groups = $derived(byRecipient(list));
  type Tab = { from: string; bcc: string; subject: string; edited: boolean; sending: boolean; copying: boolean; sent: string | null; err: string | null };
  const fresh = (): Tab => ({ from: UPDATE_FROM, bcc: UPDATE_BCC, subject: UPDATE_SUBJECT, edited: false, sending: false, copying: false, sent: null, err: null });
  // svelte-ignore state_referenced_locally
  let tabs = $state<Record<string, Tab>>(Object.fromEntries(groups.map((g) => [g.key, fresh()])));
  // svelte-ignore state_referenced_locally
  let active = $state(groups[0]?.key ?? '');
  let tab = $derived(tabs[active] ?? fresh());
  let group = $derived(groups.find((g) => g.key === active) ?? groups[0]);
  let previews = $derived(Object.fromEntries(groups.map((g) => [g.key, updateEmail(g.list, { row, image: (ex, f) => { const p = pics[picKey(f, ex)]; return p ? { src: p.url, width: p.width, height: p.height } : null; } })])));
  /** Each tab's email, editable: it follows the messages and the pictures until you change it. */
  let els = $state<Record<string, HTMLDivElement>>({});
  $effect(() => {
    for (const g of groups) {
      const el = els[g.key], html = previews[g.key]?.html;
      if (el && html != null && !tabs[g.key]?.edited && el.innerHTML !== html) el.innerHTML = html;
    }
  });
  let edits = $derived(Object.values(tabs).some((t) => t.edited && !t.sent));

  onMount(() => {
    void (async () => {
      try {
        for (const [k, { ex, fc }] of examples) {
          const fam = fc.key === font.key && family ? family : await loadFont(fc);
          const d = await drawExample(ex, fam);
          pics = { ...pics, [k]: { ...d, url: URL.createObjectURL(d.blob) } };
        }
      } catch (e) { err = (e as Error).message; } finally { drawing = false; }
    })();
    return () => { for (const p of Object.values(pics)) URL.revokeObjectURL(p.url); };
  });

  /** The tab's email as it stands, its pictures put on the web (once each) in place of the local ones. */
  const uploaded = new Map<string, string>();
  async function finished(key: string): Promise<{ html: string; text: string }> {
    const el = els[key];
    let html = el.innerHTML;
    const text = (el.innerText ?? el.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim() + '\n';
    for (const [k, p] of Object.entries(pics)) {
      if (!html.includes(p.url)) continue;
      const url = hosted.config?.supabase_url;
      if (!hosted.client || !url) throw new Error('Sign in to put the examples\' pictures on the web.');
      if (!uploaded.has(k)) uploaded.set(k, await uploadExample(hosted.client, url, p.blob));
      html = html.replaceAll(p.url, uploaded.get(k)!);
    }
    return { html, text };
  }

  /** Copy the email as you see it (paste it into a new message). */
  async function copy() {
    const t = tabs[active], to = group?.to;
    t.err = null;
    t.copying = true;
    try {
      const { html, text } = await finished(active);
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      pilot.say(`Copied the email${examples.length ? ', its examples drawn' : ''}: paste it into a new message${to ? ` to ${to}` : ''}.`);
    } catch (e) { t.err = (e as Error).message; } finally { t.copying = false; }
  }

  /** Send it, then note it on each of its messages. */
  async function send() {
    const t = tabs[active], g = group;
    if (!g?.to) return;
    t.err = null;
    const from = t.from.trim(), bcc = addressList(t.bcc);
    if (!addressIn(from)) { t.err = `From: “${from}” isn't an email address.`; return; }
    if (bcc.bad.length) { t.err = `BCC: “${bcc.bad.join('”, “')}” ${bcc.bad.length === 1 ? "isn't an email address" : "aren't email addresses"}.`; return; }
    if (!hosted.client) { t.err = 'Sign in to send it.'; return; }
    t.sending = true;
    try {
      const { html, text } = await finished(active);
      await sendUpdate(hosted.client, { from, to: g.to, bcc: bcc.ok, subject: t.subject.trim() || UPDATE_SUBJECT, html, text, ids: g.list.map((f) => f.id) });
      t.sent = hhmm(new Date());
      pilot.say(`Sent the update to ${g.to}.`);
      const line = emailedLine(), missed: string[] = [];
      for (const f of g.list) { try { await onsave(f.id, { note: withNoteLine(f.note, line) }); } catch { missed.push(f.id.slice(0, 8)); } }
      if (missed.length) t.err = `Sent, but “${line}” couldn't be added to the note of #${missed.join(', #')}.`;
    } catch (e) { t.err = (e as Error).message; } finally { t.sending = false; }
  }

  function close() {
    if (edits && !confirm('Close it? Your changes to the email are lost.')) return;
    onclose();
  }
</script>

<div class="modal-bg" role="presentation" onclick={close}>
  <div class="modal mail" role="dialog" aria-modal="true" aria-labelledby="fbm-title" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={(e) => { if (e.key === 'Escape') close(); }}>
    <div class="mhead">
      <h2 id="fbm-title">{groups.length === 1 && groups[0].to ? `Email ${groups[0].to} an update` : 'Email an update'}</h2>
      <span class="spacer"></span>
      <button class="quiet sm" onclick={close} data-tip="Close" aria-label="Close"><I.Close /></button>
    </div>
    <p class="muted small">{list.length} {list.length === 1 ? 'message' : 'messages'}, oldest first: {picked ? 'the rows ticked in the table' : 'the ones the menus show'}{groups.length > 1 ? `, from ${groups.length} people: an email each` : ''}. Examples are drawn in {font.label}{soon ? `, and those In next release in ${nextFont.label}, with their glossary links on /vnext` : ''}. Fill in Example and Comments in the table, then come back here.</p>
    <label class="small">Glossary links go to
      <select id="fbm-page" bind:value={page}>
        <option value={STABLE.page}>jianzipufont.com: the released glossary</option>
        <option value={NEXT.page}>jianzipufont.com/vnext: the next release's</option>
      </select>
    </label>
    {#if err}<div class="banner danger"><span class="ic"><I.Problem /></span><span>{err}</span></div>{/if}

    {#if groups.length > 1}
      <div class="tabs" role="group" aria-label="Who it goes to: an email each">
        {#each groups as g (g.key)}
          <button class="chip sm" aria-pressed={g.key === active} onclick={() => (active = g.key)}>
            {g.to ?? 'No email'} <span class="muted">({g.list.length})</span>
            {#if tabs[g.key]?.sent}<span class="pill saved sm"><I.Check size={12} />Sent</span>{:else if tabs[g.key]?.edited}<span class="pill draft sm"><I.Unsaved size={12} />Edited</span>{/if}
          </button>
        {/each}
      </div>
    {/if}

    {#if group}
      {#if group.to}
        <div class="fields">
          <label for="fbm-from">From</label>
          <input id="fbm-from" type="email" bind:value={tabs[active].from} disabled={!!tab.sent} />
          {#if tab.from.trim() && !fromOurDomain(tab.from)}
            <div class="banner draft full"><span class="ic"><I.Warn /></span><span>Resend sends only from addresses at {MAIL_DOMAIN}, the domain verified there: it might refuse this one.</span></div>
          {/if}
          <span class="lbl">To</span>
          <span class="to">{group.to}</span>
          <label for="fbm-bcc">BCC</label>
          <input id="fbm-bcc" bind:value={tabs[active].bcc} placeholder="None" disabled={!!tab.sent} />
          <label for="fbm-subject">Subject</label>
          <input id="fbm-subject" bind:value={tabs[active].subject} disabled={!!tab.sent} />
        </div>
      {:else}
        <div class="banner info"><span class="ic"><I.Info /></span><span>{group.list.length === 1 ? 'This message has' : 'These messages have'} no email address, so there's no one to send it to.</span></div>
      {/if}
    {/if}

    {#each groups as g (g.key)}
      <div class="preview" hidden={g.key !== active} bind:this={els[g.key]} role="textbox" aria-multiline="true" tabindex="0"
        aria-label="The email to {g.to ?? 'them'}: edit it here" contenteditable={drawing || tabs[g.key]?.sent ? 'false' : 'true'}
        oninput={() => { if (tabs[g.key]) tabs[g.key].edited = true; }}></div>
    {/each}

    {#if tab.err}<div class="banner danger"><span class="ic"><I.Problem /></span><span>{tab.err}</span></div>{/if}
    <div class="mfoot">
      <span class="muted small">{drawing ? 'Drawing the examples…' : tab.sent ? `Sent at ${tab.sent}; each message's note says so.` : group?.to ? 'Edit the email above before you send it. Replies go to the From address.' : 'Copy it to send it yourself.'}</span>
      <span class="spacer"></span>
      <button onclick={copy} disabled={drawing || tab.copying || tab.sending} data-tip="The email as you see it: paste it into a new message"><I.Copy size={14} /> {tab.copying ? 'Copying…' : 'Copy email'}</button>
      {#if group?.to}
        <button class="primary" onclick={send} disabled={drawing || tab.sending || tab.copying || !!tab.sent} data-tip="Send it to {group.to} through Resend, then add “Emailed an update on …” to each message's note">
          <I.Send size={14} /> {tab.sending ? 'Sending…' : tab.sent ? 'Sent' : 'Send now'}</button>
      {/if}
    </div>
  </div>
</div>

<style>
  .mail { width: min(760px, calc(100vw - 32px)); max-height: calc(100vh - 48px); display: flex; flex-direction: column; gap: var(--space-3); }
  .mhead, .mfoot { display: flex; align-items: center; gap: var(--space-3); }
  .mhead h2 { margin: 0; font-size: var(--t-title); }
  .spacer { flex: 1; }
  p { margin: 0; }
  label.small { display: flex; align-items: center; gap: var(--space-3); }
  .tabs { display: flex; flex-wrap: wrap; gap: var(--space-2); border-bottom: 1px solid var(--border); padding-bottom: var(--space-3); }
  .tabs .chip { display: inline-flex; align-items: center; gap: var(--space-2); }
  .pill.sm { height: 18px; padding: 0 var(--space-2); font-size: var(--t-caption); }
  .fields { display: grid; grid-template-columns: max-content 1fr; gap: var(--space-2) var(--space-4); align-items: center; font-size: var(--t-small); }
  .fields label, .fields .lbl { color: var(--ink-muted); }
  .fields .to { overflow-wrap: anywhere; }
  .fields .full { grid-column: 1 / -1; }
  .preview { overflow: auto; min-height: 12rem; flex: 1 1 auto; padding: var(--space-5); border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-field); }
  .preview[contenteditable='true']:focus { outline: 2px solid var(--sel-border); outline-offset: -1px; }
  .preview[hidden] { display: none; }
</style>
