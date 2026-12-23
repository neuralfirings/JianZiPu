// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Design } from './api';
import { makeBundle } from './bundle';
import { commitMessage, forNext, forRelease, heldBack, heldFor, inId, inNextNow, isIn, missing, nextMessage, nextVersion, releaseNotes, stillToAdd, unreleasedLines, nextChanges, notFontFiles } from './release';
import { draftItems, requestGlyphs, type ChangeRequest } from './requests';
import { applyMerge } from './merge';

const design = (): Design => ({
  version: 2, center: { x: 500, y: 300 },
  areas: { hui: { label: '徽', size: [350, 350], glyphs: ['md_7'] }, left: { label: 'Left', size: [350, 350], glyphs: [] } },
  layouts: []
} as unknown as Design);

function req(o: Partial<ChangeRequest>): ChangeRequest {
  const d = design();
  d.areas.hui.size = [380, 350];
  d.areas.left.size = [300, 300];
  const bundle = makeBundle({ design: d, typing: {}, svgs: {}, baseDesign: design(), baseTyping: {}, baseSvgs: {}, base: { commit: 'a', design_hash: 'd', csv_hash: 'c' }, author: {} });
  return {
    id: 'r1', author: 'u1', title: 'Hui spacing', notes: '', credit: 'Mei Chen', bundle, item_ids: ['design:area:hui', 'design:area:left'],
    base_commit: 'a', status: 'in_review', decisions: { 'design:area:hui': 'keep', 'design:area:left': 'skip' }, reply: '', release: null,
    created_at: '2026-10-20T10:00:00Z', updated_at: '', reviewed_at: null, released_at: null, author_name: 'Mei', ...o
  };
}

describe('release candidate', () => {
  it('numbers the next minor release', () => {
    expect(nextVersion('3.100')).toBe('3.200');
    expect(nextVersion('3.201')).toBe('3.300');
    expect(nextVersion('3.900')).toBe('4.000');
    expect(nextVersion(null)).toBe('3.200');
  });
  it('takes the requests put in this release and those in its candidate; holds the rest back', () => {
    const rs = [req({ id: 'a', release: '3.200', created_at: '2026-10-21' }), req({ id: 'b', status: 'in_next', release: '3.200', created_at: '2026-10-19' }),
      req({ id: 'c', release: '3.200', decisions: { 'design:area:hui': 'skip' } }), req({ id: 'd', status: 'in_candidate', release: '3.200' }),
      req({ id: 'e', status: 'in_candidate', release: '3.300' }), req({ id: 'f', status: 'sent', decisions: {} }),
      req({ id: 'h', status: 'in_next', created_at: '2026-10-22' }), req({ id: 'i', created_at: '2026-10-23' }),
      req({ id: 'g', status: 'released', release: '3.100' })];
    expect(forRelease(rs, '3.200').map((r) => r.id)).toEqual(['b', 'd', 'a']);
    // CR h is in Next for the release after; CR i is kept but in no line yet
    expect(heldBack(rs, '3.200').map((r) => r.id)).toEqual(['h', 'i']);
    // Add to Next: reviewed ones in no release, and what's in Next; a is in the open release, so its candidate brings it
    expect(forNext(rs).map((r) => r.id)).toEqual(['b', 'h', 'i']);
  });
  it('starts a release with what is in Next, but not what another open release has', () => {
    const rs = [req({ id: 'n', status: 'in_next' }), req({ id: 'o', status: 'in_next', release: '3.200' }),
      req({ id: 'x', status: 'in_next', release: '3.150' }), req({ id: 'r' })];
    expect(inNextNow(rs, ['3.200']).map((r) => r.id)).toEqual(['n', 'x']);
  });
  it('writes the Add to Next commit message from the requests', () => {
    expect(nextMessage([req({ id: 'a' }), req({ id: 'b', title: 'Wider 7', author_name: 'Lin' })]))
      .toBe('Next: Hui spacing; Wider 7\n\n- Hui spacing (Mei, 1 of 2 approved)\n- Wider 7 (Lin, 1 of 2 approved)');
    expect(nextMessage([])).toBe('Next: design changes');
  });
  it('knows when a request’s approved changes are in, and leaves its rejected ones out', () => {
    const r = req({});
    const cur = { design: design(), typing: {}, svgs: {} };
    const todo = missing(r, {}, cur);
    expect(todo.map((i) => i.id)).toEqual(['design:area:hui']);
    const after = applyMerge(todo, { 'design:area:hui': true }, cur);
    expect(missing(r, {}, { ...cur, design: after.design })).toEqual([]);
  });
  it('once a request is in, a change you made since is yours; one back as it started still comes in', () => {
    const r = req({});
    const cur = { design: design(), typing: {}, svgs: {} };
    const after = applyMerge(missing(r, {}, cur), { 'design:area:hui': true }, cur).design;
    expect(stillToAdd(missing(r, {}, { ...cur, design: after }), false)).toBe(false);
    // Check and adjust: the hui box moved again, past what the request made it
    const adjusted = JSON.parse(JSON.stringify(after)) as Design;
    adjusted.areas.hui.size = [400, 350];
    const left = missing(r, {}, { ...cur, design: adjusted });
    expect(left.map((i) => [i.id, !!i.conflict])).toEqual([['design:area:hui', true]]);
    expect(stillToAdd(left, false)).toBe(true);                          // never in: a clash to pick through
    expect(stillToAdd(left, true)).toBe(false);                          // in before: your adjustment stands
    // the change undone, back as it started: it has to come in again
    expect(stillToAdd(missing(r, {}, cur), true)).toBe(true);
  });
  it('a glyph a request added and you redrew since stays yours once the font has it (同声 came back)', () => {
    const sent = '<svg>sent</svg>', redrawn = '<svg>redrawn</svg>';
    const bundle = makeBundle({ design: design(), typing: {}, svgs: { tong2sheng1_md: sent }, baseDesign: design(), baseTyping: {}, baseSvgs: {},
      base: { commit: 'a', design_hash: 'd', csv_hash: 'c' }, author: {} });
    const r = req({ bundle, item_ids: ['glyph:tong2sheng1_md'], decisions: { 'glyph:tong2sheng1_md': 'keep' } });
    // the release branch has it as sent: in
    expect(missing(r, { tong2sheng1_md: sent }, { design: design(), typing: {}, svgs: { tong2sheng1_md: sent } })).toEqual([]);
    // redrawn on the release branch (the local Builder's font is what's on disk: the redrawn one)
    const left = missing(r, { tong2sheng1_md: redrawn }, { design: design(), typing: {}, svgs: { tong2sheng1_md: redrawn } });
    expect(left.map((i) => [i.id, !!i.conflict])).toEqual([['glyph:tong2sheng1_md', true]]);
    expect(stillToAdd(left, true)).toBe(false);                          // in before: the redrawing stands
  });
  describe('an approved spelling whose drawing was rejected', () => {
    const SVG = (n: string) => `<svg>${n}</svg>`, sp = (latin: string, vert_variant = '') => ({ vert_variant, common: '', latin, latin_alt: '', simplified: '', traditional: '', pinyin: '' });
    const withNew = () => { const d = design(); d.areas.hui.glyphs = [...d.areas.hui.glyphs, 'die_md', 'dang_md']; return d; };
    const mk = (o: Partial<Parameters<typeof makeBundle>[0]>) => makeBundle({ design: withNew(), typing: { die_md: sp('die2'), dang_md: sp('dang4'), hui_md: sp('hui', 'dang_md') },
      svgs: { die_md: SVG('die'), dang_md: SVG('dang') }, baseDesign: design(), baseTyping: { hui_md: sp('hui') }, baseSvgs: {}, base: { commit: 'a', design_hash: 'd', csv_hash: 'c' }, author: {}, ...o });
    const ids = ['glyph:die_md', 'glyph:dang_md', 'spelling:die_md', 'spelling:dang_md', 'spelling:hui_md', 'design:member:hui:die_md', 'design:member:hui:dang_md'];
    const bundle = mk({}), itemIds = draftItems(bundle, {}).map((i) => i.id);
    const r1 = req({ id: 'r1', bundle, item_ids: itemIds, decisions: Object.fromEntries(itemIds.map((id) => [id, id === 'glyph:dang_md' ? 'skip' : 'keep'])) });
    const cur = { design: design(), typing: { hui_md: sp('hui') }, svgs: {} };
    it('stays out of the font files, with its place and the links to it, and is said', () => {
      expect(itemIds).toHaveLength(ids.length);
      const todo = missing(r1, {}, cur);
      const m = applyMerge(todo, Object.fromEntries(todo.map((i) => [i.id, true])), cur);
      expect(Object.keys(m.svgWrites)).toEqual(['die_md']);
      expect(Object.keys(m.typing).sort()).toEqual(['die_md', 'hui_md']);
      expect(m.typing.hui_md.vert_variant).toBe('');
      expect(m.design.areas.hui.glyphs).toContain('die_md');
      expect(m.design.areas.hui.glyphs).not.toContain('dang_md');
      expect(heldFor(r1, {}, cur)).toEqual(['dang_md']);
      // and with that in, the request is in: nothing of it is still to copy
      expect(missing(r1, {}, { design: m.design, typing: m.typing, svgs: m.svgWrites })).toEqual([]);
    });
    it('comes in with the later request whose drawing is approved, even once the first is released', () => {
      const redrawn = mk({ svgs: { dang_md: SVG('thicker') }, baseDesign: withNew(), baseTyping: bundle.typing });
      const r2 = req({ id: 'r2', bundle: redrawn, item_ids: ['glyph:dang_md'], decisions: { 'glyph:dang_md': 'keep' }, created_at: '2026-11-01T10:00:00Z' });
      const first = missing(r1, {}, cur), m = applyMerge(first, Object.fromEntries(first.map((i) => [i.id, true])), cur);
      const now = { design: m.design, typing: m.typing, svgs: { ...m.svgWrites } };
      const todo = missing(r2, {}, now, [{ ...r1, status: 'released' }, r2]);
      const out = applyMerge(todo, Object.fromEntries(todo.map((i) => [i.id, true])), now);
      expect(out.svgWrites).toEqual({ dang_md: SVG('thicker') });
      expect(out.typing.dang_md.latin).toBe('dang4');
      expect(out.typing.hui_md.vert_variant).toBe('dang_md');
      expect(out.design.areas.hui.glyphs).toContain('dang_md');
      expect(heldFor(r1, {}, cur, [r1, r2])).toEqual([]);                // coming in together: nothing waits
    });
    it("gives the font page's drafts only what wasn't rejected, and its name", () => {
      const g = requestGlyphs([r1], ['die_md', 'dang_md']);
      expect(Object.keys(g.svgs)).toEqual(['die_md']);
      expect(Object.keys(g.typing).sort()).toEqual(['dang_md', 'die_md']);
      expect(g.areas.dang_md).toEqual(['hui']);
      const no = requestGlyphs([{ ...r1, decisions: { ...r1.decisions, 'spelling:dang_md': 'skip' } }], ['dang_md']);
      expect(no.typing).toEqual({});
      expect(no.names.dang_md.latin).toBe('dang4');
      expect(requestGlyphs([{ ...r1, status: 'withdrawn' }], ['die_md'])).toEqual({ typing: {}, svgs: {}, names: {}, areas: {} });
    });
  });
  it('writes the changelog entry and the commit message with credit', () => {
    const rs = [req({}), req({ id: 'r2', title: 'New glyph 歴', credit: '' })];
    expect(releaseNotes(rs)).toBe('### Changed\n\n- Hui spacing (thanks to Mei Chen)\n- New glyph 歴\n');
    expect(commitMessage('3.200', rs).split('\n')[0]).toBe('3.200: changes from 2 Change Requests');
    expect(commitMessage('3.200', rs)).toContain('- Hui spacing (Mei, 1 of 2 approved)');
  });
});

describe('changes queued for the next release', () => {
  const queued = '### Added\n\n- `shang34` gives the same as `:shang34`\n';
  it('starts the entry from the queued lines, then the requests', () => {
    expect(releaseNotes([req({})], queued)).toBe('### Added\n\n- `shang34` gives the same as `:shang34`\n\n### Changed\n\n- Hui spacing (thanks to Mei Chen)\n');
    expect(releaseNotes([], queued)).toBe('### Added\n\n- `shang34` gives the same as `:shang34`\n');
  });
  it("a second candidate keeps the first one's entry and adds only what's new", () => {
    const previous = '### Added\n\n- `shang34` gives the same as `:shang34`\n\n### Changed\n\n- Hui spacing (thanks to Mei Chen)';
    const later = '### Fixed\n\n- chord spacing';
    expect(releaseNotes([req({}), req({ id: 'r2', title: 'New glyph 歴', credit: '' })], later, previous)).toBe(
      '### Added\n\n- `shang34` gives the same as `:shang34`\n\n### Changed\n\n- Hui spacing (thanks to Mei Chen)\n- New glyph 歴\n\n### Fixed\n\n- chord spacing\n');
  });
  it('lists the queued lines for Build & test', () => {
    expect(unreleasedLines(queued)).toEqual(['`shang34` gives the same as `:shang34`']);
    expect(unreleasedLines('')).toEqual([]);
    expect(unreleasedLines(undefined)).toEqual([]);
  });
  it('a change on top of a request you declined comes in without asking which wins (5 → 8 declined, 8 → 7 kept: 7)', () => {
    const at = (w: number) => { const d = design(); d.areas.hui.size = [w, 350]; return d; };
    const mk = (from: number, to: number) => makeBundle({ design: at(to), typing: {}, svgs: {}, baseDesign: at(from), baseTyping: {}, baseSvgs: {}, base: { commit: 'a', design_hash: 'd', csv_hash: 'c' }, author: {} });
    const r1 = req({ id: 'r1', bundle: mk(350, 380), item_ids: ['design:area:hui'], status: 'declined', decisions: {} });
    const b2 = mk(380, 370);
    b2.manifest.onTop = { 'design:area:hui': { id: 'r1', title: 'Hui spacing' } };
    const r2 = req({ id: 'r2', bundle: b2, item_ids: ['design:area:hui'], decisions: { 'design:area:hui': 'keep' }, created_at: '2026-10-21T10:00:00Z' });
    const cur = { design: design(), typing: {}, svgs: {} };
    expect(missing(r2, {}, cur).map((i) => i.conflict)).toEqual([true]);            // as before: which wins?
    const todo = missing(r2, {}, cur, [r1, r2]);
    expect(todo.map((i) => i.conflict)).toEqual([false]);
    expect(applyMerge(todo, { 'design:area:hui': true }, cur).design.areas.hui.size).toEqual([370, 350]);
  });
});

describe('a request in Next, reviewed in rounds', () => {
  it('has more to bring in once more of it is approved', () => {
    const first = req({ status: 'in_next', decisions: { 'design:area:hui': 'keep' } });
    const more = req({ status: 'in_review', decisions: { 'design:area:hui': 'keep', 'design:area:left': 'keep' } });
    const ids = [inId(first)];
    expect(isIn(first, ids)).toBe(true);
    expect(isIn(more, ids)).toBe(false);
    expect(isIn(more, [...ids, inId(more)])).toBe(true);
    expect(forNext([more])).toEqual([more]);
    // a plain id, as remembered before
    expect(isIn(first, ['r1'])).toBe(true);
    expect(isIn(more, ['r1'])).toBe(false);
  });
});

describe('what Add to Next adds', () => {
  it('says each saved file as what it is, and leaves out anything outside the font inputs', () => {
    const got = nextChanges(['site/index.html', 'builder/inputs/svg/yin1_md.svg', 'builder/inputs/components.csv', 'builder/inputs/design.json', 'builder/inputs/svg/old_md.svg'],
      (g) => g !== 'old_md');
    expect(got.map((c) => c.label)).toEqual(['Spellings (components.csv)', 'The design: areas, word types and spacing (design.json)',
      "old_md's drawing, removed", 'The drawing of yin1_md']);
    expect(got.find((c) => c.glyph)?.glyph).toBe('yin1_md');
    expect(nextChanges([])).toEqual([]);
  });
});

describe('notFontFiles', () => {
  it('leaves out what Switch to Next brings along', () => {
    expect(notFontFiles(['builder/inputs/svg/a.svg', 'builder/inputs/design.json', 'builder/VERSION', 'app/src/x.ts', 'builder/VERSION.bak'])).toEqual(['app/src/x.ts', 'builder/VERSION.bak']);
  });
});
