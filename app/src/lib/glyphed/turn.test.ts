// References (typed as a guide), turning, and the box round picked points.
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('esm-potrace-wasm', () => ({ init: async () => {}, potrace: async () => '' }));
import paper from 'paper';
import { Scene, collectPaths, type PathLike } from './scene';
import { Tools } from './tools';
import { GlyphEditor, REF_CHARS, REF_SIZE } from './editor.svelte';
import { api } from '$lib/api';

const SQUARE = '<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="M10 10h100v100h-100z" fill="black"/></svg>';
const GHOST = '<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="M200 200h100v20h-100z" fill="black"/></svg>';
const r = (b: paper.Rectangle) => [b.left, b.top, b.width, b.height].map((v) => Math.round(v));

function makeScene() {
  const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 400;
  return new Scene(canvas, [350, 350], 36);
}
/** A bar 100 wide and 20 high, as a reference would be typed. */
const bar = (): PathLike[] => [new paper.Path.Rectangle({ point: [100, 100], size: [100, 20], insert: false })];

/** Drive the select tool as the pointer would (the handlers are private). */
function pointer(t: Tools, kind: 'down' | 'dragMove' | 'up', x: number, y: number, shift = false) {
  const ev = { point: new paper.Point(x, y), modifiers: { shift }, delta: new paper.Point(0, 0), event: { button: 0, shiftKey: shift } };
  (t as unknown as Record<string, (e: unknown) => void>)[kind](ev);
}

let scene: Scene;
beforeEach(() => { scene = makeScene(); paper.view.zoom = 1; });

describe('references', () => {
  it('are blue overlays: picked by their ink, never in the glyph, the file or undo', () => {
    scene.loadSvg(SQUARE);
    const o = scene.addReference(bar(), '撇');
    expect(o).toMatch(/^ref\d+$/);
    expect(scene.paths).toHaveLength(1);
    expect(scene.exportSvg().match(/<path/g)).toHaveLength(1);
    expect(scene.dirty).toBe(false);
    expect(scene.overlayAt(new paper.Point(150, 110))).toBe(o);
    expect(scene.overlayAt(new paper.Point(150, 150))).toBeNull();
  });
  it('turn and scale when picked, and come back as they were from JSON', () => {
    const o = scene.addReference(bar(), '撇');
    scene.selectOverlay(o);
    expect(scene.rotateOverlays(90)).toBe(true);
    expect(r(scene.overlayBounds!)).toEqual([140, 60, 20, 100]);      // turned about its middle (150, 110)
    scene.transformOverlays(new paper.Matrix().scale(2, 2, new paper.Point(150, 110)));
    expect(r(scene.overlayBounds!)).toEqual([130, 10, 40, 200]);
    const json = scene.refsJSON();
    scene.removeReferences();
    expect(scene.refs).toHaveLength(0);
    expect(scene.overlaySel.size).toBe(0);
    scene.loadRefs(json);
    expect(scene.refs.map((x) => x.label)).toEqual(['撇']);
    expect(r(collectPaths(scene.refs[0].item)[0].bounds)).toEqual([130, 10, 40, 200]);
  });
  it('the compare glyph stays turned when it is drawn again; Line up puts it back', () => {
    scene.setGhostGlyph(GHOST);
    scene.selectOverlay('ghost');
    scene.rotateOverlays(90);
    expect(scene.ghostMoved).toBe(true);
    scene.setGhostGlyph(GHOST);                       // rebuilt (a new weight, another glyph…)
    expect(r(scene.overlayBounds!)).toEqual([240, 160, 20, 100]);
    scene.ghostOffset = [0, 0];
    scene.setGhostGlyph(GHOST);
    expect(scene.ghostMoved).toBe(false);
    expect(r(scene.overlayBounds!)).toEqual([200, 200, 100, 20]);
  });
  it('the dot only moves when turned with others (its size is the line weight)', () => {
    scene.dotPos = [100, 100];
    scene.setDot(true);
    scene.selectOverlay('dot');
    scene.addReference(bar(), 'x');
    scene.selectOverlay('ref1', true);
    const t = new Tools(scene);
    expect(t.boxTarget()).toMatchObject({ kind: 'overlays', scale: false });
    scene.rotateOverlays(180);
    expect(scene.dotItem!.bounds.width).toBeCloseTo(36);
    t.destroy();
  });
});

describe('editor: Text tool As reference', () => {
  it('adds a picked reference instead of shapes; Delete takes it off', () => {
    const ed = new GlyphEditor();
    ed.scene = scene; ed.tools = new Tools(scene); ed.name = 'md_x';
    ed.tools.onChange = () => ed.sync(); scene.onChange = () => ed.sync();
    scene.loadSvg(SQUARE);
    ed.placeText([150, 150]);
    ed.updateText({ ref: true });
    (ed as unknown as { textOutline: unknown }).textOutline = { upm: 1000, chars: [{ char: '丿', d: 'M0 -800h500v800h-500z', advance: 1000 }], missing: [] };
    ed.text = { ...ed.text!, ready: true };
    ed.useText();
    expect(scene.paths).toHaveLength(1);
    expect(scene.refs.map((x) => x.label)).toEqual(['丿']);
    expect(scene.dirty).toBe(false);
    expect(ed.selection).toMatchObject({ kind: 'overlay', refs: ['丿'] });
    ed.placeText([10, 10]);
    expect(ed.text!.ref).toBe(true);                  // the choice stays for the next text
    ed.endText();
    ed.selectReference(scene.refs[0].id);               // picked from the Reference panel's list
    ed.deleteSelection();
    expect(scene.refs).toHaveLength(0);
    expect(scene.paths).toHaveLength(1);
  });
});

describe('editor: the Reference panel\'s characters', () => {
  it('adds 永 書 鬱 from the base font at size 1000, centred on the box; a second click takes it off', async () => {
    expect(REF_CHARS).toEqual(['永', '書', '鬱']);
    expect(REF_SIZE).toBe(1000);
    const ed = new GlyphEditor();
    ed.scene = scene; ed.tools = new Tools(scene); ed.name = 'md_x';
    ed.tools.onChange = () => ed.sync(); scene.onChange = () => ed.sync();
    scene.loadSvg(SQUARE);
    // a character whose ink is 800 × 900 font units (upm 1000)
    const asked: string[] = [];
    const spy = vi.spyOn(api, 'baseOutline').mockImplementation(async (t: string) => { asked.push(t); return { ok: true, upm: 1000, chars: [{ char: t, d: 'M100 -850h800v900h-800z', advance: 1000 }], missing: [] }; });
    await ed.addCharRef('書');
    expect(asked).toEqual(['書']);
    expect(scene.refs.map((x) => x.label)).toEqual(['書']);
    expect(r(scene.refs[0].item.bounds)).toEqual([-225, -275, 800, 900]);   // full size, its middle on the box's (175, 175)
    expect(ed.selection).toMatchObject({ kind: 'overlay', refs: ['書'] });
    expect(scene.dirty).toBe(false);
    expect(scene.exportSvg().match(/<path/g)).toHaveLength(1);
    ed.toggleCharRef('書');
    expect(scene.refs).toHaveLength(0);
    ed.toggleCharRef('鬱');
    await vi.waitFor(() => expect(scene.refs.map((x) => x.label)).toEqual(['鬱']));
    spy.mockResolvedValue({ ok: true, upm: 1000, chars: [], missing: ['永'], font: 'TW-Kai-98' });
    await ed.addCharRef('永');
    expect(ed.refCharError).toMatch(/TW-Kai has no 永/);
    spy.mockRestore();
  });
});

describe('editor: the grid or the calligraphy guide', () => {
  it('starts with the guide; one at a time, or neither', () => {
    const ed = new GlyphEditor();
    expect(ed.guide).toBe('cross');
    ed.scene = scene;
    const shown = () => [scene.bg.children.some((c) => c.name === 'grid'), scene.bg.children.some((c) => c.name === 'cross')];
    ed.setGuide('grid');
    expect([ed.grid, ed.cross]).toEqual([true, false]);
    expect(shown()).toEqual([true, false]);
    ed.setCross(true);                                  // ⇧M: the guide, the grid goes
    expect(ed.guide).toBe('cross');
    expect(shown()).toEqual([false, true]);
    ed.setCross(false);
    expect(ed.guide).toBe('none');
    expect(shown()).toEqual([false, false]);
    ed.setGrid(true);
    expect(ed.guide).toBe('grid');
  });
});

describe('turning shapes and points', () => {
  it('turns picked points about their middle, handles too, as one undo step', () => {
    scene.loadSvg(SQUARE);
    const t = new Tools(scene);
    const p = scene.paths[0] as paper.Path;
    t.setEditing(p);
    const [a, b] = p.segments.filter((s) => s.point.y === 10);   // the top edge
    a.selected = true; b.selected = true;
    t.rotateSelection(90);                                          // about (60, 10)
    expect(p.segments.filter((s) => Math.round(s.point.x) === 60).map((s) => Math.round(s.point.y)).sort((x, y) => x - y)).toEqual([-40, 60]);
    expect(scene.undoLabel).toBe('rotate points');
    t.destroy();
  });
  it('two picked points get a box: inside drags them, just outside a corner turns them (⇧ in 15° steps)', () => {
    scene.loadSvg(SQUARE);
    const t = new Tools(scene);
    const p = scene.paths[0] as paper.Path;
    t.setEditing(p);
    const top = p.segments.filter((s) => s.point.y === 10);
    for (const s of top) s.selected = true;
    const box = t.boxTarget()!;
    expect(box.kind).toBe('points');
    // drag from inside the box (not on a point): the two points move, the rest stay
    pointer(t, 'down', 60, 12); pointer(t, 'dragMove', 60, 2); pointer(t, 'up', 60, 2);
    expect(top.map((s) => s.point.y)).toEqual([0, 0]);
    expect(p.segments.filter((s) => s.point.y === 110)).toHaveLength(2);
    expect(scene.undoLabel).toBe('move point');
    // just outside the top-right corner: a quarter turn about the box's middle, snapped
    const b = t.boxTarget()!.b, c = b.center;
    const from = b.topRight.add(new paper.Point(6, -6));
    const to = c.add(from.subtract(c).rotate(88, new paper.Point(0, 0)));
    pointer(t, 'down', from.x, from.y); pointer(t, 'dragMove', to.x, to.y, true); pointer(t, 'up', to.x, to.y, true);
    expect(top.map((s) => Math.round(s.point.x))).toEqual([60, 60]);
    expect(scene.undoLabel).toBe('rotate points');
    t.destroy();
  });
  it('a picked shape turns from just outside a corner of its box', () => {
    scene.loadSvg('<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="M100 100h100v20h-100z" fill="black"/></svg>');
    const t = new Tools(scene);
    t.selectPaths([scene.paths[0]]);
    pointer(t, 'down', 206, 94); pointer(t, 'dragMove', 166, 166, true); pointer(t, 'up', 166, 166, true);
    expect(r(scene.paths[0].bounds)).toEqual([140, 60, 20, 100]);
    expect(scene.undoLabel).toBe('rotate');
    t.destroy();
  });
});

describe('a double-click on a point', () => {
  it('cycles corner → smooth → free (handles bent, not in one line) → corner, each one undo step', async () => {
    const { pointKind } = await import('./tools');
    scene.loadSvg('<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="M100 100L200 100L200 200L100 200Z" fill="black"/></svg>');
    const t = new Tools(scene);
    const p = scene.paths[0] as paper.Path;
    t.setEditing(p);
    const s = p.segments[1];                                   // (200, 100)
    s.selected = true;
    const at = s.point.clone();
    const kinds = [pointKind(s)];
    for (let i = 0; i < 3; i++) { t.doubleClick(at); kinds.push(pointKind(s)); }
    expect(kinds).toEqual(['corner', 'smooth', 'free', 'corner']);
    t.doubleClick(at); t.doubleClick(at);
    expect(pointKind(s)).toBe('free');
    const turn = Math.abs(s.handleIn.getDirectedAngle(s.handleOut));
    expect(turn).toBeGreaterThan(100); expect(turn).toBeLessThan(170);
    expect(scene.undoLabel).toBe('free point');
    scene.undo();
    expect(pointKind((scene.paths[0] as paper.Path).segments[1])).toBe('smooth');
    t.destroy();
  });
});

describe("a drawing whose box isn't its area's", () => {
  it('scales into the area box, centred, as one undo step that takes the box back too', () => {
    scene.loadSvg('<svg viewBox="0 0 660 660" xmlns="http://www.w3.org/2000/svg"><path d="M66 66h528v528H66z" fill="black"/></svg>');
    expect(scene.box).toEqual([660, 660]);
    expect(scene.rescaleBox([350, 350])).toBe(true);
    expect(scene.box).toEqual([350, 350]);
    expect(r(scene.paths[0].bounds)).toEqual([35, 35, 280, 280]);
    expect(scene.exportSvg()).toContain('viewBox="0 0 350 350"');
    expect(scene.dirty).toBe(true);
    scene.undo();
    expect(scene.box).toEqual([660, 660]);
    expect(r(scene.paths[0].bounds)).toEqual([66, 66, 528, 528]);
    expect(scene.dirty).toBe(false);
    expect(scene.rescaleBox([660, 660])).toBe(false);        // already that size: nothing to do
  });
});
