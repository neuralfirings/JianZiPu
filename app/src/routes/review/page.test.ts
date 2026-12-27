// Review › a Change Request: nothing in your review saves by itself, and every way out asks while something isn't saved.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Design } from '$lib/api';

type Nav = { type: string; to: { url: URL } | null; cancel: () => void };
const m = vi.hoisted(() => ({ before: null as ((n: unknown) => void) | null, goto: vi.fn(async (_to: string) => {}), load: vi.fn(), save: vi.fn(), all: vi.fn(), status: vi.fn(), decisions: vi.fn(), send: vi.fn() }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://x/review?request=r1'), state: {} } }));
vi.mock('$app/navigation', () => ({ beforeNavigate: (f: (n: unknown) => void) => { m.before = f; }, goto: m.goto, pushState: vi.fn(), replaceState: vi.fn() }));
vi.mock('$lib/reviewDrafts', async (o) => ({ ...(await o<object>()), loadReviewDraft: m.load, saveReviewDraft: m.save,
  drawGlyph: async () => ({ blob: new Blob(['x']), width: 1, height: 1 }) }));
vi.mock('$lib/requests', async (o) => ({ ...(await o<object>()), allRequests: m.all, statusNow: m.status, saveDecisions: m.decisions }));
vi.mock('$lib/feedback', async (o) => ({ ...(await o<object>()), sendUpdate: m.send }));
vi.mock('$lib/drafts', async (o) => ({ ...(await o<object>()), listDrafts: async () => [] }));
import Page from './+page.svelte';
import { makeBundle } from '$lib/bundle';
import { hosted } from '$lib/hosted.svelte';
import { app } from '$lib/state.svelte';

const SVG = (d: string) => `<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`;
const design = { version: 2, center: { x: 500, y: 300 }, areas: {}, layouts: [] } as unknown as Design;
const button = (t: string, within: ParentNode = document) => [...within.querySelectorAll('button')].find((b) => b.textContent?.trim() === t)!;
const click = async (t: string, within?: ParentNode) => { button(t, within).click(); await tick(); };
const tick = async () => { await new Promise((r) => setTimeout(r, 0)); flushSync(); };
const bold = () => document.querySelectorAll('.glist .pending').length;
const dialog = () => document.querySelector('[role=dialog]');
const link = () => { const n: Nav = { type: 'link', to: { url: new URL('http://x/glyphs?a=1') }, cancel: vi.fn() }; m.before!(n); flushSync(); return n; };
let c: ReturnType<typeof mount>;

beforeEach(async () => {
  localStorage.setItem('jzp-review-by', 'glyph');
  const font = { md_a: SVG('M0 0h5v5z') };
  const bundle = makeBundle({ design, typing: {}, svgs: { md_a: SVG('M1 1h5v5z') }, baseDesign: design, baseTyping: {}, baseSvgs: font, base: { commit: 'a', design_hash: 'd', csv_hash: 'c' } });
  m.all.mockResolvedValue([{ id: 'r1', author: 'u', author_name: 'Mei', title: 'Foo', notes: '', credit: '', bundle, item_ids: ['glyph:md_a'], base_commit: null, status: 'sent', decisions: {}, reply: '',
    release: null, created_at: '2026-12-10T10:00:00Z', updated_at: '', reviewed_at: null, released_at: null }]);
  m.load.mockResolvedValue(null);
  m.status.mockResolvedValue('sent');
  m.save.mockResolvedValue('2026-12-22T10:42:00Z');
  app.design = design; app.svgs = font; app.lineSvgs = font;
  hosted.client = {} as SupabaseClient; hosted.user = { id: 'me', email: 'me@x.com', name: 'Me' }; hosted.isAdmin = true;
  c = mount(Page, { target: document.body });
  flushSync();
  await vi.waitFor(() => { flushSync(); expect(document.querySelector('.ghead')).not.toBeNull(); });
});
afterEach(() => { unmount(c); document.body.innerHTML = ''; localStorage.clear(); vi.clearAllMocks(); vi.useRealTimers(); hosted.client = null; hosted.user = null; hosted.isAdmin = false; app.design = null; });

describe('a review saves only when asked', () => {
  it('a decision stays unsaved, and bold, until Save draft', async () => {
    vi.useFakeTimers();
    button('Reject', document.querySelector('.ghead')!).click(); flushSync();
    await vi.advanceTimersByTimeAsync(60_000); flushSync();
    expect(m.save).not.toHaveBeenCalled();
    vi.useRealTimers();
    expect(bold()).toBe(1);
    expect(document.querySelector('.applybar')?.textContent).toContain('Unsaved changes');
    await click('Save draft');
    expect(m.save).toHaveBeenCalledOnce();
    expect(m.save.mock.calls[0][2]).toMatchObject({ picks: { 'glyph:md_a': 'skip' }, seen: ['md_a'] });
    expect(bold()).toBe(0);
    expect(document.querySelector('.applybar')?.textContent).toContain('Draft saved');
    expect(link().cancel).not.toHaveBeenCalled();
  });
  it('leaving asks: Keep reviewing, Leave without saving, or Save draft; not when a glyph was only opened', async () => {
    expect(link().cancel).not.toHaveBeenCalled();
    await click('Reject', document.querySelector('.ghead')!);
    expect(link().cancel).toHaveBeenCalled();
    expect(dialog()?.textContent).toContain('You have unsaved changes on "Foo". Save draft keeps them for when you come back; only admins see it.');
    await click('Keep reviewing');
    expect(dialog()).toBeNull();
    expect(bold()).toBe(1);
    link();
    await click('Save draft', dialog()!);
    expect(m.save).toHaveBeenCalledOnce();
    expect(m.goto).toHaveBeenCalledWith('/glyphs?a=1');
  });
  it('Leave without saving saves nothing; the reply counts too', async () => {
    const t = document.querySelector<HTMLTextAreaElement>('#cr-reply')!;
    t.value = 'Thanks'; t.dispatchEvent(new Event('input', { bubbles: true })); flushSync();
    await click('All Change Requests');
    await click('Leave without saving');
    expect(m.save).not.toHaveBeenCalled();
    expect(document.querySelector('.ghead')).toBeNull();
  });
  it("a draft that doesn't save keeps you here, and says why", async () => {
    m.save.mockRejectedValue(new Error('offline'));
    await click('Reject', document.querySelector('.ghead')!);
    link();
    await click('Save draft', dialog()!);
    expect(m.goto).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
    expect(document.querySelector('.banner.danger')?.textContent).toContain("can't be saved: offline");
    expect(bold()).toBe(1);
  });
  it('Try in Build & test asks before it brings anything in', async () => {
    const tried = vi.spyOn(app, 'applyChanges').mockImplementation(() => {});
    await click('Approve', document.querySelector('.ghead')!);
    await click('Try in Build & test');
    expect(tried).not.toHaveBeenCalled();
    await click('Save draft', dialog()!);
    expect(m.save).toHaveBeenCalledOnce();
    expect(tried).toHaveBeenCalledOnce();
    expect(m.goto.mock.calls[0][0]).toContain('/test?view=words');
    tried.mockRestore();
  });
});
describe('a request its author withdrew while it was open here', () => {
  const off = () => button('Save decisions + email…').disabled;
  const said = () => document.querySelector('.banner.draft[role=alert]')?.textContent ?? '';
  it('Save decisions + email… stops before the email, and says so', async () => {
    await click('Approve', document.querySelector('.ghead')!);
    expect(said()).toBe('');
    m.status.mockResolvedValue('withdrawn');
    await click('Save decisions + email…');
    await vi.waitFor(() => { flushSync(); expect(said()).toContain('Withdrawn by its author.'); });
    expect(dialog()).toBeNull();
    expect(off()).toBe(true);
    expect(document.querySelector('.applybar')?.textContent).toContain('Withdrawn by its author');
    expect(document.querySelector('.crhead')?.textContent).toContain('Withdrawn');
    await click('Save draft');                                    // your notes are still yours to keep
    expect(m.save).toHaveBeenCalledOnce();
  });
  it('withdrawn while the email is open: nothing is saved, not even its glossary rows, or sent', async () => {
    const glossary = vi.spyOn(app, 'keepGlossaryFrom');
    await click('Approve', document.querySelector('.ghead')!);
    await click('Save decisions + email…');
    await vi.waitFor(() => { flushSync(); expect(button('Save without an email')?.disabled).toBe(false); });
    m.status.mockResolvedValue('withdrawn');
    await click('Save without an email');
    await vi.waitFor(() => { flushSync(); expect(dialog()?.textContent).toContain('"Foo" was withdrawn by its author, so nothing was saved or emailed.'); });
    for (const f of [m.decisions, m.send, m.save, glossary]) expect(f).not.toHaveBeenCalled();
    glossary.mockRestore();
  });
  it('opening it from a list read earlier says so at once', async () => {
    unmount(c); document.body.innerHTML = '';
    m.status.mockResolvedValue('withdrawn');
    c = mount(Page, { target: document.body }); flushSync();
    await vi.waitFor(() => { flushSync(); expect(said()).toContain('Withdrawn by its author.'); expect(off()).toBe(true); });
  });
});
describe('a saved draft that could not be read', () => {
  it('is never written over: Try again opens it', async () => {
    unmount(c); document.body.innerHTML = '';
    m.load.mockRejectedValueOnce(new Error('offline'));
    c = mount(Page, { target: document.body }); flushSync();
    await vi.waitFor(() => { flushSync(); expect(document.querySelector('.banner.danger')?.textContent).toContain("can't be opened: offline"); });
    await click('Reject', document.querySelector('.ghead')!);
    await click('Save draft');
    expect(m.save).not.toHaveBeenCalled();
    m.load.mockResolvedValueOnce({ picks: {}, notes: { md_a: 'Too thin' }, examples: {}, seen: ['md_a'], reply: '', emailed_at: null, emailed: {}, updated_at: '2026-12-20T10:00:00Z' });
    await click('Try again');
    await vi.waitFor(() => { flushSync(); expect(document.querySelector<HTMLTextAreaElement>('.gdetail textarea')?.value).toBe('Too thin'); });
    expect(document.querySelector('.banner.danger')).toBeNull();
  });
});
