// Review › Feedback needs a signed-in admin, so its Inbox and Table are checked here with a stand-in Supabase client.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Feedback } from '$lib/feedback';

const nav = vi.hoisted(() => ({ page: { state: {} as Record<string, unknown> } }));
vi.mock('$app/state', () => ({ page: nav.page }));
vi.mock('$app/navigation', () => ({ pushState: vi.fn((_u: string, s: Record<string, unknown>) => { nav.page.state = s; }), goto: vi.fn() }));
import FeedbackInbox from './FeedbackInbox.svelte';
import { hosted } from '$lib/hosted.svelte';

afterEach(() => { hosted.client = null; document.body.innerHTML = ''; localStorage.clear(); nav.page.state = {}; });
const msg = (o: Partial<Feedback>): Feedback => ({ id: 'x', created_at: '2026-12-15T10:00:00Z', updated_at: '', status: 'read', kind: 'request',
  glossary_row: null, link: null, message: 'nh please', name: null, email: null, pictures: [], ticket: null, note: null, upcoming_id: null,
  details: { zh: '劈托' }, glossary_id: 'rqedx3', example: null, comments: null, ...o });
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;

describe('a message opened from the Table', () => {
  it('has a way back to the table, at the row it was opened from', async () => {
    localStorage.setItem('jzp.feedback.view', 'table');
    const rows = [msg({ id: '11111111-0000-4000-8000-000000000001', email: 'yo@x.com' }),
      msg({ id: '22222222-0000-4000-8000-000000000002', email: 'yo@x.com', created_at: '2026-12-10T10:00:00Z' })];
    const q: Record<string, unknown> = {};
    Object.assign(q, { select: () => q, order: async () => ({ data: rows, error: null }), update: () => q, eq: () => q, single: async () => ({ data: rows[1], error: null }) });
    hosted.client = { from: () => q } as unknown as SupabaseClient;
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const c = mount(FeedbackInbox, { target: document.body, props: {} });
    await vi.waitFor(() => expect(document.querySelector('table')).not.toBeNull());
    (document.querySelector('#fbt-11111111-0000-4000-8000-000000000001 .dups button.link') as HTMLButtonElement).click();   // "#22222222"
    flushSync();
    expect(document.querySelector('table')).toBeNull();
    expect(document.querySelector('.fid')!.textContent).toBe('#22222222');
    expect(nav.page.state).toEqual({ feedbackInbox: true });
    button('Back to the table').click();
    await vi.waitFor(() => expect(document.querySelector('table')).not.toBeNull());
    expect(back).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(scrolled).toHaveBeenCalled());
    expect((scrolled.mock.contexts[0] as HTMLElement).id).toBe('fbt-11111111-0000-4000-8000-000000000001');
    unmount(c);
  });

  it('opens the message an email links to by its short id, and links messages sent from a glossary row to that row', async () => {
    const rows = [msg({ id: 'fba21ad6-0000-4000-8000-000000000001', kind: 'row', glossary_id: null, link: 'https://jianzipufont.com/vnext#rmpgt2', email: 'a@x.org' }),
      msg({ id: '4bfa396e-0000-4000-8000-000000000002', kind: 'row', glossary_id: null, link: 'https://jianzipufont.com/#61' }),
      msg({ id: '761042fa-0000-4000-8000-000000000003', kind: 'request', glossary_id: null, link: 'https://jianzipufont.com/#rmpgt2' })];
    const updates: [string, unknown][] = [];
    let id = '';
    const q: Record<string, unknown> = {};
    Object.assign(q, { select: () => q, order: async () => ({ data: rows, error: null }), update: (p: unknown) => { updates.push(['', p]); return q; },
      eq: (_k: string, v: string) => { id = v; updates[updates.length - 1][0] = v; return q; },
      single: async () => ({ data: { ...rows.find((r) => r.id === id), ...(updates[updates.length - 1][1] as object) }, error: null }) });
    hosted.client = { from: () => q } as unknown as SupabaseClient;
    const c = mount(FeedbackInbox, { target: document.body, props: { focus: 'fba21ad6' } });
    await vi.waitFor(() => expect(document.querySelector('.fid')?.textContent).toBe('#fba21ad6'));
    await vi.waitFor(() => expect(updates.filter(([, p]) => 'glossary_id' in (p as object))).toEqual([['fba21ad6-0000-4000-8000-000000000001', { glossary_id: 'rmpgt2' }]]));
    unmount(c);
  });

  it('sets the status of every selected row at once', async () => {
    localStorage.setItem('jzp.feedback.view', 'table');
    const rows = [msg({ id: '11111111-0000-4000-8000-000000000001' }), msg({ id: '22222222-0000-4000-8000-000000000002', status: 'new' }),
      msg({ id: '33333333-0000-4000-8000-000000000003', status: 'need_info' })];
    const updates: [string, unknown][] = [];
    let id = '';
    const q: Record<string, unknown> = {};
    Object.assign(q, { select: () => q, order: async () => ({ data: rows, error: null }), update: (p: unknown) => { updates.push(['', p]); return q; },
      eq: (_k: string, v: string) => { id = v; updates[updates.length - 1][0] = v; return q; },
      single: async () => ({ data: { ...rows.find((r) => r.id === id), ...(updates[updates.length - 1][1] as object) }, error: null }) });
    hosted.client = { from: () => q } as unknown as SupabaseClient;
    const c = mount(FeedbackInbox, { target: document.body, props: {} });
    await vi.waitFor(() => expect(document.querySelectorAll('tbody tr').length).toBe(3));
    expect(document.querySelector('#fbt-bulk')).toBeNull();             // nothing selected: no Set status
    (document.querySelector('th.pick input') as HTMLInputElement).click();   // select all
    flushSync();
    expect(document.querySelector('label[for="fbt-bulk"]')!.textContent).toBe('Set status of the 3 selected');
    const sel = document.querySelector('#fbt-bulk') as HTMLSelectElement;
    sel.value = 'new';
    sel.dispatchEvent(new Event('change'));
    flushSync();
    button('Set').click();
    // the one already New is left alone
    await vi.waitFor(() => expect(updates).toEqual([['11111111-0000-4000-8000-000000000001', { status: 'new' }], ['33333333-0000-4000-8000-000000000003', { status: 'new' }]]));
    await vi.waitFor(() => expect([...document.querySelectorAll('td.status select')].map((s) => (s as HTMLSelectElement).value)).toEqual(['new', 'new', 'new']));
    unmount(c);
  });
});
