<script lang="ts">
  // A ? beside a heading that opens its help text, like a panel's ? (Panel.svelte): the same words
  // as the help page, with a "More in Help" link to its entry there.
  import * as I from '$lib/icons';
  import type { HelpTopic } from '$lib/help';

  let { help, href, label }: { help: HelpTopic; href?: string; label?: string } = $props();

  const uid = Math.random().toString(36).slice(2, 8);
  let btn = $state<HTMLButtonElement>();
  let open = $state(false);
  let at = $state({ top: 0, left: 0, width: 300 });

  function toggle() {
    if (open) { open = false; return; }
    const r = btn!.getBoundingClientRect();
    const width = Math.min(300, window.innerWidth - 32);
    const left = Math.max(16, Math.min(r.left, window.innerWidth - width - 16));
    at = { top: r.bottom + 2, left, width };
    open = true;
  }
  function close(refocus = false) { if (open) { open = false; if (refocus) btn?.focus(); } }
</script>

<svelte:window onpointerdown={() => close()} onkeydown={(e) => { if (e.key === 'Escape') close(true); }} />

<button class="hp-btn" bind:this={btn} data-tip="About {label ?? help.title}" aria-label="About {label ?? help.title}" aria-haspopup="dialog" aria-expanded={open} aria-controls="hp-{uid}"
  onpointerdown={(e) => e.stopPropagation()} onclick={(e) => { e.stopPropagation(); toggle(); }}><I.Help /></button>
{#if open}
  <div class="help-pop float" id="hp-{uid}" role="dialog" aria-label={help.title} tabindex="-1" style="top: {at.top}px; left: {at.left}px; width: {at.width}px"
    onpointerdown={(e) => e.stopPropagation()}>
    <p>{@html help.html}</p>
    {#if href}<a class="more" {href} onclick={() => (open = false)}>More in Help →</a>{/if}
  </div>
{/if}

<style>
  .hp-btn { display: inline-flex; align-items: center; justify-content: center; vertical-align: middle; flex: none; height: 22px; width: 22px; padding: 0; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--ink-faint); }
  .hp-btn:hover { color: var(--ink); background: var(--bg-hover); }
  .hp-btn[aria-expanded="true"] { color: var(--link); background: var(--sel-bg); }
  .help-pop { position: fixed; z-index: 60; padding: var(--space-4) var(--space-5); white-space: normal; font: var(--t-label)/20px var(--font-serif); color: var(--ink); text-align: left; }
  .help-pop p { margin: 0; }
  .help-pop .more { display: block; margin-top: var(--space-3); padding-top: var(--space-3); border-top: 1px solid var(--hairline); color: var(--link); }
  @media (max-width: 759.98px) {
    .hp-btn { width: var(--control-md); height: var(--control-md); }
  }
</style>
