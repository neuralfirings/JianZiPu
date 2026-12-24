<script lang="ts">
  // One outline from its SVG text (not by name): Review's before / after / overlay.
  // tone: 'before' = dashed orange edge, 'after' = solid blue edge (design system ov-before / ov-after).
  // The box is the glyph's frame; a stroke that reaches past it shows whole, with room kept for it round the box.
  // beside: the drawings shown next to this one, so they line up and show at the size each is in the font (a 350 box half the size of a 660 one).
  // within: everything inside `size` (a thumbnail): the box is drawn smaller to make the room.
  import { parseSvg } from '$lib/svg';
  import { boxSize, pastAll } from '$lib/exampleSvg';
  let { text, size = 96, ghost = null, label = '', tone = null, beside = [], within = false }: { text: string | null | undefined; size?: number; ghost?: string | null; label?: string; tone?: 'before' | 'after' | null; beside?: (string | null | undefined)[]; within?: boolean } = $props();
  let p = $derived(parseSvg(text ?? undefined));
  let g = $derived(parseSvg(ghost ?? undefined));
  let past = $derived(pastAll([text, ghost, ...beside]));
  let reach = $derived(Math.max(1 + past.l + past.r, 1 + past.t + past.b));
  /** The box's own size: a drawing far bigger than its box (over twice it) is drawn smaller, not over the page. */
  let slot = $derived(size * Math.min(1, (within ? 1 : 2) / reach));
  let most = $derived(Math.max(1, ...[text, ghost, ...beside].map(boxSize)));
  let s = $derived(slot * (boxSize(text) || most) / most);
  let gs = $derived(slot * boxSize(ghost) / most);
</script>

<figure style={within ? `width:${size}px;height:${size}px;justify-content:center` : ''}>
  <div class="box {tone ?? ''}" style="width:{s}px;height:{s}px;margin:{slot * (1 + past.t) - s}px {slot * (1 + past.r) - s}px {slot * past.b}px {slot * past.l}px">
    {#if g && Math.abs(gs - s) > 1}<span class="was" style="width:{gs}px;height:{gs}px"></span>{/if}
    {#if g}<svg class="ghost" viewBox={g.viewBox} width={gs} height={gs} aria-hidden="true">{@html g.inner}</svg>{/if}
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
  .box svg { position: absolute; left: 0; bottom: 0; overflow: visible; }
  .was { position: absolute; left: 0; bottom: 0; border: 1px dashed var(--ov-before); }
  .ghost { color: var(--ov-before); opacity: .55; }
  .over { color: var(--ov-after); opacity: .75; }
  .none { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--ink-muted); font-size: var(--t-small); }
  figcaption { font-size: var(--t-small); font-weight: 600; }
</style>
