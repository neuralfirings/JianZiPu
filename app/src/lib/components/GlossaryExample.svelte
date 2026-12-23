<script lang="ts">
  // One example word drawn from the live preview's layout (api.words): its glyphs at their places,
  // the row's glyph in the accent colour, as the font page marks it (Glyphs > Glossary, Usage).
  import type { WordPiece } from '$lib/api';
  import { app } from '$lib/state.svelte';
  import { parseSvg } from '$lib/svg';
  import { drawingOf } from '$lib/twins';
  import { tick } from 'svelte';
  /** `scale`: px per font unit, so every character is the same size (a vertical word grows taller); else `height`. */
  /** `mark`: the glyphs drawn red (the row's glyph or its word's), none when the example is only the row. */
  /** `svgs`: the drawings to use, the Builder's own by default (Review draws a row as the request has it). */
  let { pieces, mark, height = 56, scale = 0, svgs }: { pieces: WordPiece[]; mark: string[]; height?: number; scale?: number; svgs?: Record<string, string> } = $props();
  let from = $derived(svgs ?? app.svgs);
  // the blank control glyphs (the colon before a vertical word, the chord bar's space) draw nothing: leave
  // them out of the size, or a vertical word sits under an empty gap
  let els = $derived(pieces.flatMap((p) => p.elements).filter((e) => e.glyph && !app.control.includes(e.glyph)));
  /** What the drawings really cover, in the example's units (y down), measured once they're drawn: a drawing
   *  can reach well past its part's box (散's top, 挑's arrow), and the example's size must hold all of it, or
   *  it spills over the row above. */
  let ink = $state<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  let root = $state<SVGSVGElement | null>(null);
  let box = $derived.by(() => {
    if (!els.length) return null;
    let x0 = Math.min(...els.map((e) => e.x)), x1 = Math.max(...els.map((e) => e.x + e.size[0]));
    let y0 = -Math.max(...els.map((e) => e.y + e.size[1])), y1 = -Math.min(...els.map((e) => e.y));
    if (ink) { x0 = Math.min(x0, ink.x0); x1 = Math.max(x1, ink.x1); y0 = Math.min(y0, ink.y0); y1 = Math.max(y1, ink.y1); }
    // a little room round it; before it's measured, a guess at what a drawing past its box needs
    const pad = (ink ? 0.04 : 0.1) * Math.max(x1 - x0, y1 - y0);
    return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
  });
  $effect(() => {
    void els; void from;
    ink = null;
    const el = root;
    if (!el) return;
    void tick().then(() => {
      let m: { x0: number; y0: number; x1: number; y1: number } | null = null;
      for (const s of el.querySelectorAll<SVGSVGElement>(':scope > svg')) {
        try {
          const b = s.getBBox(), vb = s.viewBox.baseVal, sx = s.width.baseVal.value / (vb.width || 1), sy = s.height.baseVal.value / (vb.height || 1);
          if (!b.width && !b.height) continue;
          const x = s.x.baseVal.value, y = s.y.baseVal.value;
          const r = { x0: x + (b.x - vb.x) * sx, x1: x + (b.x + b.width - vb.x) * sx, y0: y + (b.y - vb.y) * sy, y1: y + (b.y + b.height - vb.y) * sy };
          m = m ? { x0: Math.min(m.x0, r.x0), y0: Math.min(m.y0, r.y0), x1: Math.max(m.x1, r.x1), y1: Math.max(m.y1, r.y1) } : r;
        } catch { /* not drawn (no layout, as in tests): the guess stands */ }
      }
      ink = m;
    });
  });
</script>

{#if box}
  {@const h = scale ? Math.min(160, Math.round(box.h * scale)) : height}
  <svg class="ex" bind:this={root} viewBox="{box.x} {box.y} {box.w} {box.h}" height={h} width={Math.max(16, Math.round((h * box.w) / box.h))} aria-hidden="true">
    {#each els as e, i (i)}
      {@const g = parseSvg(drawingOf(e.glyph, from))}
      {#if g}<svg x={e.x} y={-(e.y + e.size[1])} width={e.size[0]} height={e.size[1]} viewBox={g.viewBox} class:mark={mark.includes(e.glyph)}>{@html g.inner}</svg>{/if}
    {/each}
  </svg>
{/if}

<style>
  .ex { display: block; color: var(--glyph, var(--ink)); overflow: visible; }
  .ex svg { overflow: visible; }
  .mark { color: var(--accent); }
</style>
