// A glyph changed in steps (a Change Request, then another on top of it) shows each step as an overlay on the one before.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import ReviewView from './ReviewView.svelte';
import { makeBundle } from '$lib/bundle';
import { app } from '$lib/state.svelte';
import type { Design } from '$lib/api';

afterEach(() => { document.body.innerHTML = ''; });

const SVG = (d: string) => `<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`;
const design = { version: 2, center: { x: 500, y: 300 }, areas: {}, layouts: [] } as unknown as Design;
const request = (onTop: boolean) => {
  const b = makeBundle({ design, typing: {}, svgs: { cong2_md: SVG('M2 2h20v20z') }, baseDesign: design, baseTyping: {},
    baseSvgs: { cong2_md: SVG('M1 1h10v10z') }, base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
  if (onTop) b.manifest.onTop = { 'glyph:cong2_md': { id: 'r1', title: 'Cong char change' } };
  return b;
};
const captions = () => [...document.querySelectorAll('figcaption')].map((f) => f.textContent);

describe('ReviewView', () => {
  it('a change on top of an earlier request: the font, that request (diff), this one (diff)', () => {
    app.mainSvgs = { cong2_md: SVG('M0 0h5v5z') };
    const c = mount(ReviewView, { target: document.body, props: { bundle: request(true), mode: 'sent', name: 'Cong again' } });
    flushSync();
    expect(captions()).toEqual(['Before', 'Cong char change (diff)', 'Cong again (diff)']);
    unmount(c);
  });
  it('a change made in one step: Before, After and their overlay', () => {
    app.mainSvgs = { cong2_md: SVG('M1 1h10v10z') };
    const c = mount(ReviewView, { target: document.body, props: { bundle: request(false), mode: 'sent', name: 'Cong' } });
    flushSync();
    expect(captions()).toEqual(['Before', 'After', 'Before / After']);
    unmount(c);
  });
});
