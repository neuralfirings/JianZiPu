<script lang="ts">
  import * as TY from '$lib/typing';
  // The glyph editor screen (docs/GLYPH-EDITOR-UX.md): glyph bar, tool rail, action bar,
  // canvas and status line in the center; everything else in dockable panels (Selection,
  // Compare, Glyph, Typing, Try it, Checks, Tester, Trace while tracing) arranged like the
  // Layouts screen's, kept per browser. Owns ⌘Z/⌘S while mounted.
  import { onMount } from 'svelte';
  import { beforeNavigate, goto } from '$app/navigation';
  import { app } from '$lib/state.svelte';
  import { hosted } from '$lib/hosted.svelte';
  import { renaming } from '$lib/renaming.svelte';
  import { glyphEditor as ed, REF_CHARS, REF_SIZE } from '$lib/glyphed/editor.svelte';
  import type { Mode } from '$lib/glyphed/tools';
  import * as I from '$lib/icons';
  import Glyph from './Glyph.svelte';
  import GlyphPopover from './GlyphPopover.svelte';
  import PanelWorkspace from './PanelWorkspace.svelte';
  import GlyphFacts from './GlyphFacts.svelte';
  import TypingFields from './TypingFields.svelte';
  import TryIt from './TryIt.svelte';
  import WordTester from './WordTester.svelte';
  import { editorPanels, type EditorPanelId, type Meta } from '$lib/panels.svelte';
  import { boxOff, boxOffText, sizeText } from '$lib/boxCheck';
  import { EDITOR_HELP } from '$lib/help';

  let { name, isNew = false, area = null, from = null, back = null }: {
    name: string; isNew?: boolean; area?: string | null; from?: 'file' | 'image' | null;
    /** Where "←" returns to (an app path, e.g. the Layouts screen it was opened from). */
    back?: string | null;
  } = $props();
  let backHref = $derived(back && /^\/(?!\/)/.test(back) ? back : `/glyphs?g=${encodeURIComponent(name)}`);
  // where Back goes, named: Layouts, Build & test, or the glyph whose Tester opened this one (a double-click)
  let backLabel = $derived(backHref.startsWith('/layouts') ? 'Layouts' : backHref.startsWith('/test') ? 'Build & test'
    : (/^\/glyphs\/([^/?]+)\/edit/.exec(backHref)?.[1] ? decodeURIComponent(/^\/glyphs\/([^/?]+)\/edit/.exec(backHref)![1]) : 'Glyphs'));
  let canvas: HTMLCanvasElement;
  let wrap: HTMLDivElement;
  let svgInput: HTMLInputElement;
  let imgInput: HTMLInputElement;

  // ui state
  let popover = $state<null | 'simplify' | 'merge' | 'thicken' | 'import'>(null);
  let simplifyTol = $state(2);
  let mergeDist = $state(4);
  let thickTotal = $state(4);
  let thickSharp = $state(false);
  let ghostPick = $state<{ x: number; y: number } | null>(null);
  // the rail's grid and guide menu: where it opens (beside its button), null when closed
  let guidesAt = $state<{ x: number; y: number } | null>(null);
  let guidesBtn = $state<HTMLButtonElement | null>(null);
  let guidesMenu = $state<HTMLDivElement | null>(null);
  $effect(() => {
    if (!guidesAt) return;
    const away = (e: PointerEvent) => { const t = e.target as Node; if (!guidesMenu?.contains(t) && !guidesBtn?.contains(t)) guidesAt = null; };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  });
  let leave = $state<null | { to: string }>(null);
  let importAsk = $state<null | { text: string; box: [number, number] | null; dropped: string[]; strokes: number; fit: boolean; replace: boolean }>(null);
  let shortcuts = $state(false);
  // the Text tool's box: focused when a click places the text (or moves it), not while the size is typed
  let textInput = $state<HTMLInputElement | null>(null);
  const textAt = $derived(ed.text?.at);
  $effect(() => { if (textAt && textInput) textInput.focus(); });
  let toast = $state<string | null>(null);
  let starting = $state<'file' | 'image' | null>(from);
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  function say(t: string) { toast = t; if (toastTimer) clearTimeout(toastTimer); toastTimer = setTimeout(() => (toast = null), 4000); }

  // ---- rename: the app's Rename box (RenameDialog), then this page moves to the new name
  let renameBlocked = $derived(ed.isNew ? 'Save the new glyph first.' : ed.dirty ? 'Save or discard your edits to the drawing first.' : app.renameRefusal(name));
  const pageOf = (n: string) => `/glyphs/${encodeURIComponent(n)}/edit${back ? `?back=${encodeURIComponent(back)}` : ''}`;
  function askRename() {
    renaming.ask(name, { done: (_f, to) => goto(pageOf(to), { replaceState: true }), undone: (f) => goto(pageOf(f), { replaceState: true }) });
  }

  let row = $derived(app.glyphs.find((g) => g.glyph === name) ?? null);
  let typedAs = $derived(TY.TYPED.map((f) => TY.shown(app.typing, name, f).value).filter(Boolean).join(' · '));
  let areaName = $derived(isNew && area ? area : (Object.entries(app.design?.areas ?? {}).find(([, a]) => a.glyphs.includes(name))?.[0] ?? row?.areas[0] ?? null));
  let areaObj = $derived(areaName ? app.design?.areas[areaName] ?? null : null);
  // the area's glyphs to compare with, 七 first where it's one of them
  let sameArea = $derived((areaObj?.glyphs ?? []).filter((g) => g !== name && app.svgs[g])
    .sort((a, b) => Number(b === 'md_7') - Number(a === 'md_7')).slice(0, 8));
  let ghostGlyphs = $derived(app.glyphs.filter((g) => g.svg && g.glyph !== name).map((g) => g.glyph));
  let sel = $derived(ed.selection);
  let canCombine = $derived(ed.preview?.kind === 'combine' || (sel.kind === 'shapes' && sel.n >= 2));

  // ---- panels: header of each (the frame is PanelWorkspace, the bodies the `body` snippet)
  let glyphErrors = $derived(app.typingErrors.filter((e) => (e.kind === 'clash' ? e.glyphs.includes(name) : e.glyph === name)).length);
  /** The drawing's box isn't its area's: the font would draw it at another size than the previews. */
  let off = $derived(areaObj && areaName ? boxOff({ [areaName]: { ...areaObj, glyphs: [name] } }, name, [ed.box[0], ed.box[1]]) : null);
  let checkWarnings = $derived((ed.stats.paths === 0 ? 1 : 0) + (off ? 1 : 0) + (ed.stats.outside ? 1 : 0) + (ed.stats.open ? 1 : 0) + (ed.stats.specks ? 1 : 0));
  function meta(id: EditorPanelId): Meta {
    switch (id) {
      case 'trace': return { title: ed.trace ? `Trace ${ed.trace.file.name}` : 'Trace', hidden: !ed.trace, summary: ed.trace ? `${ed.trace.img.width} × ${ed.trace.img.height}px` : '' };
      case 'selection': return { title: 'Selection', summary: sel.kind === 'points' ? `${sel.n} point${sel.n === 1 ? '' : 's'}` : sel.kind === 'shapes' ? `${sel.n} shape${sel.n === 1 ? '' : 's'}` : sel.kind === 'overlay' ? (sel.refs.length && !sel.dot && !sel.ghost ? (sel.refs.length === 1 ? 'reference' : `${sel.refs.length} references`) : 'compare overlay') : `${ed.stats.paths} shapes · ${ed.stats.nodes} points` };
      case 'compare': return { title: 'Reference', summary: [ed.dot && 'dot', ed.ghostName, ed.ghostSaved && 'last saved'].filter(Boolean).join(' · ') || 'off' };
      case 'glyph': return { title: 'Glyph', summary: `${areaName ? app.areaLabel(areaName) : 'no area'} · ${ed.box[0]} × ${ed.box[1]}` };
      case 'typing': return { title: 'Typing', badge: glyphErrors || null, warn: !!glyphErrors, summary: typedAs || 'no spelling yet' };
      case 'checks': return { title: 'Checks', badge: checkWarnings || null, warn: !!checkWarnings, summary: checkWarnings ? `${checkWarnings} to look at` : 'all fine' };
      case 'tester': return { title: 'Tester', summary: 'words with this glyph' };
    }
  }
  // tracing opens the Trace panel, wherever it sits
  $effect(() => {
    if (!ed.trace) return;
    if (editorPanels.isFolded('trace')) editorPanels.setFolded('trace', false);
    const dock = editorPanels.dockOf('trace');
    if (editorPanels.a.hidden[dock]) editorPanels.show(dock);
  });

  function boxFor(): [number, number] {
    const d = app.design!;
    const a = areaName ? d.areas[areaName] : Object.values(d.areas).find((x) => x.glyphs.includes(name));
    return a ? [a.size[0], a.size[1]] : [350, 350];
  }

  onMount(() => {
    const ro = new ResizeObserver(() => { const r = wrap.getBoundingClientRect(); ed.resize(r.width, r.height); });
    ro.observe(wrap);
    const r = wrap.getBoundingClientRect();
    canvas.width = r.width; canvas.height = r.height;
    ed.mount(canvas, name, isNew ? null : app.svgs[name] ?? null, boxFor(), { isNew, area }).then(() => {
      ed.resize(r.width, r.height); ed.fit();
      const ps = ed.pendingStart; ed.pendingStart = null;
      if (ps?.kind === 'svg') ps.file.text().then((t) => askImport(t));
      else if (ps?.kind === 'image') void trace(ps.file);
    });
    const onKey = (e: KeyboardEvent) => key(e);
    const onKeyUp = (e: KeyboardEvent) => { if (e.code === 'Space') ed.holdHand(false); };
    const onUnload = (e: BeforeUnloadEvent) => { if (ed.dirty) { e.preventDefault(); e.returnValue = ''; } };
    const onCut = (e: ClipboardEvent) => onCopy(e, true);
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKeyUp); window.addEventListener('beforeunload', onUnload);
    window.addEventListener('copy', onCopy); window.addEventListener('cut', onCut); window.addEventListener('paste', onPaste);
    return () => {
      ro.disconnect(); window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('copy', onCopy); window.removeEventListener('cut', onCut); window.removeEventListener('paste', onPaste);
      ed.unmount();
    };
  });
  // the SVG texts load after the design: pick ours up when it arrives
  $effect(() => {
    const text = app.svgs[name];
    if (!isNew && text && ed.scene && ed.savedText == null && !ed.dirty) ed.setSource(text);
  });
  // a new glyph opens with a sibling from its area ghosted, once the SVG texts are in
  let ghosted = false;
  $effect(() => {
    const sib = sameArea[0];
    if (isNew && sib && ed.scene && !ghosted && !ed.ghostName) { ghosted = true; ed.setGhost(sib); }
  });
  beforeNavigate((nav) => {
    if (!ed.dirty || leaving) return;
    nav.cancel();
    leave = { to: nav.to?.url.pathname + (nav.to?.url.search ?? '') };
  });
  let leaving = false;
  async function doLeave(how: 'discard' | 'save') {
    if (!leave) return;
    if (how === 'save') { const r = await ed.save(); if (!r.ok) { if (!r.conflict) say(r.error ?? 'could not save'); return; } }
    else ed.dropDraft();
    leaving = true; const to = leave.to; leave = null;
    goto(to);
  }

  /** A click on the canvas takes the keys back from a text field (the Tester's words, a panel's number):
   *  the canvas can't hold focus itself, so Delete, arrows and the tool keys went on typing into the
   *  field. The Text tool's box takes focus again when the click places its text. */
  function releaseField() {
    const a = document.activeElement as HTMLElement | null;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) a.blur();
  }
  function typing(e: KeyboardEvent) { const t = e.target as HTMLElement | null; return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); }
  function key(e: KeyboardEvent) {
    if (leave || importAsk || ed.conflictDisk != null) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
    if (typing(e)) return;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) ed.redo(); else ed.undo(); return; }
    if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); ed.selectAll(); return; }
    if (mod && e.altKey && e.key.toLowerCase() === 'o') { e.preventDefault(); ed.outlineLines(); return; }
    if (e.altKey && e.shiftKey) {
      const op = ({ u: 'unite', s: 'subtract', i: 'intersect', e: 'exclude' } as const)[e.key.toLowerCase()];
      if (op && canCombine) { e.preventDefault(); ed.previewCombine(op, false); ed.applyPreview(); return; }
    }
    if (mod) return;
    if (ed.trace) { if (e.key === 'Escape') ed.endTrace(); return; }
    if (ed.text && (e.key === 'Escape' || e.key === 'Enter')) { if (e.key === 'Enter') ed.useText(); else ed.endText(); return; }
    switch (e.key) {
      case 'Escape': if (popover) cancelPopover(); else if (guidesAt) guidesAt = null; else if (ghostPick) ghostPick = null; else if (ed.drawing) ed.finishPen(); else if (ed.pointsOpen) ed.closePoints(); else ed.clearSelection(); return;
      case 'Enter': if (popover) applyPopover(); else if (ed.drawing) ed.finishPen(); return;
      case 'Delete': case 'Backspace': e.preventDefault(); ed.deleteSelection(); return;
      case 'ArrowLeft': e.preventDefault(); ed.nudge(e.shiftKey ? -10 : -1, 0); return;
      case 'ArrowRight': e.preventDefault(); ed.nudge(e.shiftKey ? 10 : 1, 0); return;
      case 'ArrowUp': e.preventDefault(); ed.nudge(0, e.shiftKey ? -10 : -1); return;
      case 'ArrowDown': e.preventDefault(); ed.nudge(0, e.shiftKey ? 10 : 1); return;
      case ' ': e.preventDefault(); ed.holdHand(true); return;
      case '?': shortcuts = !shortcuts; return;
    }
    if (e.shiftKey) {
      switch (e.key) {
        case '!': case '1': ed.fit(); return;
        case ')': case '0': ed.zoom100(); return;
        case '@': case '2': ed.fitSelection(); return;
        case 'H': ed.flip('h'); return;
        case 'V': ed.flip('v'); return;
        case 'P': ed.setMode('pencil'); return;
        case 'G': ed.setGrid(!ed.grid); return;
        case 'M': ed.setCross(!ed.cross); return;
      }
      return;
    }
    const modes: Record<string, Mode> = { v: 'select', p: 'pen', r: 'rect', o: 'ellipse', t: 'text', h: 'hand', z: 'zoom', a: 'select' };
    if (modes[e.key]) { ed.setMode(modes[e.key]); return; }
    if (e.key === 'd') ed.setDot(!ed.dot);
    else if (e.key === 'l') ed.setGhostSaved(!ed.ghostSaved);
    else if (e.key === 'g') ghostPick = ghostPick ? null : { x: window.innerWidth - 300, y: 120 };
  }

  // ---- popover ops (live preview, Apply = one undo step)
  function openPopover(p: 'simplify' | 'merge' | 'thicken') {
    if (popover) cancelPopover();
    popover = p;
    if (p === 'simplify') ed.previewSimplify(simplifyTol);
    else if (p === 'merge') ed.previewMerge(mergeDist);
    else ed.previewThicken(thickTotal, thickSharp);
  }
  function applyPopover() { if (ed.preview) ed.applyPreview(); popover = null; }
  function cancelPopover() { ed.cancelPreview(); popover = null; }
  let hoverOp = $state<string | null>(null);
  function combineHover(op: 'unite' | 'subtract' | 'intersect' | 'exclude', e: MouseEvent) { if (!canCombine) return; hoverOp = op; ed.previewCombine(op, e.shiftKey); }
  function combineLeave() { if (hoverOp) { ed.cancelPreview(); hoverOp = null; } }
  function combineClick(op: 'unite' | 'subtract' | 'intersect' | 'exclude', e: MouseEvent) { if (!canCombine) return; ed.previewCombine(op, e.shiftKey); ed.applyPreview(); hoverOp = null; }

  // ---- import
  function askImport(text: string) {
    const info = ed.inspectSvg(text);
    const differs = !!info.box && (Math.abs(info.box[0] - ed.box[0]) > 0.5 || Math.abs(info.box[1] - ed.box[1]) > 0.5);
    const hasPaths = ed.stats.paths > 0;
    if (!differs && !info.dropped.length && !info.strokes && !hasPaths) { ed.importSvg(text, { fit: false, replace: false }); return; }
    importAsk = { text, box: info.box, dropped: info.dropped, strokes: info.strokes, fit: differs, replace: hasPaths && from === 'file' };
  }
  async function onSvgFile(e: Event) { const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''; starting = null; if (f) askImport(await f.text()); }
  async function trace(f: File) { if (!(await ed.startTrace(f)) && ed.error) say(ed.error); }
  async function onImgFile(e: Event) { const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''; starting = null; if (f) void trace(f); }
  async function onDrop(e: DragEvent) {
    e.preventDefault();
    const f = e.dataTransfer?.files?.[0]; if (!f) return;
    if (f.type === 'image/svg+xml' || f.name.endsWith('.svg')) askImport(await f.text()); else if (f.type.startsWith('image/')) void trace(f);
  }
  // ---- the clipboard, listened for on the window: the canvas can't hold focus, so ⌘C ⌘X ⌘V arrive with the
  // page focused. In a text field, or with text picked on the page, they're the browser's own.
  function fieldFocused() {
    const a = document.activeElement as HTMLElement | null;
    return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
  }
  const busy = () => !!(leave || importAsk || ed.conflictDisk != null || ed.trace || ed.text || ed.preview);
  function onCopy(e: ClipboardEvent, cut = false) {
    if (fieldFocused() || busy() || (window.getSelection()?.toString().trim() ?? '')) return;
    const r = ed.copySelection(cut); if (!r) return;
    e.clipboardData?.setData('text/plain', r.svg);
    e.preventDefault();
    say(`${cut ? 'Cut' : 'Copied'} ${r.n === 1 ? '1 shape' : `${r.n} shapes`}: ⌘V pastes ${r.n === 1 ? 'it' : 'them'} here or into another glyph.`);
  }
  async function onPaste(e: ClipboardEvent) {
    if (fieldFocused() || busy()) return;
    const t = e.clipboardData?.getData('text') ?? '';
    if (ed.pasteShapes(t)) { e.preventDefault(); return; }
    if (/<svg[\s>]/.test(t)) { e.preventDefault(); askImport(t); }
  }

  // ---- save
  async function save(overwrite = false) {
    const r = await ed.save(overwrite);
    if (r.ok) {
      if (r.waiting) say(`${name} is in your draft, not saved yet: ${r.waiting}. It's kept in this browser meanwhile.`);
      else if (r.draft) say(`Saved ${name} to your draft · Layouts and the Tester use it now; the font needs a Build.`);
      else say(`Saved inputs/svg/${name}.svg · Layouts and the Tester use it now; the font needs a Build.`);
      if (isNew) { isNew = false; goto(`/glyphs/${encodeURIComponent(name)}/edit`, { replaceState: true }); }
    } else if (r.exists) say(`${name}.svg already exists on disk.`);
    else if (!r.conflict) say(r.error ?? 'could not save');
  }
  function autoThreshold() {
    const t = ed.trace; if (!t) return;
    const c = document.createElement('canvas'); const s = Math.min(1, 200 / Math.max(t.img.width, t.img.height));
    c.width = Math.max(1, Math.round(t.img.width * s)); c.height = Math.max(1, Math.round(t.img.height * s));
    const ctx = c.getContext('2d')!; ctx.drawImage(t.img, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const hist = new Array(256).fill(0);
    for (let i = 0; i < d.length; i += 4) hist[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++;
    // Otsu
    const total = c.width * c.height; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0, wB = 0, best = 0, thr = 128;
    for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; const wF = total - wB; if (!wF) break; sumB += i * hist[i]; const mB = sumB / wB, mF = (sum - sumB) / wF; const v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; thr = i; } }
    ed.updateTrace({ threshold: thr });
  }
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const num = (e: Event) => +(e.target as HTMLInputElement).value;
  const TOOLS: [Mode, string, string][] = [['select', 'V', 'Select'], ['pen', 'P', 'Pen'], ['pencil', '⇧P', 'Pencil'], ['rect', 'R', 'Rectangle'], ['ellipse', 'O', 'Ellipse'], ['text', 'T', 'Text'], ['hand', 'H', 'Hand'], ['zoom', 'Z', 'Zoom']];
  const ICON = { select: I.ToolSelect, pen: I.ToolPen, pencil: I.ToolPencil, rect: I.ToolRect, ellipse: I.ToolEllipse, text: I.ToolText, hand: I.ToolHand, zoom: I.ToolZoom } satisfies Record<Mode, unknown>;
</script>

{#snippet rotateInput()}<input type="number" value={0} aria-label="Turn, degrees clockwise" onchange={(e) => { const v = num(e); if (v) ed.rotateSelection(v); (e.target as HTMLInputElement).value = '0'; }} />°{/snippet}
{#snippet rotateField()}<label>{@render rotateInput()}</label><button class="sm" onclick={() => ed.rotateSelection(-90)} data-tip="Turn 90° anticlockwise" aria-label="Turn 90° anticlockwise"><I.RotateLeft /></button><button class="sm" onclick={() => ed.rotateSelection(90)} data-tip="Turn 90° clockwise" aria-label="Turn 90° clockwise"><I.RotateRight /></button>{/snippet}
{#snippet body(id: EditorPanelId)}
  <div class="sec">
  {#if id === 'trace' && ed.trace}
    {@const t = ed.trace}
    <label class="f"><span>Threshold</span><input type="range" min="0" max="255" value={t.opts.threshold} oninput={(e) => ed.updateTrace({ threshold: num(e) })} /><span class="mono">{t.opts.threshold}</span><button class="sm" onclick={autoThreshold}>Auto</button></label>
    <label class="f"><span>Clean specks</span><input type="range" min="0" max="50" value={t.opts.despeckle} oninput={(e) => ed.updateTrace({ despeckle: num(e) })} /><span class="mono">{t.opts.despeckle}px</span></label>
    <label class="f"><span>Corners</span><input type="range" min="0" max="1.34" step="0.02" value={t.opts.smoothing} oninput={(e) => ed.updateTrace({ smoothing: num(e) })} /><span class="muted">{t.opts.smoothing < 0.5 ? 'sharp' : t.opts.smoothing < 1 ? 'mixed' : 'round'}</span></label>
    <label class="f"><span>Simplify</span><input type="range" min="0" max="2" step="0.05" value={t.opts.tolerance} oninput={(e) => ed.updateTrace({ tolerance: num(e) })} /><span class="mono">{t.opts.tolerance}</span></label>
    <label><input type="checkbox" checked={t.opts.invert} onchange={(e) => ed.updateTrace({ invert: (e.target as HTMLInputElement).checked })} /> light on dark</label>
    <label><input type="checkbox" checked={t.showImage} onchange={(e) => ed.updateTrace({ showImage: (e.target as HTMLInputElement).checked })} /> show image</label>
    <div class="f"><span>Place</span><label>scale <input type="number" step="1" value={Math.round(t.scale * 100)} onchange={(e) => ed.updateTrace({ scale: num(e) / 100 })} style="width:64px" />%</label></div>
    <div class="f"><span></span><label>x <input type="number" value={Math.round(t.dx)} onchange={(e) => ed.updateTrace({ dx: num(e) })} style="width:64px" /></label><label>y <input type="number" value={Math.round(t.dy)} onchange={(e) => ed.updateTrace({ dy: num(e) })} style="width:64px" /></label></div>
    <div class="row" style="margin-top: 8px">
      {#if ed.stats.paths}<button class="primary" disabled={!t.svg || t.busy} onclick={() => ed.useTrace(true)}>Use: replace</button><button disabled={!t.svg || t.busy} onclick={() => ed.useTrace(false)}>Use: add</button>
      {:else}<button class="primary" disabled={!t.svg || t.busy} onclick={() => ed.useTrace(true)}>Use this outline</button>{/if}
      <button onclick={() => ed.endTrace()}>Cancel</button>
    </div>
    <p class="muted small">{t.busy ? 'tracing…' : 'The image stays in this browser only; it is not written to the repo.'}</p>
  {:else if id === 'selection'}
    {#if sel.kind === 'points'}
      <div class="f"><span>{sel.n} point{sel.n === 1 ? '' : 's'}</span>
        <label>x <input type="number" value={sel.x} onchange={(e) => ed.setPointPos(num(e), sel.kind === 'points' ? sel.y : 0)} /></label>
        <label>y <input type="number" value={sel.y} onchange={(e) => ed.setPointPos(sel.kind === 'points' ? sel.x : 0, num(e))} /></label></div>
      <div class="f"><span>Kind</span>
        <span class="seg"><button class:on={sel.pointKind === 'corner'} onclick={() => ed.setPointKind('corner')}>Corner</button><button class:on={sel.pointKind === 'smooth'} onclick={() => ed.setPointKind('smooth')}>Smooth</button><button class:on={sel.pointKind === 'free'} onclick={() => ed.setPointKind('free')} data-tip="Handles that move apart: each one alone">Free</button></span></div>
      {#if sel.n > 1}<div class="f"><span>Turn</span>{@render rotateField()}</div>{/if}
      <p class="muted small">Drag a handle to bend the curve. Double-click a point for the next kind: corner (no handles), smooth (handles in one line, moving together), free (handles that move apart), then corner again. ⌥-drag moves one handle of a smooth point alone. Pen over the shape adds a point; pen over a point removes it. Two or more points get a box: drag inside it to move them, a corner or an edge to scale them, just outside a corner to turn them (⇧ in 15° steps).</p>
    {:else if sel.kind === 'shapes'}
      <div class="f"><span>{sel.n} shape{sel.n === 1 ? '' : 's'}</span>
        <label>x <input type="number" value={sel.x} onchange={(e) => ed.transform({ dx: num(e) - (sel.kind === 'shapes' ? sel.x : 0) }, 'move')} /></label>
        <label>y <input type="number" value={sel.y} onchange={(e) => ed.transform({ dy: num(e) - (sel.kind === 'shapes' ? sel.y : 0) }, 'move')} /></label></div>
      <div class="f"><span>Size</span>
        <label>w <input type="number" value={sel.w} onchange={(e) => sel.kind === 'shapes' && sel.w && ed.transform({ sx: num(e) / sel.w }, 'resize')} /></label>
        <label>h <input type="number" value={sel.h} onchange={(e) => sel.kind === 'shapes' && sel.h && ed.transform({ sy: num(e) / sel.h }, 'resize')} /></label></div>
      <div class="f"><span>Scale</span><label><input type="number" value={100} onchange={(e) => { const v = num(e); if (v > 0) ed.transform({ sx: v / 100, sy: v / 100 }, 'scale'); (e.target as HTMLInputElement).value = '100'; }} />%</label>
        <label>turn {@render rotateInput()}</label></div>
      {#if sel.lines}<div class="f"><span>{sel.lines} line{sel.lines === 1 ? '' : 's'}</span><span class="muted small">drawn at {ed.referenceWeight} units, round ends</span><button class="sm" onclick={() => ed.outlineLines()}>Outline line</button></div>{/if}
      <div class="row"><button class="sm" onclick={() => ed.center()}>Center in box</button><button class="sm" onclick={() => ed.deleteSelection()}>Delete</button></div>
    {:else if sel.kind === 'overlay'}
      <div class="f"><span>Compare</span><span>{[sel.dot && 'reference dot', sel.ghost && `${ed.ghostName ?? 'glyph'}`, ...sel.refs.map((r) => `reference ${r}`)].filter(Boolean).join(' + ')}</span></div>
      <div class="f"><span>Turn</span>{@render rotateField()}</div>
      <div class="row"><button class="sm" onclick={() => ed.deleteSelection()}>{sel.dot || sel.ghost ? 'Turn off' : 'Remove'}</button></div>
      <p class="muted small">Drag to move, arrows nudge (⇧ 10), just outside a corner of the box turns{sel.dot ? '' : ', a corner or an edge scales'}. ⇧-click another to move them together. Never saved and not in undo; Esc lets go, Delete takes it off.</p>
    {:else}
      <div class="f"><span>Glyph</span><span>{ed.stats.paths} shape{ed.stats.paths === 1 ? '' : 's'} · {ed.stats.nodes} points</span></div>
      <div class="f"><span>Weight</span><span title="2 × area ÷ perimeter of the filled outline: right for long strokes, rough for blobs">≈ {ed.weightEstimate?.toFixed(0) ?? '—'} units <span class="muted">(reference {ed.referenceWeight})</span></span></div>
      <div class="row"><button class="sm" disabled={!ed.stats.paths} onclick={() => ed.fitToBox()}>Fit to box</button><button class="sm" disabled={!ed.stats.paths} onclick={() => ed.center()}>Center</button></div>
      <p class="muted small">Click a shape to pick it: drag it to move it, its box's corners and edges to scale it (⇧ keeps the proportions), ⇧-click to add another. Double-click a shape to see its points.</p>
    {/if}
  {:else if id === 'compare'}
    <div class="f"><span>Grid by</span><span class="seg"><button class:on={ed.frame === 'area'} onclick={() => ed.setFrame('area')} data-tip="The grid and the 米字格 over the area's box, {ed.box[0]} × {ed.box[1]}">area</button><button class:on={ed.frame === 'char'} onclick={() => ed.setFrame('char')} data-tip="The grid and the 米字格 over a character's square, 1000 × 1000, the box in the middle">character</button></span><span class="muted small">{ed.frame === 'char' ? '1000 × 1000' : `${ed.box[0]} × ${ed.box[1]}`}</span></div>
    <div class="dotrow"><label data-tip="Drag it over a stroke to compare its weight (D)"><input type="checkbox" checked={ed.dot} onchange={(e) => ed.setDot((e.target as HTMLInputElement).checked)} /> Reference dot</label>
      <input type="number" min="1" max="200" value={ed.referenceWeight} onchange={(e) => ed.setSessionWeight(num(e))} aria-label="Line weight" data-tip="Line weight: the dot's size and open lines' width, in font units" /> pts
      {#if ed.sessionWeight != null}<button class="sm" onclick={() => ed.setSessionWeight(null)} data-tip="Back to the design's reference weight">Reset</button>{/if}</div>
    <div class="f"><span>Characters</span>
      {#each REF_CHARS as ch}{@const on = ed.refs.some((r) => r.label === ch)}<button class="sm chip cjkref" aria-pressed={on} onclick={() => ed.toggleCharRef(ch)} data-tip={on ? `Take ${ch} off` : `Add ${ch} at size ${REF_SIZE} as a reference`}>{ch}</button>{/each}
      <span class="muted small">size {REF_SIZE}</span></div>
    {#if ed.refCharError}<p class="error small">{ed.refCharError}</p>{/if}
    <div class="f"><span>Glyph</span>
      <button class="sm" data-gpop-anchor onclick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); ghostPick = ghostPick ? null : { x: r.left, y: r.bottom + 4 }; }}>{ed.ghostName ?? 'choose…'} <I.Dropdown /></button>
      {#if ed.ghostName}<button class="sm" onclick={() => ed.setGhost(null)} data-tip="No comparison glyph" aria-label="Clear"><I.Close /></button>{/if}
    </div>
    {#if ed.ghostName}<p class="muted small">Drag the blue glyph to move it; the outline stays editable where they overlap.</p>{/if}
    {#if sameArea.length}<div class="chips">{#each sameArea as g}<button class="gchip" class:on={ed.ghostName === g} onclick={() => ed.setGhost(ed.ghostName === g ? null : g)} title={g}><Glyph name={g} size={22} /></button>{/each}</div>{/if}
    {#if ed.ghostName}<div class="f"><span>Line up</span><span class="seg"><button class:on={!ed.ghostMoved && ed.ghostAlign === 'origin'} onclick={() => ed.setGhost(ed.ghostName, 'origin')}>box top-left</button><button class:on={!ed.ghostMoved && ed.ghostAlign === 'center'} onclick={() => ed.setGhost(ed.ghostName, 'center')}>centred</button></span>{#if ed.ghostMoved}<span class="muted small">moved · click to put back</span>{/if}</div>{/if}
    <label><input type="checkbox" checked={ed.ghostSaved} disabled={!ed.savedText} onchange={(e) => ed.setGhostSaved((e.target as HTMLInputElement).checked)} /> Last saved <span class="muted">(L) · dashed outline</span></label>
    <div class="f"><span>References</span>
      {#if ed.refs.length}
        <span class="refs">{#each ed.refs as r (r.id)}<span class="ref"><button class="sm cjkref" onclick={() => ed.selectReference(r.id)} data-tip="Pick it: drag, turn or scale it">{r.label}</button><button class="ghost sm" onclick={() => ed.removeReferences([r.id])} data-tip="Remove this reference" aria-label="Remove reference {r.label}"><I.Close size={14} /></button></span>{/each}</span>
        {#if ed.refs.length > 1}<button class="sm quiet" onclick={() => ed.removeReferences()}>Remove all</button>{/if}
      {:else}<span class="muted small">none · Text tool (T), As reference</span>{/if}
    </div>
  {:else if id === 'glyph'}
    {#if ed.isNew}
      <div class="f"><span>File</span><span class="mono small">inputs/svg/{name}.svg <span class="muted">(new)</span></span></div>
      {#if areaName}<p class="muted small">Joins the area <strong>{app.areaLabel(areaName)}</strong> on the first save (a design change: save the design too).</p>{/if}
    {:else}
      <GlyphFacts glyph={name} showName={false} showBox={false} offBox={false} />
    {/if}
    {#if off}
      <div class="f"><span>Box</span><span>{ed.box[0]} × {ed.box[1]} units, from its file</span></div>
      <div class="banner draft boxwarn"><span class="ic"><I.Warn /></span>
        <span>{boxOffText(off)} <a href="/layouts?area={areaName}&g={encodeURIComponent(name)}">See the area</a>
          <button class="sm" onclick={() => off && ed.rescaleBox(off.want)}>Scale to {sizeText(off.want)}</button></span></div>
    {:else}
      <div class="f"><span>Box</span><span>{ed.box[0]} × {ed.box[1]} units{#if areaName} · from area <a href="/layouts?area={areaName}&g={encodeURIComponent(name)}" title="Area Properties on the Layouts screen (box size)">{app.areaLabel(areaName)}</a>{/if}</span></div>
    {/if}
  {:else if id === 'typing'}
    <TypingFields glyph={name} />
    <!-- each spelling typed on its own: does it give this glyph (the words themselves are the Tester's) -->
    <TryIt glyph={name} word={false} />
  {:else if id === 'checks'}
    <ul class="checks">
      <li class:bad={ed.stats.paths === 0}>{ed.stats.paths === 0 ? 'Empty: nothing to save yet' : 'Has an outline'}</li>
      {#if areaObj}<li class:warn={!!off}>{off ? boxOffText(off) : "Its box is its area's size"} {#if off}<button class="sm" onclick={() => off && ed.rescaleBox(off.want)}>Scale to {sizeText(off.want)}</button>{/if}</li>{/if}
      <li class:warn={ed.stats.outside}>{ed.stats.outside ? 'Sticks out of the box (the Layouts screen positions by the box)' : 'Inside the box'}</li>
      <li class:warn={ed.stats.open > 0}>{ed.stats.open ? `${ed.stats.open} open line${ed.stats.open === 1 ? '' : 's'}: outlined on save` : 'No open lines'} {#if ed.stats.open}<button class="sm" onclick={() => ed.outlineLines()}>Outline now</button>{/if}</li>
      <li class:warn={ed.stats.specks > 0}>{ed.stats.specks ? `${ed.stats.specks} speck${ed.stats.specks === 1 ? '' : 's'} under 6 units` : 'No specks'} {#if ed.stats.specks}<button class="sm" onclick={() => ed.removeSpecks()}>Remove them</button>{/if}</li>
    </ul>
    <div class="row"><button class="sm" disabled={!ed.stats.paths} onclick={() => ed.check()}>Check as built</button>
      {#if ed.built}<span class="small">{ed.built.ok ? `${ed.built.contours} contours · ${ed.built.points} points` : ed.built.error}</span>{/if}</div>
    {#if ed.error}<p class="error small">{ed.error}</p>{/if}
  {:else if id === 'tester'}
    <WordTester glyph={name} size={72} />
  {/if}
  </div>
{/snippet}

<div class="ge" ondrop={onDrop} ondragover={(e) => e.preventDefault()}>
  <!-- glyph bar -->
  <div class="gbar">
    <a href={backHref} class="back"><I.Back />{backLabel}</a>
    <span class="thumb"><Glyph name={name} size={28} /></span>
    <strong class="mono">{name}</strong>
    <button class="sm quiet" onclick={askRename} disabled={!!renameBlocked} data-tip={renameBlocked ?? 'Give this glyph another name, everywhere it is used'}>Rename…</button>

    <span class="state">
      {#if ed.saving}<span class="chip">Saving…</span>
      {:else if ed.isNew && !ed.dirty}<span class="chip">new · not saved yet</span>
      {:else if ed.dirty}<span class="chip accent"><I.Unsaved size={14} />Edited · {ed.changeCount} change{ed.changeCount === 1 ? '' : 's'}</span>
      {:else if ed.savedAt}<span class="chip">Saved {ed.savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      {:else}<span class="chip">Saved</span>{/if}
    </span>
    <span class="spacer"></span>
    <button class="ghost" onclick={() => ed.undo()} disabled={!ed.canUndo} data-tip={ed.canUndo ? `Undo ${ed.undoLabel} (⌘Z)` : 'Nothing to undo'} aria-label="Undo"><I.Undo /></button>
    <button class="ghost" onclick={() => ed.redo()} disabled={!ed.canRedo} data-tip="Redo (⇧⌘Z)" aria-label="Redo"><I.Redo /></button>
    <button onclick={() => ed.discard()} disabled={!ed.dirty} title="Back to the file as loaded (can be undone)">Discard</button>
    <button class="primary" onclick={() => save()} disabled={ed.saving || !!ed.trace || (!ed.dirty && !ed.isNew)} title="Write inputs/svg/{name}.svg (⌘S)">Save glyph</button>
  </div>

  <div class="body">
    <!-- tool rail -->
    <div class="rail">
      {#each TOOLS as [m, k, label]}
        {@const Ic = ICON[m]}
        <button class:on={ed.mode === m} onclick={() => ed.setMode(m)} data-tip="{label} ({k})" data-tip-side="right" aria-label={label} disabled={!!ed.trace && m !== 'hand' && m !== 'zoom'}><Ic /><span class="k">{k}</span></button>
      {/each}
      <!-- the grid or the calligraphy guide: one button, a menu to choose one (or neither) -->
      <button class:on={ed.grid || ed.cross} bind:this={guidesBtn} onclick={() => { if (guidesAt) { guidesAt = null; return; } const r = guidesBtn!.getBoundingClientRect(); guidesAt = { x: r.right + 6, y: r.top }; }} data-tip={guidesAt ? null : 'Grid or calligraphy guide'} data-tip-side="right" aria-label="Grid or calligraphy guide" aria-haspopup="true" aria-expanded={!!guidesAt}>{#if ed.cross}<I.CalligraphyGuide />{:else}<I.Grid />{/if}</button>
      <span class="spacer"></span>
      <button onclick={() => (shortcuts = true)} data-tip="Keyboard shortcuts (?)" data-tip-side="right" aria-label="Keyboard shortcuts"><I.Shortcuts /></button>
    </div>

    <PanelWorkspace store={editorPanels} {meta} {body} centerMin={320} help={EDITOR_HELP}>
      <!-- action bar -->
      <div class="actions">
        <span class="grp">
          <button disabled={!canCombine} onmouseenter={(e) => combineHover('unite', e)} onmouseleave={combineLeave} onclick={(e) => combineClick('unite', e)} data-tip={canCombine ? 'Union (⌥⇧U)' : 'Union: select 2 shapes first'} aria-label="Union"><I.Union /></button>
          <button disabled={!canCombine} onmouseenter={(e) => combineHover('subtract', e)} onmouseleave={combineLeave} onclick={(e) => combineClick('subtract', e)} data-tip={canCombine ? 'Subtract: the newest shape cuts the others; ⇧ swaps (⌥⇧S)' : 'Subtract: select 2 shapes first'} aria-label="Subtract"><I.Subtract /></button>
          <button disabled={!canCombine} onmouseenter={(e) => combineHover('intersect', e)} onmouseleave={combineLeave} onclick={(e) => combineClick('intersect', e)} data-tip={canCombine ? 'Intersect (⌥⇧I)' : 'Intersect: select 2 shapes first'} aria-label="Intersect"><I.Intersect /></button>
          <button disabled={!canCombine} onmouseenter={(e) => combineHover('exclude', e)} onmouseleave={combineLeave} onclick={(e) => combineClick('exclude', e)} data-tip={canCombine ? 'Exclude (⌥⇧E)' : 'Exclude: select 2 shapes first'} aria-label="Exclude"><I.Exclude /></button>
        </span>
        <button class:on={popover === 'simplify'} disabled={!ed.stats.paths || !!ed.trace} onclick={() => (popover === 'simplify' ? cancelPopover() : openPopover('simplify'))} title="Fewer points, same shape">Simplify…</button>
        <button class:on={popover === 'merge'} disabled={!ed.stats.paths || !!ed.trace} onclick={() => (popover === 'merge' ? cancelPopover() : openPopover('merge'))} title="Merge points that sit close together into one">Merge…</button>
        <button class:on={popover === 'thicken'} disabled={!ed.stats.paths || !!ed.trace} onclick={() => (popover === 'thicken' ? cancelPopover() : openPopover('thicken'))} title="Make the outline heavier or lighter">Thicken…</button>
        <button disabled={!ed.stats.open} onclick={() => ed.outlineLines()} title="Turn open lines into filled outlines at the line weight (⌥⌘O); Save does this too">Outline line{ed.stats.open > 1 ? 's' : ''}</button>
        <button disabled={!ed.stats.paths} onclick={() => ed.cleanUp()} title="Remove self-overlaps and fix winding (what the font build does)">Clean up</button>
        <span class="grp">
          <button disabled={!ed.stats.paths} onclick={() => ed.flip('h')} data-tip="Flip horizontal (⇧H)" aria-label="Flip horizontal"><I.FlipH /></button>
          <button disabled={!ed.stats.paths} onclick={() => ed.flip('v')} data-tip="Flip vertical (⇧V)" aria-label="Flip vertical"><I.FlipV /></button>
        </span>
        <span class="grp" title="Import">
          <button onclick={() => svgInput.click()} title="Add the shapes of an SVG file (or drop it on the canvas, or paste SVG text)">SVG file…</button>
          <button onclick={() => imgInput.click()} title="Trace a JPG / PNG (or drop it on the canvas)">Image to trace…</button>
        </span>
        <input type="file" accept=".svg,image/svg+xml" bind:this={svgInput} onchange={onSvgFile} hidden />
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" bind:this={imgInput} onchange={onImgFile} hidden />
        <span class="spacer"></span>
        <span class="zoom"><button class="ghost" onclick={() => ed.zoomBy(1 / 1.25)} data-tip="Zoom out (−)" aria-label="Zoom out"><I.Minus /></button><button class="ghost" onclick={() => ed.fit()} data-tip="Fit (⇧1)">{Math.round(ed.zoom * 100)}%</button><button class="ghost" onclick={() => ed.zoomBy(1.25)} data-tip="Zoom in (+)" aria-label="Zoom in"><I.Plus /></button></span>
      </div>

      {#if popover === 'simplify' && ed.preview?.kind === 'simplify'}
        <div class="pop">
          <strong>Simplify</strong>
          <input type="range" min="0.5" max="10" step="0.5" bind:value={simplifyTol} oninput={() => ed.previewSimplify(simplifyTol)} />
          <span class="mono">{simplifyTol}</span>
          <span class="muted">points {ed.preview.from} → {ed.preview.to}{sel.kind === 'shapes' ? ' · selection' : ' · whole glyph'}</span>
          <span class="spacer"></span><button onclick={cancelPopover}>Cancel</button><button class="primary" onclick={applyPopover}>Apply</button>
        </div>
      {:else if popover === 'merge' && ed.preview?.kind === 'merge'}
        <div class="pop">
          <strong>Merge points</strong>
          <input type="range" min="0.5" max="40" step="0.5" bind:value={mergeDist} oninput={() => ed.previewMerge(mergeDist)} aria-label="Merge points closer than this" />
          <input type="number" min="0" step="0.5" bind:value={mergeDist} onchange={() => ed.previewMerge(mergeDist)} style="width: 64px" aria-label="Distance in units" />
          <span class="muted">units apart or closer · points {ed.preview.from} → {ed.preview.to}{ed.preview.points ? ` · only the ${ed.preview.points} selected points` : sel.kind === 'shapes' ? ' · selection' : ' · whole glyph'}</span>
          <span class="spacer"></span><button onclick={cancelPopover}>Cancel</button><button class="primary" onclick={applyPopover}>Apply</button>
        </div>
      {:else if popover === 'thicken' && ed.preview?.kind === 'thicken'}
        <div class="pop">
          <strong>Thicken / thin</strong>
          <input type="range" min="-40" max="40" step="1" bind:value={thickTotal} oninput={() => ed.previewThicken(thickTotal, thickSharp)} />
          <input type="number" bind:value={thickTotal} onchange={() => ed.previewThicken(thickTotal, thickSharp)} style="width: 64px" />
          <span class="muted">units of total width ({thickTotal >= 0 ? '+' : ''}{thickTotal / 2} each side){sel.kind === 'shapes' ? ' · selection' : ' · whole glyph'}</span>
          <label><input type="checkbox" bind:checked={thickSharp} onchange={() => ed.previewThicken(thickTotal, thickSharp)} /> sharp corners</label>
          {#if ed.stats.paths === 0}<span class="badge-warn">everything vanished: thin less</span>{/if}
          <span class="spacer"></span><button onclick={cancelPopover}>Cancel</button><button class="primary" onclick={applyPopover}>Apply</button>
        </div>
      {/if}
      {#if starting}
        <div class="pop">
          {#if starting === 'file'}<span>Choose the SVG file that replaces <strong class="mono">{name}</strong> (nothing is written until you save).</span><button class="primary" onclick={() => svgInput.click()}>Choose SVG…</button>
          {:else}<span>Choose the image to trace for <strong class="mono">{name}</strong>.</span><button class="primary" onclick={() => imgInput.click()}>Choose image…</button>{/if}
          <span class="spacer"></span><button onclick={() => (starting = null)}>Not now</button>
        </div>
      {/if}
      {#if ed.mode === 'text'}
        <div class="pop textbar">
          {#if !ed.text}<span>Click on the canvas where the text goes: it's typed in TW-Kai, the font's Chinese characters, or with <strong>Use JianZiPu font</strong> in the font itself, then becomes shapes you can edit.</span>
          {:else}
            {@const t = ed.text}
            <label class="f"><span>Text</span><input class="cjk" class:mono={t.jzp} type="text" bind:this={textInput} value={t.value} placeholder={t.jzp ? 'k7 or 勾七' : '撇'} maxlength={t.jzp ? 80 : 20} aria-label={t.jzp ? 'What to type in the JianZiPu font' : 'Characters to type'}
              oninput={(e) => ed.updateText({ value: (e.target as HTMLInputElement).value })}
              onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ed.useText(); } else if (e.key === 'Escape') { e.preventDefault(); ed.endText(); } }} /></label>
            <label class="f"><span>Size</span><input type="number" min="10" max="2000" step="10" value={t.size} onchange={(e) => ed.updateText({ size: num(e) })} style="width: 72px" aria-label="Size, units to the em" /><span class="muted">units</span></label>
            <label class="asref" data-tip="Type spellings (k7, 勾七, :shang) and get the JianZiPu font's characters, as the Tester draws them: unsaved and unreleased glyphs included"><input type="checkbox" checked={t.jzp} onchange={(e) => ed.updateText({ jzp: (e.target as HTMLInputElement).checked })} /> Use JianZiPu font</label>
            <label class="asref" data-tip="A translucent blue guide to draw over: not part of the glyph, never saved"><input type="checkbox" checked={t.ref} onchange={(e) => ed.updateText({ ref: (e.target as HTMLInputElement).checked })} /> As reference</label>
            {#if t.busy}<span class="muted">…</span>{/if}
            {#if t.error}<span class="error"><I.Warn size={14} /> {t.error}</span>{:else if t.note}<span class="badge-warn"><I.Warn size={14} /> {t.note}</span>{/if}
            <span class="spacer"></span>
            <button onclick={() => ed.endText()}>Cancel</button>
            {#if t.ref}<button class="primary" disabled={!t.ready} onclick={() => ed.useText()} title="Add the characters as a translucent blue reference (Enter)">Add reference</button>
            {:else}<button class="primary" disabled={!t.ready} onclick={() => ed.useText()} title="Turn the characters into shapes of this glyph (Enter)">Make shapes</button>{/if}
          {/if}
        </div>
      {/if}
      {#if ed.draftRestored}
        <div class="pop">Restored unsaved edits to this glyph from your last session. <button onclick={() => (ed.draftRestored = false)}>Keep</button> <button onclick={() => { ed.discard(); ed.draftRestored = false; }}>Discard</button></div>
      {/if}

      <div class="wrap" bind:this={wrap}>
        <canvas bind:this={canvas} class="m-{ed.mode}" onpointerdown={releaseField} onwheel={(e) => ed.wheel(e)} ondblclick={(e) => ed.doubleClick(e)}></canvas>
        {#if toast}<div class="toast">{toast}</div>{/if}
        {#if ed.trace}<div class="tracehint">Trace mode · adjust in the Trace panel, then <strong>Use this outline</strong></div>{/if}
      </div>

      <div class="status">
        <span class="mono">{ed.cursor ? `${ed.cursor.x}, ${ed.cursor.y}` : '—'}</span>
        <span>{ed.stats.paths} shape{ed.stats.paths === 1 ? '' : 's'} · {ed.stats.nodes} points{ed.stats.selPaths ? ` · ${ed.stats.selPaths} selected` : ''}{ed.stats.selNodes ? ` · ${ed.stats.selNodes} point${ed.stats.selNodes === 1 ? '' : 's'}` : ''}</span>
        {#if off}<span class="badge-warn" data-tip={boxOffText(off)}>box isn't its area's size</span>{/if}
        {#if ed.stats.outside}<span class="badge-warn">outside the box</span>{/if}
        {#if ed.text}<span class="muted">text: click to move it, Enter {ed.text.ref ? 'adds the reference' : 'makes shapes'}, Esc cancels</span>{/if}
        {#if ed.drawing}<span class="muted">pen: click to add points, click the first point to close, Enter for a line, Esc to stop</span>{/if}
        <span class="spacer"></span>
        <span class="muted">{Math.round(ed.zoom * 100)}%</span>
      </div>
    </PanelWorkspace>
  </div>
</div>

{#if guidesAt}
  <div class="float guidesmenu" role="radiogroup" aria-label="Grid or calligraphy guide" bind:this={guidesMenu} style="left: {guidesAt.x}px; top: {guidesAt.y}px">
    <label><input type="radio" name="guide" checked={ed.guide === 'grid'} onchange={() => { ed.setGuide('grid'); guidesAt = null; }} /> Grid <kbd>⇧G</kbd></label>
    <label><input type="radio" name="guide" checked={ed.guide === 'cross'} onchange={() => { ed.setGuide('cross'); guidesAt = null; }} /> Calligraphy guide, <span class="cjkref">米字格</span> <kbd>⇧M</kbd></label>
    <label><input type="radio" name="guide" checked={ed.guide === 'none'} onchange={() => { ed.setGuide('none'); guidesAt = null; }} /> None</label>
  </div>
{/if}
{#if ghostPick}
  <GlyphPopover title="Compare with" glyphs={ghostGlyphs} current={ed.ghostName} anchor={ghostPick} onpick={(g) => { ed.setGhost(g); ghostPick = null; }} onclose={() => (ghostPick = null)} />
{/if}

{#if importAsk}
  {@const a = importAsk}
  <div class="modal-bg" role="presentation">
    <div class="modal" role="dialog" tabindex="-1">
      <h3 style="margin:0">Import SVG</h3>
      {#if a.box && (Math.abs(a.box[0] - ed.box[0]) > 0.5 || Math.abs(a.box[1] - ed.box[1]) > 0.5)}
        <p>The file is {a.box[0]} × {a.box[1]}; this glyph's box is {ed.box[0]} × {ed.box[1]}.</p>
        <label><input type="radio" bind:group={a.fit} value={true} /> Fit to the box (keeps proportions)</label>
        <label><input type="radio" bind:group={a.fit} value={false} /> Keep its size (units are units)</label>
      {/if}
      {#if ed.stats.paths}
        <label><input type="radio" bind:group={a.replace} value={true} /> Replace the current outline</label>
        <label><input type="radio" bind:group={a.replace} value={false} /> Add to it</label>
      {/if}
      {#if a.strokes}<p class="muted small">{a.strokes} stroked path{a.strokes === 1 ? '' : 's'} will be outlined at their width (the font keeps fills only).</p>{/if}
      {#if a.dropped.length}<p class="muted small">Dropped: {a.dropped.join(', ')}. The file holds shapes only.</p>{/if}
      <div class="row"><span class="spacer"></span><button onclick={() => (importAsk = null)}>Cancel</button><button class="primary" onclick={() => { ed.importSvg(a.text, { fit: a.fit, replace: a.replace }); importAsk = null; }}>Import</button></div>
    </div>
  </div>
{/if}

{#if ed.conflictDisk != null}
  <div class="modal-bg" role="presentation">
    <div class="modal" role="dialog" tabindex="-1">
      <h3 style="margin:0">{name}.svg changed on disk</h3>
      <p>Someone (or another tab) wrote this file since you loaded it.</p>
      <div class="row">
        <button onclick={() => { ed.scene?.setGhostSaved(ed.conflictDisk); ed.ghostSaved = true; ed.conflictDisk = null; say('Disk version shown as a dashed outline'); }}>Compare</button>
        <button onclick={() => ed.loadDiskVersion()}>Load disk version (lose mine)</button>
        <button class="primary" onclick={() => save(true)}>Overwrite with mine</button>
      </div>
    </div>
  </div>
{/if}

{#if leave}
  <div class="modal-bg" role="presentation">
    <div class="modal" role="dialog" tabindex="-1">
      <h3 style="margin:0">Unsaved edits to {name}</h3>
      <p>{ed.changeCount} change{ed.changeCount === 1 ? '' : 's'} {hosted.isHosted ? 'not saved to your draft yet' : 'not written to the file yet'}.</p>
      <div class="row"><button onclick={() => (leave = null)}>Keep editing</button><button onclick={() => doLeave('discard')}>Discard and leave</button><button class="primary" onclick={() => doLeave('save')}>Save and leave</button></div>
    </div>
  </div>
{/if}

{#if shortcuts}
  <div class="modal-bg" role="presentation" onclick={() => (shortcuts = false)}>
    <div class="modal" role="dialog" tabindex="-1" onclick={(e) => e.stopPropagation()}>
      <h3 style="margin:0">Keyboard shortcuts</h3>
      <table class="keys"><tbody>
        <tr><td><kbd>V</kbd></td><td>Select</td><td><kbd>P</kbd> / <kbd>⇧P</kbd></td><td>Pen / Pencil</td></tr>
        <tr><td><kbd>R</kbd> / <kbd>O</kbd> / <kbd>T</kbd></td><td>Rectangle / Ellipse / Text</td><td><kbd>H</kbd> / <kbd>Space</kbd></td><td>Hand (pan)</td></tr>
        <tr><td><kbd>Z</kbd></td><td>Zoom (⌥ out)</td><td><kbd>⌘</kbd> + wheel</td><td>Zoom at the pointer</td></tr>
        <tr><td><kbd>⇧1</kbd> / <kbd>⇧0</kbd> / <kbd>⇧2</kbd></td><td>Fit / 100% / fit selection</td><td><kbd>⇧G</kbd> / <kbd>⇧M</kbd></td><td>Grid / calligraphy guide (米字格)</td></tr>
        <tr><td><kbd>Enter</kbd></td><td>Finish the pen path as a line · make typed text shapes (or a reference) · apply a popover</td><td><kbd>Esc</kbd></td><td>Cancel popover · stop the pen · deselect</td></tr>
        <tr><td><kbd>⌫</kbd></td><td>Delete points or shapes · take off a reference</td><td>arrows</td><td>Nudge 1 unit (⇧ 10)</td></tr>
        <tr><td><kbd>⇧H</kbd> / <kbd>⇧V</kbd></td><td>Flip</td><td><kbd>⌥⇧U S I E</kbd></td><td>Union · Subtract · Intersect · Exclude</td></tr>
        <tr><td><kbd>⌥⌘O</kbd></td><td>Outline lines</td><td><kbd>D</kbd> / <kbd>G</kbd> / <kbd>L</kbd></td><td>Dot · compare glyph · last saved</td></tr>
        <tr><td><kbd>⌘Z</kbd> / <kbd>⇧⌘Z</kbd></td><td>Undo / redo (the glyph)</td><td><kbd>⌘S</kbd></td><td>Save glyph</td></tr>
        <tr><td><kbd>⌘C</kbd> / <kbd>⌘X</kbd></td><td>Copy / cut the selected shapes</td><td><kbd>⌘V</kbd></td><td>Paste them (here, or in another glyph)</td></tr>
        <tr><td>double-click a point</td><td>Corner → smooth → free</td><td><kbd>⌥</kbd>-drag a handle</td><td>Move one handle alone</td></tr>
        <tr><td>drag just outside a box corner</td><td>Turn the selection (⇧ 15° steps)</td><td>drag inside picked points' box</td><td>Move those points</td></tr>
      </tbody></table>
      <div class="row"><span class="spacer"></span><button onclick={() => (shortcuts = false)}>Close</button></div>
    </div>
  </div>
{/if}

<style>
  .ge { display: flex; flex-direction: column; height: 100%; min-height: 0; }
  .gbar { display: flex; align-items: center; gap: var(--space-4); padding: 6px var(--space-6); border-bottom: 1px solid var(--border); background: var(--bg-panel); }
  .back { display: inline-flex; align-items: center; gap: var(--space-2); text-decoration: none; margin-right: var(--space-4); }
  .thumb { display: inline-flex; width: 30px; height: 30px; align-items: center; justify-content: center; border: 1px solid var(--border); border-radius: 4px; background: var(--bg-field); }
  .mono { font-family: var(--font-mono); }
  .char { font-size: var(--t-panel); }
  .chip.accent { text-decoration: none; }
  .spacer { flex: 1; }
  .body { display: flex; flex: 1; min-height: 0; }
  .rail { display: flex; flex-direction: column; gap: 4px; padding: var(--space-4) 6px; border-right: 1px solid var(--border); background: var(--bg-panel); }
  .rail button { width: 40px; height: 40px; padding: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0; }
  .rail button.on { background: var(--sel-bg); border-color: var(--link); color: var(--link); }
  .rail .k { font-size: 9px; color: var(--ink-muted); }
  .guidesmenu { position: fixed; z-index: 50; display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3) var(--space-4); }
  .guidesmenu label { display: flex; align-items: center; gap: var(--space-2); white-space: nowrap; }
  .guidesmenu kbd { margin-left: auto; padding-left: var(--space-4); color: var(--ink-muted); }
  .actions { display: flex; align-items: center; gap: var(--space-4); padding: 6px var(--space-5); border-bottom: 1px solid var(--border); flex-wrap: wrap; }
  .actions button { height: 26px; padding: 0 8px; font-size: var(--t-small); }
  .actions button.on { background: var(--sel-bg); border-color: var(--link); color: var(--link); }
  .grp { display: inline-flex; }
  .grp button { border-radius: 0; margin-left: -1px; min-width: 30px; }
  .grp button:first-child { border-radius: var(--radius-md) 0 0 var(--radius-md); margin-left: 0; }
  .grp button:last-child { border-radius: 0 var(--radius-md) var(--radius-md) 0; }
  .zoom { display: inline-flex; align-items: center; gap: 2px; }
  .zoom button { min-width: 28px; }
  .pop { display: flex; align-items: center; gap: var(--space-4); padding: 6px var(--space-5); background: var(--sel-bg); border-bottom: 1px solid var(--border); font-size: var(--t-small); flex-wrap: wrap; }
  .pop input[type=range] { width: 180px; }
  .textbar .f > span:first-child { width: auto; }
  .textbar .asref { display: inline-flex; align-items: center; gap: var(--space-2); white-space: nowrap; }
  .refs { display: inline-flex; flex-wrap: wrap; gap: var(--space-2); }
  .ref { display: inline-flex; align-items: center; }
  .cjkref { font-family: var(--font-cjk); }
  .chip.cjkref { font-size: var(--t-body); }
  .dotrow { display: flex; align-items: center; gap: var(--space-2); }
  .dotrow input[type='number'] { width: 64px; height: 24px; }
  .textbar input.cjk { width: 10em; font-family: var(--font-cjk); font-size: var(--t-panel); }
  .textbar input.cjk.mono { font-family: var(--font-mono); width: 14em; }
  .textbar .error, .textbar .badge-warn { display: inline-flex; align-items: center; gap: var(--space-2); }
  .wrap { flex: 1; min-height: 240px; background: var(--bg-canvas); position: relative; }
  canvas { display: block; width: 100%; height: 100%; touch-action: none; }
  canvas.m-hand { cursor: grab; } canvas.m-zoom { cursor: zoom-in; } canvas.m-pen, canvas.m-pencil, canvas.m-rect, canvas.m-ellipse { cursor: crosshair; } canvas.m-text { cursor: text; }
  .toast { position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); padding: 6px 12px; font-size: var(--t-small); max-width: 80%; }
  .tracehint { position: absolute; left: 50%; top: 10px; transform: translateX(-50%); background: var(--sel-bg); color: var(--ink); padding: 4px 10px; border-radius: 6px; font-size: var(--t-small); }
  .status { display: flex; gap: var(--space-5); align-items: center; padding: 4px var(--space-5); border-top: 1px solid var(--border); font-size: var(--t-caption); color: var(--ink-muted); }
  .sec { display: flex; flex-direction: column; gap: 6px; font-size: var(--t-small); min-width: 0; }
  .f { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .f > span:first-child { width: 72px; color: var(--ink-muted); flex-shrink: 0; }
  .f input[type=number] { width: 64px; height: 24px; }
  .f input[type=range] { flex: 1; min-width: 80px; }
  .small { font-size: var(--t-caption); }
  button.sm { height: 22px; padding: 0 8px; font-size: var(--t-caption); }
  .seg { display: inline-flex; border: 1px solid var(--border); border-radius: var(--radius-md); overflow: hidden; }
  .seg button { height: 22px; padding: 0 8px; border: 0; border-radius: 0; font-size: var(--t-caption); }
  .seg button.on { background: var(--sel-bg); color: var(--ink); }
  .chips { display: flex; gap: 4px; flex-wrap: wrap; }
  .gchip { height: 28px; width: 28px; padding: 2px; }
  .gchip.on { border-color: var(--link); background: var(--sel-bg); }
  .checks { margin: 0; padding-left: 18px; }
  .checks li.warn { color: var(--status-draft); } .checks li.bad { color: var(--status-danger); }

  .modal { padding: var(--space-6); width: min(560px, 92vw); display: flex; flex-direction: column; gap: var(--space-5); }
  .modal p { margin: 0; }
  .keys td { padding: 3px 10px 3px 0; font-size: var(--t-small); vertical-align: top; }
</style>
