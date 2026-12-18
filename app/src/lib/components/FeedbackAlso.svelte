<script lang="ts">
  // Review › Feedback: who else asked for a message's glossary row (lib/feedback.ts alsoAsked), under its Glossary ID in
  // the Table and the Inbox. "Requested by 2 other users": other people, once each however often they asked (the tip
  // names them). The same person's other messages on the row: their links, and Close this as duplicate (Won't do, and
  // "Duplicate of #…" in its note, of their first) or Close others as duplicate (each of them, of this one).
  import * as I from '$lib/icons';
  import { alsoAsked, closeAsDuplicate, duplicateOf, shortId, type Feedback, type FeedbackPatch } from '$lib/feedback';

  let { all, f, glossaryId = f.glossary_id, onthis, onsave, onopen }: {
    all: Feedback[]; f: Feedback; glossaryId?: string | null;
    /** Close this message (the Inbox saves it with the rest of its form). */
    onthis: (patch: FeedbackPatch) => Promise<void>;
    onsave: (id: string, patch: FeedbackPatch) => Promise<void>; onopen: (id: string) => void;
  } = $props();

  let also = $derived(alsoAsked(all, f, glossaryId));
  let dupOf = $derived(duplicateOf(f));
  let dupRow = $derived(dupOf ? all.find((x) => x.id.startsWith(dupOf!)) ?? null : null);
  let busy = $state(false);
  async function closing(work: () => Promise<unknown>) {
    busy = true;
    try { await work(); } catch { /* the screen's banner says why */ } finally { busy = false; }
  }
  const closeThis = () => closing(() => onthis(closeAsDuplicate(f, also.mine[0])));
  const closeOthers = () => closing(async () => { for (const x of also.mine) await onsave(x.id, closeAsDuplicate(x, f)); });
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
</script>

{#if also.others.length}
  <span class="also muted small" data-tip={also.others.map((o) => o.list.length > 1 ? `${o.who} (${o.list.length} times)` : o.who).join(', ')}>
    <I.People size={14} /> Requested by {n(also.others.length, 'other user', 'other users')}</span>
{/if}
{#if dupOf}
  <span class="also muted small"><I.Duplicate size={14} /> Duplicate of
    {#if dupRow}<button class="link mono" onclick={() => onopen(dupRow!.id)} data-tip="Open it in the Inbox">#{dupOf}</button>{:else}<span class="mono">#{dupOf}</span>{/if}</span>
{:else if also.mine.length}
  <div class="dups" role="group" aria-label="Asked for before by the same person">
    <span class="small"><I.Duplicate size={14} /> This user already requested it in
      {#each also.mine as x, i (x.id)}{i ? ', ' : ''}<button class="link mono" onclick={() => onopen(x.id)} data-tip="Open it in the Inbox">#{shortId(x.id)}</button>{/each}</span>
    <span class="acts">
      <button class="sm" onclick={closeThis} disabled={busy} data-tip="Won't do, with “Duplicate of #{shortId(also.mine[0].id)}” added to your note">Close this as duplicate</button>
      <button class="sm" onclick={closeOthers} disabled={busy} data-tip="Each of them Won't do, with “Duplicate of #{shortId(f.id)}” added to its note">Close {also.mine.length === 1 ? 'the other' : 'the others'} as duplicate</button>
    </span>
  </div>
{/if}

<style>
  .also { display: inline-flex; align-items: center; gap: var(--space-2); }
  .dups { display: flex; flex-direction: column; gap: var(--space-2); max-width: 18rem; padding: var(--space-2) var(--space-3); border: 1px solid var(--status-draft); border-radius: var(--radius-md); background: var(--status-draft-bg); }
  .dups > span:first-child { display: inline; }
  .dups :global(svg) { vertical-align: -2px; color: var(--status-draft); }
  .acts { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  .link { border: 0; background: none; color: var(--link); padding: 0; height: auto; font-weight: 400; font-size: inherit; }
  .mono { font-family: var(--font-mono); }
</style>
