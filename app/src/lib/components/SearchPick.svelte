<script lang="ts" module>
  /** One choice: `label` is what's shown, `search` more text a search matches (pinyin, a section, an id),
   *  `group` the heading it's listed under, `note` a quiet word after it. */
  export type Choice = { value: string; label: string; group?: string; note?: string; search?: string };
</script>

<script lang="ts">
  // A menu with a search box: a button showing the choice, and a list under it that narrows as you type
  // (tone marks, case and spaces don't count, as the glossary's search). Arrow keys move, Enter picks,
  // Esc closes. For lists too long for a <select>: Review › Feedback's glossary rows.
  import * as I from '$lib/icons';
  import { norm } from '$lib/glossarySearch';
  import { onMount, tick } from 'svelte';

  /** `autoopen`: open with the search box ready when it first shows (it was asked for: Link to one…). `onpick`: told of
   *  each choice made (a table's cell saves it). `fixed`: the list floats over the page, so a scrolling box round it (a
   *  table's) doesn't cut it off; it closes when the page scrolls. */
  let { choices, value = $bindable(''), placeholder = 'Choose…', search = 'Search', id, label, autoopen = false, onpick, fixed = false }: {
    choices: Choice[]; value?: string; placeholder?: string; search?: string; id?: string; label: string; autoopen?: boolean; onpick?: (v: string) => void; fixed?: boolean;
  } = $props();
  let pos = $state<{ left: number; top?: number; bottom?: number } | null>(null);

  let open = $state(false);
  let q = $state('');
  let at = $state(0);
  let box = $state<HTMLInputElement | null>(null);
  let list = $state<HTMLUListElement | null>(null);
  let root = $state<HTMLDivElement | null>(null);

  let shown = $derived.by(() => {
    const t = norm(q);
    return t ? choices.filter((c) => norm(`${c.label} ${c.search ?? ''} ${c.group ?? ''}`).includes(t)) : choices;
  });
  let current = $derived(choices.find((c) => c.value === value) ?? null);

  async function toggle() {
    open = !open;
    if (!open) return;
    q = '';
    at = Math.max(0, shown.findIndex((c) => c.value === value));
    if (fixed && root) {
      // below the button, or above it when the window has more room there
      const r = root.getBoundingClientRect(), below = innerHeight - r.bottom;
      pos = below >= 320 || below >= r.top ? { left: r.left, top: r.bottom + 4 } : { left: r.left, bottom: innerHeight - r.top + 4 };
    }
    await tick();
    box?.focus();
    scrollTo(at);
  }
  function pick(c: Choice) { value = c.value; open = false; onpick?.(c.value); }
  function scrollTo(i: number) { list?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest' }); }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!shown.length) return;
      at = (at + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length;
      scrollTo(at);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (shown[at]) pick(shown[at]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      open = false;
    }
  }
  $effect(() => {
    if (!open || !fixed) return;
    const shut = (e: Event) => { if (!(e.target instanceof Node && root?.contains(e.target))) open = false; };
    addEventListener('scroll', shut, true);
    addEventListener('resize', shut);
    return () => { removeEventListener('scroll', shut, true); removeEventListener('resize', shut); };
  });
  $effect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (root && !root.contains(e.target as Node)) open = false; };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  });
  $effect(() => { void q; at = 0; });
  onMount(() => { if (autoopen) void toggle(); });
</script>

<div class="pick" bind:this={root}>
  <button {id} type="button" class="face" onclick={toggle} aria-haspopup="listbox" aria-expanded={open} aria-label={label}>
    <span class:muted={!current}>{current ? current.label : placeholder}</span><I.Dropdown size={14} />
  </button>
  {#if open}
    <div class="menu float" class:fixed style:left={fixed && pos ? `${pos.left}px` : undefined}
      style:top={fixed && pos?.top != null ? `${pos.top}px` : undefined} style:bottom={fixed && pos?.bottom != null ? `${pos.bottom}px` : undefined}>
      <label class="find"><I.Search size={14} /><input bind:this={box} bind:value={q} onkeydown={key} placeholder={search} aria-label={search}
        role="combobox" aria-expanded="true" aria-controls="{id ?? 'pick'}-list" aria-activedescendant={shown[at] ? `${id ?? 'pick'}-o${at}` : undefined} /></label>
      <ul bind:this={list} id="{id ?? 'pick'}-list" role="listbox" aria-label={label}>
        {#each shown as c, i (c.value)}
          {#if c.group && c.group !== shown[i - 1]?.group}<li class="group" role="presentation">{c.group}</li>{/if}
          <li id="{id ?? 'pick'}-o{i}" data-i={i} role="option" aria-selected={c.value === value} class:at={i === at}
            onpointerenter={() => (at = i)} onpointerdown={(e) => { e.preventDefault(); pick(c); }}>
            <span>{c.label}</span>{#if c.note}<span class="note">{c.note}</span>{/if}
          </li>
        {:else}
          <li class="none" role="presentation">{q.trim() ? `Nothing matches “${q}”` : 'Nothing to choose yet'}</li>
        {/each}
      </ul>
    </div>
  {/if}
</div>

<style>
  .pick { position: relative; display: inline-block; min-width: 0; flex: 1 1 18rem; max-width: 30rem; }
  .face { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); text-align: left; }
  .face span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .menu.fixed { position: fixed; top: auto; width: 22rem; z-index: 60; }
  .menu { position: absolute; z-index: 30; top: calc(100% + 4px); left: 0; width: max(100%, 22rem); max-width: 90vw; display: flex; flex-direction: column; }
  .find { display: flex; align-items: center; gap: var(--space-2); padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--border); color: var(--ink-muted); }
  .find input { flex: 1; min-width: 0; border: 0; background: transparent; outline: none; padding: var(--space-1) 0; }
  ul { list-style: none; margin: 0; padding: var(--space-1) 0; max-height: 18rem; overflow: auto; }
  li { padding: var(--space-1) var(--space-3); cursor: pointer; display: flex; gap: var(--space-2); align-items: baseline; }
  li.at { background: var(--sel-bg); }
  li[aria-selected='true'] { font-weight: 600; }
  li .note { margin-left: auto; color: var(--ink-faint); font-size: var(--t-small); white-space: nowrap; }
  li.group { cursor: default; padding-top: var(--space-2); font-size: var(--t-caption); color: var(--ink-faint); text-transform: uppercase; letter-spacing: 0.04em; }
  li.none { cursor: default; color: var(--ink-faint); }
</style>
