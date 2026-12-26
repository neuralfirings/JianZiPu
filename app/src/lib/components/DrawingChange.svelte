<script module lang="ts">
  /** Show changes stays open from glyph to glyph, until it's closed. */
  let shown = $state({ open: false });
</script>

<script lang="ts">
  // What changed between two versions of a drawing: a line in words, and Show changes, both drawn over each other large
  // with the spots that differ ringed and zoomed in on (lib/drawingDiff.ts).
  import * as I from '$lib/icons';
  import { allOver, changeText, closeUp, drawingChange, paintDiff, spotText, tiny, type Box, type Change, type Spot } from '$lib/drawingDiff';
  let { before, after }: { before: string; after: string } = $props();
  const BIG = 320, SMALL = 128, MOST = 6;
  let c = $state.raw<Change | null>(null);
  $effect(() => {
    const b = before, a = after;
    let gone = false;
    c = null;
    void drawingChange(b, a).then((x) => { if (!gone) c = x; });
    return () => { gone = true; };
  });
  let ringed = $derived(c?.kind === 'redrawn' && !allOver(c) ? c.spots.slice(0, MOST) : []);
  /** What a spot's picture shows: the spot and some of the drawing round it. */
  const round = (s: Spot, f: Box): Box => { const n = Math.max(s.w, s.h) * 2.2, side = Math.max(n, 0.05 * Math.max(f[2], f[3])); return [s.x + s.w / 2 - side / 2, s.y + s.h / 2 - side / 2, side, side]; };
  /** A canvas can't take a theme's colours by name. */
  function paint(node: HTMLCanvasElement, at: { area: Box; size: number }) {
    const css = getComputedStyle(node), v = (n: string) => css.getPropertyValue(n).trim();
    const go = (q: typeof at) => void paintDiff(node, before, after, q.area, q.size * 2, { before: v('--ov-before'), after: v('--ov-after'), both: v('--border-strong') }).catch(() => {});
    go(at);
    return { update: go };
  }
</script>

{#if c}
  <div class="what">
    {#if c.kind === 'same' || tiny(c)}<span class="tag">{c.kind === 'same' ? 'no visible change' : 'tiny change'}</span>{/if}
    <span>{changeText(c)}</span>
    {#if c.spots.length}
      <button class="sm" aria-expanded={shown.open} onclick={() => (shown.open = !shown.open)}>{#if shown.open}<I.Unfolded size={14} /> Hide changes{:else}<I.Folded size={14} /> Show changes{/if}</button>
    {/if}
  </div>
  {#if shown.open && c.spots.length}
    {@const [x, y, w, h] = c.area}
    {@const k = BIG / Math.max(w, h)}
    {#key c}
      <div class="more">
        <div class="big" style="width:{w * k}px;height:{h * k}px">
          <canvas use:paint={{ area: c.area, size: BIG }} style="width:{w * k}px;height:{h * k}px" aria-label="Before and after, drawn over each other"></canvas>
          <svg viewBox="0 0 {w * k} {h * k}" width={w * k} height={h * k} aria-hidden="true">
            {#each c.frames as f, i (i)}
              {#if i || f[2] !== c.frames[1][2] || f[3] !== c.frames[1][3]}<rect class="frame" class:was={!i} x={(c.frames[0][0] - x) * k} y={(c.frames[0][1] + c.frames[0][3] - f[3] - y) * k} width={f[2] * k} height={f[3] * k} />{/if}
            {/each}
            {#each ringed as s, i (i)}
              {@const r = Math.max(12, (Math.hypot(s.w, s.h) / 2) * k + 6)}
              {@const cx = (s.x + s.w / 2 - x) * k}
              {@const cy = (s.y + s.h / 2 - y) * k}
              <circle {cx} {cy} {r} />
              {#if ringed.length > 1}<text x={cx + r * 0.75 + 4} y={cy - r * 0.75}>{i + 1}</text>{/if}
            {/each}
          </svg>
        </div>
        <div class="side">
          <p class="muted small key"><span class="sw new"></span> added <span class="sw old"></span> taken away <span class="sw both"></span> the same</p>
          {#if !ringed.length && !(c.kind === 'resized' && Math.max(Math.abs(c.sx - 1), Math.abs(c.sy - 1)) > 0.05)}
            <figure>
              <canvas use:paint={{ area: closeUp(c), size: SMALL }} style="width:{SMALL}px;height:{SMALL}px" aria-hidden="true"></canvas>
              <figcaption>One edge, close up</figcaption>
            </figure>
          {:else if ringed.length}
            <div class="spots">
              {#each ringed as s, i (i)}
                <figure>
                  <canvas use:paint={{ area: round(s, c.frames[0]), size: SMALL }} style="width:{SMALL}px;height:{SMALL}px" aria-hidden="true"></canvas>
                  <figcaption>{ringed.length > 1 ? `${i + 1}. ` : ''}{spotText(s, c.area)}</figcaption>
                </figure>
              {/each}
            </div>
            {#if c.spots.length > ringed.length}<p class="muted small">And {c.spots.length - ringed.length} smaller.</p>{/if}
          {/if}
        </div>
      </div>
    {/key}
  {/if}
{/if}

<style>
  .what { display: flex; align-items: center; gap: var(--space-4); flex-wrap: wrap; }
  .more { display: flex; gap: var(--space-6); flex-wrap: wrap; align-items: flex-start; }
  .big { position: relative; flex: none; margin: var(--space-2); }
  .big canvas, .big svg { position: absolute; inset: 0; }
  .big svg { overflow: visible; }
  .frame { fill: none; stroke: var(--border); }
  .frame.was { stroke: var(--ov-before); stroke-dasharray: 4 3; }
  circle { fill: none; stroke: var(--ov-measure); stroke-width: 2; }
  text { fill: var(--ov-measure); font: 600 var(--t-small) var(--font-serif); }
  .side { flex: 1; min-width: 200px; display: flex; flex-direction: column; gap: var(--space-4); }
  .side p { margin: 0; }
  .key { display: flex; align-items: center; gap: var(--space-2); }
  .sw { width: 10px; height: 10px; border-radius: var(--radius-sm); }
  .sw:not(:first-child) { margin-left: var(--space-4); }
  .new { background: var(--ov-after); }
  .old { background: var(--ov-before); }
  .both { background: var(--border-strong); }
  .spots { display: flex; gap: var(--space-5); flex-wrap: wrap; }
  figure { margin: 0; width: 128px; display: flex; flex-direction: column; gap: var(--space-2); }
  figure canvas { border: 1px solid var(--hairline); border-radius: var(--radius-sm); background: var(--bg-canvas); }
  figcaption { font-size: var(--t-small); }
</style>
