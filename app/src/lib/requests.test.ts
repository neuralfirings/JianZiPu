// @vitest-environment node
// Change Requests: which draft changes a request holds (stacking), and the snapshot a request
// carries (only the chosen changes, on the draft's own base).
import { describe, expect, it } from 'vitest';
import type { Design } from './api';
import { makeBundle } from './bundle';
import { buildInputs, tryWords, canWithdraw, draftItems, inTheFont, openRequestOf, releasedItems, saveDecisions, statusNow, WithdrawnError, snapshot, stacked, stackedSnapshot, stackOf, startingTicks, rebase, throughEarlier, toReview, upgradeItems, type ChangeRequest } from './requests';
import { applyMerge, diffBundle } from './merge';
import * as T from './typing';

const design = (): Design => ({
  version: 2, center: { x: 500, y: 300 },
  areas: { left: { label: 'Left hand', size: [350, 350], glyphs: ['md_ming'] }, hui: { label: '徽', size: [350, 350], glyphs: ['md_7'] } },
  layouts: [{ name: 'standard', slots: [], relationships: [], center: {} }]
} as unknown as Design);
const sp = (latin: string): T.Spelling => ({ ...T.empty(), latin });
const SVG = (d: string) => `<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`;
const font = { md_ming: SVG('M0 0h10v10z'), md_7: SVG('M1 1h10v10z') };

function draft() {
  const d = design();
  d.areas.hui.size = [380, 350];
  d.areas.left.label = 'Left';
  d.areas.hui.glyphs.push('md_new');
  return makeBundle({
    design: d, typing: { md_7: sp('qi'), md_new: sp('xin') },
    svgs: { ...font, md_7: SVG('M1 1h20v20z'), md_new: SVG('M3 3h9v9z') },
    baseDesign: design(), baseTyping: { md_7: sp('7') }, baseSvgs: font,
    base: { commit: 'abc', design_hash: 'd0', csv_hash: 'c0' }, author: { id: 'u1', name: 'Mei' }
  });
}

const req = (o: Partial<ChangeRequest>): ChangeRequest => ({
  id: 'r1', author: 'u1', title: 'Hui spacing', notes: '', credit: '', bundle: draft(), item_ids: [], base_commit: 'abc',
  status: 'sent', decisions: {}, reply: '', release: null, created_at: '2026-10-20T10:00:00Z', updated_at: '', reviewed_at: null, released_at: null, ...o
});

describe('stacking', () => {
  const sent = (ids: string[], o: Partial<ChangeRequest> = {}) => req({ item_ids: ids, bundle: snapshot(draft(), font, ids).bundle, ...o });
  it('a sent change is the base for later edits: only what changed since is left to send', () => {
    const ids = ['design:area:hui', 'spelling:md_7'];
    const st = stacked(draft(), [sent(ids)], font);
    expect(Object.keys(st.held).sort()).toEqual([...ids].sort());
    const left = diffBundle(st.bundle, st.base).map((i) => i.id);
    expect(left).not.toContain('design:area:hui');
    expect(left).not.toContain('spelling:md_7');
    expect(left).toContain('design:area:left');
    // edited again: the change since, with Before as it was sent
    const b = draft();
    b.typing.md_7 = sp('qi7');
    const again = stacked(b, [sent(ids)], font);
    const it = diffBundle(again.bundle, again.base).find((i) => i.id === 'spelling:md_7')!;
    expect(it.kind === 'spelling' && it.fields).toEqual([{ field: 'latin', base: 'qi', theirs: 'qi7', current: 'qi', conflict: false }]);
  });
  it('skipped, withdrawn and declined changes hold nothing; kept and released ones do', () => {
    const ids = ['design:area:hui', 'spelling:md_7'];
    expect(Object.keys(stackOf(draft(), [sent(ids, { status: 'in_review', decisions: { 'design:area:hui': 'skip', 'spelling:md_7': 'keep' } })], font).held)).toEqual(['spelling:md_7']);
    expect(stackOf(draft(), [sent(ids, { status: 'withdrawn' }), sent(ids, { id: 'r2', status: 'declined' })], font).held).toEqual({});
    expect(Object.keys(stackOf(draft(), [sent(ids, { status: 'released', release: '3.200' })], font).held).sort()).toEqual([...ids].sort());
  });
  it('a later request on the same change is the one that holds it', () => {
    const ids = ['spelling:md_7'];
    const st = stackOf(draft(), [sent(ids, { id: 'r2', created_at: '2026-10-21T10:00:00Z' }), sent(ids)], font);
    expect(st.held['spelling:md_7'].id).toBe('r2');
  });
  it('a held change the font has since changed another way is left out', () => {
    const b = draft();
    b.base.typing = { md_7: sp('7b') };      // the draft brought in a font that respelled md_7 (not as sent)
    b.typing.md_7 = sp('7b');
    const st = stackOf(b, [sent(['spelling:md_7'])], font);
    expect(st.held).toEqual({});
    expect(T.get(st.base.typing, 'md_7').latin).toBe('7b');
  });
  it('a request on top of one that added a glyph carries that glyph in its base, and builds with it', () => {
    const first = sent(['glyph:md_new']);
    const b = draft();
    b.typing.md_new = sp('xin2');
    const { bundle, itemIds } = stackedSnapshot(b, [first], font, ['spelling:md_new']);
    expect(itemIds).toEqual(['spelling:md_new']);
    expect(bundle.manifest.svgs).toEqual({ added: [], changed: [], deleted: [] });
    expect(bundle.base.svgs.md_new).toBe(SVG('M3 3h9v9z'));
    expect(buildInputs(bundle, font).svgs?.md_new).toBe(SVG('M3 3h9v9z'));
    expect(bundle.manifest.onTop).toBeUndefined();          // md_new's spelling wasn't in that request
    // a change on top of a sent one names it
    const two = stackedSnapshot(b, [sent(['glyph:md_new', 'spelling:md_new'])], font, ['spelling:md_new']);
    expect(two.bundle.manifest.onTop).toEqual({ 'spelling:md_new': { id: 'r1', title: 'Hui spacing' } });
    // what Review sees in it: the spelling since, before as sent
    const its = draftItems(two.bundle, font);
    expect(its.map((i) => i.id)).toEqual(['spelling:md_new']);
    expect(its[0].kind === 'spelling' && its[0].fields[0]).toMatchObject({ base: 'xin', theirs: 'xin2' });
  });
  it('names the open request a change is in', () => {
    const r = sent(['spelling:md_7']);
    expect(openRequestOf([r], 'spelling:md_7')?.id).toBe('r1');
    expect(openRequestOf([{ ...r, status: 'released' }], 'spelling:md_7')).toBeUndefined();
    expect(openRequestOf([{ ...r, status: 'in_review', decisions: { 'spelling:md_7': 'skip' } }], 'spelling:md_7')).toBeUndefined();
  });
  it('a released change says which release has it', () => {
    const ids = ['design:area:hui', 'spelling:md_7'];
    const r = req({ item_ids: ids, status: 'released', release: '3.200', decisions: { 'design:area:hui': 'keep', 'spelling:md_7': 'skip' } });
    expect(Object.keys(releasedItems([r]))).toEqual(['design:area:hui']);
    expect(releasedItems([r])['design:area:hui'].release).toBe('3.200');
  });
  it('can be withdrawn until a change is kept', () => {
    expect(canWithdraw({ status: 'sent', decisions: {} })).toBe(true);
    expect(canWithdraw({ status: 'in_review', decisions: { a: 'skip' } })).toBe(true);
    expect(canWithdraw({ status: 'in_review', decisions: { a: 'keep' } })).toBe(false);
    expect(canWithdraw({ status: 'in_candidate', decisions: {} })).toBe(false);
  });
});

describe('draft request', () => {
  it('starts with everything ticked, or where a saved draft left off; newer changes start ticked', () => {
    expect(startingTicks(['a', 'b'], null)).toEqual({ a: true, b: true });
    const d = { title: 't', notes: '', credit: '', chosen: ['a'], seen: ['a', 'b', 'gone'], saved_at: '' };
    expect(startingTicks(['a', 'b', 'new'], d)).toEqual({ a: true, b: false, new: true });
  });
});

describe('snapshot', () => {
  it('carries only the chosen changes, on the draft base', () => {
    const b = draft();
    expect(draftItems(b, font).map((i) => i.id)).toEqual(['glyph:md_7', 'glyph:md_new', 'spelling:md_7', 'spelling:md_new', 'design:area:left', 'design:area:hui', 'design:member:hui:md_new']);
    const { bundle, itemIds } = snapshot(b, font, ['design:area:hui', 'glyph:md_new', 'spelling:md_new', 'design:member:hui:md_new']);
    expect(itemIds).toEqual(['glyph:md_new', 'spelling:md_new', 'design:area:hui', 'design:member:hui:md_new']);
    expect(bundle.design.areas.hui).toEqual({ label: '徽', size: [380, 350], glyphs: ['md_7', 'md_new'] });
    expect(bundle.design.areas.left.label).toBe('Left hand');   // not chosen
    expect(bundle.typing).toEqual({ md_7: sp('7'), md_new: sp('xin') });
    expect(bundle.manifest.svgs).toEqual({ added: ['md_new'], changed: [], deleted: [] });
    expect(bundle.manifest.base.commit).toBe('abc');
    // compared with its base, the snapshot is exactly the chosen items
    expect(draftItems(bundle, font).map((i) => i.id).sort()).toEqual([...itemIds].sort());
  });
  it('carries the chosen glossary sections and titles, and only those', () => {
    const rows = { '1a': [{ glyph: 'md_ming' }], '1b': [{ glyph: 'md_7' }] };
    const lay = { groups: [{ id: '1', title: '1: Left Hand', sections: ['1a', '1b'] }],
      sections: { '1a': { title: '1a: Left Hand Finger' }, '1b': { title: '1b: Hui' } } };
    const b = makeBundle({
      design: design(), typing: {}, svgs: font, baseDesign: design(), baseTyping: {}, baseSvgs: font,
      base: { commit: 'abc', design_hash: 'd0', csv_hash: 'c0' },
      glossary: { '1a': [{ glyph: 'md_ming', meaning: 'ring finger' }], '1b': [{ glyph: 'md_7', meaning: 'seventh hui' }] },
      baseGlossary: rows,
      glossaryLayout: { groups: [{ ...lay.groups[0], title: '1. Left Hand' }],
        sections: { '1a': { title: '1.1. Which Finger to Use' }, '1b': { title: '1.2. Hui' } } },
      baseGlossaryLayout: lay
    });
    // each row's new meaning, and each subtitle's new title, on their own
    expect(draftItems(b, font).map((i) => i.id)).toEqual(['glossary-row:1a:g:md_ming', 'glossary:1a', 'glossary-row:1b:g:md_7', 'glossary:1b', 'glossary-titles']);
    const { bundle, itemIds } = snapshot(b, font, ['glossary-row:1a:g:md_ming', 'glossary:1a', 'glossary-titles']);
    expect(itemIds).toEqual(['glossary-row:1a:g:md_ming', 'glossary:1a', 'glossary-titles']);
    expect(bundle.glossary).toEqual({ '1a': [{ glyph: 'md_ming', meaning: 'ring finger' }], '1b': [{ glyph: 'md_7' }] });
    expect(bundle.glossaryLayout!.sections).toEqual({ '1a': { title: '1.1. Which Finger to Use' }, '1b': { title: '1b: Hui' } });
    expect(bundle.glossaryLayout!.groups[0].title).toBe('1. Left Hand');
    // what Review sees in the request: exactly the chosen items
    expect(draftItems(bundle, font).map((i) => i.id).sort()).toEqual([...itemIds].sort());
  });
  it('carries some of an area\'s new members and leaves the others, and the area\'s box apart from them', () => {
    const b = draft();
    b.design.areas.hui.glyphs.push('md_two');
    const { bundle, itemIds } = snapshot(b, font, ['design:member:hui:md_new']);
    expect(itemIds).toEqual(['design:member:hui:md_new']);
    expect(bundle.design.areas.hui).toEqual({ label: '徽', size: [350, 350], glyphs: ['md_7', 'md_new'] });
    // once that one is sent, the draft's other changes to the area are still its own to send
    const sent = req({ item_ids: itemIds, bundle });
    const st = stacked(b, [sent], font);
    const left = diffBundle(st.bundle, st.base).map((i) => i.id).filter((id) => id.startsWith('design:'));
    expect(left).toEqual(['design:area:left', 'design:area:hui', 'design:member:hui:md_two']);
  });
  it('builds as the font plus those changes', () => {
    const { bundle } = snapshot(draft(), font, ['glyph:md_7']);
    expect(buildInputs(bundle, font)).toMatchObject({ svgs: { md_7: SVG('M1 1h20v20z') }, deleted: [] });
  });  it("on Next, also sends what Next has that the server (Stable) hasn't", () => {
    const { bundle } = snapshot(draft(), font, ['glyph:md_7']);
    const server = { ...font, md_ming: SVG('M0 0h99v99z') };   // Next redrew md_ming; the server still has the old one
    expect(buildInputs(bundle, font, server)).toMatchObject({ svgs: { md_7: SVG('M1 1h20v20z'), md_ming: font.md_ming }, deleted: [] });
  });
});

describe('requests sent before an area\'s members were items of their own', () => {
  it('read the whole area as its members (and its settings when they changed), each with the area\'s decision', () => {
    const b = draft();     // hui: a bigger box and md_new
    const old = req({ item_ids: ['glyph:md_new', 'design:area:hui', 'design:area:left'], decisions: { 'design:area:hui': 'keep', 'design:area:left': 'skip' } });
    const r = upgradeItems(old);
    expect(r.item_ids).toEqual(['glyph:md_new', 'design:area:hui', 'design:member:hui:md_new', 'design:area:left']);
    expect(r.decisions).toEqual({ 'design:area:hui': 'keep', 'design:member:hui:md_new': 'keep', 'design:area:left': 'skip' });
    // an area that only gained members has no settings item any more
    b.design.areas.hui.size = [350, 350];
    const r2 = upgradeItems(req({ bundle: b, item_ids: ['design:area:hui'], decisions: { 'design:area:hui': 'keep' } }));
    expect(r2.item_ids).toEqual(['design:member:hui:md_new']);
    expect(r2.decisions).toEqual({ 'design:member:hui:md_new': 'keep' });
    // one sent since lists its members itself, and is left as it is
    const now = req({ item_ids: ['design:area:hui'] });
    expect(upgradeItems(req({ ...now, bundle: snapshot(draft(), font, ['design:area:hui']).bundle }))).toMatchObject({ item_ids: ['design:area:hui'] });
  });
});

describe('in the font', () => {
  it('finds the draft changes the font has now, and leaves the rest', () => {
    const b = draft();
    const now = design();
    now.areas.hui = structuredClone(b.design.areas.hui);
    const fontNow = { design: now, typing: { md_7: sp('qi') }, svgs: { ...font, md_7: b.svgs.md_7 } };
    const items = draftItems(b, font);
    expect([...inTheFont(items, b, fontNow)].sort()).toEqual(['design:area:hui', 'design:member:hui:md_new', 'glyph:md_7', 'spelling:md_7']);
    expect(inTheFont(items, b, { design: design(), typing: { md_7: sp('7') }, svgs: font }).size).toBe(0);
  });
});

describe('words to try a request with', () => {
  it('each new glyph\'s spelling and its glossary example, once each', () => {
    const b = makeBundle({
      design: design(), typing: { md_7: sp('7'), yin3_md: { ...sp('yin3'), simplified: '引' } },
      svgs: { ...font, yin3_md: SVG('M3 3h9v9z') }, baseDesign: design(), baseTyping: { md_7: sp('7') }, baseSvgs: font,
      base: { commit: 'abc', design_hash: 'd0', csv_hash: 'c0' },
      glossary: { '1e': [{ glyph: 'yin3_md', usage: ['<r>{}</r>7', '<r>{}</r>七'] }] }
    });
    expect(tryWords(b)).toEqual(['yin3', 'yin37']);
  });
});

describe('a change on top of an earlier request takes that one’s change with it', () => {
  // glyph md_7 is 5 long in the font; CR1 makes it 8, CR2 (on top of CR1) makes it 7
  const A = (n: number) => SVG(`M0 0h${n}v1z`);
  const f = { ...font, md_7: A(5) };
  const ty = (latin: string, simplified = '七') => ({ md_7: { ...T.empty(), latin, simplified } });
  const cr = (id: string, from: { svg: string; typing: T.Typing }, to: { svg: string; typing: T.Typing }, ids: string[], o: Partial<ChangeRequest> = {}) => {
    const b = makeBundle({ design: design(), typing: to.typing, svgs: { ...f, md_7: to.svg }, baseDesign: design(), baseTyping: from.typing,
      baseSvgs: { ...f, md_7: from.svg }, base: { commit: 'abc', design_hash: 'd0', csv_hash: 'c0' }, author: { id: 'u1', name: 'Mei' } });
    if (id === 'r2') b.manifest.onTop = Object.fromEntries(ids.map((i) => [i, { id: 'r1', title: 'CR1' }]));
    return req({ id, title: id, bundle: b, item_ids: ids, created_at: id === 'r1' ? '2026-10-20T10:00:00Z' : '2026-10-21T10:00:00Z', ...o });
  };
  const five = { svg: A(5), typing: ty('7') }, eight = { svg: A(8), typing: ty('qi', '柒') }, seven = { svg: A(7), typing: ty('qi7', '柒') };
  const cur = (svg: string, typing: T.Typing = ty('7')) => ({ design: design(), typing, svgs: { ...f, md_7: svg } });

  it('CR1 declined, CR2 kept: the glyph comes in at 7, no clash', () => {
    const r1 = cr('r1', five, eight, ['glyph:md_7'], { status: 'in_review', decisions: { 'glyph:md_7': 'skip' } });
    const r2 = cr('r2', eight, seven, ['glyph:md_7'], { status: 'in_review', decisions: { 'glyph:md_7': 'keep' } });
    const its = throughEarlier(diffBundle(r2.bundle, cur(A(5))), r2.bundle, r2.bundle.manifest.onTop, [r1, r2], f, cur(A(5)));
    const g = its.find((i) => i.id === 'glyph:md_7')!;
    expect(g.conflict).toBe(false);
    expect(g.kind === 'glyph' && [g.base, g.theirs]).toEqual([A(5), A(7)]);      // before is what the Builder has
    // without the earlier request to look through, it's the old clash
    expect(diffBundle(r2.bundle, cur(A(5))).find((i) => i.id === 'glyph:md_7')!.conflict).toBe(true);
  });
  it('the font moved on another way (6): still a clash', () => {
    const r1 = cr('r1', five, eight, ['glyph:md_7'], { status: 'declined' });
    const r2 = cr('r2', eight, seven, ['glyph:md_7']);
    const its = throughEarlier(diffBundle(r2.bundle, cur(A(6))), r2.bundle, r2.bundle.manifest.onTop, [r1, r2], f, cur(A(6)));
    expect(its.find((i) => i.id === 'glyph:md_7')!.conflict).toBe(true);
  });
  it('a spelling brings the fields the earlier request changed as well', () => {
    const r1 = cr('r1', five, eight, ['spelling:md_7'], { status: 'in_review', decisions: { 'spelling:md_7': 'skip' } });
    const r2 = cr('r2', eight, seven, ['spelling:md_7']);
    const its = throughEarlier(diffBundle(r2.bundle, cur(A(5))), r2.bundle, r2.bundle.manifest.onTop, [r1, r2], f, cur(A(5)));
    const s = its.find((i) => i.id === 'spelling:md_7')!;
    expect(s.conflict).toBe(false);
    expect(s.kind === 'spelling' && s.fields.map((x) => [x.field, x.base, x.theirs])).toEqual([['latin', '7', 'qi7'], ['simplified', '七', '柒']]);
  });
  it('only the changes the later request holds come along: CR1 A 5 → 8 and B 3 → 6 declined, CR2 A 8 → 7 kept: A 7, B 3', () => {
    const B = (n: number) => SVG(`M0 0h1v${n}z`);
    const fb = { ...f, md_b: B(3) };
    const mk = (a: number, b: number, fromA: number, fromB: number) => makeBundle({ design: design(), typing: {}, svgs: { ...fb, md_7: A(a), md_b: B(b) }, baseDesign: design(), baseTyping: {},
      baseSvgs: { ...fb, md_7: A(fromA), md_b: B(fromB) }, base: { commit: 'abc', design_hash: 'd0', csv_hash: 'c0' } });
    const r1 = req({ id: 'r1', bundle: mk(8, 6, 5, 3), item_ids: ['glyph:md_7', 'glyph:md_b'], status: 'declined' });
    // CR2 started from the builder's draft with CR1 in it (A 8, B 6) and changed only A
    const b2 = snapshot(mk(7, 6, 8, 6), fb, ['glyph:md_7']).bundle;
    b2.manifest.onTop = { 'glyph:md_7': { id: 'r1', title: 'CR1' } };
    const r2 = req({ id: 'r2', bundle: b2, item_ids: ['glyph:md_7'], status: 'in_review', decisions: { 'glyph:md_7': 'keep' }, created_at: '2026-10-21T10:00:00Z' });
    const now = { design: design(), typing: {}, svgs: fb };
    const kept = snapshot(r2.bundle, fb, ['glyph:md_7']).bundle;
    const its = throughEarlier(diffBundle(kept, now), kept, r2.bundle.manifest.onTop, [r1, r2], fb, now);
    expect(its.map((i) => [i.id, i.conflict])).toEqual([['glyph:md_7', false]]);           // nothing about B
    const m = applyMerge(its, { 'glyph:md_7': true }, now);
    expect({ ...now.svgs, ...m.svgWrites }).toMatchObject({ md_7: A(7), md_b: B(3) });
    // and CR2 builds with B as the font has it
    expect(buildInputs(r2.bundle, fb).svgs?.md_b).toBeUndefined();
    // in the builder's draft B is still 6: CR1 declined holds nothing, so it's back in the current draft
    const d = mk(7, 6, 5, 3);
    const st = stackOf(d, [r1, r2], fb);
    expect(Object.keys(st.held)).toEqual(['glyph:md_7']);
    expect(diffBundle(rebase(d, st.base, fb), st.base).map((i) => i.id)).toEqual(['glyph:md_b']);
  });
  it('the builder’s stack: CR2 holds it, and the draft is 7 on top of it', () => {
    const r1 = cr('r1', five, eight, ['glyph:md_7'], { status: 'declined' });
    const r2 = cr('r2', eight, seven, ['glyph:md_7']);
    const d = makeBundle({ design: design(), typing: ty('7'), svgs: { ...f, md_7: A(7) }, baseDesign: design(), baseTyping: ty('7'),
      baseSvgs: f, base: { commit: 'abc', design_hash: 'd0', csv_hash: 'c0' } });
    const st = stackOf(d, [r1, r2], f);
    expect(st.held['glyph:md_7']?.id).toBe('r2');
    expect(st.base.svgs.md_7).toBe(A(7));
  });
});

describe('a request reviewed in rounds', () => {
  const ids = ['glyph:md_7', 'glyph:md_new', 'glossary:1a'];
  /** `now`: the request's status in the database, which the update skips when it's the one neq() names. */
  const client = (now = 'sent') => {
    const sent: Record<string, unknown>[] = [];
    return { sent, c: { from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: { status: now }, error: null }) }) }),
      update: (p: Record<string, unknown>) => ({ eq: () => ({ neq: (_k: string, not: string) => ({ select: async () => {
        if (now === not) return { data: [], error: null };
        sent.push(p); return { data: [{ id: 'r1' }], error: null };
      } }) }) })
    }) } as never };
  };
  it('never saves on one its author withdrew, even while it was open here', async () => {
    const now = client('withdrawn'), was = req({ item_ids: ids, status: 'sent' });
    expect(await statusNow(now.c, 'r1')).toBe('withdrawn');
    await expect(saveDecisions(now.c, was, { 'glyph:md_7': 'keep' }, '')).rejects.toThrow(WithdrawnError);
    await expect(saveDecisions(client().c, req({ item_ids: ids, status: 'withdrawn' }), { 'glyph:md_7': 'keep' }, '')).rejects.toThrow('"Hui spacing" was withdrawn by its author, so nothing was saved or emailed.');
    expect(now.sent).toEqual([]);
  });
  it('stays to review while a change has no decision, wherever its approved ones are', () => {
    const some = { 'glyph:md_7': 'keep' } as const, all = { ...some, 'glyph:md_new': 'skip', 'glossary:1a': 'skip' } as const;
    for (const status of ['in_next', 'in_candidate', 'released'] as const) {
      expect(toReview(req({ item_ids: ids, status, decisions: some }))).toBe(true);
      expect(toReview(req({ item_ids: ids, status, decisions: all }))).toBe(false);
    }
    expect(toReview(req({ item_ids: ids, status: 'sent' }))).toBe(true);
    expect(toReview(req({ item_ids: ids, status: 'in_review', decisions: all }))).toBe(true);
    for (const status of ['withdrawn', 'declined'] as const) expect(toReview(req({ item_ids: ids, status }))).toBe(false);
  });
  it('goes back to In review only when a round changes the approved font changes', async () => {
    const { c, sent } = client(), first = { 'glyph:md_7': 'keep' } as const;
    const r = req({ item_ids: ids, status: 'in_next', decisions: first });
    expect(await saveDecisions(c, r, { ...first, 'glyph:md_new': 'skip' }, '')).toEqual({ status: 'in_next', release: null });
    expect(await saveDecisions(c, r, { ...first, 'glossary:1a': 'keep' }, '')).toEqual({ status: 'in_next', release: null });
    expect(await saveDecisions(c, r, { ...first, 'glyph:md_new': 'keep' }, '')).toEqual({ status: 'in_review', release: null });
    expect(sent.map((p) => p.status)).toEqual(['in_next', 'in_next', 'in_review']);
    expect(await saveDecisions(c, req({ item_ids: ids, status: 'sent' }), { 'glyph:md_new': 'skip' }, '')).toMatchObject({ status: 'in_review' });
  });
  it('after its release, more approved ones wait for a later release', async () => {
    const { c, sent } = client(), r = req({ item_ids: ids, status: 'released', release: '4.100', decisions: { 'glyph:md_7': 'keep' } });
    expect(await saveDecisions(c, r, { 'glyph:md_7': 'keep', 'glyph:md_new': 'skip' }, '')).toEqual({ status: 'released', release: '4.100' });
    expect('release' in sent[0]).toBe(false);
    expect(await saveDecisions(c, r, { 'glyph:md_7': 'keep', 'glyph:md_new': 'keep' }, '')).toEqual({ status: 'in_review', release: null });
    expect(sent[1]).toMatchObject({ release: null, released_at: null });
  });
});
