<script lang="ts">
  // A glossary row whole, as the font page shows it, a line per side (Review): before, the request's, and on a conflict
  // your Builder's now. Each side is read with its own spellings and drawn with its own drawings and positions
  // (lib/rowSides.svelte.ts). A cell that isn't as it was before is marked. A new or removed subtitle shows all its rows.
  import { exampleSvg, fitToInk } from '$lib/exampleSvg';
  import { meaningHtml, notesOf, rowKey, rowName, type GRow } from '$lib/glossary';
  import { rowCells, type RowCells } from '$lib/glossaryCells';
  import { drawnStyle } from '$lib/glossaryDrafts';
  import type { SideView, SideWords } from '$lib/rowSides.svelte';
  import { app } from '$lib/state.svelte';
  import * as T from '$lib/typing';
  import GlossaryExample from './GlossaryExample.svelte';

  type Side = { title: string; rows: GRow[]; view: SideView; words: SideWords };
  let { section, sides }: { section: string; sides: Side[] } = $props();
  const SCALE = 0.04;                                    // px per font unit, as Glyphs › Glossary draws them

  let lines = $derived(sides.map((s) => s.rows.map((r) => ({ r, key: rowKey(r), c: rowCells(s.view, r, s.view.layout?.sections[section] ?? {}) }))));
  const PARTS = { zh: (c: RowCells) => c.zh, ascii: (c: RowCells) => c.ascii, pinyin: (c: RowCells) => c.pinyin, input: (c: RowCells) => c.input,
    output: (c: RowCells) => c.output.map((o) => o.word), meaning: (c: RowCells) => c.meaning };
  /** Another side's cell that isn't as it is before (a row there only on one side has nothing to compare). */
  function changed(n: number, key: string, c: RowCells, part: keyof typeof PARTS): boolean {
    const was = n > 0 ? lines[0].find((l) => l.key === key) : null;
    return !!was && JSON.stringify(PARTS[part](was.c)) !== JSON.stringify(PARTS[part](c));
  }
  /** The glyphs to draw red: the row's own, or what a custom row's marked text types (its other form too). */
  function red(s: Side, o: RowCells['output'][number]): string[] {
    const t = s.view.typing, p = T.partners(t);
    return o.glyphs ?? (o.marked ?? []).flatMap((m) => s.words.words[m]?.glyphs ?? []).flatMap((g) => [g, T.get(t, g).vert_variant, p[g]].filter(Boolean) as string[]);
  }
  const attr = (x: string) => x.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const unesc = (x: string) => x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  /** A definition as the page shows it, each {{u}} drawn as this side has it (its text until it is, or if it can't be). */
  function definition(s: Side, text: string): string {
    return meaningHtml(text, notesOf(s.view.layout?.footer)).replace(/<jzp>([^<]*)<\/jzp>/g, (_, w: string) => {
      const word = unesc(w).trim(), got = s.words.words[word], svg = got ? exampleSvg(got.pieces, s.view.svgs, [], app.control) : null;
      if (!svg) return `<code>${w.trim()}</code>`;
      const fit = fitToInk(svg);
      return `<jzp data-tip="${attr(word)}"><img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(fit)}" alt="${attr(word)}" style="${drawnStyle(fit)}" /></jzp>`;
    });
  }
</script>

<div class="scroll">
  <table>
    <thead><tr><th></th><th>中文</th><th>ASCII</th><th>拼音</th><th>Input</th><th>Output</th><th>Definition</th></tr></thead>
    {#each sides as s, n (s.title)}
      <tbody>
        {#each lines[n] as { r, key, c }, i (key + i)}
          <tr>
            {#if i === 0}<th class="side" scope="rowgroup" rowspan={lines[n].length}>{s.title}</th>{/if}
            <td class="zh" class:chg={changed(n, key, c, 'zh')}>
              {#if c.custom}<span class="tag custom" data-tip={c.glyphs.length ? `Every cell written by hand. Stands for ${c.glyphs.join(', ')}` : 'Every cell written by hand'}>custom</span>{/if}
              {#each c.zh as z, k (k)}<div>{z}</div>{:else}{#if !c.custom}<span class="muted">{rowName(r)}</span>{/if}{/each}</td>
            <td class="mono" class:chg={changed(n, key, c, 'ascii')}>{#each c.ascii as a, k (k)}<div>{a}</div>{/each}</td>
            <td class:chg={changed(n, key, c, 'pinyin')}>{c.pinyin}</td>
            <td class="in" class:chg={changed(n, key, c, 'input')}>
              {#each c.input as l, k (k)}<div class:zh={l.zh} class:mono={!l.zh}>{@html l.html}</div>{/each}
              {#if c.shared && c.input.length}<span class="muted small" data-tip="It has no example of its own, so it shows its subtitle's, with this glyph in it">default example</span>{/if}</td>
            <td class="out" class:chg={changed(n, key, c, 'output')}>
              <div class="outs">{#each c.output as o, k (k)}{@const w = s.words.words[o.word]}{#if w}<GlossaryExample pieces={w.pieces} svgs={s.view.svgs} mark={red(s, o)} scale={SCALE} />{:else}<span class="muted mono small">{o.word}</span>{/if}{/each}</div></td>
            <td class="def" class:chg={changed(n, key, c, 'meaning')}>{#if c.meaning}{@html definition(s, c.meaning)}{:else}<span class="muted">none</span>{/if}</td>
          </tr>
        {:else}
          <tr><th class="side" scope="row">{s.title}</th><td colspan="6" class="muted">{n === 0 ? 'none' : 'taken out'}</td></tr>
        {/each}
      </tbody>
    {/each}
  </table>
</div>

<style>
  .scroll { overflow-x: auto; }
  table { border-collapse: collapse; font-size: var(--t-small); width: 100%; }
  th, td { padding: var(--space-2) var(--space-4); text-align: left; vertical-align: top; }
  tr > :first-child { padding-left: 0; }
  tbody tr > * { border-bottom: 1px solid var(--hairline); }
  thead th { font-weight: 600; border-bottom: 1px solid var(--border-strong); white-space: nowrap; }
  .side { font-weight: 600; color: var(--ink-muted); white-space: nowrap; }
  .zh { font-family: var(--font-cjk); font-size: var(--t-panel); white-space: nowrap; }
  .mono { font-family: var(--font-mono); white-space: nowrap; }
  .in :global(.red) { color: var(--accent); }
  .small { font-size: var(--t-caption); }
  .custom { font-family: var(--font-serif); margin-bottom: var(--space-1); }
  .outs { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: flex-end; }
  .def { min-width: 180px; width: 40%; line-height: 1.5; }
  .def :global(jzp) { display: inline-block; min-width: 1em; font-size: 40px; line-height: 1; vertical-align: -0.2em; text-align: center; background: color-mix(in srgb, var(--ink) 5%, transparent); border: 1px solid var(--hairline); border-radius: var(--radius-lg); }
  .chg { background: var(--status-draft-bg); }
</style>
