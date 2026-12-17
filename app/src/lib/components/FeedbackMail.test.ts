// Review › Feedback's update email and its duplicate notice need a signed-in admin in the app, so they're checked here.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import type { SupabaseClient } from '@supabase/supabase-js';
import FeedbackMail from './FeedbackMail.svelte';
import FeedbackAlso from './FeedbackAlso.svelte';
import { hosted } from '$lib/hosted.svelte';
import { STABLE } from '$lib/feedbackFonts';
import type { Feedback } from '$lib/feedback';

afterEach(() => { hosted.client = null; document.body.innerHTML = ''; });
async function settle() { for (let i = 0; i < 10; i++) await Promise.resolve(); flushSync(); }
const msg = (o: Partial<Feedback>): Feedback => ({ id: 'x', created_at: '2026-12-15T10:00:00Z', updated_at: '', status: 'next', kind: 'request',
  glossary_row: null, link: null, message: 'please', name: null, email: null, pictures: [], ticket: null, note: null, upcoming_id: null,
  details: { zh: '劈托', pinyin: 'pi1 tuo1' }, glossary_id: null, example: null, comments: null, ...o });
const id = (n: number) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text))!;

describe('Email an update', () => {
  it('writes each person an email of their own, sends it, and notes it on their messages', async () => {
    const invoke = vi.fn(async () => ({ data: { id: 'r1' }, error: null }));
    hosted.client = { functions: { invoke } } as unknown as SupabaseClient;
    const onsave = vi.fn(async () => {});
    const list = [msg({ id: id(1), email: 'yo@x.com', name: 'Yoyo', note: 'asked twice' }), msg({ id: id(2), email: 'kim@y.org' }), msg({ id: id(3), email: 'YO@x.com' })];
    const c = mount(FeedbackMail, { target: document.body, props: { list, picked: true, font: STABLE, family: null, onsave, onclose: () => {} } });
    await settle();
    const tabs = [...document.querySelectorAll('.tabs button')].map((b) => b.textContent!.replace(/\s+/g, ' ').trim());
    expect(tabs).toEqual(['yo@x.com (2)', 'kim@y.org (1)']);
    expect(document.querySelector('.banner.draft')).toBeNull();             // hi@jianzipufont.com: Resend sends from it
    const from = document.querySelector<HTMLInputElement>('#fbm-from')!, bcc = document.querySelector<HTMLInputElement>('#fbm-bcc')!;
    expect([from.value, bcc.value]).toEqual(['hi@jianzipufont.com', 'hi@jianzipufont.com']);
    const email = document.querySelector<HTMLElement>('.preview:not([hidden])')!;
    expect(email.textContent).toContain('Hi Yoyo,');
    expect(email.textContent).toContain('Best,Nancy');
    email.innerHTML = email.innerHTML.replace('Hi Yoyo,', 'Dear Yoyo,');   // edited in place
    email.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    button('Send now').click();
    await settle();
    expect(invoke).toHaveBeenCalledOnce();
    const [fn, { body }] = invoke.mock.calls[0] as unknown as [string, { body: Record<string, unknown> }];
    expect(fn).toBe('send-update');
    expect(body).toMatchObject({ from: 'hi@jianzipufont.com', to: 'yo@x.com', bcc: ['hi@jianzipufont.com'], subject: 'Updates on your JianZiPu Font feedback', ids: [id(1), id(3)] });
    expect(body.html).toContain('Dear Yoyo,');
    const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    expect(onsave.mock.calls).toEqual([[id(1), { note: `asked twice\nEmailed an update on ${today}` }], [id(3), { note: `Emailed an update on ${today}` }]]);
    expect(document.querySelector('.tabs')!.textContent).toContain('Sent');
    button('kim@y.org').click();
    flushSync();
    expect(button('Send now').disabled).toBe(false);                        // the other person's is still to send
    unmount(c);
  });

  it('warns when From is not at the domain Resend sends from, and says why it was not sent', async () => {
    const invoke = vi.fn(async () => ({ data: null, error: { message: 'x', context: new Response('{"error":"Resend refused it: domain not verified"}', { status: 502 }) } }));
    hosted.client = { functions: { invoke } } as unknown as SupabaseClient;
    const c = mount(FeedbackMail, { target: document.body, props: { list: [msg({ id: id(1), email: 'yo@x.com' })], font: STABLE, family: null, onsave: async () => {}, onclose: () => {} } });
    await settle();
    expect(document.querySelector('.tabs')).toBeNull();                     // one person: no tabs
    const from = document.querySelector<HTMLInputElement>('#fbm-from')!;
    from.value = 'me@gmail.com'; from.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(document.querySelector('.banner.draft')!.textContent).toContain('it might refuse this one');
    button('Send now').click();
    await vi.waitFor(() => expect(document.querySelector('.banner.danger')?.textContent).toBe('Not sent: Resend refused it: domain not verified'));
    unmount(c);
  });
});

describe('the same glossary row asked for again', () => {
  const all = [
    msg({ id: id(1), email: 'yo@x.com', glossary_id: 'rqedx3', created_at: '2026-12-17T10:00:00Z' }),
    msg({ id: id(2), email: 'yo@x.com', glossary_id: 'rqedx3', created_at: '2026-12-15T10:00:00Z' }),
    msg({ id: id(3), email: 'kim@y.org', glossary_id: 'rqedx3' }),
    msg({ id: id(4), email: 'kim@y.org', glossary_id: 'rqedx3' }),
  ];
  it('counts the others once each and closes the same person\'s as duplicates', async () => {
    const onsave = vi.fn(async () => {}), onthis = vi.fn(async () => {});
    const c = mount(FeedbackAlso, { target: document.body, props: { all, f: all[0], onthis, onsave, onopen: () => {} } });
    flushSync();
    expect(document.body.textContent).toContain('Requested by 1 other user');
    expect(document.body.textContent).toContain('This user already requested it in #22222222');
    button('Close this as duplicate').click();
    await settle();
    expect(onthis).toHaveBeenCalledWith({ status: 'wont_do', note: 'Duplicate of #22222222' });
    button('Close the other as duplicate').click();
    await settle();
    expect(onsave).toHaveBeenCalledWith(id(2), { status: 'wont_do', note: 'Duplicate of #11111111' });
    unmount(c);
  });
});
