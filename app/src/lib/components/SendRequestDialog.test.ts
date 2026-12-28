// The Send Change Request dialog needs a signed-in tester in the app, so its ticks are checked here.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import SendRequestDialog from './SendRequestDialog.svelte';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Item } from '$lib/merge';
import { hosted } from '$lib/hosted.svelte';
import { app } from '$lib/state.svelte';

afterEach(() => { document.body.innerHTML = ''; });

const items: Item[] = [
  { id: 'glyph:fei1_md', kind: 'glyph', key: 'fei1_md', status: 'added', conflict: false, theirs: '<svg/>' },
  { id: 'glyph:md_nao', kind: 'glyph', key: 'md_nao', status: 'changed', conflict: false, base: '<svg/>', theirs: '<svg></svg>' },
  { id: 'spelling:fei1_md', kind: 'spelling', key: 'fei1_md', status: 'added', conflict: false, fields: [] }
];

describe('SendRequestDialog', () => {
  it('Select all and Clear all tick and untick every change', () => {
    const c = mount(SendRequestDialog, { target: document.body, props: { items, onclose: () => {} } });
    flushSync();
    const button = (t: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === t)!;
    const ticked = () => [...document.querySelectorAll<HTMLInputElement>('.pick input')].filter((i) => i.checked).length;
    const count = () => document.querySelector('legend')!.textContent;
    expect(ticked()).toBe(3);
    expect(button('Select all').disabled).toBe(true);       // everything's ticked to start with
    button('Clear all').click(); flushSync();
    expect(ticked()).toBe(0);
    expect(count()).toContain('0 of 3');
    expect(button('Clear all').disabled).toBe(true);
    expect(button('Send').disabled).toBe(true);             // nothing to send
    button('Select all').click(); flushSync();
    expect(ticked()).toBe(3);
    expect(count()).toContain('3 of 3');
    unmount(c);
  });
  it('says which request a change made after it was sent goes on top of', () => {
    const c = mount(SendRequestDialog, { target: document.body, props: { items, onTop: { 'glyph:md_nao': 'Rounder nao' }, onclose: () => {} } });
    flushSync();
    const rows = [...document.querySelectorAll('.pick li')].map((l) => l.textContent ?? '');
    expect(rows[1]).toContain('on top of “Rounder nao”');
    expect(rows[0]).not.toContain('on top of');
    unmount(c);
  });
  it('what takes out something you sent is not ticked, and asks before it goes', async () => {
    const none = { select: () => none, eq: () => none, maybeSingle: async () => ({ data: null }), single: async () => ({ data: null }) };
    hosted.client = { from: () => none } as unknown as SupabaseClient; hosted.user = { id: 'u', email: 'u@x.com', name: 'U' };
    const gone: Item[] = [items[1], { id: 'glyph:sent_md', kind: 'glyph', key: 'sent_md', status: 'deleted', conflict: false, base: '<svg/>' }];
    let back = 0;
    const c = mount(SendRequestDialog, { target: document.body, props: { items: gone, onTop: { 'glyph:sent_md': 'Foo' }, takenOut: ['glyph:sent_md'], onputback: () => back++, onclose: () => {} } });
    flushSync();
    const button = (t: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === t)!;
    const boxes = () => [...document.querySelectorAll<HTMLInputElement>('.pick input')].map((i) => i.checked);
    const alert = () => document.querySelector('.banner.danger[role=alert]')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(boxes()).toEqual([true, false]);
    expect(document.querySelector('.banner.draft')!.textContent).toContain('1 of these changes takes out what you already sent in “Foo”.');
    expect(document.querySelectorAll('.pick li')[1].textContent).toContain('takes out what you sent');
    button('Put it back in my draft').click();
    expect(back).toBe(1);
    const t = document.querySelector<HTMLInputElement>('#cr-title')!;
    t.value = 'Bar'; t.dispatchEvent(new Event('input', { bubbles: true }));
    button('Select all').click(); flushSync();
    button('Send').click(); flushSync();
    expect(alert()).toContain('1 ticked change takes out what you already sent.');
    expect(document.querySelector('.banner.info')).toBeNull();            // nothing is being checked or sent yet
    button('Leave it out').click(); flushSync();
    expect(boxes()).toEqual([true, false]);
    expect(alert()).toBe('');
    button('Select all').click(); flushSync();
    button('Send').click(); flushSync();
    const save = vi.spyOn(app, 'bundle').mockImplementation(() => { throw new Error('on its way'); });
    button('Send anyway').click();
    await vi.waitFor(() => { flushSync(); expect(alert()).toContain('on its way'); });
    save.mockRestore();
    unmount(c); hosted.client = null; hosted.user = null;
  });
});
