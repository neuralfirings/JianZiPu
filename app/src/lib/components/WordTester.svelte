<script lang="ts">
  // Words typed through the live rules: GSUB of the last build, the unsaved design for
  // positions, unsaved outlines (Glyph.svelte reads app.preview first). One component for
  // every screen: the Layouts Tester panel (click a word to open it) and the glyph editor
  // (`glyph`: starts from sample words that use it and dims the words that don't). With `before`, it
  // compares two designs (Review): one set of words drawn both ways, side by side or one over the other
  // (before in --ov-before, after in --ov-after, as Review's glyph overlays).
  import * as I from '$lib/icons';
  import { api, type Design, type WordPayload, type WordPiece } from '$lib/api';
  import { app } from '$lib/state.svelte';
  import { drawingOf } from '$lib/twins';
  import { anchorNames, inkSpill, wordPage } from '$lib/shape';
  import { SAMPLE_SETS, DEFAULT_STRIP } from '$lib/words';
  import { wordsAbout, type About } from '$lib/sampleWords';
  import WordCanvas from './WordCanvas.svelte';
  import WordInfo from './WordInfo.svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';

  let {
    design = null, before = null, about = null, glyph = null, storageKey = null, showBoxes = false, size: size0 = 116, onpick,
    words: words0 = null, typed = null, typedBefore = null, drawings = null, drawingsBefore = null, toEmail = null, ontoemail, afterTitle = 'After'
  }: {
    /** The design to position with (default: the app's, unsaved edits included). */
    design?: Design | null;
    /** Compare: the design before (the words are drawn with both, `design` being after). */
    before?: Design | null;
    /** Compare: start with words that use what changed (a spacing rule's glyphs, an area's members). */
    about?: About | null;
    glyph?: string | null;
    /** localStorage key that keeps the typed words and size between visits. */
    storageKey?: string | null;
    showBoxes?: boolean;
    size?: number;
    /** Layouts: the info box's Edit in Layouts loads the picked word's piece into the canvas (no page load). */
    onpick?: (piece: WordPiece, at: { area: string; glyph: string | null }) => void;
    /** The words to start with (else the glyph's or the change's sample words, or the usual strip). */
    words?: string | null;
    /** What the words are typed with, and drawn with, in place of the app's (Review: the request's spellings and
     *  drawings, which aren't in the Builder): after, and (with `before`) before. */
    typed?: Typed | null;
    typedBefore?: Typed | null;
    drawings?: Record<string, string> | null;
    drawingsBefore?: Record<string, string> | null;
    /** Review: the words going into the email as an example (null: none, else the words when they were ticked); with
     *  ontoemail, After shows an "Add example to email" box. */
    toEmail?: string | null;
    /** The box ticked (the words, as they are now and as they change) or cleared (null). */
    ontoemail?: (words: string | null) => void;
    /** What the second side is called (Review: The request). */
    afterTitle?: string;
  } = $props();
  type Typed = { rows: Record<string, string>[]; svgs: Record<string, string> };

  const SIZES = [40, 72, 116];
  const load = (k: string) => { try { return storageKey ? localStorage.getItem(`${storageKey}${k}`) : null; } catch { return null; } };
  // starting values only: the text and size are the viewer's from here on
  // svelte-ignore state_referenced_locally
  let text = $state(words0 ?? load('') ?? (glyph || about ? '' : DEFAULT_STRIP));
  // svelte-ignore state_referenced_locally
  let size = $state(+(load(':size') ?? 0) || size0);
  let result = $state<WordPayload | null>(null);
  /** Compare: the words with the `before` design. */
  let resultBefore = $state<WordPayload | null>(null);
  /** Compare: the two side by side, or one drawn over the other (kept in this browser). */
  let view = $state<'side' | 'overlay'>(((): 'side' | 'overlay' => { try { return localStorage.getItem('jzp-compare') === 'overlay' ? 'overlay' : 'side'; } catch { return 'side'; } })());
  $effect(() => { const v = view; try { localStorage.setItem('jzp-compare', v); } catch {} });
  /** A redraw is on its way (typing waits 120 ms, then the server positions the words). */
  let busy = $state(false);
  let seq = 0;
  /** The redraw is taking a moment: grey placeholders stand in for the words (a quick one shows nothing). */
  let slow = $state(false);
  $effect(() => { if (!busy) { slow = false; return; } const t = setTimeout(() => (slow = true), 250); return () => clearTimeout(t); });
  let composing = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let words = $derived(text.split(/\s+/).filter(Boolean));
  /** Each word's page ruled into 1000-unit cells (kept in this browser, shared with Build & test). */
  let cells = $state(((): boolean => { try { return localStorage.getItem('jzp-show-cells') === '1'; } catch { return false; } })());
  $effect(() => { const c = cells; try { localStorage.setItem('jzp-show-cells', c ? '1' : '0'); } catch {} });
  /** The glyph clicked in a word (not in Layouts, where a click loads the word): its word and part. */
  let pick = $state<{ wi: number; name: string } | null>(null);
  $effect(() => { if (pick && !result?.words[pick.wi]) pick = null; });
  const here = () => page.url.pathname + page.url.search;
  /** Double-clicking a glyph opens its editor, coming back here. */
  function open(wi: number, name: string) {
    const w = result?.words[wi]; if (!w) return;
    const at = name.indexOf(':'), el = w.pieces[+name.slice(0, at)]?.elements.find((e) => e.name === name.slice(at + 1));
    if (el?.glyph && el.glyph !== glyph) goto(`/glyphs/${encodeURIComponent(el.glyph)}/edit?back=${encodeURIComponent(here())}`);
  }
  let d = $derived(design ?? app.design);

  $effect(() => {
    const t = text, s = size;
    if (!storageKey) return;
    try { localStorage.setItem(storageKey, t); localStorage.setItem(`${storageKey}:size`, String(s)); } catch {}
  });
  // with a glyph and nothing typed: the sample words whose shaping uses it
  $effect(() => {
    const dd = d, g = glyph;
    if (!dd || !g || text) return;
    const all = [...new Set(Object.values(SAMPLE_SETS).flat())].filter((w) => !/\s/.test(w));
    api.words(dd, all, app.typedWith).then((r) => { if (r.ok && !text) text = r.words.filter((w) => w.glyphs.includes(g)).slice(0, 6).map((w) => w.word).join(' ') || DEFAULT_STRIP; }).catch(() => {});
  });
  // with a change to show and nothing typed: words that use what it changed (else the usual strip)
  $effect(() => {
    const dd = d, a = about;
    if (!dd || !a || text) return;
    wordsAbout(a, dd, app.typing, async (ws) => { const r = await api.words(dd, ws, app.typedWith); return r.ok ? r.words : null; })
      .then((ws) => { if (!text) text = ws.join(' ') || DEFAULT_STRIP; }).catch(() => { if (!text) text = DEFAULT_STRIP; });
  });
  $effect(() => {
    const dd = d, ws = words, ty = typed ?? app.typedWith, tb = typedBefore ?? ty, bd = before;
    if (!dd || !ws.length) { result = null; resultBefore = null; busy = false; return; }
    if (timer) clearTimeout(timer);
    busy = true;
    timer = setTimeout(async () => {
      if (composing) { busy = false; return; }
      const n = ++seq;
      try {
        const [r, rb] = await Promise.all([api.words(dd, ws, ty), bd ? api.words(bd, ws, tb) : Promise.resolve(null)]);
        if (n === seq && r.ok) { result = r; resultBefore = rb?.ok ? rb : null; }
      }
      catch { /* the words stay as they were */ }
      finally { if (n === seq) busy = false; }
    }, 120);
  });
  // words draw at true size (as the font does): ink past the line spills over it, and the strip
  // leaves room above and below for the tallest word
  const hasInk = (g: string) => !!drawingOf(g, drawings, drawingsBefore, app.preview, app.svgs);
  let room = $derived.by(() => {
    let up = 0, down = 0;
    for (const w of [...(result?.words ?? []), ...(resultBefore?.words ?? [])]) for (const p of w.pieces) {
      const [u, dn] = inkSpill(p.elements, [-500, 1100], hasInk);
      up = Math.max(up, u); down = Math.max(down, dn);
    }
    return [Math.ceil((up * size) / 1600), Math.ceil((down * size) / 1600)];
  });
  const elementsOf = (w: WordPayload['words'][number]) =>
    w.pieces.flatMap((p, pi) => { const an = anchorNames(p.elements, app.design!.areas); return p.elements.map((e) => ({ ...e, name: `${pi}:${e.name}`, anchor: an.has(e.name) })); });
  /** Glyphs the words use that are in no area: the layout model can't place them, so their words come out empty. */
  let noArea = $derived.by(() => {
    const areas = Object.values(d?.areas ?? {});
    const used = new Set((result?.words ?? []).flatMap((w) => w.glyphs));
    // only glyphs with spellings (letters, spaces and marks are in no area and need none)
    return [...used].filter((g) => g in app.typing && !areas.some((a) => a.glyphs.includes(g))).sort();
  });
  // ticked: the email's example follows the words as they're typed
  $effect(() => { const t = text.trim(); if (ontoemail && toEmail != null && t && t !== toEmail) ontoemail(t); });

  function random() {
    const all = Object.values(SAMPLE_SETS).flat();
    text = Array.from({ length: 8 }, () => all[Math.floor(Math.random() * all.length)]).join(' ');
  }
</script>

{#snippet emailBox()}
  {#if ontoemail}
    <label class="emailopt" data-tip="The email Save decisions… writes shows these words on this glyph's card, drawn as they are here">
      <input type="checkbox" checked={toEmail != null} disabled={!text.trim()} onchange={(e) => ontoemail?.(e.currentTarget.checked ? text.trim() : null)} /> Add example to email
    </label>
  {/if}
{/snippet}

<div class="wt">
  <div class="row">
    <input type="text" bind:value={text} placeholder={glyph ? 'words that use this glyph' : 'test words'} spellcheck="false"
      oncompositionstart={() => (composing = true)} oncompositionend={() => { composing = false; text = text + ''; }} />
    <select title="Fill in a sample set" onchange={(e) => { const v = (e.target as HTMLSelectElement).value; if (v) text = SAMPLE_SETS[v].join(' '); (e.target as HTMLSelectElement).value = ''; }}>
      <option value="">Sample set…</option>{#each Object.keys(SAMPLE_SETS) as s}<option value={s}>{s}</option>{/each}
    </select>
    <button onclick={random} title="Eight random sample words">Random</button>
    <label class="cellsopt"><input type="checkbox" bind:checked={cells} /> Show cells</label>
    {#if before}
      <span class="sizes" role="group" aria-label="Before and after">
        <button class:on={view === 'side'} aria-pressed={view === 'side'} onclick={() => (view = 'side')}>Side by side</button>
        <button class:on={view === 'overlay'} aria-pressed={view === 'overlay'} onclick={() => (view = 'overlay')}>Overlay</button>
      </span>
    {/if}
    <span class="sizes" title="Size">{#each SIZES as s}<button class:on={size === s} onclick={() => (size = s)}>{s}</button>{/each}</span>
    <a href="/test?words={encodeURIComponent(text)}" title="These words on Build & test, next to the built font">Build & test <I.Opens size={12} /></a>
  </div>
  <!-- a click beside the words (not on one, not in the info box) lets go of the picked glyph -->
  <div class="body" role="presentation" onpointerdown={(e) => { if (!(e.target as Element).closest('.word, .info')) pick = null; }}>
  {#if before && view === 'side'}
    <div class="sides">
      <div class="side"><span class="muted small">Before</span>{@render strip(resultBefore, false, null, drawingsBefore ?? drawings)}</div>
      <div class="side"><span class="sidehead"><span class="muted small">{afterTitle}</span>{@render emailBox()}</span>{@render strip(result, true)}</div>
    </div>
  {:else if before}
    <div class="sides"><div class="side">
      <span class="sidehead"><span class="muted small"><span class="key before">Before</span> · <span class="key after">{afterTitle}</span>, one over the other</span>{@render emailBox()}</span>
      {@render strip(result, true, resultBefore)}
    </div></div>
  {:else}
    {@render strip(result, true)}
  {/if}
  {#if noArea.length}
    {@const one = noArea.length === 1}
    <p class="banner info noarea"><span class="ic"><I.Info /></span><span><span class="mono">{noArea.join(', ')}</span> {one ? "isn't" : "aren't"} in an area yet, so {one ? 'its words draw' : 'their words draw'} empty: the font places a glyph only by its area.
      Add {one ? 'it' : 'them'} to one with <strong>+ Add to area…</strong> in the glyph editor's Glyph panel, or in Layouts › Area Properties.</span></p>
  {/if}
  {#if pick && result?.words[pick.wi]}
    {@const pw = result.words[pick.wi]}
    {@const pp = pw.pieces[+pick.name.slice(0, pick.name.indexOf(':'))]}
    {@const pe = pp?.elements.find((e) => e.name === pick!.name.slice(pick!.name.indexOf(':') + 1))}
    <!-- in Layouts (onpick), Edit loads the word into the canvas there and then, with the area's properties -->
    <WordInfo word={pw} name={pick.name} back={here()} onclose={() => (pick = null)} onedit={onpick && pp?.layout && pe ? () => onpick!(pp, { area: pe.area, glyph: pe.glyph ?? null }) : undefined} />
  {/if}
  </div>
</div>

{#snippet strip(res: WordPayload | null, pickable: boolean, under: WordPayload | null = null, own: Record<string, string> | null = drawings)}
  <div class="words" aria-busy={slow} style="padding-top: {room[0] + 1}px; padding-bottom: {room[1] + 4}px">
    {#if slow}
      <!-- one placeholder per typed word, as wide as the word was last time (else one character) -->
      {#each words as wd, i (`${i}:${wd}`)}
        {@const was = res?.words[i]?.word === wd ? res.words[i] : null}
        <div class="word skel" title="Drawing {wd}…" style="width: {Math.round((size * (was ? wordPage(was)[1] : 1000)) / 1600)}px; height: {size}px"></div>
      {/each}
    {:else}
    {#each res?.words ?? [] as w, i (`${i}:${w.word}`)}
      {@const piece = w.pieces.find((p) => p.layout)}
      {@const uw = under?.words[i]?.word === w.word ? under.words[i] : null}
      {@const pg = uw ? ([0, Math.max(wordPage(w)[1], wordPage(uw)[1])] as [number, number]) : wordPage(w)}
      <div role="figure" class="word" class:on={pickable && pick?.wi === i} class:stack={!!under}
        title={`${w.word}: ${!piece ? 'no word type matched' : glyph && !w.glyphs.includes(glyph) ? `${w.glyphs.join(' ')} (doesn't use ${glyph})` : w.glyphs.join(' ')}`}>
        {#if uw}
          <div class="layer under" aria-hidden="true">
            <WordCanvas elements={elementsOf(uw)} width={Math.round((size * pg[1]) / 1600)} height={size} showBoxes={false} showGlyphs={true} showPage={true} page={pg} fit={false} spill {cells} bare drawings={drawingsBefore ?? drawings} />
          </div>
        {/if}
        <div class="layer" class:over={!!under}>
          <WordCanvas elements={elementsOf(w)}
            width={Math.round((size * pg[1]) / 1600)} height={size} {showBoxes} showGlyphs={true} showPage={true} page={pg} fit={false} spill cells={cells && !under} bare drawings={own}
            picked={pickable && pick?.wi === i ? pick.name : null}
            onselect={pickable ? (n) => { if (n) pick = { wi: i, name: n }; else if (pick?.wi === i) pick = null; } : undefined}
            onopen={(n) => open(i, n)} />
        </div>
      </div>
    {/each}
    {/if}
  </div>
{/snippet}

<style>
  .noarea { margin: var(--space-2) 0 0; }
  .wt { display: flex; flex-direction: column; gap: var(--space-4); min-width: 0; }
  .row { display: flex; align-items: center; gap: var(--space-4); flex-wrap: wrap; }
  .row input[type=text] { flex: 1; min-width: 140px; font-family: var(--font-mono); }
  .sizes { display: inline-flex; border: 1px solid var(--border); border-radius: var(--radius-md); overflow: hidden; }
  .sizes button { height: 24px; padding: 0 8px; border: 0; border-radius: 0; font-size: var(--t-caption); }
  .sizes button.on { background: var(--sel-bg); color: var(--ink); }
  a { font-size: var(--t-small); white-space: nowrap; }
  /* the words side by side as in running text: no gaps, each character boxed in light grey */
  .words { display: flex; gap: 0; overflow-x: auto; padding: 1px 0 4px 1px; align-items: flex-end; }
  /* a word being drawn: a grey cell that breathes (steady with reduced motion) */
  .word.skel { flex: none; background: var(--bg-sunken); animation: skel 1.2s ease-in-out infinite alternate; }
  @keyframes skel { from { opacity: 1; } to { opacity: 0.45; } }
  .word { display: flex; border: 1px solid var(--border); margin-left: -1px; background: var(--bg-canvas); }
  .word :global(.canvas) { border-radius: 0; }
  .word.on { border-color: var(--sel-border); position: relative; z-index: 1; }
  .body { display: flex; gap: var(--space-4); align-items: flex-start; min-width: 0; }
  .body .words { flex: 1; min-width: 0; }
  /* compare: before and after side by side, or the two drawn one over the other in Review's overlay colours */
  .sides { display: flex; gap: var(--space-5); flex: 1; min-width: 0; flex-wrap: wrap; }
  .sidehead { display: flex; align-items: center; gap: var(--space-4); flex-wrap: wrap; }
  .emailopt { display: inline-flex; align-items: center; gap: var(--space-2); font-size: var(--t-caption); }
  .side { flex: 1; min-width: 200px; display: flex; flex-direction: column; gap: var(--space-2); }
  .word.stack { position: relative; }
  .layer.under { position: absolute; inset: 0; pointer-events: none; --glyph: var(--ov-before); opacity: .55; }
  .layer.over { position: relative; --glyph: var(--ov-after); opacity: .75; }
  .word.stack :global(.canvas) { background: transparent; }
  .key.before { color: var(--ov-before); font-weight: 600; }
  .key.after { color: var(--ov-after); font-weight: 600; }
  .cellsopt { display: inline-flex; align-items: center; gap: var(--space-2); font-size: var(--t-small); white-space: nowrap; }
</style>
