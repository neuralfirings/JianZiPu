<script lang="ts">
  // One outline from its SVG text (not by name): Review's before / after / overlay.
  // tone: 'before' = dashed orange edge, 'after' = solid blue edge (design system ov-before / ov-after).
  // The box is the glyph's frame; a stroke that reaches past it shows whole, with room kept for it round the box.
  // beside: the drawings shown next to this one, so their boxes stay the same size and line up.
  // within: everything inside `size` (a thumbnail): the box is drawn smaller to make the room.
  import { parseSvg } from '$lib/svg';
  import { pastAll } from '$lib/exampleSvg';
  let { text, size = 96, ghost = null, label = '', tone = null, beside = [], within = false }: { text: string | null | undefined; size?: number; ghost?: string | null; label?: string; tone?: 'before' | 'after' | null; beside?: (string | null | undefined)[]; within?: boolean } = $props();
  let p = $derived(parseSvg(text ?? undefined));
  let g = $derived(parseSvg(ghost ?? undefined));
  let past = $derived(pastAll([text, ghost, ...beside]));
  let reach = $derived(Math.max(1 + past.l + past.r, 1 + past.t + past.b));
  /** The box's own size: a drawing far bigger than its box (over twice it) is drawn smaller, not over the page. */
  let s = $derived(size * Math.min(1, (within ? 1 : 2) / reach));
</script>

<figure style={within ? `width:${size}px;height:${size}px;justify-content:center` : ''}>
  <div class="box {tone ?? ''}" style="width:{s}px;height:{s}px;margin:{s * past.t}px {s * past.r}px {s * past.b}px {s * past.l}px">
    {#if g}<svg class="ghost" viewBox={g.viewBox} width={s} height={s} aria-hidden="true">{@html g.inner}</svg>{/if}
    {#if p}<svg viewBox={p.viewBox} width={s} height={s} class:over={!!g} aria-label={label}>{@html p.inner}</svg>
    {:else}<span class="none">none</span>{/if}
  </div>
  {#if label}<figcaption>{label}</figcaption>{/if}
</figure>

<style>
  figure { margin: 0; display: flex; flex-direction: column; gap: var(--space-2); align-items: center; }
  .box { position: relative; flex: none; border: 1px solid var(--hairline); border-radius: var(--radius-sm); background: var(--bg-canvas); color: var(--glyph); }
  .box.before { border: 1px dashed var(--ov-before); }
  .box.after { border: 1px solid var(--ov-after); }
  .box svg { position: absolute; inset: 0; overflow: visible; }
  .ghost { color: var(--ov-before); opacity: .55; }
  .over { color: var(--ov-after); opacity: .75; }
  .none { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--ink-muted); font-size: var(--t-small); }
  figcaption { font-size: var(--t-small); font-weight: 600; }
</style>
