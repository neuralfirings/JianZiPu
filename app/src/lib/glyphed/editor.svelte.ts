// Reactive facade over the Paper.js scene and tools, for the Svelte UI.
// Paper's objects are not reactive; `sync()` copies what the panels show
// into runes after every change.
import paper from 'paper';
import { Scene, isOpen, ghostColor, type Box, type Frame, type PathLike } from './scene';
import { Tools, type Mode } from './tools';
import * as ops from './ops';
import { loadImage, thresholdImage, traceCanvas, TRACE_DEFAULTS, type TraceOptions } from './trace';
import { defaultTextSize, jzpMissingNote, jzpSvg, missingNote, scaledSvg, textSvg } from './text';
import { api, type BaseOutline, type SvgCheck } from '$lib/api';
import { app } from '$lib/state.svelte';
import { drawingOf } from '$lib/twins';
import { hosted } from '$lib/hosted.svelte';
import { sha256 } from '$lib/sha256';

export const DEFAULT_WEIGHT = 36;
const DRAFT_PREFIX = 'jzp-glyph-draft:';

export async function sha16(text: string): Promise<string> {
  return (await sha256(text)).slice(0, 16);   // matches the server's file hash
}

/** Shapes copied or cut in the glyph editor, kept while the Builder is open so they paste into any
 *  glyph: exactly (open lines stay lines) when the clipboard still holds what was copied here, else
 *  from the SVG on the clipboard (another tab). `pastes`: how many times they went into `from`. */
let clip: { from: string; cut: boolean; json: string; svg: string; pastes: number } | null = null;
/** Marks the SVG a copy puts on the clipboard, so a paste takes it straight in (no Import dialog). */
const CLIP_MARK = 'data-jzp-shapes';
/** How far each paste into the glyph the shapes were copied from lands from them (font units). */
const PASTE_STEP = 20;

export type Selection =
  | { kind: 'none' }
  | { kind: 'points'; n: number; x: number; y: number; pointKind: 'corner' | 'smooth' | 'free' | 'mixed' }
  | { kind: 'shapes'; n: number; x: number; y: number; w: number; h: number; lines: number }
  | { kind: 'overlay'; dot: boolean; ghost: boolean; refs: string[] };

/** The single outlines of some shapes, a compound shape's parts in order. */
const partsOf = (items: PathLike[]): paper.Path[] => items.flatMap((p) => (p instanceof paper.CompoundPath ? (p.children as paper.Path[]) : [p as paper.Path]));

export type PreviewOp = { kind: 'simplify' | 'merge'; value: number; from: number; to: number; points?: number } | { kind: 'thicken'; value: number; sharp: boolean } | { kind: 'combine'; op: ops.BoolOp; swap: boolean };

export class GlyphEditor {
  scene: Scene | null = null;
  tools: Tools | null = null;
  name = $state('');
  isNew = $state(false);
  area = $state<string | null>(null);
  box = $state<Box>([350, 350]);
  mode = $state<Mode>('select');
  zoom = $state(1);
  cursor = $state<{ x: number; y: number } | null>(null);
  dirty = $state(false);
  changeCount = $state(0);
  canUndo = $state(false);
  canRedo = $state(false);
  undoLabel = $state<string | null>(null);
  stats = $state({ paths: 0, nodes: 0, outside: false, open: 0, specks: 0, selPaths: 0, selNodes: 0 });
  selection = $state<Selection>({ kind: 'none' });
  weightEstimate = $state<number | null>(null);
  drawing = $state(false);
  /** A shape's points are open (a double-click on it); Esc closes them. */
  pointsOpen = $state(false);
  grid = $state(false);
  /** The calligraphy guide (米字格) over the box: on when the editor first opens, then as you leave it. */
  cross = $state(true);
  /** What the grid and the calligraphy guide go by: the area's box, or the character square (the 1000 em). */
  frame = $state<Frame>('area');
  // compare overlays
  dot = $state(false);
  ghostName = $state<string | null>(null);
  ghostAlign = $state<'origin' | 'center'>('origin');
  ghostSaved = $state(false);
  /** The compare glyph was dragged away from its Line up position. */
  ghostMoved = $state(false);
  sessionWeight = $state<number | null>(null);     // reference weight for this session only
  // ops with live preview
  preview = $state<PreviewOp | null>(null);
  private previewSnap: string | null = null;
  private previewIdx: number[] | null = null;
  // trace mode
  trace = $state<null | { file: File; img: HTMLImageElement; opts: TraceOptions; svg: string | null; busy: boolean; showImage: boolean; scale: number; dx: number; dy: number; edited: boolean }>(null);
  private traceRaster: paper.Raster | null = null;
  private tracePreview: paper.Group | null = null;
  private traceTimer: ReturnType<typeof setTimeout> | null = null;
  // the Text tool: characters typed in the base font, shown where the click was until Enter makes them shapes
  text = $state<null | { at: [number, number]; value: string; size: number; busy: boolean; note: string | null; error: string | null; ready: boolean; ref: boolean; jzp: boolean }>(null);
  /** The last "Use JianZiPu font" choice in this session. */
  private textJzp = false;
  /** Typed in the JianZiPu font: the words' drawing in font units, laid out by the live preview. */
  private textJzpSvg: string | null = null;
  /** The last size typed in this session: the next text starts at it. */
  private textSize: number | null = null;
  /** The last "As reference" choice in this session: the next text starts with it. */
  private textRef = false;
  /** The references typed (Text tool, As reference), listed for the Reference panel. */
  refs = $state<{ id: number; label: string }[]>([]);
  /** Each glyph's references while the Builder is open, so they're there again when you come back to it. */
  private refStore = new Map<string, string>();
  private textOutline: BaseOutline | null = null;
  private textPreview: paper.Group | null = null;
  private textTimer: ReturnType<typeof setTimeout> | null = null;
  private textAsked = 0;
  // file
  built = $state<SvgCheck | null>(null);
  error = $state<string | null>(null);
  /** Why a reference character couldn't be added (the Reference panel shows it). */
  refCharError = $state<string | null>(null);
  saving = $state(false);
  savedText = $state<string | null>(null);     // SVG text on disk as loaded (null = new glyph)
  savedAt = $state<Date | null>(null);
  loadedHash = $state<string | null>(null);
  conflictDisk = $state<string | null>(null);
  draftRestored = $state(false);
  /** Hand-off from the New glyph dialog: a file to import or trace once the editor is up. */
  pendingStart: { kind: 'svg' | 'image'; file: File } | null = null;
  private previewTimer: ReturnType<typeof setTimeout> | null = null;

  get referenceWeight(): number { return this.sessionWeight ?? app.design?.glyph_weight ?? DEFAULT_WEIGHT; }

  // ---- lifecycle
  async mount(canvas: HTMLCanvasElement, name: string, svg: string | null, box: Box, o: { isNew: boolean; area: string | null }) {
    this.unmount();
    this.name = name; this.isNew = o.isNew; this.area = o.area;
    this.savedText = svg; this.savedAt = null; this.error = null; this.conflictDisk = null; this.built = null;
    this.loadedHash = svg ? await sha16(svg) : null;
    this.scene = new Scene(canvas, box, this.referenceWeight);
    // the grid, the guide and the frame stay as they were for the glyph before
    this.scene.showGrid = this.grid; this.scene.showCross = this.cross; this.scene.frame = this.frame;
    this.tools = new Tools(this.scene);
    this.scene.onChange = () => this.sync();
    this.tools.onChange = () => this.sync();
    this.tools.onPan = () => { this.userViewed = true; };
    this.tools.onTextClick = (p) => this.placeText([p.x, p.y]);
    this.tools.onCursor = (p) => { this.cursor = p ? { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 } : null; };
    this.scene.loadSvg(svg);
    this.scene.loadRefs(this.refStore.get(name) ?? null);
    if (!svg) this.scene.setBox(box);
    this.box = this.scene.box;
    this.restoreDraft();
    this.scene.fit();
    this.applyOverlays();
    this.sync();
  }
  unmount() {
    if (this.previewTimer) clearTimeout(this.previewTimer);
    if (this.name) { const { [this.name]: _, ...rest } = app.preview; app.preview = rest; }
    this.endText();
    if (this.scene && this.name) { const r = this.scene.refsJSON(); if (r) this.refStore.set(this.name, r); else this.refStore.delete(this.name); }
    this.refs = [];
    this.tools?.destroy(); this.scene?.destroy();
    this.tools = null; this.scene = null; this.trace = null; this.preview = null;
    // a Simplify / Thicken preview left open: its copy of the outline belongs to this glyph, not the next one
    // (it was restored over the next glyph when that one's preview began)
    this.previewSnap = null; this.previewIdx = null; this.previewWasSelection = false; this.mergePts = null;
  }
  /** Load (or reload) the file text once it is known. */
  async setSource(svg: string) {
    if (!this.scene) return;
    this.savedText = svg; this.loadedHash = await sha16(svg);
    this.scene.loadSvg(svg); this.box = this.scene.box; this.restoreDraft(); this.scene.fit(); this.applyOverlays(); this.sync();
  }
  /** The canvas keeps fitting the box on resize until the user zooms or pans. */
  userViewed = false;
  resize(w: number, h: number) { this.scene?.resize(w, h); if (!this.userViewed) this.scene?.fit(); }

  sync() {
    const s = this.scene, t = this.tools;
    if (!s || !t) return;
    this.mode = t.mode;
    this.zoom = s.zoom;
    this.dirty = s.dirty;
    this.changeCount = s.changeCount;
    this.canUndo = s.canUndo; this.canRedo = s.canRedo; this.undoLabel = s.undoLabel;
    const st = s.stats;
    if (t.editing && t.editing.parent !== s.glyph) t.setEditing(null);      // undone or deleted away
    this.pointsOpen = !!t.editing;
    t.drawBox();
    const segs = t.selectedSegments, sel = t.selectedPaths;
    this.stats = { paths: st.paths, nodes: st.nodes, outside: st.outside, open: st.open, specks: st.specks, selPaths: sel.length, selNodes: segs.length };
    if (segs.length) {
      const kinds = new Set(segs.map((g) => (g.handleIn.isZero() && g.handleOut.isZero() ? 'corner' : g.isSmooth() ? 'smooth' : 'free')));
      const c = segs.reduce((a, g) => a.add(g.point), new paper.Point(0, 0)).divide(segs.length);
      this.selection = { kind: 'points', n: segs.length, x: r1(c.x), y: r1(c.y), pointKind: kinds.size === 1 ? ([...kinds][0] as 'corner' | 'smooth' | 'free') : 'mixed' };
    } else if (sel.length) {
      const b = ops.bounds(sel)!;
      this.selection = { kind: 'shapes', n: sel.length, x: r1(b.x), y: r1(b.y), w: r1(b.width), h: r1(b.height), lines: sel.filter(isOpen).length };
    } else if (s.overlaySel.size) this.selection = { kind: 'overlay', dot: s.overlaySel.has('dot'), ghost: s.overlaySel.has('ghost'), refs: s.refs.filter((r) => s.overlaySel.has(`ref${r.id}`)).map((r) => r.label) };
    else this.selection = { kind: 'none' };
    this.ghostMoved = s.ghostMoved;
    this.refs = s.refs.map((r) => ({ id: r.id, label: r.label }));
    this.weightEstimate = ops.estimateWeight(s.paths);
    this.drawing = !!t.drawing;
    this.box = s.box;
    this.built = null;
    this.persistDraft();
    this.publishPreview();
  }

  // ---- tools & view
  setMode(m: Mode) { if (m !== 'text') this.endText(); this.tools?.setMode(m); }
  holdHand(on: boolean) { this.tools?.holdHand(on); }
  undo() { this.scene?.undo(); }
  redo() { this.scene?.redo(); }
  discard() { this.scene?.discard(); }
  fit() { this.scene?.fit(); this.tools?.drawBox(); }
  /** Scale the drawing into another box (its area's): one undo step. */
  rescaleBox(to: Box) { if (this.scene?.rescaleBox(to)) { this.box = this.scene.box; this.scene.fit(); this.tools?.drawBox(); } }
  zoom100() { this.userViewed = true; this.scene?.setZoom(1); this.tools?.drawBox(); }
  closePoints() { this.tools?.setEditing(null); }
  fitSelection() { this.userViewed = true; const b = ops.bounds(this.selection.kind === 'none' ? this.scene?.paths ?? [] : this.tools!.selectedPaths); if (b && this.scene) this.scene.fitRect(b); }
  zoomBy(f: number) { this.userViewed = true; this.scene?.zoomAt(f); this.tools?.drawBox(); }
  /** The grid or the calligraphy guide: one at a time, or neither. */
  get guide(): 'grid' | 'cross' | 'none' { return this.grid ? 'grid' : this.cross ? 'cross' : 'none'; }
  setGuide(g: 'grid' | 'cross' | 'none') {
    this.grid = g === 'grid'; this.cross = g === 'cross';
    if (this.scene) { this.scene.showGrid = this.grid; this.scene.setCross(this.cross); }
  }
  /** ⇧G / ⇧M: turning one on turns the other off. */
  setGrid(on: boolean) { this.setGuide(on ? 'grid' : this.cross ? 'cross' : 'none'); }
  setCross(on: boolean) { this.setGuide(on ? 'cross' : this.grid ? 'grid' : 'none'); }
  /** Grid and guide by the area's box or by the character square (1000 × 1000); the view fits it. */
  setFrame(f: Frame) { this.frame = f; this.userViewed = false; this.scene?.setFrame(f); this.tools?.drawBox(); }
  wheel(e: WheelEvent) {
    if (!this.scene) return;
    e.preventDefault();
    this.userViewed = true;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) this.scene.zoomAt(Math.exp(-e.deltaY * 0.01), new paper.Point(e.clientX - r.left, e.clientY - r.top));
    else this.scene.pan(-e.deltaX, -e.deltaY);
    this.zoom = this.scene.zoom;
    this.tools?.drawBox();                     // its handles stay the same size on screen
  }
  doubleClick(e: MouseEvent) { if (this.scene && this.tools) this.tools.doubleClick(this.scene.toProject(e.clientX, e.clientY)); }

  // ---- operations (on the selection, or everything)
  get targets(): PathLike[] { return this.tools?.targets ?? []; }
  get selectedPaths(): PathLike[] { return this.tools?.selectedPaths ?? []; }
  private get shapesOrAll(): PathLike[] { const s = this.selectedPaths; return s.length ? s : this.scene?.paths ?? []; }
  cleanUp() { if (this.scene) ops.cleanUp(this.scene, this.targets); }
  smooth() { if (this.scene) ops.smooth(this.scene, this.targets); }
  flip(axis: 'h' | 'v') { if (this.scene) ops.flip(this.scene, this.shapesOrAll, axis); }
  center(which: 'both' | 'h' | 'v' = 'both') { if (this.scene) ops.centerInBox(this.scene, this.shapesOrAll, which); }
  fitToBox() { if (this.scene) ops.fitToBox(this.scene, this.scene.paths); }
  transform(t: Parameters<typeof ops.transform>[2], label: string) { if (this.scene) ops.transform(this.scene, this.shapesOrAll, t, label); }
  setPointKind(k: 'corner' | 'smooth' | 'free') { this.tools?.setPointKind(k); }
  setPointPos(x: number, y: number) {
    const segs = this.tools?.selectedSegments ?? []; if (!segs.length || !this.scene) return;
    const c = segs.reduce((a, g) => a.add(g.point), new paper.Point(0, 0)).divide(segs.length);
    const d = new paper.Point(x, y).subtract(c);
    for (const g of segs) g.point = g.point.add(d);
    this.scene.commit('move point');
  }
  /** Delete: the picked points or shapes; with only overlays picked, takes those off (references go, the dot
   *  and the compare glyph are turned off). */
  deleteSelection() {
    const s = this.scene, t = this.tools; if (!s || !t) return;
    if (!t.selectedPaths.length && s.overlaySel.size) {
      const sel = [...s.overlaySel];
      s.removeReferences(s.refs.filter((r) => sel.includes(`ref${r.id}`)).map((r) => r.id));
      s.selectOverlay(null);
      if (sel.includes('dot')) this.setDot(false);
      if (sel.includes('ghost')) this.setGhost(null);
      t.changed();
      return;
    }
    t.deleteSelection();
  }
  /** Turn the picked points, shapes or overlays about their middle (degrees, clockwise). */
  rotateSelection(angle: number) { this.tools?.rotateSelection(angle); }
  /** Take references off: these, or all of them. */
  removeReferences(ids?: number[]) { this.scene?.removeReferences(ids); this.tools?.changed(); }
  /** Add a character from the base font (TW-Kai) as a reference (the Reference panel's 永 書 鬱), 1000 units to
   *  the em (the font's own em, what the glyph boxes are drawn in), its ink centred on the box and picked. */
  async addCharRef(ch: string, size = REF_SIZE) {
    const s = this.scene; if (!s) return;
    this.refCharError = null;
    let o: BaseOutline;
    try { o = await api.baseOutline(ch); } catch (e) { this.refCharError = `Could not reach the Builder: ${(e as Error).message}`; return; }
    if (!o.ok || !o.chars.length) { this.refCharError = o.error ?? missingNote([ch]) ?? 'The base font could not be read.'; return; }
    const svg = textSvg(o, size); if (!svg || this.scene !== s) return;
    const item = paper.project.importSVG(svg, { insert: false, expandShapes: true, applyMatrix: true });
    item.position = new paper.Point(this.box[0] / 2, this.box[1] / 2);
    const ref = s.addReference(await_collect(item), ch);
    item.remove();
    this.tools?.setMode('select');
    this.tools?.clearSelection();
    s.selectOverlay(ref);
    this.tools?.changed();
  }
  /** The Reference panel's character buttons: add the character, or take it off when it's there. */
  toggleCharRef(ch: string) {
    const ids = this.refs.filter((r) => r.label === ch).map((r) => r.id);
    if (ids.length) this.removeReferences(ids); else void this.addCharRef(ch);
  }
  /** Pick a reference (from the Reference panel's list). */
  selectReference(id: number) { const s = this.scene, t = this.tools; if (!s || !t) return; t.setMode('select'); t.clearSelection(); s.selectOverlay(`ref${id}`); t.changed(); }

  // ---- copy, cut and paste (⌘C ⌘X ⌘V; the component listens for the clipboard events)
  /** Copy the selected shapes (cut: and take them out, one undo step); with a shape's points open, the pieces
   *  of it whose points are picked. Returns the SVG to put on the clipboard and how many, or null with nothing selected. */
  copySelection(cut = false): { svg: string; n: number } | null {
    const s = this.scene, t = this.tools; if (!s || !t) return null;
    // with a shape's points open and some picked: just the pieces (sub-paths) they belong to, each as a shape
    // of its own; otherwise the picked shapes
    const segs = t.selectedSegments;
    const pieces = segs.length ? [...new Set(segs.map((g) => g.path as paper.Path))] : null;
    const sel: PathLike[] = pieces ?? t.selectedPaths;
    if (!sel.length) return null;
    const copies = pieces ? pieces.map((p) => { const c = p.clone({ insert: false }) as paper.Path; c.closed = p.closed; return c; }) : sel;
    const json = JSON.stringify(copies.map((p) => p.exportJSON({ asString: false })));
    const svg = s.exportSvg(copies, ` ${CLIP_MARK}="${this.name}"`);
    clip = { from: this.name, cut, json, svg, pastes: 0 };
    if (cut) {
      if (pieces) {
        for (const p of pieces) {
          const parent = p.parent;
          // a piece of a compound shape goes; the shape goes with its last piece
          if (parent instanceof paper.CompoundPath && parent.children.length > 1) p.remove();
          else t.top(p)?.remove();
        }
        for (const g of t.selectedSegments) g.selected = false;
      } else {
        if (t.editing && sel.includes(t.editing)) t.setEditing(null);
        for (const p of sel) p.remove();
      }
      if (t.editing && t.editing.parent !== s.glyph) t.setEditing(null);
      const what = pieces ? (sel.length === 1 ? 'piece' : 'pieces') : (sel.length === 1 ? 'shape' : 'shapes');
      s.commit(sel.length === 1 ? `cut ${what}` : `cut ${sel.length} ${what}`);
      t.changed();
    }
    return { svg, n: sel.length };
  }

  /** Paste shapes copied in the glyph editor (this tab or another): selected, one undo step. Into the
   *  glyph they were copied from they land a step down and right each time (in place after a cut);
   *  into another glyph, where they were. Returns how many (0: the text isn't shapes copied here). */
  pasteShapes(text: string): number {
    const s = this.scene, t = this.tools; if (!s || !t || !text.includes(CLIP_MARK)) return 0;
    const ours = clip && clip.svg === text ? clip : null;
    let items: PathLike[];
    if (ours) items = (JSON.parse(ours.json) as unknown[]).map((j) => paper.project.importJSON(JSON.stringify(j)) as PathLike);
    else {
      const item = paper.project.importSVG(text, { insert: false, expandShapes: true, applyMatrix: true });
      items = await_collect(item);
    }
    if (!items.length) return 0;
    let step = 0;
    if (ours && ours.from === this.name) { step = ours.cut ? ours.pastes : ours.pastes + 1; ours.pastes++; }
    if (t.drawing) t.finishPen(false);
    for (const p of items) { s.adopt(p); if (step) p.translate(new paper.Point(step * PASTE_STEP, step * PASTE_STEP)); }
    s.commit(items.length === 1 ? 'paste shape' : `paste ${items.length} shapes`);
    t.setEditing(null);
    t.setMode('select');
    t.selectPaths(items);
    return items.length;
  }
  selectAll() { this.tools?.selectAll(); }
  clearSelection() { this.tools?.clearSelection(); }
  nudge(dx: number, dy: number) { this.tools?.nudge(dx, dy); }
  finishPen() { this.tools?.finishPen(false); }
  cancelPen() { this.tools?.cancelPen(); }
  /** Turn the selected (or all) open lines into filled outlines. */
  outlineLines() {
    const s = this.scene; if (!s) return;
    const sel = this.selectedPaths.filter(isOpen);
    let n = 0;
    if (sel.length) { for (const p of sel) if (p instanceof paper.Path && s.outline(p)) n++; } else n = s.outlineAll();
    if (n) s.commit(n === 1 ? 'outline line' : `outline ${n} lines`);
  }
  removeSpecks() { this.scene?.removeSpecks(); }

  /** Live-preview ops: begin* restores the pre-edit state and applies the value each time; apply = one undo step. */
  private beginPreview() {
    const s = this.scene!, t = this.tools!;
    if (this.previewSnap == null) { this.previewSnap = s.snapshot(); this.previewWasSelection = t.selectedPaths.length > 0; this.previewIdx = (t.selectedPaths.length ? t.selectedPaths : s.paths).map((p) => p.index); }
    else s.restoreSnapshot(this.previewSnap);
    return this.previewIdx!.map((i) => s.paths[i]).filter(Boolean);
  }
  previewSimplify(tol: number) {
    if (!this.scene) return;
    const items = this.beginPreview();
    const from = ops.nodeCount(items);
    ops.simplify(items, tol);
    this.preview = { kind: 'simplify', value: tol, from, to: ops.nodeCount(items) };
    this.reselect(items);
  }
  /** Merge points closer than `distance` units to their neighbour (ops.mergeClose); with points selected,
   *  only those. They're found again by their place (shape, part, point) each time the preview restores. */
  previewMerge(distance: number) {
    if (!this.scene) return;
    if (this.previewSnap == null) this.mergePts = this.pointPlaces();
    const items = this.beginPreview();
    const pts = this.mergePts;
    const only = pts?.size ? new Set(partsOf(items).flatMap((p, c) => p.segments.filter((_, k) => pts.has(`${c}:${k}`)))) : undefined;
    const from = ops.nodeCount(items);
    ops.mergeClose(items, distance, only);
    this.preview = { kind: 'merge', value: distance, from, to: ops.nodeCount(items), ...(only ? { points: only.size } : {}) };
    this.reselect(items);
  }
  /** The selected points of the preview's targets, as "part:point" over their parts in order. */
  private mergePts: Set<string> | null = null;
  private pointPlaces(): Set<string> {
    const t = this.tools!, s = this.scene!;
    const items = t.selectedPaths.length ? t.selectedPaths : s.paths;
    const out = new Set<string>();
    partsOf(items).forEach((p, c) => p.segments.forEach((g, k) => { if (g.selected) out.add(`${c}:${k}`); }));
    return out;
  }
  previewThicken(total: number, sharp: boolean) {
    if (!this.scene) return;
    let items = this.beginPreview();
    if (total !== 0) items = ops.thicken(this.scene, items, total / 2, sharp);
    this.preview = { kind: 'thicken', value: total, sharp };
    this.reselect(items);
  }
  previewCombine(op: ops.BoolOp, swap: boolean) {
    if (!this.scene) return;
    const items = this.beginPreview();
    const r = ops.combine(this.scene, items, op, swap, false);
    this.preview = { kind: 'combine', op, swap };
    this.reselect(r ? [r] : items);
  }
  /** Keep the preview's result selected only when the targets were a selection (not the whole glyph). */
  private reselect(items: PathLike[]) {
    if (this.previewWasSelection) for (const p of items) p.selected = true;
    this.sync();
  }
  private previewWasSelection = false;
  applyPreview() {
    const s = this.scene; if (!s || !this.preview) return;
    const label = this.preview.kind === 'combine' ? this.preview.op : this.preview.kind === 'thicken' ? (this.preview.value >= 0 ? 'thicken' : 'thin')
      : this.preview.kind === 'merge' ? 'merge points' : 'simplify';
    const keep = this.previewWasSelection ? s.paths.filter((p) => p.selected).map((p) => p.index) : [];
    this.previewSnap = null; this.previewIdx = null; this.preview = null; this.mergePts = null;
    s.commit(label);
    for (const i of keep) if (s.paths[i]) s.paths[i].selected = true;
    this.sync();
  }
  cancelPreview() {
    const s = this.scene; if (!s) return;
    if (this.previewSnap != null) {
      const idx = this.previewWasSelection ? this.previewIdx ?? [] : [];
      s.restoreSnapshot(this.previewSnap);
      for (const i of idx) if (s.paths[i]) s.paths[i].selected = true;
    }
    this.previewSnap = null; this.previewIdx = null; this.preview = null; this.mergePts = null;
    this.sync();
  }

  inspectSvg(text: string) { return ops.inspectSvg(text); }
  importSvg(text: string, o: { fit: boolean; replace: boolean }) {
    if (!this.scene || !this.tools) return;
    const ps = ops.importSvgPaths(this.scene, text, o);
    this.tools.selectPaths(ps);
  }

  // ---- trace mode
  /** Open an image to trace; false (with `error` set) when the browser can't read it. */
  async startTrace(file: File): Promise<boolean> {
    if (!this.scene) return false;
    let img: HTMLImageElement;
    try { img = await loadImage(file); } catch {
      this.error = `Can't trace ${file.name}: it isn't an image this browser can read. Try a PNG or JPEG.`;
      return false;
    }
    this.error = null;
    const [w, h] = this.box;
    const scale = Math.min((w - 40) / img.width, (h - 40) / img.height);
    this.trace = { file, img, opts: { ...TRACE_DEFAULTS }, svg: null, busy: false, showImage: true, scale, dx: (w - img.width * scale) / 2, dy: (h - img.height * scale) / 2, edited: false };
    this.tools?.setMode('hand');
    this.tools?.clearSelection();
    this.placeRaster();
    this.retrace();
    return true;
  }
  private placeRaster() {
    const t = this.trace, s = this.scene; if (!t || !s) return;
    this.traceRaster?.remove();
    const r = new paper.Raster({ image: t.img, parent: s.ghost, insert: true });
    r.opacity = t.showImage ? 0.35 : 0;
    r.locked = true;
    this.fitTraceItem(r, t);
    this.traceRaster = r;
    s.glyph.activate();
  }
  private fitTraceItem(item: paper.Item, t: NonNullable<typeof this.trace>) {
    const b = item.bounds;
    const sx = (t.img.width * t.scale) / b.width, sy = (t.img.height * t.scale) / b.height;
    item.scale(sx, sy, b.topLeft);
    item.position = new paper.Point(t.dx + (t.img.width * t.scale) / 2, t.dy + (t.img.height * t.scale) / 2);
  }
  updateTrace(patch: Partial<NonNullable<typeof this.trace>['opts']> & { showImage?: boolean; scale?: number; dx?: number; dy?: number }) {
    const t = this.trace; if (!t) return;
    const { showImage, scale, dx, dy, ...opts } = patch;
    const reOpts = Object.keys(opts).length > 0;
    this.trace = { ...t, opts: { ...t.opts, ...opts }, showImage: showImage ?? t.showImage, scale: scale ?? t.scale, dx: dx ?? t.dx, dy: dy ?? t.dy };
    if (this.traceRaster) { this.traceRaster.opacity = this.trace.showImage ? 0.35 : 0; }
    if (scale != null || dx != null || dy != null) { this.placeRaster(); this.showTracePreview(); }
    if (reOpts) this.retrace();
  }
  private retrace() {
    if (this.traceTimer) clearTimeout(this.traceTimer);
    this.traceTimer = setTimeout(async () => {
      const t = this.trace; if (!t) return;
      this.trace = { ...t, busy: true };
      try {
        const c = thresholdImage(t.img, t.opts);
        const svg = await traceCanvas(c, t.opts);
        // potrace works at the thresholded canvas size: scale its viewBox back to image pixels
        const sx = t.img.width / c.width;
        const fixed = svg.replace(/<svg[^>]*>/, `<svg viewBox="0 0 ${t.img.width} ${t.img.height}" xmlns="http://www.w3.org/2000/svg"><g transform="scale(${sx})">`).replace(/<\/svg>\s*$/, '</g></svg>');
        if (this.trace) { this.trace = { ...this.trace, svg: fixed, busy: false }; this.showTracePreview(); }
      } catch (e) { this.error = `trace failed: ${(e as Error).message}`; if (this.trace) this.trace = { ...this.trace, busy: false }; }
    }, 150);
  }
  private showTracePreview() {
    const t = this.trace, s = this.scene; if (!t || !s) return;
    this.tracePreview?.remove(); this.tracePreview = null;
    if (!t.svg) return;
    const item = paper.project.importSVG(t.svg, { insert: false, expandShapes: true, applyMatrix: true });
    const g = new paper.Group({ parent: s.ui });
    for (const p of (await_collect(item))) { p.fillColor = new paper.Color(31 / 255, 111 / 255, 229 / 255, 0.5); p.strokeColor = null; g.addChild(p); }
    item.remove();
    // the traced paths are in image pixels: place like the raster
    g.scale(t.scale, new paper.Point(0, 0));
    g.translate(new paper.Point(t.dx, t.dy));
    g.locked = true;
    this.tracePreview = g;
    s.glyph.activate();
  }
  /** Keep the traced outline as the glyph (replace) or next to it (add). One undo step. */
  useTrace(replace: boolean) {
    const t = this.trace, s = this.scene; if (!t || !s || !t.svg) return;
    if (replace) s.glyph.removeChildren();
    const item = paper.project.importSVG(t.svg, { insert: false, expandShapes: true, applyMatrix: true });
    const paths = await_collect(item);
    for (const p of paths) { p.scale(t.scale, new paper.Point(0, 0)); p.translate(new paper.Point(t.dx, t.dy)); s.adopt(p); }
    item.remove();
    this.endTrace(false);
    s.commit('trace image');
    this.tools?.selectPaths(paths);
    this.tools?.setMode('select');
  }
  endTrace(cancel = true) {
    this.traceRaster?.remove(); this.traceRaster = null;
    this.tracePreview?.remove(); this.tracePreview = null;
    this.trace = null;
    if (cancel) { this.tools?.setMode('select'); this.sync(); }
  }

  // ---- the Text tool
  /** A click with the Text tool: the text goes there (centred on the point); a second click moves it. */
  placeText(at: [number, number]) {
    if (this.text) { this.text = { ...this.text, at }; this.showTextPreview(); return; }
    this.tools?.clearSelection();
    this.text = { at, value: '', size: this.textSize ?? defaultTextSize(this.box), busy: false, note: null, error: null, ready: false, ref: this.textRef, jzp: this.textJzp };
  }
  /** Typed characters (fetched from the server, a moment after the last key) or a new size (redrawn at once). */
  updateText(patch: { value?: string; size?: number; ref?: boolean; jzp?: boolean }) {
    const t = this.text; if (!t) return;
    const size = patch.size != null && patch.size > 0 ? patch.size : t.size;
    if (patch.size != null && patch.size > 0) this.textSize = size;
    if (patch.ref != null) this.textRef = patch.ref;
    if (patch.jzp != null) this.textJzp = patch.jzp;
    this.text = { ...t, value: patch.value ?? t.value, size, ref: patch.ref ?? t.ref, jzp: patch.jzp ?? t.jzp };
    if ((patch.value != null && patch.value !== t.value) || (patch.jzp != null && patch.jzp !== t.jzp)) this.fetchText();
    else this.showTextPreview();
  }
  private fetchText() {
    if (this.textTimer) clearTimeout(this.textTimer);
    this.textTimer = setTimeout(async () => {
      const t = this.text; if (!t) return;
      const asked = ++this.textAsked;
      if (!t.value.trim()) { this.textOutline = null; this.textJzpSvg = null; this.text = { ...t, busy: false, note: null, error: null, ready: false }; this.showTextPreview(); return; }
      this.text = { ...t, busy: true };
      if (t.jzp) {
        // the JianZiPu font, as the Tester types it: the unsaved spellings and drawings (unreleased glyphs too),
        // and this glyph's own unsaved outline
        let words: import('$lib/api').WordPayload['words'] = [], error: string | null = null;
        try {
          if (!app.design) throw new Error('the design is still loading');
          const r = await api.words(app.design, t.value.split(/\s+/).filter(Boolean), app.typedWith);
          if (r.ok) words = r.words; else error = (r as { error?: string }).error ?? "The words couldn't be laid out.";
        } catch (e) { error = `Could not reach the Builder: ${(e as Error).message}`; }
        if (asked !== this.textAsked || !this.text) return;
        const out = jzpSvg(words, (g) => drawingOf(g, app.preview, app.svgs), app.control);
        this.textOutline = null; this.textJzpSvg = out.svg;
        this.text = { ...this.text, busy: false, error, note: jzpMissingNote(out.missing), ready: !!out.svg };
        this.showTextPreview();
        return;
      }
      this.textJzpSvg = null;
      let r: BaseOutline | null = null, error: string | null = null;
      try { r = await api.baseOutline(t.value); if (!r.ok) { error = r.error ?? 'The base font could not be read.'; r = null; } }
      catch (e) { error = `Could not reach the Builder: ${(e as Error).message}`; }
      if (asked !== this.textAsked || !this.text) return;       // a newer request, or the text was closed
      this.textOutline = r;
      this.text = { ...this.text, busy: false, error, note: r ? missingNote(r.missing, r.font?.startsWith('TW-Kai') || !r.font ? 'TW-Kai' : r.font) : null, ready: !!r?.chars.length };
      this.showTextPreview();
    }, 150);
  }
  /** The typed characters, centred on the click (Paper's position is the middle of their bounds). */
  private textItems(): paper.Item | null {
    const t = this.text, o = this.textOutline;
    if (!t) return null;
    const svg = t.jzp ? (this.textJzpSvg ? scaledSvg(this.textJzpSvg, t.size) : null) : o ? textSvg(o, t.size) : null;
    if (!svg) return null;
    const item = paper.project.importSVG(svg, { insert: false, expandShapes: true, applyMatrix: true });
    item.position = new paper.Point(t.at[0], t.at[1]);
    return item;
  }
  private showTextPreview() {
    const s = this.scene; if (!s) return;
    this.textPreview?.remove(); this.textPreview = null;
    const item = this.textItems(); if (!item) return;
    const g = new paper.Group({ parent: s.ui });
    // in ink, faded as one: what the shapes will be; as a reference, blue like the other overlays
    const ref = !!this.text?.ref;
    for (const p of await_collect(item)) { p.fillColor = ref ? ghostColor(0.35) : s.ink.clone(); p.strokeColor = null; g.addChild(p); }
    item.remove();
    g.opacity = ref ? 1 : 0.4;
    g.locked = true;
    this.textPreview = g;
    s.glyph.activate();
  }
  /** Enter: the typed characters become shapes of the glyph, selected (one undo step); or, As reference, a
   *  reference: translucent blue, picked, never saved and outside undo. */
  useText() {
    const s = this.scene, t = this.text; if (!s || !t || !t.ready) return;
    const item = this.textItems(); if (!item) return;
    const paths = await_collect(item);
    const chars = t.jzp ? t.value.trim() : (this.textOutline?.chars ?? []).map((c) => c.char).join('');
    if (t.ref) {
      const o = s.addReference(paths, chars);
      item.remove();
      this.endText();
      this.tools?.setMode('select');
      this.tools?.clearSelection();
      s.selectOverlay(o);
      this.tools?.changed();
      return;
    }
    for (const p of paths) s.adopt(p);
    item.remove();
    this.endText();
    s.commit(`type ${chars}`);
    this.tools?.setMode('select');
    this.tools?.selectPaths(paths);
  }
  /** Close the text without making shapes (Esc, another tool). */
  endText() {
    if (this.textTimer) clearTimeout(this.textTimer);
    this.textTimer = null; this.textAsked++;
    this.textPreview?.remove(); this.textPreview = null;
    this.textOutline = null;
    this.textJzpSvg = null;
    if (this.text) { this.text = null; this.sync(); }
  }

  // ---- compare overlays
  applyOverlays() {
    const s = this.scene; if (!s) return;
    s.setWeight(this.referenceWeight);
    s.setDot(this.dot);
    s.setGhostGlyph(this.ghostName ? app.svgs[this.ghostName] ?? null : null, this.ghostAlign);
    s.setGhostSaved(this.ghostSaved ? this.savedText : null);
    this.tools?.drawBox();
  }
  setDot(on: boolean) { this.dot = on; this.applyOverlays(); }
  /** Choose the compare glyph; passing `align` (the Line up buttons) also puts it back where that lines it up. */
  setGhost(name: string | null, align?: 'origin' | 'center') {
    this.ghostName = name;
    if (align) { this.ghostAlign = align; if (this.scene) this.scene.ghostOffset = [0, 0]; }
    this.applyOverlays(); this.sync();
  }
  setGhostSaved(on: boolean) { this.ghostSaved = on; this.applyOverlays(); }
  /** Session-only reference weight (null = back to the design's). */
  setSessionWeight(w: number | null) { this.sessionWeight = w && w > 0 ? Math.round(w) : null; this.applyOverlays(); this.scene?.commit('line weight'); }

  // ---- draft (per glyph, in this browser) and live preview for the rest of the app
  private get draftKey() { return DRAFT_PREFIX + this.name; }
  private persistDraft() {
    const s = this.scene; if (!s) return;
    try {
      if (s.dirty) localStorage.setItem(this.draftKey, JSON.stringify({ hash: this.loadedHash, snap: s.current, box: s.box }));
      else localStorage.removeItem(this.draftKey);
    } catch { /* storage unavailable */ }
  }
  private restoreDraft() {
    const s = this.scene; if (!s) return;
    try {
      const raw = localStorage.getItem(this.draftKey);
      if (!raw) return;
      const d = JSON.parse(raw) as { hash: string | null; snap: string; box: Box };
      if (d.hash !== this.loadedHash) { localStorage.removeItem(this.draftKey); return; }
      if (d.box) s.setBox(d.box);
      s.loadDraft(d.snap);
      this.draftRestored = true;
    } catch { /* ignore a bad draft */ }
  }
  dropDraft() { try { localStorage.removeItem(this.draftKey); } catch {} }
  private publishPreview() {
    if (this.previewTimer) clearTimeout(this.previewTimer);
    this.previewTimer = setTimeout(() => {
      const s = this.scene; if (!s) return;
      // unsaved edits, a new glyph, or a Simplify / Thicken / combine preview on the canvas (not an edit until Apply)
      if (s.dirty || this.isNew || this.preview) app.preview = { ...app.preview, [this.name]: s.exportSvg() };
      else if (app.preview[this.name]) { const { [this.name]: _, ...rest } = app.preview; app.preview = rest; }
    }, 200);
  }

  // ---- file
  exportSvg(): string { return this.scene?.exportSvg() ?? ''; }
  async check() { const r = await api.checkSvg(this.exportSvg()); this.built = r; return r; }
  /** Write the file. Returns the server's answer; a conflict leaves `conflictDisk` set for the dialog. */
  async save(overwrite = false): Promise<{ ok: boolean; exists?: boolean; conflict?: boolean; error?: string; draft?: boolean; waiting?: string }> {
    const s = this.scene; if (!s) return { ok: false, error: 'no editor' };
    if (!s.paths.length) return { ok: false, error: 'the glyph is empty' };
    this.saving = true; this.error = null;
    try {
      const text = s.exportSvg();
      if (hosted.isHosted) return await this.saveToDraft(text);
      const r = await api.saveSvg(this.name, text, this.loadedHash, overwrite);
      if (!r.ok) {
        if (r.conflict) this.conflictDisk = r.disk ?? '';
        else if (!r.exists) this.error = r.error ?? 'save failed';
        return r;
      }
      s.markSaved();
      this.savedText = text; this.savedAt = new Date(); this.loadedHash = r.hash ?? (await sha16(text)); this.conflictDisk = null;
      app.noteSvgSaved(this.name, text);
      if (!app.glyphs.some((g) => g.glyph === this.name)) app.glyphs = [...app.glyphs, { glyph: this.name, svg: true, areas: [] }];
      else app.glyphs = app.glyphs.map((g) => (g.glyph === this.name ? { ...g, svg: true } : g));
      if (this.isNew && this.area && app.design?.areas[this.area] && !app.design.areas[this.area].glyphs.includes(this.name)) app.addToArea(this.area, [this.name]);
      this.isNew = false;
      this.dropDraft();
      this.applyOverlays();
      this.sync();
      return r;
    } catch (e) {
      this.error = (e as Error).message; return { ok: false, error: this.error };
    } finally { this.saving = false; }
  }
  /** Hosted: the outline goes into the tester's draft (one undo step, with joining its area when
   *  new), and the draft saves. Offline, it waits in the browser like any other edit: `waiting`
   *  says why the draft didn't save. */
  private async saveToDraft(text: string): Promise<{ ok: boolean; error?: string; draft?: true; waiting?: string }> {
    const s = this.scene!;
    let design = app.design;
    if (this.isNew && this.area && design?.areas[this.area] && !design.areas[this.area].glyphs.includes(this.name)) {
      design = JSON.parse(JSON.stringify(design)) as NonNullable<typeof design>;
      design.areas[this.area].glyphs.push(this.name);
    }
    app.applyChanges(`Glyph ${this.name}: ${this.isNew ? 'new' : 'new outline'}`, { design: design ?? undefined, svgWrites: { [this.name]: text } });
    s.markSaved();
    this.savedText = text; this.savedAt = new Date(); this.loadedHash = await sha16(text); this.conflictDisk = null;
    this.isNew = false;
    this.dropDraft();
    this.applyOverlays();
    this.sync();
    if (await app.save()) return { ok: true, draft: true };
    const waiting = app.paused ? 'spelling problems must be fixed first'
      : app.offline ? "we can't reach the server; it saves when you're back online"
      : app.saveRefused ? 'the server turned the draft down (see the banner above)'
      : app.savedElsewhere ? 'your draft was saved somewhere else since you opened it'
      : 'another save was running; it saves itself within half a minute';
    return { ok: true, draft: true, waiting };
  }
  /** Conflict: take the disk version (drops my edits) or keep mine and overwrite. */
  async loadDiskVersion() { if (this.conflictDisk != null) { const t = this.conflictDisk; this.conflictDisk = null; this.dropDraft(); await this.setSource(t); } }
}

const r1 = (v: number) => Math.round(v * 10) / 10;
/** The Reference panel's characters, added at the font's em: 永 has every basic stroke, 書 many level strokes
 *  close together, 鬱 a dense character's thinnest. */
export const REF_CHARS = ['永', '書', '鬱'];
export const REF_SIZE = 1000;
import { collectPaths } from './scene';
const await_collect = collectPaths;

export const glyphEditor = new GlyphEditor();
