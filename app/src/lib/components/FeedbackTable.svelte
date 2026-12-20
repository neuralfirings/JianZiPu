<script lang="ts" module>
  /** The Table view's columns, in their first order; `on`: shown until you choose otherwise. Feedback info is what
   *  they sent, a line each (Chinese (pinyin), photo, type, description, source); each can have a column of its own
   *  instead. Glossary ID, Example, Comments, Status and Your note are yours to fill in. */
  export const COLUMNS = [
    { key: 'id', label: 'ID', on: true },
    { key: 'from', label: 'Email of requestor', on: true },
    { key: 'info', label: 'Feedback info', on: true },
    { key: 'glossary', label: 'Glossary ID', on: true },
    { key: 'example', label: 'Example', on: true },
    { key: 'comments', label: 'Comments', on: true },
    { key: 'status', label: 'Status', on: true },
    { key: 'date', label: 'Date', on: false },
    { key: 'note', label: 'Your note', on: false },
    { key: 'zh', label: 'Chinese', on: false },
    { key: 'pinyin', label: 'Pinyin', on: false },
    { key: 'photo', label: 'Photo', on: false },
    { key: 'type', label: 'Type', on: false },
    { key: 'message', label: 'Description', on: false },
    { key: 'source', label: 'Source', on: false },
  ] as const;
  export type ColumnKey = (typeof COLUMNS)[number]['key'];
  export type ColumnSetting = { key: ColumnKey; on: boolean };

  /** The columns as last chosen (order and which show), from the browser; a column added since shows where it first was. */
  export function columnSettings(saved: unknown): ColumnSetting[] {
    const known = new Map<string, (typeof COLUMNS)[number]>(COLUMNS.map((c) => [c.key, c]));
    const out: ColumnSetting[] = [];
    if (Array.isArray(saved)) for (const s of saved) {
      const c = s && typeof s === 'object' ? known.get(String((s as { key?: unknown }).key)) : undefined;
      if (c && !out.some((o) => o.key === c.key)) out.push({ key: c.key, on: !!(s as { on?: unknown }).on });
    }
    COLUMNS.forEach((c, i) => { if (!out.some((o) => o.key === c.key)) out.splice(Math.min(i, out.length), 0, { key: c.key, on: c.on }); });
    return out;
  }
  /** Move column `from` to where `to` is. */
  export function moveColumn(cols: ColumnSetting[], from: ColumnKey, to: ColumnKey): ColumnSetting[] {
    const a = cols.findIndex((c) => c.key === from), b = cols.findIndex((c) => c.key === to);
    if (a < 0 || b < 0 || a === b) return cols;
    const out = [...cols], [c] = out.splice(a, 1);
    out.splice(b, 0, c);
    return out;
  }
</script>

<script lang="ts">
  // Review › Feedback › Table: the messages the menus leave, a row each, with the columns you choose (Columns:
  // show, hide, reorder; or drag a column's heading). The tick at the start of a row selects it for an update email
  // (`picked`, the ids; the heading's tick selects every row shown or none), and for Set status, which changes them all at once. Glossary ID, Example and Comments (and Status and Your note,
  // when shown) are filled in here and saved as you leave each; the example is drawn in the font chosen above.
  // ID opens the message in the Inbox. Under a Glossary ID: who else asked for that row, and the same person's other
  // messages on it to close as duplicates (FeedbackAlso.svelte).
  import * as I from '$lib/icons';
  import { hosted } from '$lib/hosted.svelte';
  import { day } from '$lib/pilot.svelte';
  import { pictureBlobs, pinyinOfMessage, shortId, sourceOf, STATUSES, STATUS_LABEL, TYPE_LABEL, zhOfMessage, type Feedback, type FeedbackPatch } from '$lib/feedback';
  import { rowNamed, rowUrl } from '$lib/feedbackRows';
  import { app } from '$lib/state.svelte';
  import FeedbackAlso from './FeedbackAlso.svelte';
  import SearchPick, { type Choice } from './SearchPick.svelte';

  let { list, all = list, rows, family, nextFamily = null, page, onsave, onopen, picked = $bindable([]) }: {
    /** `all`: every message, whatever the menus show, to find who else asked for the same row. */
    list: Feedback[]; all?: Feedback[]; rows: Choice[]; family: string | null; nextFamily?: string | null; page: string;
    onsave: (id: string, patch: FeedbackPatch) => Promise<void>;
    /** Open message `id` in the Inbox, from row `row` (to come back to). */
    onopen: (id: string, row: string) => void; picked?: string[];
  } = $props();

  let nPicked = $derived(list.filter((f) => picked.includes(f.id)).length);
  const pick = (id: string, on: boolean) => (picked = on ? [...picked.filter((x) => x !== id), id] : picked.filter((x) => x !== id));
  const pickAll = (on: boolean) => { const ids = new Set(list.map((f) => f.id)); picked = on ? [...picked.filter((x) => !ids.has(x)), ...ids] : picked.filter((x) => !ids.has(x)); };

  const KEY = 'jzp.feedback.columns.2';   // .2: since Feedback info (the first settings showed its parts each in a column)
  let cols = $state<ColumnSetting[]>(columnSettings((() => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } })()));
  $effect(() => { try { localStorage.setItem(KEY, JSON.stringify(cols)); } catch { /* private mode: they last this visit */ } });
  let shownCols = $derived(cols.filter((c) => c.on).map((c) => COLUMNS.find((x) => x.key === c.key)!));
  let picking = $state(false);
  let dragging = $state<ColumnKey | null>(null);
  let over = $state<ColumnKey | null>(null);
  let menu = $state<HTMLDivElement | null>(null);
  $effect(() => {
    if (!picking) return;
    const away = (e: PointerEvent) => { if (menu && !menu.contains(e.target as Node)) picking = false; };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  });
  const label = (k: ColumnKey) => COLUMNS.find((c) => c.key === k)!.label;
  function step(k: ColumnKey, by: -1 | 1) {
    const i = cols.findIndex((c) => c.key === k), j = i + by;
    if (j >= 0 && j < cols.length) cols = moveColumn(cols, k, cols[j].key);
  }

  // the pictures, as small blob: URLs (the bucket is private), for the rows shown
  let pics = $state<Record<string, string>>({});
  let asked = new Set<string>();
  $effect(() => {
    if (!shownCols.some((c) => c.key === 'photo' || c.key === 'info') || !hosted.client) return;
    const want = list.flatMap((f) => f.pictures).filter((p) => !asked.has(p));
    if (!want.length) return;
    want.forEach((p) => asked.add(p));
    pictureBlobs(hosted.client, want).then((got) => (pics = { ...pics, ...got }), () => {});
  });
  $effect(() => () => { for (const u of Object.values(pics)) URL.revokeObjectURL(u); });

  // a cell you're filling in saves when you leave it, if it changed
  let busy = $state<string | null>(null);
  async function put(f: Feedback, patch: FeedbackPatch) {
    const [k, v] = Object.entries(patch)[0] as [keyof Feedback, string | null];
    if ((f[k] ?? null) === v) return;
    busy = f.id;
    try { await onsave(f.id, patch); } finally { busy = null; }
  }
  const text = (e: Event) => ((e.currentTarget as HTMLInputElement | HTMLTextAreaElement).value.trim() || null);

  // Set status: every selected row shown gets the status chosen, one save each (a row whose status it is already is
  // left alone). Rows the Show menu then hides drop out of the table, as a status changed in a cell does.
  let bulk = $state<Feedback['status'] | ''>('');
  let bulkBusy = $state(0);
  let bulkErr = $state('');
  async function setStatus() {
    const s = bulk;
    if (!s) return;
    const todo = list.filter((f) => picked.includes(f.id) && f.status !== s);
    bulkErr = '';
    bulkBusy = todo.length;
    let failed = 0;
    for (const f of todo) {
      try { await onsave(f.id, { status: s }); } catch { failed++; }
      bulkBusy--;
    }
    bulkBusy = 0;
    bulk = '';
    if (failed) bulkErr = `${failed} of ${todo.length} didn't save: try them again.`;
  }
</script>

<div class="tools">
  <div class="cols" bind:this={menu}>
    <button class="sm" onclick={() => (picking = !picking)} aria-expanded={picking} aria-haspopup="true"><I.Columns size={14} /> Columns</button>
    {#if picking}
      <div class="float colmenu" role="group" aria-label="Columns">
        <p class="muted small">Tick the columns to show; the arrows, or dragging a heading, set their order.</p>
        <ul>
          {#each cols as c, i (c.key)}
            <li>
              <label><input type="checkbox" checked={c.on} onchange={(e) => (cols = cols.map((x) => (x.key === c.key ? { ...x, on: e.currentTarget.checked } : x)))} /> {label(c.key)}</label>
              <span class="spacer"></span>
              <button class="quiet sm ic" onclick={() => step(c.key, -1)} disabled={i === 0} data-tip="Earlier" aria-label="Move {label(c.key)} earlier"><I.Up size={14} /></button>
              <button class="quiet sm ic" onclick={() => step(c.key, 1)} disabled={i === cols.length - 1} data-tip="Later" aria-label="Move {label(c.key)} later"><I.Down size={14} /></button>
            </li>
          {/each}
        </ul>
        <button class="quiet sm" onclick={() => (cols = columnSettings(null))}>As at first</button>
      </div>
    {/if}
  </div>
  <span class="muted small">{list.length} {list.length === 1 ? 'message' : 'messages'}{nPicked ? `, ${nPicked} selected` : ''}{busy && !bulkBusy ? ' · saving…' : ''}</span>
  {#if nPicked}
    <span class="bulk">
      <label for="fbt-bulk" class="small">Set status of the {nPicked} selected</label>
      <select id="fbt-bulk" bind:value={bulk} disabled={!!bulkBusy}>
        <option value="">Choose…</option>
        {#each STATUSES as s}<option value={s}>{STATUS_LABEL[s]}</option>{/each}
      </select>
      <button class="sm" onclick={setStatus} disabled={!bulk || !!bulkBusy}>{bulkBusy ? `Saving… ${bulkBusy} to go` : 'Set'}</button>
    </span>
  {/if}
  {#if bulkErr}<span class="small err" role="alert"><I.Warn size={14} />{bulkErr}</span>{/if}
</div>

<div class="scroll">
  <table class="fbt">
    <thead>
      <tr>
        <th class="pick"><input type="checkbox" checked={nPicked > 0 && nPicked === list.length} indeterminate={nPicked > 0 && nPicked < list.length}
          onchange={(e) => pickAll(e.currentTarget.checked)} aria-label={nPicked === list.length ? 'Select none' : 'Select every row shown'} data-tip={nPicked === list.length ? 'Select none' : 'Select all'} /></th>
        {#each shownCols as c (c.key)}
          <th class={c.key} class:over={over === c.key && dragging !== c.key} draggable="true"
            ondragstart={(e) => { dragging = c.key; e.dataTransfer?.setData('text/plain', c.key); }}
            ondragover={(e) => { if (dragging) { e.preventDefault(); over = c.key; } }}
            ondragleave={() => { if (over === c.key) over = null; }}
            ondrop={(e) => { e.preventDefault(); if (dragging) cols = moveColumn(cols, dragging, c.key); dragging = over = null; }}
            ondragend={() => (dragging = over = null)}>{c.label}</th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each list as f (f.id)}
        {@const on = picked.includes(f.id)}
        <tr id="fbt-{f.id}" class:busy={busy === f.id} class:picked={on}>
          <td class="pick"><input type="checkbox" checked={on} onchange={(e) => pick(f.id, e.currentTarget.checked)} aria-label="Select #{shortId(f.id)}" /></td>
          {#each shownCols as c (c.key)}
            <td class={c.key}>
              {#if c.key === 'id'}
                <button class="link mono" onclick={() => onopen(f.id, f.id)} data-tip="Open it in the Inbox">#{shortId(f.id)}</button>
              {:else if c.key === 'from'}
                <span class="addr">{f.email || f.name || ''}</span>
              {:else if c.key === 'info'}
                {@const zh = zhOfMessage(f)}
                {@const py = pinyinOfMessage(f)}
                {@const src = sourceOf(f)}
                <div class="infobox">
                  {#if zh || py}<span>{#if zh}<span class="cjk">{zh}</span>{/if}{#if py}{zh ? ' ' : ''}({py}){/if}</span>{/if}
                  {#if f.pictures.length}
                    <span class="thumbs">
                      {#each f.pictures as p (p)}
                        {#if pics[p]}<a href={pics[p]} target="_blank" rel="noopener" data-tip="Open full size"><img src={pics[p]} alt="Picture {p.split('/').pop()}" /></a>
                        {:else}<span class="thumb-wait" aria-label="Loading a picture"></span>{/if}
                      {/each}
                    </span>
                  {/if}
                  <span class="muted">{TYPE_LABEL[f.kind]}</span>
                  {#if f.message.trim()}<span class="clamp" title={f.message}>{f.message.trim()}</span>{/if}
                  {#if src}<span class="muted">Source: {src}</span>{/if}
                </div>
              {:else if c.key === 'zh'}
                <span class="cjk">{zhOfMessage(f)}</span>
              {:else if c.key === 'pinyin'}
                {pinyinOfMessage(f)}
              {:else if c.key === 'message'}
                <span class="clamp" title={f.message}>{f.message}</span>
              {:else if c.key === 'source'}
                {sourceOf(f)}
              {:else if c.key === 'photo'}
                <span class="thumbs">
                  {#each f.pictures as p (p)}
                    {#if pics[p]}<a href={pics[p]} target="_blank" rel="noopener" data-tip="Open full size"><img src={pics[p]} alt="Picture {p.split('/').pop()}" /></a>
                    {:else}<span class="thumb-wait" aria-label="Loading a picture"></span>{/if}
                  {/each}
                </span>
              {:else if c.key === 'type'}
                {TYPE_LABEL[f.kind]}
              {:else if c.key === 'glossary'}
                {@const named = rowNamed(app.glossary, app.typing, f.glossary_id)}
                <div class="gid">
                  <SearchPick id="fbt-g-{f.id}" choices={rows} value={f.glossary_id ?? ''} label="Glossary row of #{shortId(f.id)}" placeholder="Choose…"
                    search="中文, pinyin, spelling or id" fixed onpick={(v) => put(f, { glossary_id: v })} />
                  {#if f.glossary_id}
                    <span class="muted small mono">{f.glossary_id}{#if !named} · not in the glossary{/if}</span>
                    <span class="gacts">
                      {#if named}<a href={rowUrl(page, f.glossary_id)} target="_blank" rel="noopener" data-tip="Its row on the font page" aria-label="Its row on the font page"><I.Opens size={14} /></a>{/if}
                      <button class="quiet sm ic" onclick={() => put(f, { glossary_id: null })} data-tip="Clear" aria-label="Clear the glossary row of #{shortId(f.id)}"><I.Close size={14} /></button>
                    </span>
                    <FeedbackAlso {all} {f} onthis={(p) => onsave(f.id, p)} {onsave} onopen={(id) => onopen(id, f.id)} />
                  {/if}
                </div>
              {:else if c.key === 'example'}
                <input class="mono ex-in" value={f.example ?? ''} placeholder="k3 勾三" aria-label="Example for #{shortId(f.id)}"
                  onchange={(e) => put(f, { example: text(e) })} />
                {#if f.example?.trim()}
                  {@const fam = f.status === 'next' ? nextFamily : family}
                  <span class="ex-out" style:font-family={fam ? `"${fam}"` : undefined} class:wait={!fam} title={f.status === 'next' ? 'In the next release’s font' : undefined}>{f.example.trim()}</span>
                {/if}
              {:else if c.key === 'comments'}
                <textarea rows="2" value={f.comments ?? ''} placeholder="For the update email" aria-label="Comments for #{shortId(f.id)}"
                  onchange={(e) => put(f, { comments: text(e) })}></textarea>
              {:else if c.key === 'status'}
                <select value={f.status} aria-label="Status of #{shortId(f.id)}" onchange={(e) => put(f, { status: e.currentTarget.value as Feedback['status'] })}>
                  {#each STATUSES as s}<option value={s}>{STATUS_LABEL[s]}</option>{/each}
                  {#if !STATUSES.includes(f.status)}<option value={f.status}>{STATUS_LABEL[f.status]}</option>{/if}
                </select>
              {:else if c.key === 'date'}
                <span class="nowrap">{day(f.created_at)}</span>
              {:else if c.key === 'note'}
                <textarea rows="2" value={f.note ?? ''} placeholder="Only admins see it" aria-label="Your note on #{shortId(f.id)}"
                  onchange={(e) => put(f, { note: text(e) })}></textarea>
              {/if}
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .tools { display: flex; gap: var(--space-4); align-items: center; flex-wrap: wrap; }
  .bulk { display: inline-flex; gap: var(--space-2); align-items: center; }
  .err { color: var(--status-danger); display: inline-flex; gap: var(--space-1); align-items: center; }
  .cols { position: relative; }
  .colmenu { position: absolute; z-index: 30; top: calc(100% + 4px); left: 0; width: 20rem; padding: var(--space-3) var(--space-4); display: flex; flex-direction: column; gap: var(--space-2); }
  .colmenu p { margin: 0; }
  .colmenu ul { list-style: none; margin: 0; padding: 0; }
  .colmenu li { display: flex; align-items: center; gap: var(--space-1); }
  .colmenu label { display: flex; align-items: center; gap: var(--space-2); font-size: var(--t-small); }
  .spacer { flex: 1; }
  .ic { width: var(--control-sm); padding: 0; justify-content: center; }
  .scroll { overflow: auto; max-height: 75vh; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--bg-panel); }
  .fbt { border-collapse: collapse; width: max-content; min-width: 100%; font-size: var(--t-small); }
  .fbt th { position: sticky; top: 0; z-index: 2; background: var(--bg-panel); text-align: left; padding: var(--space-3); border-bottom: 1px solid var(--border-strong); cursor: grab; white-space: nowrap; font-weight: 600; }
  .fbt th.over { box-shadow: inset 2px 0 0 var(--sel-border); }
  .fbt td { padding: var(--space-3); border-bottom: 1px solid var(--border); vertical-align: top; }
  .fbt tr.busy td { opacity: 0.7; }
  .fbt tr.picked td { background: var(--sel-bg); }
  .fbt tr { scroll-margin-top: 3rem; }
  .fbt .pick { width: 1%; cursor: default; padding-right: 0; }
  .infobox { width: 24rem; display: flex; flex-direction: column; gap: var(--space-2); }
  .mono { font-family: var(--font-mono); }
  .nowrap { white-space: nowrap; }
  .cjk { font-family: var(--font-cjk); font-size: var(--t-body); }
  .link { border: 0; background: none; color: var(--link); padding: 0; height: auto; font-weight: 400; }
  td.message .clamp { width: 20rem; }   /* widths go on what's inside: a cell's own min- or max-width leaves gaps between the columns */
  .clamp { display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; white-space: pre-wrap; }
  .addr { display: block; max-width: 14rem; overflow-wrap: anywhere; }
  .thumbs { display: flex; gap: var(--space-2); }
  .thumbs img, .thumb-wait { display: block; width: 48px; height: 48px; object-fit: cover; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg-field); }
  .thumb-wait { border-style: dashed; }
  .gid { min-width: 13rem; display: flex; flex-direction: column; gap: var(--space-1); }
  .gid :global(.pick) { flex: none; max-width: 16rem; }
  .gacts { display: inline-flex; gap: var(--space-2); align-items: center; }
  .ex-in { width: 9rem; }
  .ex-out { display: block; margin-top: var(--space-2); font-size: 2.25rem; line-height: 1.2; white-space: nowrap; }
  .ex-out.wait { color: var(--ink-faint); font-size: var(--t-small); }
  td.comments textarea, td.note textarea { width: 16rem; }
</style>
