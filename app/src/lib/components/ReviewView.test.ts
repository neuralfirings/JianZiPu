// Review's list of changes: a glyph's Before / After / overlay, and Your changes' Show menu.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import ReviewView from './ReviewView.svelte';
import { makeBundle } from '$lib/bundle';
import { app } from '$lib/state.svelte';
import { pilot } from '$lib/pilot.svelte';
import type { Design } from '$lib/api';
import { snapshot, type ChangeRequest } from '$lib/requests';
import { box } from './testBox.svelte';

// the tests below are about each change's card, listed By kind; By glyph has its own tests at the end
beforeEach(() => { localStorage.setItem('jzp-review-by', 'kind'); });
afterEach(() => { document.body.innerHTML = ''; localStorage.removeItem('jzp-review-by'); });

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
  it('a glyph changed in one step: Before, After and their overlay', () => {
    app.lineSvgs = { cong2_md: SVG('M1 1h10v10z') };
    const c = mount(ReviewView, { target: document.body, props: { bundle: request(false), mode: 'sent', name: 'Cong' } });
    flushSync();
    expect(captions()).toEqual(['Before', 'After', 'Before / After']);
    unmount(c);
  });
  it('a glyph on top of an earlier request: a row per step, each with Before, After and their overlay', () => {
    app.lineSvgs = { cong2_md: SVG('M0 0h5v5z') };
    const c = mount(ReviewView, { target: document.body, props: { bundle: request(true), mode: 'sent', name: 'Cong again' } });
    flushSync();
    expect([...document.querySelectorAll('.steptitle')].map((t) => t.textContent)).toEqual(['Cong char change', 'This request']);
    expect(captions()).toEqual(['Before', 'After', 'Before / After', 'Before', 'After', 'Before / After']);
    expect(document.querySelector('.ihead .pill')?.textContent).toContain('On top of “Cong char change”');
    unmount(c);
  });
  it('Your changes: Show picks which requests\' changes, and the current draft\'s, are listed', () => {
    const font = { md_a: SVG('M0 0h5v5z'), md_b: SVG('M0 0h6v6z'), md_c: SVG('M0 0h7v7z') };
    app.lineSvgs = font;
    const mk = (svgs: Record<string, string>) => makeBundle({ design, typing: {}, svgs: { ...font, ...svgs }, baseDesign: design, baseTyping: {},
      baseSvgs: font, base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
    const sentB = mk({ md_a: SVG('M1 1h5v5z'), md_b: SVG('M1 1h6v6z') });
    const r = { id: 'r1', title: 'Foo', status: 'sent', decisions: {}, created_at: '2026-12-10T10:00:00Z',
      ...(({ bundle, itemIds }) => ({ bundle, item_ids: itemIds }))(snapshot(sentB, font, ['glyph:md_a', 'glyph:md_b'])) } as unknown as ChangeRequest;
    app.requests = [r];
    // md_a as sent; md_b changed since; md_c in no request
    const draft = mk({ md_a: SVG('M1 1h5v5z'), md_b: SVG('M2 2h6v6z'), md_c: SVG('M1 1h7v7z') });
    const c = mount(ReviewView, { target: document.body, props: { bundle: draft, mode: 'mine', name: 'You' } });
    flushSync();
    const keys = () => [...document.querySelectorAll('.ihead .key')].map((k) => k.textContent);
    expect(keys()).toEqual(['md_a', 'md_b', 'md_c']);
    // md_b, sent then changed again: a row for each step
    expect([...document.querySelectorAll('.steptitle .pill')].map((t) => t.textContent)).toEqual(['Sent Dec 10 · Foo', 'Changed since “Foo”']);
    expect([...document.querySelectorAll('.steptitle button')].map((t) => t.textContent?.trim())).toEqual(['Revert in my draft…', 'Undo']);
    const pills = () => [...document.querySelectorAll('.item')].map((it) => [...it.querySelectorAll('.ihead .pill')].map((p) => p.textContent));
    expect(pills()).toEqual([['Sent Dec 10 · Foo'], [], []]);       // md_b's badges are on its rows
    app.requests = [{ ...r, status: 'in_candidate', release: '3.400', decisions: { 'glyph:md_a': 'keep', 'glyph:md_b': 'keep' } }]; flushSync();
    expect(pills()[0]).toEqual(['In the 3.400 candidate · Foo']);
    app.requests = [r]; flushSync();
    (document.querySelector('#mine-show') as HTMLButtonElement).click(); flushSync();
    const boxes = () => [...document.querySelectorAll<HTMLInputElement>('.showmenu input')];
    expect([...document.querySelectorAll('.showmenu label')].map((l) => l.textContent?.replace(/\s+/g, ' ').trim()))
      .toEqual(['Foo (2)sent Dec 10', 'Current draft (2)not in a request yet, or changed since']);
    boxes()[1].click(); flushSync();                 // Foo only: what it holds, md_b too (sent, then changed)
    expect(keys()).toEqual(['md_a', 'md_b']);
    boxes()[0].click(); boxes()[1].click(); flushSync();   // Current draft only
    expect(keys()).toEqual(['md_b', 'md_c']);
    const btn = (t: string) => [...document.querySelectorAll<HTMLButtonElement>('.showmenu button')].find((b) => b.textContent?.trim() === t)!;
    btn('Clear all').click(); flushSync();
    expect(keys()).toEqual([]);
    expect(document.body.textContent).toContain('Nothing to show');
    btn('Select all').click(); flushSync();
    expect(keys()).toEqual(['md_a', 'md_b', 'md_c']);
    app.requests = [];
    unmount(c);
  });
  it('Your changes: a draft that lost what was sent (discarded, say): Send says so, and puts it back', async () => {
    const area = (glyphs: string[]) => ({ version: 2, center: { x: 500, y: 300 }, layouts: [], areas: { char: { size: [350, 350], glyphs } } }) as unknown as Design;
    const sp = { vert_variant: '', common: '', latin: 'xin', latin_alt: '', simplified: '', traditional: '', pinyin: '' };
    const font = { md_a: SVG('M0 0h5v5z'), md_b: SVG('M0 0h6v6z') };
    const mk = (d: Design, typing: Record<string, typeof sp>, svgs: Record<string, string>) => makeBundle({ design: d, typing, svgs, baseDesign: area(['md_a']), baseTyping: {}, baseSvgs: font, base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
    app.lineSvgs = font;
    const all = ['glyph:md_new', 'glyph:md_a', 'spelling:md_new', 'design:member:char:md_new'];
    const s = snapshot(mk(area(['md_a', 'md_new']), { md_new: sp }, { ...font, md_a: SVG('M9 9h5v5z'), md_new: SVG('M3 3h9v9z') }), font, all);
    expect(s.itemIds.sort()).toEqual([...all].sort());
    app.requests = [{ id: 'r1', title: 'Foo', status: 'in_review', decisions: {}, created_at: '2026-12-10T10:00:00Z', bundle: s.bundle, item_ids: s.itemIds } as unknown as ChangeRequest];
    app.design = area(['md_a']); app.typing = {};
    const svgs = { ...font, md_b: SVG('M7 7h6v6z') };                    // only md_b is this draft's own
    app.svgs = svgs;
    const put = vi.spyOn(app, 'applyChanges').mockImplementation(() => {}), fresh = vi.spyOn(app, 'refreshRequests').mockResolvedValue(undefined);
    const c = mount(ReviewView, { target: document.body, props: { bundle: mk(area(['md_a']), {}, svgs), mode: 'mine', name: 'You', send: true } });
    await vi.waitFor(() => { flushSync(); expect(document.querySelector('.modal.send')).not.toBeNull(); });
    const ticked = [...document.querySelectorAll<HTMLElement>('.pick li')].filter((l) => l.querySelector('input')!.checked);
    expect(document.querySelectorAll('.pick li').length).toBe(5);
    expect(ticked.map((l) => l.querySelector('.mono')!.textContent)).toEqual(['Glyph · md_b']);
    expect(document.querySelector('.modal .banner.draft')!.textContent).toContain('4 of these changes take out what you already sent in “Foo”.');
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Put them back in my draft')!.click();
    const m = put.mock.calls[0][1];
    expect(m.svgWrites).toEqual({ md_new: SVG('M3 3h9v9z'), md_a: SVG('M9 9h5v5z') });
    expect(m.typing!.md_new.latin).toBe('xin');
    expect(m.design!.areas.char.glyphs).toEqual(['md_a', 'md_new']);
    unmount(c); put.mockRestore(); fresh.mockRestore();
    app.requests = []; app.design = null; app.typing = {}; app.svgs = {};
  });
  it('Your changes: a spelling sent, then changed again, is a row per step, each with its table and Undo', () => {
    const row = (latin: string) => ({ md_7: { vert_variant: '', common: '7', latin, latin_alt: '', simplified: '七', traditional: '', pinyin: '' } });
    app.lineSvgs = {};
    const mk = (latin: string) => makeBundle({ design, typing: row(latin), svgs: {}, baseDesign: design, baseTyping: row(''),
      baseSvgs: {}, base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
    const s = snapshot(mk('qi'), {}, ['spelling:md_7']);
    app.requests = [{ id: 'r1', title: 'Hui', status: 'sent', decisions: {}, created_at: '2026-12-10T10:00:00Z', bundle: s.bundle, item_ids: s.itemIds } as unknown as ChangeRequest];
    const c = mount(ReviewView, { target: document.body, props: { bundle: mk('qi7'), mode: 'mine', name: 'You' } });
    flushSync();
    expect([...document.querySelectorAll('h3')].map((h) => h.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['Glyph design 0', 'Character entry 1', 'Area: edit character assigned to areas 0', 'Layout 0', 'Glossary 0']);
    expect(document.querySelectorAll('.none').length).toBe(4);
    expect([...document.querySelectorAll('.steptitle .pill')].map((t) => t.textContent)).toEqual(['Sent Dec 10 · Hui', 'Changed since “Hui”']);
    expect([...document.querySelectorAll('.step table tbody tr')].map((r) => [...r.children].map((x) => x.textContent))).toEqual([['Latin Entry', '—', 'qi'], ['Latin Entry', 'qi', 'qi7']]);
    expect([...document.querySelectorAll('.item .ihead .pill')]).toEqual([]);
    expect([...document.querySelectorAll('.steptitle button')].map((t) => t.textContent?.trim())).toEqual(['Revert in my draft…', 'Undo']);
    app.requests = [];
    unmount(c);
  });
  it('Your changes: layout changes: areas’ characters apart, the rest (box sizes, page center) under Layout', () => {
    app.lineSvgs = {}; app.requests = [];
    const d0 = { version: 2, center: { x: 500, y: 300 }, layouts: [],
      areas: { a: { size: [350, 350], glyphs: ['g1'] }, b: { size: [350, 350], glyphs: [] } } } as unknown as Design;
    const d1 = JSON.parse(JSON.stringify(d0)) as Design;
    d1.areas.a.size = [370, 350]; d1.areas.b.glyphs.push('g1'); d1.center.x = 510;
    const b = makeBundle({ design: d1, typing: {}, svgs: {}, baseDesign: d0, baseTyping: {}, baseSvgs: {}, base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
    const c = mount(ReviewView, { target: document.body, props: { bundle: b, mode: 'mine', name: 'You' } });
    flushSync();
    expect([...document.querySelectorAll('h3')].map((h) => h.textContent?.replace(/\s+/g, ' ').trim()).filter((t) => /^(Area|Layout)/.test(t ?? '')))
      .toEqual(['Area: edit character assigned to areas 1', 'Layout 2']);
    unmount(c);
  });
  it('Your changes: reverting a sent change asks first, says the review goes on, and offers to email the maintainer', () => {
    const row = (latin: string) => ({ md_7: { vert_variant: '', common: '7', latin, latin_alt: '', simplified: '七', traditional: '', pinyin: '' } });
    app.lineSvgs = {};
    const mk = (latin: string) => makeBundle({ design, typing: row(latin), svgs: {}, baseDesign: design, baseTyping: row(''),
      baseSvgs: {}, base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
    const s = snapshot(mk('qi'), {}, ['spelling:md_7']);
    app.requests = [{ id: 'r1', title: 'Hui', status: 'in_candidate', release: '4.000', decisions: { 'spelling:md_7': 'keep' }, created_at: '2026-12-10T10:00:00Z', bundle: s.bundle, item_ids: s.itemIds } as unknown as ChangeRequest];
    const c = mount(ReviewView, { target: document.body, props: { bundle: mk('qi'), mode: 'mine', name: 'You' } });
    flushSync();
    const btn = (t: string) => [...document.querySelectorAll<HTMLButtonElement>('.item button')].find((b) => b.textContent?.trim() === t);
    expect(btn('Undo this change')).toBeUndefined();
    btn('Revert in my draft…')!.click(); flushSync();
    const banner = document.querySelector('.item .banner')!;
    expect(banner.textContent).toContain('“Hui” is in the 4.000 release candidate');
    expect(banner.textContent).toContain('won\'t take it out of the release');
    const mail = banner.querySelector('a')!;
    expect(mail.textContent).toBe('hi@jianzipufont.com');
    expect(mail.getAttribute('href')).toMatch(/^mailto:hi@jianzipufont\.com\?subject=/);
    btn('Cancel')!.click(); flushSync();
    expect(document.querySelector('.item .banner')).toBeNull();
    app.requests = [];
    unmount(c);
  });
  it('Your changes: a change the maintainer rejected is back in the current draft, marked Declined', () => {
    const row = (latin: string) => ({ md_7: { vert_variant: '', common: '7', latin, latin_alt: '', simplified: '七', traditional: '', pinyin: '' } });
    app.lineSvgs = {};
    const mk = (latin: string) => makeBundle({ design, typing: row(latin), svgs: {}, baseDesign: design, baseTyping: row(''),
      baseSvgs: {}, base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
    const s = snapshot(mk('qi'), {}, ['spelling:md_7']);
    app.requests = [{ id: 'r1', title: 'Hui', status: 'released', release: '4.000', decisions: { 'spelling:md_7': 'skip' }, created_at: '2026-12-10T10:00:00Z', bundle: s.bundle, item_ids: s.itemIds } as unknown as ChangeRequest];
    const c = mount(ReviewView, { target: document.body, props: { bundle: mk('qi'), mode: 'mine', name: 'You' } });
    flushSync();
    expect([...document.querySelectorAll('.item .ihead .pill')].map((p) => p.textContent)).toEqual(['Declined in “Hui”']);
    // not held: it's to send again, and plain Undo puts it back the way the font has it
    expect([...document.querySelectorAll('.item button')].map((b) => b.textContent?.trim())).toEqual(['Undo this change']);
    expect((document.querySelector('.head button.primary') as HTMLButtonElement).disabled).toBe(false);
    app.requests = [];
    unmount(c);
  });
  it('Release\'s Preview: the changes against your Builder, the one changed here beside yours, but nothing to pick or apply', () => {
    const font = { md_a: SVG('M0 0h5v5z'), md_b: SVG('M0 0h6v6z') };
    app.lineSvgs = font;
    app.design = design; app.typing = {};
    // md_a: the request changed it, and so did your Builder since (changed here); md_b: only the request
    app.svgs = { md_a: SVG('M3 3h5v5z'), md_b: SVG('M0 0h6v6z') };
    const req = makeBundle({ design, typing: {}, svgs: { md_a: SVG('M1 1h5v5z'), md_b: SVG('M1 1h6v6z') }, baseDesign: design, baseTyping: {},
      baseSvgs: font, base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
    const c = mount(ReviewView, { target: document.body, props: { bundle: req, mode: 'owner', name: 'Nancy', preview: true } });
    flushSync();
    expect([...document.querySelectorAll('.ihead .key')].map((k) => k.textContent)).toEqual(['md_a', 'md_b']);
    const pills = [...document.querySelectorAll('.item')].map((it) => [...it.querySelectorAll('.ihead .pill')].map((p) => p.textContent?.trim()));
    expect(pills).toEqual([['changed here since'], []]);
    expect(captions().slice(0, 3)).toEqual(['Before', 'The request', 'Your Builder now']);
    // only looking: no Approve / Reject, no picking a side, no Apply
    const buttons = [...document.querySelectorAll('button')].map((b) => b.textContent?.trim());
    for (const t of ['Approve', 'Reject', 'Approve all', 'Reject all', "Use Nancy's", "Keep your Builder's"]) expect(buttons).not.toContain(t);
    expect(document.querySelector('.applybar')).toBeNull();
    expect(document.querySelector('.pickrow')).toBeNull();
    unmount(c);
  });
  describe('By glyph', () => {
    // a Change Request adding md_n (drawing, spelling, a place in area a), changing md_o's drawing, and a word type's label
    const row = { vert_variant: '', common: '', latin: 'nn', latin_alt: '', simplified: '你', traditional: '', pinyin: '' };
    const d0 = { version: 2, center: { x: 500, y: 300 }, areas: { a: { label: 'Left', size: [350, 350], glyphs: ['md_o'] } },
      layouts: [{ name: 'w', label: 'Word', slots: [], relationships: [] }] } as unknown as Design;
    const d1 = JSON.parse(JSON.stringify(d0)) as Design;
    d1.areas.a.glyphs.push('md_n'); (d1.layouts[0] as unknown as { label: string }).label = 'Word 2';
    const font = { md_o: SVG('M0 0h5v5z') };
    const mk = () => makeBundle({ design: d1, typing: { md_n: row }, svgs: { ...font, md_o: SVG('M1 1h5v5z'), md_n: SVG('M0 0h9v9z') },
      baseDesign: d0, baseTyping: {}, baseSvgs: font, base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
    const list = () => [...document.querySelectorAll('.glist ul .gli')].map((b) => b.querySelector('.key')?.textContent);
    const parts = () => [...document.querySelectorAll('.gdetail .ihead .part')].map((p) => p.textContent);
    const button = (t: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === t)!;
    beforeEach(() => {
      localStorage.removeItem('jzp-review-by'); localStorage.removeItem('jzp-review-list');
      app.lineSvgs = font; app.design = d0; app.typing = {}; app.svgs = font; app.requests = [];
    });

    it('lists each glyph once, with everything about it together, and the rest under Other changes', () => {
      let choices: Record<string, 'keep' | 'skip'> = {};
      const c = mount(ReviewView, { target: document.body, props: { bundle: mk(), mode: 'decide', name: 'Mei', get choices() { return choices; }, set choices(v) { choices = v; } } });
      flushSync();
      expect(button('By glyph').getAttribute('aria-pressed')).toBe('true');
      expect(list()).toEqual(['md_n', 'md_o']);
      expect(document.querySelector('.gfind')?.textContent).toContain('2 glyphs');
      // nothing decided yet
      expect([...document.querySelectorAll('.glist .gst')].map((x) => x.textContent)).toEqual(['Undecided · 3', 'Undecided · 1']);
      expect(document.querySelector('.applybar .counts')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Approved 0 · Rejected 0 · Feedback 0 · Undecided 5');
      // the first glyph is open: its drawing, how it's typed, its area, then words drawn with what's kept
      expect(parts()).toEqual(['Drawing', 'Character entry', 'Area · Left', 'Words']);
      expect(document.querySelector('.ghead')?.textContent).toContain('typed nn');
      expect((document.querySelector('.gdetail .words input') as HTMLInputElement).value).toBe('nn shang,nn,xia');
      // Reject on the glyph rejects all of it; the list says so
      button('Reject', document.querySelector('.ghead')!).click(); flushSync();
      expect(choices).toEqual({ 'glyph:md_n': 'skip', 'spelling:md_n': 'skip', 'design:member:a:md_n': 'skip' });   // only what's decided
      expect(document.querySelector('.glist .gli .gst')?.textContent).toBe('Rejected · 3');
      // one part approved again: the glyph is approved in part
      button('Approve', document.querySelectorAll('.gdetail .item')[1]).click(); flushSync();
      expect(document.querySelector('.glist .gli .gst')?.textContent).toBe('Approved 1 of 3');
      // Next, then Other changes: only the kinds that have some
      button('Next').click(); flushSync();
      expect(document.querySelector('.ghead .key')?.textContent).toBe('md_o');
      expect(parts()).toEqual(['Drawing', 'Words']);
      expect(document.querySelector('.others')?.textContent).toContain('Layout 1');
      (document.querySelector('.others') as HTMLButtonElement).click(); flushSync();
      expect([...document.querySelectorAll('.gdetail h3')].map((h) => h.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['Layout 1']);
      unmount(c);
    });
    it('decide: a note, an example, the glyphs looked at; Save decisions + email… hands over the ticked glyphs only', async () => {
      const notes = box<Record<string, string>>({}), seen = box<string[]>([]), examples = box<Record<string, string>>({});
      let got: unknown = null, gotD: unknown = null;
      const c = mount(ReviewView, { target: document.body, props: { bundle: mk(), mode: 'decide', name: 'Mei',
        get notes() { return notes.v; }, set notes(v) { notes.v = v!; }, get seen() { return seen.v; }, set seen(v) { seen.v = v!; },
        get examples() { return examples.v; }, set examples(v) { examples.v = v!; },
        ondecide: (d: unknown, s: unknown) => { got = s; gotD = d; } } });
      flushSync();
      expect(seen.v).toEqual(['md_n']);                               // the glyph open counts as looked at
      expect(document.querySelector('.gfind')?.textContent).toContain('2 glyphs · 1 unread');
      expect(document.querySelectorAll('.glist .unseen')).toHaveLength(1);
      const ta = document.querySelector('.gdetail .note textarea') as HTMLTextAreaElement;
      ta.value = 'Too thin'; ta.dispatchEvent(new Event('input', { bubbles: true })); flushSync();
      expect(notes.v).toEqual({ md_n: 'Too thin' });
      expect(document.querySelector('.glist .hasnote')).not.toBeNull();
      // the Words tester's After: Add example to email puts its words on the glyph's card
      const tick = [...document.querySelectorAll('.gdetail .emailopt input')][0] as HTMLInputElement;
      tick.click(); flushSync();
      expect(examples.v).toEqual({ md_n: 'nn shang,nn,xia' });
      button('Approve', document.querySelectorAll('.gdetail .item')[0]).click(); flushSync();  // its drawing (and with it the rest of a new glyph)
      button('Reject', document.querySelectorAll('.gdetail .item')[1]).click(); flushSync();   // its character entry
      expect(document.querySelector('.glist .gst')?.textContent).toBe('Approved 2 of 3');
      // Feedback on md_o: undecided, with feedback to give; Undecided takes it back
      button('Next').click(); flushSync();
      button('Feedback', document.querySelector('.ghead')!).click(); flushSync();
      expect([...document.querySelectorAll('.glist .gst')].map((x) => x.textContent?.trim())).toEqual(['Approved 2 of 3', 'Feedback · 1']);
      expect(document.querySelector('.applybar .counts')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Approved 2 · Rejected 1 · Feedback 1 · Undecided 1');
      button('Undecided', document.querySelector('.ghead')!).click(); flushSync();
      expect(document.querySelectorAll('.glist .gst')[1].textContent?.trim()).toBe('Undecided · 1');
      button('Feedback', document.querySelector('.ghead')!).click(); flushSync();
      button('Previous').click(); flushSync();
      // tick md_n only: Save decisions + email… takes it, and md_o and the other changes stay as they are
      (document.querySelector('.glist li .tick input') as HTMLInputElement).click(); flushSync();
      expect(document.querySelector('.tickall')?.textContent).toContain('1 selected');
      button('Save decisions + email…').click(); flushSync();
      await vi.waitFor(() => expect(got).not.toBeNull());
      expect(gotD).toEqual({ 'glyph:md_n': 'keep', 'spelling:md_n': 'skip', 'design:member:a:md_n': 'keep' });
      const s = got as { glyphs: { glyph: string; note: string; parts: { title: string; kept: boolean }[] }[]; others: { title: string; kept: boolean }[]; kept: number; total: number };
      expect(s.glyphs.map((x) => x.glyph)).toEqual(['md_n']);
      expect(s.glyphs[0].note).toBe('Too thin');
      expect((s.glyphs[0] as { example?: string }).example).toBe('nn shang,nn,xia');
      expect(s.glyphs[0].parts).toEqual([{ title: 'Drawing', kept: true }, { title: 'Character entry', kept: false, cells: expect.any(Array) }, { title: 'Area · Left', kept: true, area: 'Left' }]);
      expect(s.others).toEqual([]);
      expect([s.kept, s.total, (s as { rest?: number }).rest]).toEqual([2, 5, 2]);      // md_o and the word type still undecided
      // nothing ticked: it takes everything, the undecided as Still deciding
      button('Clear').click(); flushSync();
      got = null;
      button('Save decisions + email…').click(); flushSync();
      await vi.waitFor(() => expect(got).not.toBeNull());
      const all = got as typeof s;
      expect(all.glyphs.map((x) => x.glyph)).toEqual(['md_n', 'md_o']);
      expect(all.glyphs[1].parts).toEqual([{ title: 'Drawing', kept: false, open: true, feedback: true }]);
      expect(gotD).toMatchObject({ 'glyph:md_o': null });                                 // feedback stays undecided on the request
      expect(all.others).toEqual([{ title: 'Word type · Word 2', kept: false, open: true }]);
      unmount(c);
    });
    it('decide: each of the Other changes has a note of its own, which goes with it in the email', async () => {
      const notes = box<Record<string, string>>({}), edited = box(false), drafted = box<object>({ picks: {}, notes: {}, examples: {}, seen: [] });
      let got: { others: object[]; otherNote: string; glyphs: { glyph: string }[]; emailed: Record<string, string> } | null = null;
      const c = mount(ReviewView, { target: document.body, props: { bundle: mk(), mode: 'decide', name: 'Mei', emailed: {}, get drafted() { return drafted.v as never; },
        get notes() { return notes.v; }, set notes(v) { notes.v = v!; }, get edited() { return edited.v; }, set edited(v) { edited.v = v; }, ondecide: (_d: unknown, s: unknown) => { got = s as typeof got; } } });
      const other = () => document.querySelector('.others') as HTMLButtonElement;
      flushSync(); other().click(); flushSync();
      const tas = document.querySelectorAll<HTMLTextAreaElement>('.gdetail .note textarea');
      expect([...tas].map((x) => x.getAttribute('aria-label'))).toEqual(['Your note on Word type · Word 2']);       // none on all of them
      tas[0].value = 'Too tight'; tas[0].dispatchEvent(new Event('input', { bubbles: true })); flushSync();
      const id = Object.keys(notes.v)[0];
      expect(notes.v).toEqual({ [id]: 'Too tight' });
      expect(id).toMatch(/^design:/);
      expect(edited.v).toBe(true);
      expect(other().textContent).toContain('Unsaved');
      expect(other().querySelector('.hasnote')).not.toBeNull();
      drafted.v = { picks: {}, notes: { ...notes.v }, examples: {}, seen: [] }; flushSync();
      expect(edited.v).toBe(false);
      (document.querySelector('.otherrow .tick input') as HTMLInputElement).click(); flushSync();
      button('Save decisions + email…').click(); flushSync();
      await vi.waitFor(() => expect(got).not.toBeNull());
      expect(got!.glyphs).toEqual([]);
      expect(got!.others).toEqual([{ title: 'Word type · Word 2', kept: false, open: true, note: 'Too tight' }]);
      expect(got!.emailed['']).toContain('Too tight');                   // told, so a changed note is something new to email
      unmount(c);
      // a saved note on one isn't taken for a glyph's, and one on all of them, from before, still shows
      const c2 = mount(ReviewView, { target: document.body, props: { bundle: mk(), mode: 'decide', name: 'Mei', notes: { [id]: 'Too tight', '': 'All fine' } } });
      flushSync();
      expect([...document.querySelectorAll('.glist ul .key')].map((x) => x.textContent)).toEqual(['md_n', 'md_o']);
      other().click(); flushSync();
      expect([...document.querySelectorAll<HTMLTextAreaElement>('.gdetail .note textarea')].map((x) => x.value)).toEqual(['All fine', 'Too tight']);
      unmount(c2);
    });
    it('decide: a glyph your Builder changed too says Conflict under what you decided', () => {
      app.svgs = { md_o: SVG('M2 2h5v5z') };                          // changed here since, another way
      const c = mount(ReviewView, { target: document.body, props: { bundle: mk(), mode: 'decide', name: 'Mei' } });
      flushSync();
      const states = () => [...document.querySelectorAll('.glist .gsts')].map((x) => [...x.querySelectorAll('.gst')].map((y) => y.textContent?.trim()));
      expect(states()).toEqual([['Undecided · 3'], ['Undecided · 1', 'Conflict']]);
      button('Next').click(); flushSync();
      button('Feedback', document.querySelector('.ghead')!).click(); flushSync();
      expect(states()[1]).toEqual(['Feedback · 1', 'Conflict']);
      unmount(c);
    });
    it('decide: bold is unsaved: a pick, a note, an example or a mark as unread, until your draft is saved with it', () => {
      const v = { choices: box<Record<string, string>>({}), notes: box<Record<string, string> | null>({}), examples: box<Record<string, string> | null>({}), seen: box<string[] | null>([]), edited: box(false) };
      const drafted = box<object | null>(null);
      const props = { bundle: mk(), mode: 'decide', name: 'Mei', decisions: { 'glyph:md_o': 'keep' }, saved: { 'glyph:md_o': 'keep' }, ondraft: () => {}, get drafted() { return drafted.v; } };
      for (const [k, b] of Object.entries(v)) Object.defineProperty(props, k, { enumerable: true, get: () => b.v, set: (x) => { (b as { v: unknown }).v = x; } });
      const c = mount(ReviewView, { target: document.body, props: props as never });
      flushSync();
      const lines = () => [...document.querySelectorAll('.glist ul .gname')].map((x) => [x.classList.contains('pending'), x.querySelector('.sv')?.textContent?.trim() ?? '']);
      const head = (t: string) => { button(t, document.querySelector('.ghead')!).click(); flushSync(); };
      const save = () => { drafted.v = { picks: { ...v.choices.v }, notes: { ...v.notes.v }, examples: { ...v.examples.v }, seen: [...v.seen.v!] }; flushSync(); };
      expect(lines()).toEqual([[false, ''], [false, 'Decided']]);        // opening a glyph is no change
      expect(v.edited.v).toBe(false);
      head('Reject');
      expect(lines()[0]).toEqual([true, 'Unsaved']);
      expect(v.edited.v).toBe(true);
      save();
      expect(lines()).toEqual([[false, 'Decided'], [false, 'Decided']]);
      expect(v.edited.v).toBe(false);
      head('Undecided');                                               // taken back: the draft still has Reject
      expect(lines()[0]).toEqual([true, 'Unsaved']);
      head('Feedback'); save();                                        // not decided, and not emailed: nothing to say
      expect(lines()[0]).toEqual([false, '']);
      v.notes.v = { md_n: 'Too thin' }; flushSync();
      expect(lines()).toEqual([[true, 'Unsaved'], [false, 'Decided']]);
      save();
      expect(lines()[0]).toEqual([false, '']);
      v.examples.v = { md_n: 'cao' }; flushSync();
      expect(lines()[0]).toEqual([true, 'Unsaved']);
      save(); head('Mark as unread');
      expect(lines()[0]).toEqual([true, 'Unsaved']);
      head('Mark as read');
      expect(lines()[0]).toEqual([false, '']);
      button('Next').click(); flushSync(); head('Undecided');          // the request says approved
      expect(lines()[1]).toEqual([true, 'Unsaved']);
      save();
      expect(lines()[1]).toEqual([false, '']);
      unmount(c);
    });
    it('decide: the email gets the drawing of a glyph whose spelling alone changed too', async () => {
      const font = { md_7: SVG('M7 7h7v7z') }, row = (latin: string) => ({ md_7: { latin } }) as never;
      app.lineSvgs = font;
      const bundle = makeBundle({ design, typing: row('qi7'), svgs: font, baseDesign: design, baseTyping: row('qi'), baseSvgs: font, base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
      let sum: { glyphs: { glyph: string; svg: string | null }[] } | null = null;
      const c = mount(ReviewView, { target: document.body, props: { bundle, mode: 'decide', name: 'Mei', ondecide: (_d: unknown, s: unknown) => { sum = s as typeof sum; } } });
      flushSync();
      button('Approve', document.querySelector('.ghead')!).click(); flushSync();
      button('Save decisions + email…').click(); flushSync();
      expect(button('Writing the email…').disabled).toBe(true);        // it can take a few seconds
      await vi.waitFor(() => expect(sum).not.toBeNull());
      await vi.waitFor(() => expect(button('Save decisions + email…').disabled).toBe(false));
      expect(sum!.glyphs.map((x) => [x.glyph, x.svg])).toEqual([['md_7', font.md_7]]);
      unmount(c);
    });
    it('decide: Try in Build & test asks the page first, which knows of unsaved changes', () => {
      const beforeTry = vi.fn();
      const c = mount(ReviewView, { target: document.body, props: { bundle: mk(), mode: 'decide', name: 'Mei', beforeTry } });
      flushSync();
      button('Try in Build & test').click(); flushSync();
      expect(beforeTry).toHaveBeenCalledOnce();
      expect(typeof beforeTry.mock.calls[0][0]).toBe('function');
      unmount(c);
    });
    it('decide: Select all, and Reviewed, not emailed: a decision, Feedback or a note the emails have not said', async () => {
      let sum: { emailed?: Record<string, string> } | null = null;
      const open = (p: object) => { const c = mount(ReviewView, { target: document.body, props: { bundle: mk(), mode: 'decide', name: 'Mei', decisions: { 'glyph:md_o': 'keep' }, saved: { 'glyph:md_o': 'keep' }, ondecide: (_d: unknown, s: { emailed?: Record<string, string> }) => { sum = s; }, ...p } }); flushSync(); return c; };
      const ticks = () => [...document.querySelectorAll<HTMLInputElement>('.tick input')].map((x) => x.checked);
      const reviewed = () => button('Reviewed, not emailed');
      const labels = () => [...document.querySelectorAll('.glist ul .gname')].map((x) => x.querySelector('.sv')?.textContent?.trim() ?? '');
      // md_o was saved without an email
      let c = open({});
      expect(labels()).toEqual(['', 'Decided']);
      reviewed().click(); flushSync();
      expect(ticks()).toEqual([false, true, false]);
      document.querySelector<HTMLInputElement>('.tickall input')!.click(); flushSync();
      expect(ticks()).toEqual([true, true, true]);
      button('Feedback', document.querySelector('.ghead')!).click(); flushSync();
      reviewed().click(); flushSync();
      expect(ticks()).toEqual([true, true, false]);
      button('Save decisions + email…').click(); flushSync();
      await vi.waitFor(() => expect(sum).not.toBeNull());
      const emailed = sum!.emailed!;
      expect(Object.keys(emailed)).toEqual(['md_n', 'md_o']);
      unmount(c);
      // the next round: both have gone, until something about one changes
      const fbk = { 'glyph:md_n': 'feedback', 'spelling:md_n': 'feedback', 'design:member:a:md_n': 'feedback', 'glyph:md_o': 'keep' };
      c = open({ decisions: fbk, emailed, drafted: { picks: fbk, notes: {}, examples: {}, seen: [] } });
      expect(labels()).toEqual(['Emailed', 'Emailed']);                  // Feedback too
      expect(reviewed().disabled).toBe(true);
      button('Reject', document.querySelector('.ghead')!).click(); flushSync();
      reviewed().click(); flushSync();
      expect(ticks()).toEqual([true, false, false]);
      expect(labels()).toEqual(['Unsaved', 'Emailed']);
      unmount(c);
      // changed and saved since its email: not emailed as it is now
      const no = { ...fbk, 'glyph:md_n': 'skip', 'spelling:md_n': 'skip', 'design:member:a:md_n': 'skip' };
      c = open({ decisions: no, emailed, drafted: { picks: no, notes: {}, examples: {}, seen: [] } });
      expect(labels()).toEqual(['Decided', 'Emailed']);
      unmount(c);
      // emailed before this was kept: what's saved on the request counts as gone
      c = open({ decisions: fbk, emailed: null });
      reviewed().click(); flushSync();
      expect(ticks()).toEqual([true, false, false]);
      unmount(c);
    });
    it('decide: the filters show the glyphs asked for, and the open one stays until another is opened', () => {
      const seen = box<string[] | null>(['md_o']);
      const picks = { 'glyph:md_n': 'feedback', 'glyph:md_o': 'keep' } as const;
      const c = mount(ReviewView, { target: document.body, props: { bundle: mk(), mode: 'decide', name: 'Mei', decisions: picks, emailed: {}, notes: { md_n: 'too thin' },
        drafted: { picks, notes: { md_n: 'too thin' }, examples: {}, seen: ['md_o'] }, get seen() { return seen.v; }, set seen(x) { seen.v = x; } } });
      flushSync();
      const face = () => document.querySelector<HTMLButtonElement>('.filterface')!;
      const boxes = () => [...document.querySelectorAll<HTMLLabelElement>('.filtermenu label')];
      const pick = (t: string) => { boxes().find((x) => x.textContent?.trim().startsWith(t))!.querySelector('input')!.click(); flushSync(); };
      expect(boxes()).toEqual([]);
      expect(face().textContent?.trim()).toBe('Filter');
      face().click(); flushSync();
      const names = () => [...document.querySelectorAll('.glist ul .gli .key')].map((x) => x.textContent?.trim());
      expect(boxes().map((x) => x.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['Unread 1', 'Undecided 1', 'Approved 1', 'Rejected 0', 'Feedback 1',
        'Unsaved 0', 'Saved, not emailed 2', 'Emailed 0', 'With a note 1', 'Conflicts 0', 'Needs another glyph 0', 'Wrong box size 0', 'Tiny drawing change 0', 'No visible change 0']);
      expect(button('Conflicts 0')).toBeUndefined();                     // By kind's own filter isn't here
      pick('Approved');
      expect(names()).toEqual(['md_o']);
      expect(document.querySelector('.ghead')?.textContent).toContain('not in the list shown');
      document.querySelector<HTMLInputElement>('.tickall input')!.click(); flushSync();      // Select all: the ones shown
      pick('Feedback');                                                  // of a kind: either
      expect(names()).toEqual(['md_n', 'md_o']);
      pick('With a note');                                               // another kind: both
      expect(names()).toEqual(['md_n']);
      expect(document.querySelector('.tickall')?.textContent).toContain('1 selected, 1 not shown');
      expect(face().textContent?.trim()).toBe('Filter · 3');
      button('Clear filters').click(); flushSync();
      expect(names()).toEqual(['md_n', 'md_o']);
      pick('Approved');
      button('Next').click(); flushSync();                               // from one not shown to the first shown
      expect(document.querySelector('.ghead .key')?.textContent).toBe('md_o');
      button('Reject', document.querySelector('.ghead')!).click(); flushSync();
      expect(names()).toEqual(['md_o']);                                 // no longer approved, but open
      pick('Rejected'); pick('Approved'); pick('Unread');
      expect(names()).toEqual([]);
      pick('Rejected');
      expect(names()).toEqual(['md_n']);
      document.querySelector<HTMLButtonElement>('.glist ul .gli')!.click(); flushSync();
      expect(seen.v).toContain('md_n');
      expect(names()).toEqual(['md_n']);                                 // read now, but open
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); flushSync();
      expect(boxes()).toEqual([]);                                       // a click elsewhere closes the menu, the filter stays on
      expect(face().textContent?.trim()).toBe('Filter · 1');
      unmount(c);
    });
    it('decide: Mark as unread puts only the dot back, on the open glyph or the ticked; opening it again takes it off', () => {
      const seen = box<string[] | null>([]);
      const props = { bundle: mk(), mode: 'decide' as const, name: 'Mei', get seen() { return seen.v; }, set seen(x) { seen.v = x; } };
      let c = mount(ReviewView, { target: document.body, props });
      flushSync();
      const dots = () => [...document.querySelectorAll('.glist ul .gli')].map((x) => !!x.querySelector('.unseen'));
      const rows = () => [...document.querySelectorAll<HTMLButtonElement>('.glist ul .gli')];
      expect(dots()).toEqual([false, true]);                             // the first is open
      button('Reject', document.querySelector('.ghead')!).click(); flushSync();
      button('Mark as unread').click(); flushSync();
      expect(dots()).toEqual([true, true]);
      expect(rows()[0].querySelector('.gst')?.textContent?.trim()).toBe('Rejected · 3');   // its decisions stay
      button('Mark as read').click(); flushSync();
      expect(dots()).toEqual([false, true]);
      button('Mark as unread').click(); flushSync();
      rows()[0].click(); flushSync();                                   // clicked in the list, though it's open
      expect(dots()).toEqual([false, true]);
      rows()[1].click(); flushSync();
      document.querySelector<HTMLInputElement>('.tickall input')!.click(); flushSync();
      button('Mark as unread', document.querySelector('.tickall')!).click(); flushSync();
      expect(dots()).toEqual([true, true]);
      expect(button('Clear')).toBeUndefined();                          // nothing ticked any more
      rows()[1].click(); flushSync();
      unmount(c);
      c = mount(ReviewView, { target: document.body, props }); flushSync();   // coming back: the first opens by itself, still unread
      expect(dots()).toEqual([true, false]);
      unmount(c);
    });
    it('decide: one marked as unread is not reviewed, so Reviewed, not emailed leaves it out; there is no Mark unreviewed', () => {
      const seen = box<string[] | null>([]);
      const c = mount(ReviewView, { target: document.body, props: { bundle: mk(), mode: 'decide', name: 'Mei', get seen() { return seen.v; }, set seen(x) { seen.v = x; } } });
      flushSync();
      button('Reject', document.querySelector('.ghead')!).click(); flushSync();
      expect(button('Reviewed, not emailed').disabled).toBe(false);
      button('Mark as unread').click(); flushSync();
      expect(button('Reviewed, not emailed').disabled).toBe(true);
      document.querySelector<HTMLInputElement>('.tickall input')!.click(); flushSync();
      expect(button('Mark unreviewed')).toBeUndefined();
      unmount(c);
    });
    it('a glossary row goes with the new glyphs in it, as one change; one about no glyph changed here is under Other changes', async () => {
      const layout = { groups: [{ id: 'g', title: 'G', sections: ['s'] }], sections: { s: { id: 's', title: 'Notes' } } };
      const word = (w: string, glyphs: string[]) => ({ word: w, glyphs });
      const b = makeBundle({ design: d0, typing: {}, svgs: { ...font, md_n: SVG('M0 0h9v9z'), md_p: SVG('M0 0h8v8z') }, baseDesign: d0, baseTyping: {}, baseSvgs: font,
        glossary: { s: [{ glyph: 'md_o', meaning: 'new words' }, word('foobar', ['md_n', 'md_p', 'md_o']), word('foo', ['md_n']), word('old', ['md_o', 'md_q'])] },
        baseGlossary: { s: [{ glyph: 'md_o', meaning: 'old words' }] }, glossaryLayout: layout, baseGlossaryLayout: layout,
        base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
      let sum: { glyphs: { glyph: string }[]; kept: number; total: number; emailed?: Record<string, string> } | null = null, dec: Record<string, string | null> = {};
      const c = mount(ReviewView, { target: document.body, props: { bundle: b, mode: 'decide', name: 'Mei', ondecide: (d, s) => { dec = d; sum = s; } } });
      flushSync();
      expect(list()).toEqual(['md_n', 'md_p']);
      expect(parts()).toEqual(['Drawing', 'Glossary row · foobar', 'Glossary row · foo', 'Words']);
      expect([...document.querySelectorAll('.sharedrow')].map((x) => x.textContent?.replace(/\s+/g, ' ').trim()))
        .toEqual(["Contains multiple new characters: md_n, md_p. It's one change: what you set here applies under each of them."]);
      // deciding it under one decides it under the other, which isn't reviewed for that
      const rowCard = () => [...document.querySelectorAll('.gdetail .item')].find((x) => x.textContent?.includes('foobar'))!;
      button('Approve', rowCard()).click(); flushSync();
      button('md_p', document.querySelector('.sharedrow')!).click(); flushSync();
      expect(document.querySelector('.ghead .key')?.textContent).toBe('md_p');
      expect(button('Approve', rowCard()).classList.contains('on')).toBe(true);
      expect(document.querySelectorAll('.glist .gst')[1].textContent?.trim()).toBe('1 of 2 decided');
      expect(document.querySelectorAll('.glist ul .gname')[1].querySelector('.sv')?.textContent?.trim()).toBe('Unsaved');   // the one change, listed under both
      button('Reject', rowCard()).click(); flushSync();
      button('Previous').click(); flushSync();
      expect(button('Reject', rowCard()).classList.contains('on')).toBe(true);
      // saving one glyph takes the row along, once
      button('Approve', document.querySelector('.ghead')!).click(); flushSync();
      button('Reviewed, not emailed').click(); flushSync();
      button('Save decisions + email…').click(); flushSync();
      await vi.waitFor(() => expect(sum).not.toBeNull());
      expect(sum!.glyphs.map((x) => x.glyph)).toEqual(['md_n']);
      expect(dec).toEqual({ 'glyph:md_n': 'keep', 'glossary-row:s:w:foobar': 'keep', 'glossary-row:s:w:foo': 'keep' });
      expect([sum!.kept, sum!.total]).toEqual([3, 6]);
      // the rest of the glossary: a character that was there already
      (document.querySelector('.gli.others') as HTMLButtonElement).click(); flushSync();
      const other = document.querySelector('.gdetail')!.textContent!;
      expect(document.querySelectorAll('.gdetail .item').length).toBe(2);
      expect(other).toContain('md_o');
      expect(other).toContain('old');
      expect(other).not.toContain('foobar');
      unmount(c);
    });
    it("says what an approved entry, place or glossary row waits for when its new glyph isn't approved with it", () => {
      const layout = { groups: [{ id: 'g', title: 'G', sections: ['s'] }], sections: { s: { id: 's', title: 'Notes' } } };
      const b = makeBundle({ design: d1, typing: { md_n: row }, svgs: { ...font, md_n: SVG('M0 0h9v9z') }, baseDesign: d0, baseTyping: {}, baseSvgs: font,
        glossary: { s: [{ glyph: 'md_n', meaning: 'words' }] }, baseGlossary: { s: [] }, glossaryLayout: layout, baseGlossaryLayout: layout,
        base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
      const c = mount(ReviewView, { target: document.body, props: { bundle: b, mode: 'decide', name: 'Mei' } });
      flushSync();
      const notes = () => [...document.querySelectorAll('.sharedrow')].map((x) => x.textContent?.trim());
      const card = (t: string) => [...document.querySelectorAll('.gdetail .item')].find((x) => x.querySelector('.part')?.textContent?.startsWith(t))!;
      button('Approve', document.querySelector('.ghead')!).click(); flushSync();
      expect(notes()).toEqual([]);
      for (const t of ['Character entry', 'Area', 'Glossary row']) expect(card(t)).toBeTruthy();
      button('Reject', card('Drawing')).click(); flushSync();             // takes the rest with it
      expect(notes()).toEqual([]);
      for (const t of ['Character entry', 'Area', 'Glossary row']) button('Approve', card(t)).click();
      flushSync();
      expect(notes()).toEqual([...Array(2).fill('Waits for its drawing: this goes into the font once a drawing of md_n is approved, here or in a later Change Request.'),
        'Shows as “Not yet available” on jianzipufont.com/vnext, without the rejected drawing, until a drawing of md_n is approved.']);
      button('Approve', card('Drawing')).click(); button('Reject', card('Character entry')).click(); flushSync();
      expect(notes()).toEqual(["Shows as “Not yet available” on jianzipufont.com/vnext until there's an approved way to type md_n."]);
      unmount(c);
    });
    it('decide: an entry whose vertical form is a new glyph here says so, and warns when approved without it', () => {
      const link = (v: string) => ({ md_o: { latin: 'o', vert_variant: v } }) as never;
      const b = makeBundle({ design: d1, typing: link('md_n'), svgs: { ...font, md_n: SVG('M0 0h9v9z') }, baseDesign: d0, baseTyping: link(''), baseSvgs: font,
        base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
      app.typing = link('');
      const c = mount(ReviewView, { target: document.body, props: { bundle: b, mode: 'decide', name: 'Mei' } });
      flushSync();
      const text = (s: string) => [...document.querySelectorAll(s)].map((x) => x.textContent?.replace(/\s+/g, ' ').trim());
      const open = (g: string) => { [...document.querySelectorAll<HTMLButtonElement>('.glist ul .gli')].find((x) => x.querySelector('.key')?.textContent === g)!.click(); flushSync(); };
      const head = (t: string) => { button(t, document.querySelector('.ghead')!).click(); flushSync(); };
      open('md_o');
      expect(text('.sharedrow')).toEqual(['Depends on md_n, a new glyph in this request (undecided).']);
      expect(document.querySelector('.lackbar')).toBeNull();
      head('Approve');
      expect(text('.needs span:not(.ic)')[0]).toBe("Needs md_n, a new glyph in this request: its drawing isn't approved. Until it is, this link is left out of the font.");
      expect(text('.lackbar')).toEqual(['1 approved glyph needs another']);
      expect(text('.glist .gsts').filter((t) => t?.includes('Needs another')).length).toBe(1);
      // the other way round, from the glyph it links to
      button('md_n', document.querySelector('.needs')!).click(); flushSync();
      expect(document.querySelector('.ghead .key')?.textContent).toBe('md_n');
      expect(text('.sharedrow')).toEqual(['The vertical form of md_o, whose Character entry links to it (approved).']);
      // drawn, but in no area
      head('Approve');
      button('Reject', [...document.querySelectorAll('.gdetail .item')].find((x) => x.querySelector('.part')?.textContent?.startsWith('Area'))!).click(); flushSync();
      open('md_o');
      expect(text('.needs span:not(.ic)')[0]).toContain("its place in an area isn't approved");
      button('Approve md_n too').click(); flushSync();
      expect(text('.sharedrow')).toEqual(['Depends on md_n, a new glyph in this request (approved).']);
      expect(document.querySelector('.needs, .lackbar')).toBeNull();
      // approved without the entry that links to it
      head('Undecided'); open('md_n');
      expect(text('.sharedrow')).toEqual(['The vertical form of md_o, whose Character entry links to it (undecided). The font uses it as that once the entry is approved too.']);
      app.typing = {};
      unmount(c);
    });
    it("a glossary row shows whole on each side, with that side's spellings, and marks the cells that changed", () => {
      const layout = { groups: [{ id: 'g', title: 'G', sections: ['s'] }], sections: { s: { title: 'Notes' } } };
      const sp = (latin: string, pinyin: string) => ({ latin, pinyin, simplified: '字' }) as never;
      const b = makeBundle({ design: d0, typing: { md_o: sp('new', 'zì') }, svgs: font, baseDesign: d0, baseTyping: { md_o: sp('old', 'zì') }, baseSvgs: font,
        glossary: { s: [{ glyph: 'md_o', meaning: 'Same start, **new** end' }, { glyph: 'md_q', meaning: 'added' }] },
        baseGlossary: { s: [{ glyph: 'md_o', meaning: 'Old words' }] }, glossaryLayout: layout, baseGlossaryLayout: layout,
        base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
      const was = app.design;
      app.design = d0;
      localStorage.setItem('jzp-review-by', 'kind');
      const c = mount(ReviewView, { target: document.body, props: { bundle: b, mode: 'decide', name: 'Mei' } });
      flushSync();
      const rows = (name: string) => [...[...document.querySelectorAll('.item')].find((x) => x.textContent?.includes(name) && x.querySelector('.def'))!.querySelectorAll('tbody tr')]
        .map((tr) => [...tr.children].map((x) => (x.classList.contains('chg') ? '*' : '') + x.textContent!.replace(/\s+/g, ' ').trim()));
      expect(rows('md_o')).toEqual([
        ['before', ':字', ':old', 'zì', ':字:old', ':old', 'Old words'],
        ['request', ':字', '*:new', 'zì', '*:字:new', '*:new', '*Same start, new end']]);
      expect(rows('md_q')[0]).toEqual(['before', 'none']);
      expect(rows('md_q')[1].at(-1)).toBe('added');
      unmount(c);
      app.design = was;
    });
    it('decide: a drawing whose box is not its area\'s size says so, on the drawing, in the list and in Filter', () => {
      const areas = { right: { label: 'Right', size: [660, 660], glyphs: ['lg_small', 'lg_fine'] } };
      const d = { ...design, areas } as unknown as Design;
      const big = SVG('M1 1h9v9z').replace('0 0 350 350', '0 0 660 660');
      const b = makeBundle({ design: d, typing: {}, svgs: { lg_small: SVG('M1 1h9v9z'), lg_fine: big }, baseDesign: d, baseTyping: {}, baseSvgs: {}, base: { commit: 'abc', design_hash: 'd', csv_hash: 'c' } });
      const c = mount(ReviewView, { target: document.body, props: { bundle: b, mode: 'decide', name: 'Mei' } });
      flushSync();
      const li = (g: string) => [...document.querySelectorAll('.glist ul li')].find((x) => x.textContent?.includes(g))!;
      expect(li('lg_small').textContent).toContain('Wrong box size');
      expect(li('lg_fine').textContent).not.toContain('Wrong box size');
      (li('lg_small').querySelector('.gli') as HTMLElement).click(); flushSync();
      expect(document.querySelector('.offbox')?.textContent).toMatch(/Its box is 350 × 350, but its area Right is 660 × 660\..* at 53% .*Scale to 660 × 660/);
      (li('lg_fine').querySelector('.gli') as HTMLElement).click(); flushSync();
      expect(document.querySelector('.offbox')).toBeNull();
      unmount(c);
    });
    it('the list resizes by its edge (arrow keys, Home puts it back), and the width is kept', () => {
      const go = () => { const c = mount(ReviewView, { target: document.body, props: { bundle: mk(), mode: 'decide', name: 'Mei' } }); flushSync(); return c; };
      const width = () => (document.querySelector('.bg') as HTMLElement).style.getPropertyValue('--list-w');
      const key = (k: string) => { document.querySelector('.vresize')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); flushSync(); };
      let c = go();
      expect(width()).toBe('min(280px, 50%)');
      key('ArrowRight'); key('ArrowRight');
      expect(width()).toBe('min(312px, 50%)');
      unmount(c); c = go();
      expect(width()).toBe('min(312px, 50%)');
      key('Home');
      expect(width()).toBe('min(280px, 50%)');
      unmount(c);
    });
    it('Find narrows the list by name or spelling; By kind is the list as before, and stays picked', () => {
      const c = mount(ReviewView, { target: document.body, props: { bundle: mk(), mode: 'decide', name: 'Mei' } });
      flushSync();
      const find = document.querySelector('.gfind input') as HTMLInputElement;
      find.value = '你'; find.dispatchEvent(new Event('input')); flushSync();
      expect(list()).toEqual(['md_n']);
      button('By kind').click(); flushSync();
      expect(document.querySelector('.glist')).toBeNull();
      expect([...document.querySelectorAll('h3')].map((h) => h.textContent?.replace(/\s+/g, ' ').trim()))
        .toEqual(['Glyph design 2', 'Character entry 1', 'Area: edit character assigned to areas 1', 'Layout 1', 'Glossary 0']);
      expect(localStorage.getItem('jzp-review-by')).toBe('kind');
      unmount(c);
    });
  });
});
