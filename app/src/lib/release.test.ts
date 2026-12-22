// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Design } from './api';
import { makeBundle } from './bundle';
import { commitMessage, forNext, forRelease, heldBack, inNextNow, missing, nextMessage, nextVersion, releaseNotes, stillToAdd, unreleasedLines, nextChanges, notFontFiles } from './release';
import type { ChangeRequest } from './requests';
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
