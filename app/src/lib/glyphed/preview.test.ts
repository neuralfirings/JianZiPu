// The live previews (Simplify, Thicken, combine): what the Tester sees, and leaving a glyph with one open.
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('esm-potrace-wasm', () => ({ init: async () => {}, potrace: async () => '' }));
import paper from 'paper';
import { Scene } from './scene';
import { Tools } from './tools';
import { GlyphEditor } from './editor.svelte';
import { app } from '$lib/state.svelte';

const A = '<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="M50 50h100v100h-100z" fill="black"/></svg>';
const B = '<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="M200 200h60v60h-60z" fill="black"/></svg>';

function open(ed: GlyphEditor, name: string, svg: string) {
  const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 400;
  ed.scene = new Scene(canvas, [350, 350], 36);
  ed.tools = new Tools(ed.scene);
  ed.name = name;
  ed.scene.loadSvg(svg);          // as loaded from its file: saved, not dirty
}
const box = (p: paper.Item) => [p.bounds.left, p.bounds.top, p.bounds.width, p.bounds.height].map(Math.round);
afterEach(() => vi.useRealTimers());

describe('live previews', () => {
  it('a Thicken preview on a saved glyph reaches the Tester (app.preview), and Cancel takes it back', () => {
    vi.useFakeTimers();
    const ed = new GlyphEditor(); open(ed, 'md_a', A);
    ed.previewThicken(20, false);
    vi.advanceTimersByTime(300);
    expect(app.preview.md_a).toBeTruthy();
    ed.cancelPreview();
    vi.advanceTimersByTime(300);
    expect(app.preview.md_a).toBeUndefined();
  });
  it("leaving a glyph with a preview open doesn't bring that glyph back into the next one's preview", () => {
    const ed = new GlyphEditor(); open(ed, 'md_a', A);
    ed.previewThicken(20, false);          // left open
    ed.unmount();
    open(ed, 'md_b', B);
    ed.previewThicken(10, false);
    expect(ed.scene!.paths).toHaveLength(1);
    expect(box(ed.scene!.paths[0])).toEqual([195, 195, 70, 70]);   // md_b's square, 5 units fatter each side
  });
});
