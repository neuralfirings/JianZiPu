import { describe, expect, it } from 'vitest';
import { senderOf, senders, updateMail, type Feedback } from './feedback';

const f = (o: Partial<Feedback>): Feedback => ({ id: 'x', created_at: '2026-11-17T10:00:00Z', updated_at: '', status: 'new', kind: 'page',
  glossary_row: null, link: null, message: 'hello', name: null, email: null, pictures: [], ticket: null, note: null, upcoming_id: null, details: null, ...o });

describe('who sent it', () => {
  it('is their email, whatever its case, else their name, else nobody', () => {
    expect(senderOf(f({ email: ' Yo@Example.com ', name: 'Yoyo' }))).toBe('yo@example.com');
    expect(senderOf(f({ name: 'Yoyo' }))).toBe('Yoyo');
    expect(senderOf(f({}))).toBe('');
  });
  it('lists each sender once, most messages first', () => {
    const list = [f({ email: 'b@x.com' }), f({ email: 'a@x.com' }), f({ email: 'A@x.com' }), f({ name: 'Kim' }), f({})];
    expect(senders(list)).toEqual([{ key: 'a@x.com', label: 'a@x.com', n: 2 }, { key: 'b@x.com', label: 'b@x.com', n: 1 }, { key: 'Kim', label: 'Kim', n: 1 }]);
  });
});

describe('an update to a sender', () => {
  it('lists their messages, oldest first, with where each stands', () => {
    const url = updateMail([
      f({ email: 'yo@x.com', name: 'Yoyo', kind: 'row', glossary_row: '34 · 游吟', status: 'done', created_at: '2026-11-18T10:00:00Z' }),
      f({ email: 'yo@x.com', kind: 'request', details: { zh: '引', pinyin: 'yǐn' }, status: 'wip' }),
    ])!;
    expect(url.startsWith('mailto:yo%40x.com?subject=')).toBe(true);
    const body = decodeURIComponent(url.split('&body=')[1]);
    expect(body).toContain('Hi Yoyo,');
    expect(body.indexOf('- 引 · yǐn (17 Nov 2026): in progress')).toBeLessThan(body.indexOf('- 34 · 游吟 (18 Nov 2026): done'));
  });
  it('falls back to the message for one about nothing in particular, and is null without an email', () => {
    expect(decodeURIComponent(updateMail([f({ email: 'a@x.com', message: 'Love the font\nthanks' })])!)).toContain('- Love the font (17 Nov 2026): received');
    expect(updateMail([f({ name: 'Kim' })])).toBeNull();
  });
});
