// App state with glyph files in the undo history (Review → Apply), local Save of merged glyph
// files, and the hosted draft: load on top of the font, save, "saved elsewhere", builds, update.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Design } from './api';
import * as T from './typing';

const SVG = (d: string) => `<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`;
const design = (): Design => ({
  version: 2, center: { x: 500, y: 300 },
  areas: { left: { label: 'Left hand', size: [350, 350], glyphs: ['md_ming'] } },
  layouts: [{ name: 'standard', slots: [{ name: 'left', alternatives: [['left']] }], relationships: [], center: {} }]
} as unknown as Design);

const disk = { md_ming: SVG('M0 0h10v10z'), md_7: SVG('M1 1h10v10z') };
const api = vi.hoisted(() => ({
  design: vi.fn(), glyphs: vi.fn(), svgs: vi.fn(), base: vi.fn(), check: vi.fn(async () => ({ ok: true, warnings: [] })),
  saveSvg: vi.fn(async () => ({ ok: true })), deleteSvg: vi.fn(async () => ({ ok: true })),
  saveDesign: vi.fn(async () => ({ ok: true, hash: 'd1' })), saveGlyphs: vi.fn(async () => ({ ok: true, hash: 'c1' })),
  words: vi.fn(), released: vi.fn(async () => ({ ok: true, release: false }))
}));
vi.mock('./api', () => ({ api }));
const store = vi.hoisted(() => ({ draft: null as null | { text: string; stamp: string }, n: 0 }));
vi.mock('./drafts', async () => {
  const { fromJson, toJson } = await import('./bundle');
  class DraftConflict extends Error {}
  return {
    DraftConflict,
    draftStamp: vi.fn(async () => store.draft?.stamp ?? null),
    loadDraft: vi.fn(async () => (store.draft ? { bundle: fromJson(store.draft.text), stamp: store.draft.stamp } : null)),
    // like save_draft(): only over the stamp the caller loaded
    saveDraft: vi.fn(async (_c: unknown, _u: string, b: Parameters<typeof toJson>[0], expected: string | null) => {
      if (expected !== (store.draft?.stamp ?? null)) throw new DraftConflict();
      store.draft = { text: toJson(b), stamp: `t${++store.n}` };
      return store.draft.stamp;
    }),
    deleteDraft: vi.fn(async () => { store.draft = null; }),
    loadRequestDraft: vi.fn(async () => null),
    saveRequestDraft: vi.fn(async () => {})
  };
});
const hosted = vi.hoisted(() => ({ isHosted: false, isAdmin: false, client: {}, config: null as null | { supabase_url: string }, user: { id: 'u1', name: 'Mei', email: 'mei@example.com' } as { id: string; name: string; email: string } | null, signedOut: false, firstName: 'Mei' }));
vi.mock('./hosted.svelte', () => ({ hosted }));
// the glossary kept online (supabase/010_glossary.sql): versions, newest last; a save only on top of the newest
const online = vi.hoisted(() => ({ versions: [] as { id: number; created_at: string; author: string; note: string; published_at: string | null; rows: unknown; layout: unknown }[], published: [] as unknown[] }));
vi.mock('./glossaryStore', async (orig) => {
  const real = await orig<typeof import('./glossaryStore')>();
  const meta = (v: (typeof online.versions)[number]) => ({ id: v.id, created_at: v.created_at, author: v.author, note: v.note, published_at: v.published_at });
  return {
    ...real,
    loadGlossary: vi.fn(async () => online.versions.at(-1) ?? null),
    saveGlossary: vi.fn(async (_c: unknown, doc: { rows: unknown; layout: unknown }, expected: number | null, note: string, author: string) => {
      if ((online.versions.at(-1)?.id ?? null) !== expected) throw new real.GlossaryConflict();
      const v = { id: (expected ?? 0) + 1, created_at: '2026-12-01T10:00:00Z', author, note, published_at: null, rows: JSON.parse(JSON.stringify(doc.rows)), layout: JSON.parse(JSON.stringify(doc.layout)) };
      online.versions.push(v);
      return meta(v);
    }),
    loadVersion: vi.fn(async (_c: unknown, id: number) => { const v = online.versions.find((x) => x.id === id)!; return { rows: v.rows, layout: v.layout }; }),
    publishedVersion: vi.fn(async () => { const v = online.versions.filter((x) => x.published_at).sort((a, b) => (a.published_at! < b.published_at! ? 1 : -1))[0]; return v ? meta(v) : null; }),
    publish: vi.fn(async (_c: unknown, _u: unknown, doc: unknown, r: unknown, id: number) => { online.published.push({ doc, r, id }); online.versions.find((x) => x.id === id)!.published_at = '2026-12-01T11:00:00Z'; return '2026-12-01T11:00:00Z'; })
  };
});

const { app, withPending } = await import('./state.svelte');

function serve(d = design(), svgs: Record<string, string> = disk) {
  api.design.mockResolvedValue({ design: d, hash: 'd0', warnings: [], stats: null });
  api.glyphs.mockResolvedValue({ fields: [], glyphs: [{ glyph: 'md_ming', svg: true, areas: ['left'], latin: 'ming' }, { glyph: 'md_7', svg: true, areas: [] }], control: [], order: ['md_ming'], hash: 'c0' });
  api.svgs.mockResolvedValue({ ...svgs });
  api.base.mockResolvedValue({ commit: 'abc', date: '2026-10-15T10:00:00Z', design_hash: 'd0', csv_hash: 'c0', svg_hashes: {} });
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  store.draft = null;
  hosted.isHosted = false;
  hosted.isAdmin = false;
  hosted.config = null;
  online.versions = [];
  online.published = [];
  serve();
});

describe('the error banner offers the right next step', () => {
  it('a failed Save offers Try again, and a good save clears it', async () => {
    await app.load();
    app.edit('x', (d) => { d.center.x = 510; });
    api.saveDesign.mockResolvedValueOnce({ ok: false, error: 'disk full' } as never);
    expect(await app.save()).toBe(false);
    expect(app.error).toBe('Not saved: disk full');
    expect(app.errorFix).toBe('save');
    app.recheck();
    await new Promise((r) => setTimeout(r, 350));          // the check after an edit passes…
    expect(app.error).toBe('Not saved: disk full');        // …and leaves the save's error alone
    api.saveDesign.mockRejectedValueOnce(new Error('Failed to fetch'));
    expect(await app.save()).toBe(false);
    expect(app.error).toMatch(/^Not saved: can't reach the web server/);
    expect(await app.save()).toBe(true);
    expect(app.error).toBeNull();
  });
});

describe('glyph files wait for Save', () => {
  it('overlays pending writes and deletes', () => {
    expect(withPending({ a: '1', b: '2' }, { b: null, c: '3' })).toEqual({ a: '1', c: '3' });
  });

  it('Apply is one undo step with glyph files, and Save writes them first', async () => {
    await app.load();
    expect(app.dirty).toBe(false);
    const d = design();
    d.areas.left.glyphs.push('md_new');
    app.applyChanges('From Mei: 3 changes', { design: d, svgWrites: { md_new: SVG('M3 3h9v9z') }, svgDeletes: ['md_7'] });
    expect(app.pendingSvgs).toEqual({ md_new: SVG('M3 3h9v9z'), md_7: null });
    expect(Object.keys(app.svgs).sort()).toEqual(['md_ming', 'md_new']);
    expect(app.glyphs.find((g) => g.glyph === 'md_new')?.svg).toBe(true);
    expect(app.extraGlyphs).toEqual(['md_new']);
    expect(app.dirty).toBe(true);

    app.undo();
    expect(app.pendingSvgs).toEqual({});
    expect(app.svgs).toEqual(disk);
    expect(app.glyphs.some((g) => g.glyph === 'md_new')).toBe(false);
    expect(app.dirty).toBe(false);
    app.redo();
    expect(app.svgsDirty).toBe(true);

    expect(await app.save()).toBe(true);
    expect(api.saveSvg).toHaveBeenCalledWith('md_new', SVG('M3 3h9v9z'), null, true);
    expect(api.deleteSvg).toHaveBeenCalledWith('md_7');
    expect(api.saveSvg.mock.invocationCallOrder[0]).toBeLessThan(api.saveDesign.mock.invocationCallOrder[0]);
    expect(app.dirty).toBe(false);
    expect(app.savedSvgs.md_new).toBe(SVG('M3 3h9v9z'));
  });

  it('writing the saved outline back is not a change', async () => {
    await app.load();
    app.applyChanges('same', { svgWrites: { md_7: disk.md_7 } });
    expect(app.svgsDirty).toBe(false);
  });

  it('unsaved glyph files survive a reload of the page', async () => {
    await app.load();
    app.applyChanges('From Mei', { svgWrites: { md_new: SVG('M3 3h9v9z') } });
    await app.load();
    expect(app.draftRestored).toBe(true);
    expect(app.pendingSvgs).toEqual({ md_new: SVG('M3 3h9v9z') });
  });
});

describe('hosted draft', () => {
  beforeEach(() => { hosted.isHosted = true; });

  it('starts from the font, saves the draft, and loads it back on top of the font', async () => {
    await app.load();
    expect(app.draftStamp).toBeNull();
    expect(app.draftBase?.version.date).toBe('2026-10-15T10:00:00Z');
    app.applyChanges('Glyph md_7: new outline', { svgWrites: { md_7: SVG('M1 1h20v20z') } });
    app.edit('Area left: resize', (d) => { d.areas.left.size = [380, 350]; });
    expect(await app.save()).toBe(true);
    expect(api.saveDesign).not.toHaveBeenCalled();
    expect(api.saveSvg).not.toHaveBeenCalled();
    expect(app.draftStamp).toBe('t1');
    expect(app.dirty).toBe(false);
    expect(app.buildInputs()).toMatchObject({ svgs: { md_7: SVG('M1 1h20v20z') }, deleted: [] });

    // next visit: the font has a new outline for a glyph the draft never touched
    serve(design(), { ...disk, md_ming: SVG('M0 0h99v99z') });
    await app.load();
    expect(app.design!.areas.left.size).toEqual([380, 350]);
    expect(app.svgs.md_7).toBe(SVG('M1 1h20v20z'));
    expect(app.svgs.md_ming).toBe(SVG('M0 0h99v99z'));    // rides the font
    expect(app.dirty).toBe(false);
    expect(app.fontMoved).toBe(false);
  });

  it('counts rules and skipped shapes again for a loaded draft', async () => {
    await app.load();
    app.edit('Area left: resize', (d) => { d.areas.left.size = [380, 350]; });
    await app.save();
    api.check.mockClear();
    await app.load();
    await new Promise((ok) => setTimeout(ok, 350));
    expect(api.check).toHaveBeenCalledWith(expect.objectContaining({ areas: expect.objectContaining({ left: expect.objectContaining({ size: [380, 350] }) }) }));
  });

  it('undoes one change of the draft as one step, leaving the others', async () => {
    const { diffBundle, revertItems } = await import('./merge');
    await app.load();
    app.edit('Area left: resize', (d) => { d.areas.left.size = [380, 350]; });
    app.edit('Page center', (d) => { d.center.x = 510; });
    const b = app.bundle();
    const items = diffBundle(b, { design: b.base.design, typing: b.base.typing, svgs: app.lineSvgs });
    const area = items.filter((i) => i.id === 'design:area:left');
    app.applyChanges('Undo: Area · Left hand', revertItems(area, { design: app.design!, typing: app.typing, svgs: app.svgs }));
    expect(app.design!.areas.left.size).toEqual([350, 350]);
    expect(app.design!.center.x).toBe(510);
    app.undo();
    expect(app.design!.areas.left.size).toEqual([380, 350]);
  });

  it('a change a sent Change Request holds stays editable: an edit after it is a change on top of it', async () => {
    await app.load();
    const { diffBundle } = await import('./merge');
    const { snapshot } = await import('./requests');
    app.edit('Area left: resize', (d) => { d.areas.left.size = [380, 350]; });
    app.edit('Page center', (d) => { d.center.x = 510; });
    const { bundle, itemIds } = snapshot(app.bundle(), app.lineSvgs, ['design:area:left']);
    app.requests = [{ id: 'r1', title: 'Wider left', status: 'sent', item_ids: itemIds, decisions: {}, created_at: '2026-10-20T10:00:00Z', bundle } as never];
    let st = app.stacked();
    expect(diffBundle(st.bundle, st.base).map((i) => i.id)).toEqual(['design:center']);     // only what wasn't sent
    expect(st.held['design:area:left'].id).toBe('r1');
    app.edit('Area left: resize', (d) => { d.areas.left.size = [400, 350]; });
    expect(app.design!.areas.left.size).toEqual([400, 350]);                                // not refused
    st = app.stacked();
    const area = diffBundle(st.bundle, st.base).find((i) => i.id === 'design:area:left')!;
    expect(area.kind === 'design' && area.base).toMatchObject({ size: [380, 350] });        // before: as sent
    // withdrawn, it holds nothing: the whole change is the draft's again
    app.requests = [{ ...app.requests[0], status: 'withdrawn' }];
    st = app.stacked();
    expect(st.held).toEqual({});
    const again = diffBundle(st.bundle, st.base).find((i) => i.id === 'design:area:left')!;
    expect(again.kind === 'design' && again.base).toMatchObject({ size: [350, 350] });
    app.requests = [];
  });


  it('refuses to overwrite a draft saved elsewhere unless told to', async () => {
    await app.load();
    store.draft = { text: '', stamp: 'other' };
    app.edit('x', (d) => { d.center.x = 510; });
    expect(await app.save()).toBe(false);
    expect(app.savedElsewhere).toBe('other');
    expect(await app.save(true)).toBe(true);
    expect(app.savedElsewhere).toBeNull();
  });

  it('keeps edits in the browser when the save fails, and retries', async () => {
    await app.load();
    const drafts = await import('./drafts');
    vi.mocked(drafts.saveDraft).mockRejectedValueOnce(new Error('Failed to fetch'));
    app.edit('x', (d) => { d.center.x = 510; });
    expect(await app.save()).toBe(false);
    expect(app.offline).toBe(true);
    expect(app.saveRefused).toBeNull();
    expect(app.dirty).toBe(true);
    expect(await app.save()).toBe(true);
    expect(app.offline).toBe(false);
  });

  it("tells a refused save from being offline", async () => {
    await app.load();
    const drafts = await import('./drafts');
    vi.mocked(drafts.saveDraft).mockRejectedValueOnce(new Error('new row violates row-level security policy'));
    app.edit('x', (d) => { d.center.x = 510; });
    expect(await app.save()).toBe(false);
    expect(app.offline).toBe(false);
    expect(app.saveRefused).toBe('new row violates row-level security policy');
    expect(app.dirty).toBe(true);
    expect(await app.save()).toBe(true);
    expect(app.saveRefused).toBeNull();
  });

  it("says a stored draft can't be opened, rather than that the server is away", async () => {
    store.draft = { text: '{"manifest":', stamp: 't9' };
    await app.load();
    expect(app.error).toMatch(/^Your saved draft can't be opened: The stored draft is not valid JSON\. It is still stored/);
    expect(app.errorFix).toBe('feedback');
    store.draft = { text: JSON.stringify({ manifest: { kind: 'jzp-draft', format: 999 } }), stamp: 't9' };
    await app.load();
    expect(app.error).toMatch(/newer version of the Builder.*Reload the page/);
    expect(app.errorFix).toBe('reload');
    api.design.mockRejectedValueOnce(new Error('Failed to fetch'));
    store.draft = null;
    await app.load();
    expect(app.error).toMatch(/taking a break/);
    expect(app.errorFix).toBe('load');
  });

  it("edits closed before their first save keep what they started from: rows the glossary gained since aren't taken out", async () => {
    const layout = { groups: [{ id: 'g', title: 'G', sections: ['s'] }], sections: { s: { title: 'Notes' } } };
    const put = (id: number, rows: { glyph: string }[]) => online.versions.push({ id, created_at: '2026-12-01T10:00:00Z', author: 'Kat', note: '', published_at: null, rows: { s: rows }, layout });
    put(1, [{ glyph: 'md_ming' }]);
    await app.load();
    app.edit('Page center', (d) => { d.center.x = 510; });
    app.editGlossary('Add 7', (rows) => { rows.s.push({ glyph: 'md_7' }); return rows; });
    // the tab closes before the draft is saved; meanwhile the glossary gains a row and the font a wider box
    put(2, [{ glyph: 'md_ming' }, { glyph: 'md_wu' }]);
    const moved = design();
    moved.areas.left.size = [360, 350];
    serve(moved);
    api.base.mockResolvedValue({ commit: 'def', version: '3.200', date: '2026-10-18T10:00:00Z', design_hash: 'd2', csv_hash: 'c0', svg_hashes: {} });
    await app.load();
    expect(app.draftRestored).toBe(true);
    const { diffBundle } = await import('./merge');
    const mine = () => { const b = app.bundle(); return diffBundle(b, { design: b.base.design, typing: b.base.typing, svgs: app.lineSvgs, glossary: b.base.glossary, glossaryLayout: b.base.glossaryLayout }).map((i) => [i.id, i.status]); };
    expect(mine()).toEqual([['design:center', 'changed'], ['glossary-row:s:g:md_7', 'added']]);
    expect(app.fontMoved).toBe(true);                       // and the font's own change is offered as an update
    app.discard();
    expect(mine()).toEqual([]);
    // nothing kept: the next visit starts from the font and the glossary as they are now
    await app.load();
    expect(app.fontMoved).toBe(false);
    expect(app.glossary.s.map((r) => 'glyph' in r && r.glyph)).toEqual(['md_ming', 'md_wu']);
  });

  it("an update that couldn't be saved comes back whole, and Discard takes back what it started from too", async () => {
    await app.load();
    app.edit('Page center', (d) => { d.center.x = 510; });
    await app.save();
    const moved = design();
    moved.areas.left.size = [360, 350];
    serve(moved);
    api.base.mockResolvedValue({ commit: 'def', version: '3.200', date: '2026-10-18T10:00:00Z', design_hash: 'd2', csv_hash: 'c0', svg_hashes: {} });
    await app.load();
    const drafts = await import('./drafts');
    vi.mocked(drafts.saveDraft).mockRejectedValueOnce(new Error('Failed to fetch'));
    const items = app.fontUpdate();
    await app.updateToFont(items, { 'design:area:left': true }, 'Update to 3.200');
    expect(app.offline).toBe(true);
    const changed = async () => { const { diffBundle } = await import('./merge'); const b = app.bundle(); return diffBundle(b, { design: b.base.design, typing: b.base.typing, svgs: app.lineSvgs }).map((i) => i.id); };
    await app.load();
    expect(app.fontMoved).toBe(false);
    expect(await changed()).toEqual(['design:center']);     // not the font's own wider box
    app.discard();
    expect(app.fontMoved).toBe(true);
    expect(await changed()).toEqual(['design:center']);
  });

  it('notices the font moved and updates the draft in one undo step', async () => {
    await app.load();
    app.applyChanges('Glyph md_7', { svgWrites: { md_7: SVG('M1 1h20v20z') } });
    await app.save();
    const moved = design();
    moved.areas.left.size = [360, 350];
    serve(moved, { ...disk, md_7: SVG('M1 1h40v40z') });
    api.base.mockResolvedValue({ commit: 'def', version: '3.200', date: '2026-10-18T10:00:00Z', design_hash: 'd2', csv_hash: 'c0', svg_hashes: {} });
    await app.load();
    expect(app.fontMoved).toBe(true);
    expect(app.referenceFont).toMatch(/^the font of /);     // a draft from before versions: its date
    expect(app.latestFont).toMatch(/^the font of .+ \(3\.200\)$/);
    expect(app.bringLabel).toBe('Bring 3.200 into my draft');   // newer than a draft from before versions
    const items = app.fontUpdate();
    expect(items.map((i) => [i.id, i.conflict])).toEqual([['glyph:md_7', true], ['design:area:left', false]]);
    const r = await app.updateToFont(items, { 'glyph:md_7': false, 'design:area:left': true }, 'Update to the font of 18 Oct');
    expect(r).toEqual({ came: 1, kept: 1 });
    expect(app.design!.areas.left.size).toEqual([360, 350]);
    expect(app.svgs.md_7).toBe(SVG('M1 1h20v20z'));
    expect(app.fontMoved).toBe(false);
    expect(app.draftBase?.version.date).toBe('2026-10-18T10:00:00Z');
    expect(app.referenceFont).toMatch(/^the font of .+ \(3\.200\)$/);
    app.undo();
    expect(app.fontMoved).toBe(true);
    expect(app.referenceFont).toMatch(/^the font of /);
    expect(app.design!.areas.left.size).toEqual([350, 350]);
  });

  it('offers a new release with a banner, and a same-version file change only from the menu', async () => {
    api.base.mockResolvedValue({ commit: 'abc', version: '3.200', date: '2026-10-15T10:00:00Z', design_hash: 'd0', csv_hash: 'c0', svg_hashes: {} });
    await app.load();
    app.applyChanges('Glyph md_7', { svgWrites: { md_7: SVG('M1 1h20v20z') } });
    await app.save();
    expect(app.referenceFont).toMatch(/^the font of .+ \(3\.200\)$/);
    // main's spellings file changed (a new column), still 3.200: no "3.200 is out"
    api.base.mockResolvedValue({ commit: 'def', version: '3.200', date: '2026-10-27T10:00:00Z', design_hash: 'd0', csv_hash: 'c1', svg_hashes: {} });
    await app.load();
    expect(app.fontMoved).toBe(true);
    expect(app.newRelease).toBe(false);
    // both are 3.200: their dates tell them apart, and the button says updates, not a release
    const d = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
    expect(app.referenceFont).toBe(`the font of ${d('2026-10-15T10:00:00Z')} (3.200)`);
    expect(app.latestFont).toBe(`the font of ${d('2026-10-27T10:00:00Z')} (3.200)`);
    expect(app.bringLabel).toBe("Bring the font's updates into my draft");
    expect(app.latestRelease).toBe('3.200 · 2026-10-27T10:00:00Z');
    // 3.300 is released
    api.base.mockResolvedValue({ commit: 'fed', version: '3.300', date: '2026-11-01T10:00:00Z', design_hash: 'd0', csv_hash: 'c1', svg_hashes: {} });
    await app.load();
    expect(app.newRelease).toBe(true);
    expect(app.latestRelease).toBe('3.300 · 2026-11-01T10:00:00Z');
    expect(app.bringLabel).toBe('Bring 3.300 into my draft');
  });
});

describe('renaming a glyph', () => {
  it('renames it everywhere in one undo step; the file moves on Save', async () => {
    await app.load();
    app.setSpelling('md_7', 'latin', 'qi');
    expect(app.renameGlyph('md_7', 'md_ming')).toBe('md_ming already exists.');
    expect(app.renameGlyph('md_7', 'md_qi')).toBeNull();
    expect(app.svgs.md_qi).toBe(disk.md_7);
    expect(app.svgs.md_7).toBeUndefined();
    expect(app.typing.md_qi.latin).toBe('qi');
    expect(app.pendingSvgs).toEqual({ md_qi: disk.md_7, md_7: null });
    app.undo();
    expect(app.svgs.md_7).toBe(disk.md_7);
    expect(app.typing.md_7.latin).toBe('qi');
    expect(app.pendingSvgs).toEqual({});
  });
  it('online: only a glyph the draft added', async () => {
    hosted.isHosted = true;
    await app.load();
    expect(app.renameRefusal('md_ming')).toMatch(/only glyphs your draft added/);
    app.applyChanges('Glyph md_new', { svgWrites: { md_new: SVG('M2 2h5v5z') } });
    expect(app.renameRefusal('md_new')).toBeNull();
    expect(app.renameGlyph('md_new', 'md_newer')).toBeNull();
    expect(app.extraGlyphs).toEqual(['md_newer']);
  });
  it('online: a glyph a request still open adds keeps its name', async () => {
    hosted.isHosted = true;
    await app.load();
    app.applyChanges('Glyph md_new', { svgWrites: { md_new: SVG('M2 2h5v5z') } });
    app.requests = [{ id: 'r1', title: 'New glyph', status: 'in_review', item_ids: ['glyph:md_new'], decisions: { 'glyph:md_new': 'keep' }, created_at: '2026-10-20T10:00:00Z' } as never];
    expect(app.renameRefusal('md_new')).toMatch(/^md_new is in your Change Request "New glyph", sent .*, so its name stays/);
    app.requests = [{ ...app.requests[0], status: 'declined' }];
    expect(app.renameRefusal('md_new')).toBeNull();
    app.requests = [];
  });
  it('a drawing the editor saved itself is not overwritten by an older one waiting for Save', async () => {
    await app.load();
    app.renameGlyph('md_7', 'md_qi');
    app.noteSvgSaved('md_qi', SVG('M9 9h1v1z'));
    expect(app.pendingSvgs).toEqual({ md_7: null });
    expect(app.svgs.md_qi).toBe(SVG('M9 9h1v1z'));
  });
});

describe('adding several glyphs from files', () => {
  it('adds the files and joins the area in one undo step', async () => {
    await app.load();
    app.addGlyphs([{ name: 'md_a', svg: SVG('M0 0h5v5z') }, { name: 'md_b', svg: SVG('M1 1h5v5z') }], 'left');
    expect(app.design!.areas.left.glyphs).toEqual(['md_ming', 'md_a', 'md_b']);
    expect(Object.keys(app.pendingSvgs)).toEqual(['md_a', 'md_b']);
    expect(app.svgs.md_b).toBe(SVG('M1 1h5v5z'));
    app.undo();
    expect(app.design!.areas.left.glyphs).toEqual(['md_ming']);
    expect(app.svgs.md_a).toBeUndefined();
  });
});


describe('the glossary', () => {
  const sections = [{ id: '1a', title: '1a: Left Hand Finger', usage: ['{}9k3', '{}九勾三'] as [string, string], rows: [{ glyph: 'md_ming' }] },
    { id: '3e', title: '3e: E', rows: [{ word: '名七', glyphs: ['md_ming', 'md_7'] }] }];
  it('Give every row an id: a glossary saved before rows had ids gets them, saved, with nothing else changed', async () => {
    api.glyphs.mockResolvedValue({ fields: [], glyphs: [{ glyph: 'md_ming', svg: true, areas: ['left'], latin: 'ming' }, { glyph: 'md_7', svg: true, areas: [] }], control: [], order: ['md_ming'], hash: 'c0', glossary_sections: sections, glossary_hash: 'g0' });
    const save = vi.fn(async () => ({ ok: true, hash: 'g1' }));
    (api as unknown as { saveGlossary: unknown }).saveGlossary = save;
    await app.load();
    expect(app.rowsWithoutId).toBe(2);
    expect(await app.giveRowIds()).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
    expect(app.rowsWithoutId).toBe(0);
    expect(app.glossaryDirty).toBe(false);
    expect(await app.giveRowIds()).toBe(false);   // nothing left to give
  });
  it('edits are undo steps, Save writes site/glossary.json (local), and a rename follows into it', async () => {
    api.glyphs.mockResolvedValue({ fields: [], glyphs: [{ glyph: 'md_ming', svg: true, areas: ['left'], latin: 'ming' }, { glyph: 'md_7', svg: true, areas: [] }], control: [], order: ['md_ming'], hash: 'c0', glossary_sections: sections, glossary_hash: 'g0' });
    (api as unknown as { saveGlossary: unknown }).saveGlossary = vi.fn(async () => ({ ok: true, hash: 'g1' }));
    await app.load();
    expect(app.glossary).toEqual({ '1a': [{ glyph: 'md_ming' }], '3e': [{ word: '名七', glyphs: ['md_ming', 'md_7'] }] });
    expect(app.glossarySections.map((s) => s.usage ?? null)).toEqual([['{}9k3', '{}九勾三'], null]);
    app.editGlossary('meaning', (rows) => ({ ...rows, '3e': [{ ...rows['3e'][0], meaning: 'seven' }] }));
    expect(app.glossaryDirty).toBe(true);
    app.undo();
    expect(app.glossary['3e'][0].meaning).toBeUndefined();
    app.redo();
    expect(await app.save()).toBe(true);
    expect((api as unknown as { saveGlossary: ReturnType<typeof vi.fn> }).saveGlossary)
      .toHaveBeenCalledWith({ '1a': [{ id: expect.stringMatching(/^r[2-9a-z]{5}$/), glyph: 'md_ming' }],   // each row given its id at the save
        '3e': [{ id: expect.stringMatching(/^r[2-9a-z]{5}$/), word: '名七', glyphs: ['md_ming', 'md_7'], meaning: 'seven' }] }, 'g0',
        expect.objectContaining({ groups: [expect.objectContaining({ sections: ['1a', '3e'] })] }));
    expect(app.glossaryDirty).toBe(false);
    expect(app.glossaryHash).toBe('g1');
    expect(app.renameImpact('md_ming').glossary).toEqual(['1a', '3e']);
    // titles and descriptions: an undo step, saved with the rows
    app.editGlossaryLayout('title', (l) => { l.sections['1a'].title = '1a: Fingers'; l.groups[0].description = 'All **of** it'; return { layout: l }; });
    expect(app.glossaryDirty).toBe(true);
    expect(app.glossarySections[0].title).toBe('1a: Fingers');
    app.undo();
    expect(app.glossarySections[0].title).toBe('1a: Left Hand Finger');
    app.redo();
    expect(app.renameGlyph('md_7', 'md_qi')).toBeNull();
    expect(app.glossary['3e'][0]).toMatchObject({ glyphs: ['md_ming', 'md_qi'] });
  });
});

describe('the glossary kept online', () => {
  const sections = [{ id: '1a', title: '1a: Left Hand Finger', rows: [{ glyph: 'md_ming' }] }];
  const layout = { groups: [{ id: 'left', title: '1. Left hand', sections: ['1a'] }], sections: { '1a': { title: '1a: Left Hand Finger' } } };
  const version = (id: number, rows: unknown) => ({ id, created_at: '2026-11-30T10:00:00Z', author: 'Nancy', note: 'earlier', published_at: null, rows, layout });
  beforeEach(() => {
    api.glyphs.mockResolvedValue({ fields: [], glyphs: [{ glyph: 'md_ming', svg: true, areas: ['left'], latin: 'ming' }, { glyph: 'md_7', svg: true, areas: [] }], control: [], order: ['md_ming'], hash: 'c0', glossary_sections: sections, glossary_hash: 'g0' });
    (api as unknown as { saveGlossary: unknown }).saveGlossary = vi.fn(async () => ({ ok: true, hash: 'g1' }));
    (api as unknown as { glossaryRender: unknown }).glossaryRender = vi.fn(async () => ({ ok: true, html: '<table></table>', nav: '', rows: 2, waiting: [], problems: [], font: '3.301' }));
  });
  const fileSave = () => (api as unknown as { saveGlossary: ReturnType<typeof vi.fn> }).saveGlossary;

  it("an admin's Save makes a version online, never the file or the draft; autosave leaves the glossary alone", async () => {
    hosted.isHosted = true; hosted.isAdmin = true;
    online.versions = [version(3, { '1a': [{ glyph: 'md_ming' }, { glyph: 'md_7', meaning: 'seven' }] })];
    await app.load();
    expect(app.glossaryDirect).toBe(true);
    expect(app.glossary['1a']).toHaveLength(2);                       // the online glossary, not the font files' one
    expect(app.glossaryVersion?.id).toBe(3);
    app.editGlossary('meaning', (rows) => ({ ...rows, '1a': [{ glyph: 'md_ming', meaning: 'ring finger' }, rows['1a'][1]] }));
    expect(app.dirty).toBe(true);
    expect(app.draftDirty).toBe(false);                                // nothing for a draft save
    expect(await app.save(false, true)).toBe(true);                    // an autosave
    expect(online.versions).toHaveLength(1);
    expect(app.glossaryDirty).toBe(true);
    expect(await app.save()).toBe(true);                               // Save
    expect(online.versions.at(-1)).toMatchObject({ id: 4, author: 'Mei', note: '1 row edited in 1a' });
    expect(app.glossaryDirty).toBe(false);
    expect(app.glossaryVersion?.id).toBe(4);
    expect(fileSave()).not.toHaveBeenCalled();
    expect(store.draft).toBeNull();                                    // no draft was written for it
    expect(app.bundle().glossary).toEqual(app.bundle().base.glossary); // and a draft never carries it
    // publish: the saved version goes to the page
    await app.publishGlossary(await app.renderGlossary());
    expect(online.published).toHaveLength(1);
    expect(app.glossaryPublished?.id).toBe(4);
  });

  it('a save on top of an older version is refused until the admin chooses; History brings a version back', async () => {
    hosted.isAdmin = true;                                            // the local Builder, signed in as an admin
    online.versions = [version(1, { '1a': [{ glyph: 'md_ming' }] })];
    await app.load();
    online.versions.push(version(2, { '1a': [{ glyph: 'md_ming', meaning: 'theirs' }] }));   // another admin saved
    app.editGlossary('meaning', (rows) => ({ ...rows, '1a': [{ glyph: 'md_ming', meaning: 'mine' }] }));
    expect(await app.save()).toBe(false);
    expect(app.glossaryConflict).toBe(true);
    expect(online.versions).toHaveLength(2);
    expect(await app.keepMyGlossary()).toBe(true);
    expect(online.versions.at(-1)).toMatchObject({ id: 3, rows: { '1a': [{ glyph: 'md_ming', meaning: 'mine' }] } });
    expect(fileSave()).not.toHaveBeenCalled();
    await app.restoreGlossary(2);
    expect(app.glossary['1a'][0].meaning).toBe('theirs');
    expect(app.glossaryDirty).toBe(true);
    expect(await app.save()).toBe(true);
    expect(online.versions.at(-1)).toMatchObject({ id: 4, note: 'Version 2 brought back' });
  });

  it("a tester's draft starts from the online glossary and keeps their changes to itself", async () => {
    hosted.isHosted = true;
    online.versions = [version(3, { '1a': [{ glyph: 'md_ming' }, { glyph: 'md_7' }] })];
    await app.load();
    expect(app.glossaryDirect).toBe(false);
    expect(app.glossary['1a']).toHaveLength(2);
    app.editGlossary('meaning', (rows) => ({ ...rows, '1a': [rows['1a'][0], { glyph: 'md_7', meaning: 'seven' }] }));
    expect(await app.save()).toBe(true);
    expect(online.versions).toHaveLength(1);                           // nothing online changed
    const b = app.bundle();
    expect(b.glossary?.['1a'][1]).toEqual({ glyph: 'md_7', meaning: 'seven' });
    expect(b.base.glossary?.['1a'][1]).toEqual({ glyph: 'md_7' });
  });

  it('with nothing saved online yet, the font files\' glossary shows and the first save makes version 1', async () => {
    hosted.isAdmin = true;
    await app.load();
    expect(app.glossaryVersion).toBeNull();
    expect(app.glossary).toEqual({ '1a': [{ glyph: 'md_ming' }] });
    expect(await app.saveGlossaryNow()).toBe(true);
    expect(online.versions).toHaveLength(1);
    expect(online.versions[0].note).toBe('The glossary as the font files had it');
  });
  it("Review keeps a Change Request's glossary rows into the glossary online, on top of what it gained since", async () => {
    const { makeBundle } = await import('./bundle');
    const { snapshot } = await import('./requests');
    hosted.isAdmin = true;
    online.versions = [version(5, { '1a': [{ glyph: 'md_ming' }, { glyph: 'md_7' }] })];     // md_7 came in after the tester's draft started
    await app.load();
    const d = design();
    const draft = makeBundle({ design: d, typing: {}, svgs: {}, baseDesign: d, baseTyping: {}, baseSvgs: {}, base: { commit: null, design_hash: '', csv_hash: '' }, author: {},
      glossary: { '1a': [{ glyph: 'md_ming' }, { glyph: 'md_new', meaning: 'a new one' }] }, baseGlossary: { '1a': [{ glyph: 'md_ming' }] }, glossaryLayout: layout, baseGlossaryLayout: layout });
    const id = 'glossary-row:1a:g:md_new';
    const r = { id: 'r1', title: '新', bundle: snapshot(draft, {}, [id]).bundle } as never;
    expect(await app.keepGlossaryFrom(r, [id])).toBe(1);
    expect(online.versions.at(-1)).toMatchObject({ id: 6, note: 'Change Request: 新' });
    expect((online.versions.at(-1)!.rows as Record<string, { glyph: string }[]>)['1a'].map((x) => x.glyph).sort()).toEqual(['md_7', 'md_ming', 'md_new']);
    expect(app.glossaryDirty).toBe(false);
    expect(await app.keepGlossaryFrom(r, [id])).toBe(0);              // saving the decisions again brings nothing twice
    expect(online.versions).toHaveLength(2);
    expect(online.published).toHaveLength(0);                          // kept isn't published
  });
  it("undoing an edit from before a Change Request's rows came in keeps the rows", async () => {
    const { makeBundle } = await import('./bundle');
    const { snapshot } = await import('./requests');
    hosted.isAdmin = true;
    online.versions = [version(5, { '1a': [{ id: 'raaaaa', glyph: 'md_ming' }] })];
    await app.load();
    app.applyChanges('Copy in 1 change', { typing: { ...app.typing, md_7: { latin: '7' } } as never });
    app.editGlossary('Definition of md_ming', (g) => ({ ...g, '1a': g['1a'].map((x) => ({ ...x, meaning: 'ring finger' })) }));
    const d = design();
    const draft = makeBundle({ design: d, typing: {}, svgs: {}, baseDesign: d, baseTyping: {}, baseSvgs: {}, base: { commit: null, design_hash: '', csv_hash: '' }, author: {},
      glossary: { '1a': [{ id: 'raaaaa', glyph: 'md_ming' }, { glyph: 'md_new' }] }, baseGlossary: { '1a': [{ id: 'raaaaa', glyph: 'md_ming' }] }, glossaryLayout: layout, baseGlossaryLayout: layout });
    const id = 'glossary-row:1a:g:md_new';
    expect(await app.keepGlossaryFrom({ id: 'r1', title: '新', bundle: snapshot(draft, {}, [id]).bundle } as never, [id])).toBe(1);
    const saved = app.glossary['1a'].find((x) => 'glyph' in x && x.glyph === 'md_new');
    expect(saved?.id).toBeTruthy();
    app.undo();                                                        // the definition goes back; the row that came in stays, with its id
    expect(app.glossary['1a'][0]).toEqual({ id: 'raaaaa', glyph: 'md_ming' });
    expect(app.glossary['1a']).toContainEqual(saved);
    app.undo();
    expect(app.typing.md_7).toBeUndefined();
    expect(app.glossary['1a']).toContainEqual(saved);
  });
  it('the version on the page is the last one published, not the newest', async () => {
    hosted.isAdmin = true;
    online.versions = [{ ...version(5, { '1a': [{ glyph: 'md_ming' }] }), published_at: '2026-12-23T00:59:46Z' }, { ...version(6, { '1a': [] }), published_at: '2026-12-23T00:59:10Z' }];
    await app.load();
    expect(app.glossaryVersion?.id).toBe(6);
    expect(app.glossaryPublished?.id).toBe(5);
  });
  it("an admin's draft from before this held glossary changes: they come over as unsaved changes and stay in the draft until Save", async () => {
    const { makeBundle, toJson } = await import('./bundle');
    hosted.isHosted = true; hosted.isAdmin = true;
    const d = design();
    // the draft as the old Builder stored it: one row added to the font files' glossary
    const old = makeBundle({ design: d, typing: { md_ming: { latin: 'ming' } } as never, svgs: disk, baseDesign: d, baseTyping: { md_ming: { latin: 'ming' } } as never, baseSvgs: disk,
      base: { commit: 'abc', design_hash: 'd0', csv_hash: 'c0' }, author: {},
      glossary: { '1a': [{ glyph: 'md_ming' }, { glyph: 'md_7', meaning: 'seven' }] }, baseGlossary: { '1a': [{ glyph: 'md_ming' }] }, glossaryLayout: layout, baseGlossaryLayout: layout });
    store.draft = { text: toJson(old), stamp: 't0' };
    await app.load();                                                  // nothing online yet: the files' glossary is the base
    expect(app.carried?.n).toBe(1);
    expect(app.glossary['1a'][1]).toEqual({ glyph: 'md_7', meaning: 'seven' });
    expect(app.glossaryDirty).toBe(true);
    // an autosave of the draft keeps the changes in it
    app.edit('Area left: resize', (x) => { x.areas.left.size = [380, 350]; });
    expect(await app.save(false, true)).toBe(true);
    expect(JSON.parse(store.draft!.text).glossary['1a']).toHaveLength(2);
    expect(online.versions).toHaveLength(0);
    // Save: online as a version, and out of the draft
    expect(await app.save()).toBe(true);
    expect(online.versions.at(-1)).toMatchObject({ id: 1, note: "1 glossary change from Mei's draft" });
    expect(app.carried).toBeNull();
    const stored = JSON.parse(store.draft!.text);
    expect(stored.glossary).toEqual(stored.base.glossary);
    await app.load();                                                  // next visit: nothing to bring over
    expect(app.carried).toBeNull();
    expect(app.glossaryDirty).toBe(false);
    expect(app.glossary['1a']).toHaveLength(2);
  });
  it("a row an admin once sent in their own Change Request leaves the glossary online editable", async () => {
    hosted.isAdmin = true;
    online.versions = [version(1, { '1a': [{ glyph: 'md_ming' }, { glyph: 'md_7', meaning: 'far too long' }] })];
    await app.load();
    app.requests = [{ id: 'r1', title: 'Add 七', status: 'sent', item_ids: ['glossary-row:1a:g:md_7'], decisions: {}, created_at: '2026-11-23T10:00:00Z' } as never];
    app.editGlossary('meaning', (rows) => ({ ...rows, '1a': [rows['1a'][0], { glyph: 'md_7', meaning: 'short' }] }));
    expect(app.glossary['1a'][1].meaning).toBe('short');
    app.requests = [];
  });
});

describe('{{u}} words drawn for the glossary', () => {
  const piece = (glyph: string) => ({ glyphs: [glyph], layout: 'standard', pen: 0, elements: [{ name: 'left', area: 'left', glyph, x: 0, y: 0, size: [350, 350] as [number, number] }] });
  it('draws a word with a glyph the server hasn\'t got (a draft\'s new one), and leaves the font\'s own words to the font', async () => {
    await app.load();
    app.svgs = { ...app.svgs, md_an: SVG('M5 5h10v10z') };           // drawn here: a draft's, not the server's
    api.words.mockImplementation(async (_d: unknown, words: string[]) => ({ ok: true, words: words.map((w) => ({ word: w, glyphs: [], advance: 0, pieces: [piece(w === 'an' ? 'md_an' : 'md_ming')] })) }));
    const drawn = await app.drawnWords(['an', 'ming', 'an']);
    expect(Object.keys(drawn)).toEqual(['an']);
    expect(drawn.an).toContain('<svg');
    await app.drawnWords(['an', 'ming']);
    expect(api.words).toHaveBeenCalledTimes(2);                       // kept until the spellings or drawings change (here and as the font types)
    app.svgs = { ...app.svgs, md_an: SVG('M6 6h12v12z') };
    await app.drawnWords(['an']);
    expect(api.words).toHaveBeenCalledTimes(4);
  });
  it("draws a word whose spelling the font hasn't got (a new alternative spelling of one of its glyphs)", async () => {
    await app.load();
    api.words.mockReset();
    // the draft types 罨 as md_ming; the font's own spellings leave it as the character
    api.words.mockImplementation(async (_d: unknown, words: string[], typed: { rows: Record<string, string>[] }) => {
      const mine = typed.rows.some((r) => r.simplified?.includes('罨'));
      return { ok: true, words: words.map((w) => ({ word: w, glyphs: w === '罨' && !mine ? ['ch_yan'] : ['md_ming'], advance: 0, pieces: [piece('md_ming')] })) };
    });
    app.typing = { ...app.typing, md_ming: { ...app.typing.md_ming, simplified: [app.typing.md_ming?.simplified ?? '名', '罨'].join(' ') } };
    const drawn = await app.drawnWords(['罨', 'ming']);
    expect(Object.keys(drawn)).toEqual(['罨']);
  });
  it("on a release branch compares with the released font, not the next font's files here", async () => {
    await app.load();
    api.words.mockReset();
    // md_an is in this branch's files (a kept Change Request's new glyph), and typed by its spellings,
    // but the released font (origin/main's) has neither: the page can't write "an" yet
    app.svgs = { ...app.svgs, md_an: SVG('M5 5h10v10z') };
    app.lineSvgs = { ...app.lineSvgs, md_an: app.svgs.md_an };
    app.typing = { ...app.typing, md_an: { ...T.empty(), latin: 'an' } };
    app.lineTyping = { ...app.lineTyping, md_an: app.typing.md_an };
    api.words.mockImplementation(async (_d: unknown, words: string[], typed: { rows: Record<string, string>[] }) => {
      const knows = typed.rows.some((r) => r.glyph_name === 'md_an');
      return { ok: true, words: words.map((w) => ({ word: w, glyphs: w === 'an' && knows ? ['md_an'] : w === 'an' ? ['a', 'n'] : ['md_ming'], advance: 0, pieces: [piece(w === 'an' && knows ? 'md_an' : 'md_ming')] })) };
    });
    expect(Object.keys(await app.drawnWords(['an', 'ming']))).toEqual([]);           // main: the files here are the font's
    api.released.mockResolvedValueOnce({ ok: true, release: true, rows: [{ glyph_name: 'md_ming', latin: 's' }], glyphs: ['md_ming'] } as never);
    app.typing = { ...app.typing, md_an: { ...app.typing.md_an, simplified: '安' } };     // (new spellings: drawn afresh)
    expect(Object.keys(await app.drawnWords(['an', 'ming']))).toEqual(['an']);
  });
});

describe('the lines a draft can be on (lib/lines.ts)', () => {
  // Next online: md_7 redrawn and the left area wider than Stable (the server's files)
  const nextDesign = () => { const d = design(); d.areas.left.size = [400, 350]; return d; };
  const nextInfo = { line: 'next', commit: 'n1', version: null, date: '2026-12-10T10:00:00Z', design_hash: 'dn', csv_hash: 'c0', data: 'next/n1.json', ttf: null };
  const NEXT_7 = SVG('M1 1h30v30z');
  function online(next: unknown = nextInfo) {
    hosted.isHosted = true;
    hosted.config = { supabase_url: 'https://x.supabase.co' };
    app.lineData = {};
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/lines/next/latest.json')) return next ? new Response(JSON.stringify(next)) : new Response('', { status: 400 });
      if (url.endsWith('/lines/next/n1.json'))
        return new Response(JSON.stringify({ design: nextDesign(), glyphs: [{ glyph: 'md_ming', svg: true, areas: ['left'], latin: 'ming' }, { glyph: 'md_7', svg: true, areas: [] }], svgs: { ...disk, md_7: NEXT_7 } }));
      return new Response('', { status: 400 });
    }));
  }
  afterEach(() => { vi.unstubAllGlobals(); app.lineData = {}; });

  it('starts a new draft on Next, and a build sends what differs from the server (Stable)', async () => {
    online();
    await app.load();
    expect(app.lineName).toBe('next');
    expect(app.lineError).toBeNull();
    expect(app.design!.areas.left.size).toEqual([400, 350]);
    expect(app.svgs.md_7).toBe(NEXT_7);
    expect(app.fontMoved).toBe(false);
    expect(Object.keys(app.buildInputs()!.svgs ?? {})).toEqual(['md_7']);   // only Next has it: the server doesn't
    expect(app.bundle().svgs).toEqual({});                             // the draft itself changed nothing on Next
  });

  it("a glossary row's glyph this font hasn't got is read from Next, with its other form, and nothing goes into the draft", async () => {
    online();
    const ghosts = nextDesign();
    ghosts.areas.left.glyphs = [...ghosts.areas.left.glyphs, 'md_new', 'md_new_v'];
    const plain = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith('/lines/next/n1.json')
      ? new Response(JSON.stringify({ design: ghosts, svgs: { ...disk, md_new: NEXT_7, md_new_v: NEXT_7 },
        glyphs: [{ glyph: 'md_new', svg: true, areas: ['left'], latin: 'xin', simplified: '新', vert_variant: 'md_new_v' }, { glyph: 'md_new_v', svg: true, areas: ['left'] }] })) : plain(url))));
    await app.load();
    const toStable = app.fontUpdate('stable');
    await app.updateToFont(toStable, Object.fromEntries(toStable.map((i) => [i.id, true])), 'Move my draft to Stable', 'stable');
    expect('md_new_v' in app.typing || 'md_new_v' in app.svgs).toBe(false);
    app.lineData = { stable: app.lineData.stable };                    // Next's files not loaded yet
    const before = JSON.stringify([app.typing, app.svgs, app.design]);
    const x = await app.waitingGlyphs(['md_new_v', 'md_gone']);
    expect(x.typing.md_new).toMatchObject({ latin: 'xin', simplified: '新', vert_variant: 'md_new_v' });
    expect(x.svgs.md_new_v).toBe(NEXT_7);
    expect(x.areas?.md_new_v).toEqual(['left']);
    expect('md_gone' in x.svgs || 'md_gone' in x.typing).toBe(false);
    expect(JSON.stringify([app.typing, app.svgs, app.design])).toBe(before);
    expect(app.lineName).toBe('stable');
  });

  it('starts on Stable while there is no Next online', async () => {
    online(null);
    await app.load();
    expect(app.lineName).toBe('stable');
    expect(app.svgs.md_7).toBe(disk.md_7);
  });

  it("moves a draft from Next to Stable, keeping the draft's own changes, in one undo step", async () => {
    online();
    await app.load();
    app.applyChanges('Glyph md_ming', { svgWrites: { md_ming: SVG('M0 0h50v50z') } });
    await app.save();
    const items = app.fontUpdate('stable');
    expect(items.map((i) => [i.id, i.conflict])).toEqual([['glyph:md_7', false], ['design:area:left', false]]);
    await app.updateToFont(items, Object.fromEntries(items.map((i) => [i.id, true])), 'Move my draft to Stable', 'stable');
    expect(app.lineName).toBe('stable');
    expect(app.svgs.md_7).toBe(disk.md_7);                     // what only Next had went out
    expect(app.design!.areas.left.size).toEqual([350, 350]);
    expect(app.svgs.md_ming).toBe(SVG('M0 0h50v50z'));         // the draft's own stayed
    expect(app.fontMoved).toBe(false);
    expect(app.bundle().manifest.base.line).toBe('stable');
    app.undo();
    expect(app.lineName).toBe('next');
    expect(app.svgs.md_7).toBe(NEXT_7);
  });

  it('a stored draft stays on its line, and says when Next has moved', async () => {
    online();
    await app.load();
    app.applyChanges('Glyph md_ming', { svgWrites: { md_ming: SVG('M0 0h50v50z') } });
    await app.save();
    online({ ...nextInfo, commit: 'n2', design_hash: 'dn2', data: 'next/n1.json' });
    await app.load();
    expect(app.lineName).toBe('next');
    expect(app.fontMoved).toBe(true);
    expect(app.movedShort).toBe('Next moved');
    expect(app.bringLabel).toBe('Bring Next into my draft');
    expect(app.newRelease).toBe(false);
  });

  it("shows what a line changed since the draft started, as Review shows a draft", async () => {
    online(null);
    await app.load();                                             // a draft on Stable
    app.applyChanges('Glyph md_ming', { svgWrites: { md_ming: SVG('M0 0h50v50z') } });
    await app.save();
    online();
    await app.load();
    await app.loadLine('next');
    const b = app.lineChanges('next')!;
    expect(b.manifest.svgs).toEqual({ added: [], changed: ['md_7'], deleted: [] });   // Next's md_7; md_ming is the draft's own, not Next's
    expect(b.svgs.md_7).toBe(NEXT_7);
    expect(b.design.areas.left.size).toEqual([400, 350]);
    expect(b.base.design.areas.left.size).toEqual([350, 350]);
    expect(app.lineChanges('candidate')).toBeNull();              // not loaded (none online)
  });

  it('hears that Next moved while the draft is open, without a reload', async () => {
    online();
    await app.load();
    expect(await app.refreshLines()).toBe(false);                 // nothing new
    expect(app.fontMoved).toBe(false);
    online({ ...nextInfo, commit: 'n2', csv_hash: 'c2', data: 'next/n1.json' });
    expect(await app.refreshLines()).toBe(true);
    expect(app.lines.next?.commit).toBe('n2');
    expect(app.fontMoved).toBe(true);
    expect(app.lineData.next?.design).toBeTruthy();               // its files loaded again, for the banner's list
    online(null);                                                 // Next didn't answer: left as it was
    expect(await app.refreshLines()).toBe(false);
    expect(app.lines.next?.commit).toBe('n2');
  });
});
