<script lang="ts">
  // Spacing rules of the selected part: the chain of bases (in search order)
  // and the rule rows of the viewed base, as glyph sentences.
  import { phone } from '$lib/phone.svelte';   // a phone: no HTML drag (iOS starts one on a long press)
  import * as I from '$lib/icons';
  import { app } from '$lib/state.svelte';
  import { editor, gapEntryIndex } from '$lib/editor.svelte';
  import { elementLabel, elementNames } from '$lib/shape';
  import { chainFor, entriesOf, isOtherwise, normalizeGap, placedBy, uncovered } from '$lib/rules';
  import type { Layout, Relationship } from '$lib/api';
  import Glyph from './Glyph.svelte';
  import { Hold } from '$lib/hold';

  let layout = $derived(editor.layout!);
  let el = $derived(editor.elements.find((e) => e.name === editor.selected)!);
  const areaLabel = (a: string) => app.areaLabel(a);
  let label = $derived(elementLabel(layout, el.name, areaLabel));
  let axis = $derived(editor.axis);
  let chain = $derived(chainFor(layout, el, axis));
  let active = $derived(editor.activeRel(axis, el.name)?.index ?? null);
  let viewed = $derived(editor.viewedRel != null && chain.some((c) => c.index === editor.viewedRel) ? editor.viewedRel : active ?? chain[0]?.index ?? null);
  let rel = $derived(viewed != null ? layout.relationships[viewed] : null);
  let entries = $derived(rel ? entriesOf(rel.gap) : []);
  // a rule written for the whole slot: this part uses it because it has none of its own from that base
  let borrowed = $derived(!!rel && rel.elem !== el.el);
  // the other parts the viewed rule places (a slot-wide rule reaches each option's first part without its own)
  // each with its id, so the one-string part (String (string)) doesn't read as the slot
  const withId = (n: string) => { const l = elementLabel(layout, n, areaLabel); return l.endsWith(`(${n})`) ? l : `${l} (${n})`; };
  let sharedWith = $derived(rel ? placedBy(layout, rel).filter((n) => n !== el.el).map(withId) : []);
  const list = (xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
  let baseName = $derived(rel ? editor.baseName(el.name, rel) : null);
  let baseEl = $derived(baseName ? editor.elements.find((e) => e.name === baseName) ?? null : null);
  let baseAreaName = $derived(baseEl?.area ?? (rel?.base && rel.base !== 'prev' ? elementNames(layout).find((x) => x.name === rel!.base)?.area ?? null : null));
  let elemGlyphs = $derived(app.design!.areas[el.area].glyphs);
  let baseGlyphs = $derived(baseAreaName ? app.design!.areas[baseAreaName].glyphs : []);
  let showElem = $derived(elemGlyphs.length > 1);
  let showBase = $derived(baseGlyphs.length > 1 && !!rel?.base && rel.base !== 'prev');
  let elemGlyph = $derived(editor.pinned[el.name] ?? null);
  let baseGlyph = $derived(baseName ? editor.pinned[baseName] ?? null : null);
  let activeEntry = $derived(rel ? gapEntryIndex(rel.gap, baseGlyph, elemGlyph) : -1);
  let otherwiseIdx = $derived(entries.findIndex(isOtherwise));
  // coverage is checked on the side the rows key on (the base when only base conditions are used)
  let keySide = $derived<'elem' | 'base'>(showBase && entries.some((e) => e.when_base?.length) && !entries.some((e) => e.when_elem?.length) ? 'base' : 'elem');
  let missing = $derived(rel ? uncovered(entries, keySide, keySide === 'elem' ? elemGlyphs : baseGlyphs) : []);
  let missingLabel = $derived(keySide === 'elem' ? label : rel ? pillLabel(rel) : '');

  function edit(label: string, fn: (l: Layout) => void) {
    app.edit(`${layout.label ?? layout.name}: ${label}`, (d) => fn(d.layouts.find((x) => x.name === layout.name)!));
  }
  function pillLabel(r: Relationship) {
    if (r.base == null) return axis === 'y' ? `start ${typeof r.gap === 'number' ? r.gap : ''}` : `x ${typeof r.gap === 'number' ? r.gap : ''}`;
    if (r.base === 'prev') return 'previous row';
    return elementLabel(layout, r.base, areaLabel);
  }
  function basePresent(r: Relationship) {
    if (r.base == null) return true;
    if (r.base === 'prev') return el.instance > 1;
    return !!editor.baseName(el.name, r);
  }
  /** View a base's rows and make the preview word the situation where it applies. */
  function viewPill(index: number) {
    editor.viewedRel = index;
    editor.selectedArrow = `${axis}:${index}`;
    const pos = chain.findIndex((c) => c.index === index);
    for (const c of chain.slice(0, pos)) {
      const bn = editor.baseName(el.name, c.rel);
      if (!bn) continue;
      const be = editor.elements.find((e) => e.name === bn)!;
      const si = layout.slots.findIndex((s) => s.name === be.slot);
      if (layout.slots[si]?.optional && be.slot !== el.slot) editor.setChoice(si, null);
    }
    const r = layout.relationships[index];
    if (r.base && r.base !== 'prev' && !editor.baseName(el.name, r)) {
      const en = elementNames(layout).find((x) => x.name === r.base);
      const si = en ? layout.slots.findIndex((s) => s.name === en.slot) : -1;
      if (si >= 0) {
        const alt = layout.slots[si].alternatives.findIndex((a) => a.some((t) => (t.includes(':') ? t.split(':')[0] : t) === r.base));
        editor.setChoice(si, layout.slots[si].repeat ? [Math.max(0, alt)] : Math.max(0, alt));
      }
    }
  }
  let addOpen = $state(false);
  let addOptions = $derived.by(() => {
    const used = new Set(chain.map((c) => c.rel.base ?? null));
    const opts: { base: string | null; label: string; note: string }[] = [];
    for (const e of elementNames(layout)) {
      if (e.name === el.el) continue;
      opts.push({ base: e.name, label: elementLabel(layout, e.name, areaLabel), note: used.has(e.name) ? 'in the chain' : '' });
    }
    if (layout.slots.find((s) => s.name === el.slot)?.repeat) opts.push({ base: 'prev', label: 'previous row', note: used.has('prev') ? 'in the chain' : '' });
    opts.push({ base: null, label: axis === 'y' ? 'start height (page)' : 'x on the page', note: used.has(null) ? 'in the chain' : '' });
    return opts;
  });
  function addBase(base: string | null) {
    addOpen = false;
    const existing = chain.find((c) => (c.rel.base ?? null) === base);
    if (existing) { viewPill(existing.index); return; }
    const r: Relationship = { axis, elem: el.el, base, gap: 0 };
    if (base != null) { r.base_edge = axis === 'y' ? 'bottom' : 'left'; r.elem_edge = axis === 'y' ? 'top' : 'left'; }
    let at = chain.find((c) => c.rel.base == null)?.index ?? (chain.length ? chain[chain.length - 1].index + 1 : layout.relationships.length);
    edit(`${label}: relative to ${base == null ? 'the page' : pillLabel(r)}`, (l) => { l.relationships.splice(at, 0, r); });
    editor.viewedRel = at;
  }
  let dragPill = $state<number | null>(null);
  function dropPill(to: number) {
    if (dragPill == null || dragPill === to) return;
    const from = dragPill; dragPill = null;
    edit(`${label}: reorder bases`, (l) => { const [r] = l.relationships.splice(from, 1); l.relationships.splice(to > from ? to - 1 : to, 0, r); });
    editor.viewedRel = to > from ? to - 1 : to;
  }
  // a finger (on a phone): press and hold a base to lift it, then drag it along the chain; a bar shows where it lands
  let chainEl = $state<HTMLElement>();
  let pressingPill = $state<number | null>(null);
  let fingerPill = $state<{ from: number; to: number } | null>(null);   // positions in the chain
  let skipClick = false;
  function pillDown(e: PointerEvent, from: number) {
    if (!phone.on || e.pointerType === 'mouse') return;
    const btn = e.currentTarget as HTMLElement, id = e.pointerId;
    const pills = () => [...chainEl!.querySelectorAll<HTMLElement>('button.opt[data-pos]')];
    // the position the finger points at: before the first pill it is left of (row by row), else the end
    const landAt = (x: number, y: number) => {
      for (const p of pills()) {
        const b = p.getBoundingClientRect();
        if (y < b.top || (y <= b.bottom && x < b.left + b.width / 2)) return +p.dataset.pos!;
      }
      return chain.length;
    };
    const hold = new Hold({
      ontap: () => { pressingPill = null; },
      onlift: () => { pressingPill = null; fingerPill = { from, to: from }; navigator.vibrate?.(10); try { btn.setPointerCapture(id); } catch { /* the finger already left */ } }
    });
    hold.down(e.clientX, e.clientY);
    pressingPill = from;
    const move = (ev: PointerEvent) => {
      if (!hold.move(ev.clientX, ev.clientY)) { if (hold.state === 'abandoned') pressingPill = null; return; }
      fingerPill = { from, to: landAt(ev.clientX, ev.clientY) };
    };
    const done = (drop: boolean) => () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onCancel);
      const lifted = drop ? hold.up() : hold.cancel();
      const r = fingerPill; fingerPill = null; pressingPill = null;
      if (!lifted) return;
      skipClick = true; setTimeout(() => (skipClick = false), 400);   // the lift's own click doesn't open the base
      if (drop && r && r.to !== r.from && r.to !== r.from + 1) {
        dragPill = chain[r.from].index;
        dropPill(r.to < chain.length ? chain[r.to].index : chain[chain.length - 1].index + 1);
      }
    };
    const onUp = done(true), onCancel = done(false);
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onCancel);
  }
  // once a base is lifted the panel must not scroll under the finger
  $effect(() => {
    const el = chainEl;
    if (!el) return;
    const stop = (e: TouchEvent) => { if (fingerPill) e.preventDefault(); };
    el.addEventListener('touchmove', stop, { passive: false });
    return () => el.removeEventListener('touchmove', stop);
  });
  function removeViewed() {
    if (viewed == null || !rel) return;
    edit(`${label}: remove "relative to ${pillLabel(rel)}"`, (l) => { l.relationships.splice(viewed!, 1); });
    editor.viewedRel = null;
  }
  function setEdge(key: 'base_edge' | 'elem_edge', v: string) {
    if (viewed == null) return;
    edit(`${label}: ${key.replace('_', ' ')} ${v}`, (l) => { l.relationships[viewed!][key] = v; });
  }
  function setValue(i: number, v: number) {
    if (viewed == null) return;
    edit(`${label}: rule ${i + 1} ${entries[i].value} → ${v}`, (l) => { const e = entriesOf(l.relationships[viewed!].gap).map((x) => ({ ...x })); e[i] = { ...e[i], value: v }; l.relationships[viewed!].gap = normalizeGap(e); });
  }
  let dragRow = $state<number | null>(null);
  function dropRow(to: number) {
    if (dragRow == null || viewed == null || dragRow === to) return;
    const from = dragRow; dragRow = null;
    edit(`${label}: move rule ${from + 1} to ${to + 1}`, (l) => {
      const e = entriesOf(l.relationships[viewed!].gap).map((x) => ({ ...x }));
      const [x] = e.splice(from, 1); e.splice(to > from ? to - 1 : to, 0, x);
      l.relationships[viewed!].gap = normalizeGap(e);
    });
  }
  // a finger (on a phone, where HTML drag is off): the grip drags its row up or down, a line shows where it lands
  let rulesEl = $state<HTMLElement>();
  let fingerRow = $state<{ from: number; to: number } | null>(null);
  function gripDown(e: PointerEvent, i: number) {
    if (!phone.on || e.pointerType === 'mouse') return;
    e.preventDefault(); e.stopPropagation();
    const rows = [...rulesEl!.querySelectorAll<HTMLElement>('.rr[data-i]:not(.other)')];
    fingerRow = { from: i, to: i };
    const move = (ev: PointerEvent) => {
      let to = rows.length;
      for (const [k, r] of rows.entries()) { const b = r.getBoundingClientRect(); if (ev.clientY < b.top + b.height / 2) { to = k; break; } }
      fingerRow = { from: i, to };
    };
    const done = (drop: boolean) => () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onCancel);
      const r = fingerRow; fingerRow = null;
      if (drop && r && r.to !== r.from && r.to !== r.from + 1) { dragRow = r.from; dropRow(r.to); }
    };
    const onUp = done(true), onCancel = done(false);
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onCancel);
  }
  function addOtherwise() {
    if (viewed == null) return;
    edit(`${label}: add otherwise`, (l) => { const e = entriesOf(l.relationships[viewed!].gap).map((x) => ({ ...x })); e.push({ value: e.at(-1)?.value ?? 0 }); l.relationships[viewed!].gap = normalizeGap(e); });
  }
  /** Give this part a rule of its own: a copy of the shared one, just before it (so it wins), then shown. */
  function ownCopy() {
    if (viewed == null || !rel) return;
    const at = viewed;
    edit(`${label}: a rule of its own from ${pillLabel(rel)}`, (l) => { const r: Relationship = JSON.parse(JSON.stringify(l.relationships[at])); r.elem = el.el; l.relationships.splice(at, 0, r); });
    editor.viewedRel = at;
  }
  function removeEntry(i: number) {
    if (viewed == null) return;
    edit(`${label}: remove rule ${i + 1}`, (l) => { const e = entriesOf(l.relationships[viewed!].gap).map((x) => ({ ...x })); e.splice(i, 1); l.relationships[viewed!].gap = e.length ? normalizeGap(e) : 0; });
  }
  function openEditor(entryIndex: number | null, preTick = false) {
    if (viewed == null || !rel) return;
    if (viewed !== active) viewPill(viewed);
    editor.openRule(axis, viewed, entryIndex, preTick && showElem && elemGlyph ? elemGlyph : null);
  }
  const EDGES = $derived(axis === 'y' ? ['top', 'bottom'] : ['left', 'right']);
</script>

<div class="rp">
  <div class="tabs">
    <button class="tab" class:on={axis === 'y'} onclick={() => { editor.axis = 'y'; editor.viewedRel = null; }}><I.Vertical size={14} /> Vertical</button>
    <button class="tab" class:on={axis === 'x'} onclick={() => { editor.axis = 'x'; editor.viewedRel = null; }}><I.Horizontal size={14} /> Horizontal</button>
    <label class="elsegaps" title="Draw the else entries as gray dashed arrows on the canvas: the gap this part gets in words without the bases before them. Hover an else pill to see just its arrow.">
      <input type="checkbox" bind:checked={editor.showElse} /> <svg width="16" height="8" aria-hidden="true"><line x1="0" x2="16" y1="4" y2="4" /></svg> else gaps
    </label>
  </div>

  <div class="chain" bind:this={chainEl}>
    <span class="muted">{axis === 'y' ? 'gap above, relative to' : 'position, relative to'}</span>
    {#each chain as c, k (c.index)}
      {#if k > 0}<span class="else">else</span>{/if}
      <button class="opt" class:active={c.index === active} class:view={c.index === viewed} class:absent={!basePresent(c.rel)} data-pos={k}
        class:pressing={pressingPill === k} class:lifting={fingerPill?.from === k} class:land={fingerPill != null && fingerPill.to === k} class:land-after={fingerPill != null && k === chain.length - 1 && fingerPill.to === chain.length}
        onpointerdown={(e) => pillDown(e, k)}
        onpointerenter={() => (editor.hoverRel = c.index)} onpointerleave={() => { if (editor.hoverRel === c.index) editor.hoverRel = null; }}
        draggable={!phone.on} ondragstart={() => (dragPill = c.index)} ondragover={(e) => e.preventDefault()} ondrop={() => dropPill(c.index)}
        title={c.index === active ? 'In effect for the preview word' : basePresent(c.rel) ? 'Not in effect: an earlier base wins. Click to look at its rules (the preview drops the parts before it).' : 'Not in effect: this part is not in the word. Click to add it to the preview.'}
        onclick={() => { if (!skipClick) viewPill(c.index); }}>{#if c.index === active}<I.Current size={12} />{/if}{pillLabel(c.rel)}{#if c.rel.elem !== el.el}<span class="shared" data-tip={`Shared: written for the whole ${elementLabel(layout, c.rel.elem, areaLabel)} slot, not for ${label}`} aria-label="shared"><I.Link size={12} /></span>{/if}</button>
    {/each}
    <span class="addwrap">
      <button class="opt add" onclick={() => (addOpen = !addOpen)} aria-label="Add a base"><I.Plus size={14} /><I.Dropdown size={12} /></button>
      {#if addOpen}
        <div class="menu">
          <div class="muted">relative to…</div>
          {#each addOptions as o}<button class="mi" onclick={() => addBase(o.base)}>{o.label} <span class="muted">{o.note}</span></button>{/each}
        </div>
      {/if}
    </span>
  </div>
  {#if chain.length === 0}
    <p class="muted">No {axis === 'y' ? 'vertical' : 'horizontal'} rule yet: this part is not placed. Add a base with <I.Plus class="inl" aria-label="+" /> or drag a ○ handle on the canvas.</p>
  {:else if rel}
    <div class="sentence muted">
      {#if rel.base == null}
        <span class="em-me" onpointerenter={() => (editor.hoverEdge = { id: `${axis}:${viewed}`, side: 'me' })} onpointerleave={() => (editor.hoverEdge = null)} role="note">{label}'s {axis === 'y' ? 'bottom' : 'left'} edge</span> sits at {axis === 'y' ? 'height' : 'x'} = gap
      {:else}
        <span class="em-me" onpointerenter={() => (editor.hoverEdge = { id: `${axis}:${viewed}`, side: 'me' })} onpointerleave={() => (editor.hoverEdge = null)} role="note">{label}'s
        {#if editor.advanced}<select value={rel.elem_edge ?? (axis === 'y' ? 'top' : 'right')} onchange={(e) => setEdge('elem_edge', (e.target as HTMLSelectElement).value)}>{#each EDGES as ed}<option value={ed}>{ed}</option>{/each}</select>{:else}{rel.elem_edge ?? (axis === 'y' ? 'top' : 'right')}{/if}
        edge</span> sits at <span class="em-base" onpointerenter={() => (editor.hoverEdge = { id: `${axis}:${viewed}`, side: 'base' })} onpointerleave={() => (editor.hoverEdge = null)} role="note">{pillLabel(rel)}'s
        {#if editor.advanced}<select value={rel.base_edge ?? (axis === 'y' ? 'bottom' : 'left')} onchange={(e) => setEdge('base_edge', (e.target as HTMLSelectElement).value)}>{#each EDGES as ed}<option value={ed}>{ed}</option>{/each}</select>{:else}{rel.base_edge ?? (axis === 'y' ? 'bottom' : 'left')}{/if}</span>
        + gap{#if axis === 'y'} <span title="Positive pulls it up into the base's box; negative leaves space">(+ overlaps, − leaves space)</span>{/if}
      {/if}
      <button class="tiny" title="Remove this base from the chain" onclick={removeViewed}>remove <I.Close size={12} /></button>
    </div>
    {#if borrowed}
      <div class="info shared"><I.Link size={14} /><span><b>Shared rule.</b> It's written for the whole {elementLabel(layout, rel.elem, areaLabel)} slot (<span class="id">{rel.elem}</span>), not for {label}{#if sharedWith.length}, and it also places {list(sharedWith)}{/if}. {label} has no rule of its own from {pillLabel(rel)}, so it uses this one: a change here changes {sharedWith.length ? 'them' : 'every part it places'} too.</span>
        <button class="tiny" onclick={ownCopy}>Give {label} its own</button></div>
    {/if}
    {#if viewed !== active}
      <div class="info">Viewing <b>{pillLabel(rel)}</b>: not in effect for the current word. <button class="tiny" onclick={() => viewPill(viewed!)}>show the word it applies to</button></div>
    {/if}

    <div class="rules" bind:this={rulesEl}>
      <div class="rhead"><span></span><span></span><span>when {showElem ? label : ''}{showElem && showBase ? ' · ' : ''}{showBase ? pillLabel(rel) : ''}{!showElem && !showBase ? 'always' : ' is'}</span><span></span><span>gap</span></div>
      {#each entries as e, i (i)}
        {@const other = isOtherwise(e)}
        {@const last = !other && (i === entries.length - 1 || isOtherwise(entries[i + 1]))}
        <div class="rr" class:on={i === activeEntry} class:other data-i={i}
          class:lifting={fingerRow?.from === i} class:land={fingerRow != null && fingerRow.to === i && !other} class:land-after={fingerRow != null && last && fingerRow.to === i + 1}
          draggable={!other && !phone.on} ondragstart={() => (dragRow = i)} ondragover={(ev) => { if (!other || dragRow != null) ev.preventDefault(); }} ondrop={() => dropRow(other ? i : i)}
          role="button" tabindex="0" onclick={() => openEditor(i)} onkeydown={(ev) => { if (ev.key === 'Enter') openEditor(i); }}>
          <span class="hdl" onpointerdown={(ev) => { if (!other) gripDown(ev, i); }} onclick={(ev) => { if (phone.on) ev.stopPropagation(); }} aria-hidden="true">{#if other}<I.Otherwise size={14} />{:else}<I.Grip size={14} />{/if}</span>
          <span class="rn">{other ? '–' : i + 1}</span>
          <span class="chips">
            {#if other}
              otherwise {#if missing.length === 0 && (showElem || showBase)}<span class="tiny muted">all covered <I.Check size={12} /></span>{/if}
            {:else}
              {#if showElem}{#if e.when_elem?.length}{#each e.when_elem as g}<span class="chip"><Glyph name={g} size={16} /></span>{/each}{:else}<span class="any">any</span>{/if}{/if}
              {#if showElem && showBase}<span class="muted">·</span>{/if}
              {#if showBase}{#if e.when_base?.length}{#each e.when_base as g}<span class="chip"><Glyph name={g} size={16} /></span>{/each}{:else}<span class="any">any</span>{/if}{/if}
            {/if}
          </span>
          <span class="arrow" class:dot={i === activeEntry}>{#if i === activeEntry}<I.Current size={12} />{/if}<I.Gives size={12} /></span>
          <input type="number" value={e.value} onclick={(ev) => ev.stopPropagation()} onchange={(ev) => setValue(i, +(ev.target as HTMLInputElement).value)} />
          {#if !other || entries.length > 1}<button class="x" title="Remove this row" onclick={(ev) => { ev.stopPropagation(); removeEntry(i); }} aria-label="Remove this row"><I.Close size={14} /></button>{/if}
        </div>
      {/each}
      {#if otherwiseIdx < 0}
        <div class="rr other warn"><span class="hdl"><I.Otherwise size={14} /></span><span class="rn">–</span>
          <span class="chips">otherwise: none set{#if missing.length} · {missing.length} {missingLabel} not placed: {#each missing as g (g)}<span class="chip" title={g}><Glyph name={g} size={16} /></span>{/each}{/if}</span>
          <span></span><button class="tiny" onclick={addOtherwise}>+ set</button></div>
      {:else if missing.length}
        <div class="chips warn tiny">{missing.length} {missingLabel} fall through to otherwise: {#each missing as g (g)}<span class="chip" title={g}><Glyph name={g} size={16} /></span>{/each}</div>
      {/if}
    </div>
    <div class="row">
      <button onclick={() => openEditor(null)}>+ new rule</button>
      {#if showElem && elemGlyph}<button class="lnk" onclick={() => openEditor(null, true)}>+ new rule for <Glyph name={elemGlyph} size={16} /></button>{/if}
    </div>
  {/if}
</div>

<style>
  .rp { display: flex; flex-direction: column; gap: var(--space-4); }
  .spacer { flex: 1; }
  .tabs { display: flex; align-items: flex-end; border-bottom: 1px solid var(--border); gap: 4px; }
  .elsegaps { margin-left: auto; align-self: center; display: inline-flex; align-items: center; gap: 4px; font-size: var(--t-small); color: var(--ink-muted); white-space: nowrap; }
  .elsegaps line { stroke: var(--ink-muted); stroke-width: 1.5; stroke-dasharray: 3 2; }
  .tab { border-bottom: 0; border-radius: 6px 6px 0 0; height: 26px; }
  .tab.on { background: var(--bg-field); position: relative; top: 1px; }
  .chain { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
  .opt { height: var(--control-sm); padding: 0 var(--space-4); border-color: var(--border); font-size: var(--t-small); background: var(--bg-field); }
  .opt.active { border-color: var(--sel-border); color: var(--ink); background: var(--sel-bg); }
  .opt.view { box-shadow: 0 0 0 2px var(--ink); }
  .opt.absent { border-style: dashed; color: var(--ink-muted); }
  .opt.add { border-style: dashed; color: var(--ink-muted); background: transparent; }
  .else { font-size: var(--t-caption); color: var(--ink-muted); }
  /* the two edges, highlighted in the colours of the canvas edge bars (a key, not a link) */
  .em-me, .em-base { color: var(--ink); border-radius: 2px; padding: 0 2px; }
  .em-me { background: color-mix(in srgb, var(--ov-active) 22%, transparent); }
  .em-base { background: color-mix(in srgb, var(--ov-area) 22%, transparent); }
  .addwrap { position: relative; }
  .menu { position: absolute; z-index: 20; top: 100%; right: 0; margin-top: 4px; min-width: 220px; background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius-md); box-shadow: var(--shadow-float); padding: 4px; display: flex; flex-direction: column; }
  .mi { text-align: left; border: 0; background: transparent; }
  .mi:hover { background: var(--bg-hover); }
  .sentence { font-size: var(--t-caption); display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
  .sentence select { height: 20px; font-size: var(--t-caption); padding: 0 2px; }
  .info { font-size: var(--t-caption); border: 1px dashed var(--border); border-radius: var(--radius-md); padding: 4px 8px; color: var(--ink-muted); }
  /* a shared rule: amber (the draft status colour) with its link icon, in the note and on its base */
  .info.shared { display: flex; align-items: flex-start; gap: var(--space-3); flex-wrap: wrap; border: 1px solid var(--status-draft); background: var(--status-draft-bg); color: var(--ink); }
  .info.shared > :global(svg) { color: var(--status-draft); flex-shrink: 0; margin-top: 2px; }
  .info.shared > span { flex: 1 1 200px; }
  .opt .shared { display: inline-flex; margin-left: var(--space-2); color: var(--status-draft); }
  .tiny { height: 20px; padding: 0 6px; font-size: var(--t-caption); }
  .rules { display: flex; flex-direction: column; gap: 4px; }
  .rhead, .rr { display: grid; grid-template-columns: 14px 20px 1fr 34px 62px 18px; gap: 4px; align-items: center; }
  .rhead { font-size: var(--t-caption); color: var(--ink-muted); padding: 0 6px; }
  .rr { border: 1px solid var(--border); border-radius: var(--radius-md); padding: 3px 6px; background: var(--bg-field); cursor: pointer; }
  .rr:hover { border-color: var(--link); }
  .rr.on { border-color: var(--link); background: var(--sel-bg); }
  .rr.other { background: var(--bg-panel); }
  .rr.warn { border-style: dashed; color: var(--status-draft); }
  .hdl { display: inline-flex; justify-content: center; color: var(--ink-muted); cursor: grab; }
  .rn { display: inline-flex; width: 19px; height: 19px; border-radius: 50%; border: 1px solid var(--border); font-size: var(--t-caption); align-items: center; justify-content: center; font-family: var(--font-mono); }
  .rr.on .rn { border-color: var(--link); color: var(--link); }
  .chips { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; min-width: 0; }
  .chip { display: inline-flex; padding: 1px; border: 1px solid var(--border); border-radius: 3px; background: var(--bg-field); }
  .any { font-size: var(--t-caption); color: var(--ink-muted); border: 1px dashed var(--border); border-radius: 10px; padding: 0 6px; }
  .arrow { display: inline-flex; justify-content: flex-end; align-items: center; gap: 2px; color: var(--ink-muted); }
  .arrow.dot { color: var(--link); }
  .rr input { width: 62px; height: 24px; }
  .x { height: 18px; width: 18px; padding: 0; border: 0; background: transparent; color: var(--ink-muted); }
  .lnk { display: inline-flex; align-items: center; gap: 4px; border-style: dashed; }
  .warn { color: var(--status-draft); }
  /* a phone: the small buttons at a finger's size; the grip drags its row (no text selection on a long press) */
  @media (max-width: 759.98px) {
    .tiny { height: var(--control-sm); }
    .x { height: var(--control-sm); width: var(--control-sm); }
    .rhead, .rr { grid-template-columns: 28px 20px 1fr 34px 62px var(--control-sm); }
    .hdl { align-self: stretch; align-items: center; touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
    .rn, .chips, .arrow { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
    .rr { position: relative; }
    .opt { position: relative; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
    .opt.pressing { outline: 0 solid var(--link); outline-offset: 2px; animation: pillhold 400ms linear forwards; }
    .opt.lifting { border-color: var(--link); box-shadow: var(--shadow-drag); opacity: .85; }
    .opt.land::before, .opt.land-after::after { content: ''; position: absolute; top: -3px; bottom: -3px; width: 3px; border-radius: 2px; background: var(--link); }
    .opt.land::before { left: calc(-1 * var(--space-3)); }
    .opt.land-after::after { right: calc(-1 * var(--space-3)); }
    .rr.lifting { border-color: var(--link); box-shadow: var(--shadow-drag); opacity: .85; }
    .rr.land::before, .rr.land-after::after { content: ''; position: absolute; left: 0; right: 0; height: 3px; border-radius: 2px; background: var(--link); }
    .rr.land::before { top: -5px; }
    .rr.land-after::after { bottom: -5px; }
  }
  @keyframes pillhold { 0%, 25% { outline-width: 0; } 100% { outline-width: 3px; } }
  @media (prefers-reduced-motion: reduce) { .opt.pressing { outline-width: 3px; } }
</style>
