import { describe, expect, it } from 'vitest';
import { pinyinOfMessage, recipientOf, recipientsOf, senderOf, senders, sourceOf, updateEmail, updateMail, zhOfMessage, type Feedback } from './feedback';

const f = (o: Partial<Feedback>): Feedback => ({ id: 'x', created_at: '2026-11-17T10:00:00Z', updated_at: '', status: 'new', kind: 'page',
  glossary_row: null, link: null, message: 'hello', name: null, email: null, pictures: [], ticket: null, note: null, upcoming_id: null, details: null,
  glossary_id: null, example: null, comments: null, ...o });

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

describe("the table's columns", () => {
  it("read a request's character, a glossary row's, and where it was seen", () => {
    const req = f({ kind: 'request', details: { zh: '輕', pinyin: 'qing1', seen: '山居吟' } });
    expect([zhOfMessage(req), pinyinOfMessage(req), sourceOf(req)]).toEqual(['輕', 'qing1', '山居吟']);
    const row = f({ kind: 'row', glossary_row: '59 · 荡猱 · dangnao · dàng náo (2.2. Slides)' });
    expect([zhOfMessage(row), pinyinOfMessage(row), sourceOf(row)]).toEqual(['荡猱', 'dàng náo', '']);
    expect(zhOfMessage(f({}))).toBe('');
  });
});

describe('the selected rows', () => {
  it('say who they are from, once each, so an email to several people can be caught', () => {
    const list = [f({ email: 'A@x.org' }), f({ email: null }), f({ email: 'a@x.org ' }), f({ email: 'b@y.org' })];
    expect(recipientsOf(list)).toEqual(['A@x.org', 'b@y.org']);
    expect(recipientOf(list)).toBe('A@x.org');
    expect(recipientsOf([f({})])).toEqual([]);
  });
});

describe('the update email', () => {
  const list = [
    f({ email: 'yo@x.com', name: 'Yoyo', kind: 'request', details: { zh: '輕', pinyin: 'qing1' }, status: 'wip', created_at: '2026-12-05T10:00:00Z',
      message: 'The opposite of <zhong4>', glossary_id: 'r7kq2m', example: 'k3 勾三', comments: 'Drawn now.\nTell me what you think.' }),
    f({ email: 'yo@x.com', kind: 'row', glossary_row: '34 · 游吟 · youyin · yóu yín', status: 'done', created_at: '2026-11-18T10:00:00Z' }),
  ];
  const mail = updateEmail(list, {
    row: (id) => (id === 'r7kq2m' ? { label: '輕', url: 'https://jianzipufont.com/vnext#r7kq2m' } : null),
    image: (ex) => ({ src: `https://x.supabase.co/mail/${encodeURIComponent(ex)}.png`, width: 120.4, height: 48 }),
  });
  it('goes to the sender with a card per message, oldest first', () => {
    expect(mail.to).toBe('yo@x.com');
    expect(mail.html).toContain('Hi Yoyo,');
    expect(mail.html.indexOf('游吟 · yóu yín')).toBeLessThan(mail.html.indexOf('輕 · qing1'));
    expect(mail.html).toContain('<strong>Where it stands:</strong> in progress');
  });
  it('shows the example drawn, the glossary row and the comments, escaped', () => {
    expect(mail.html).toContain('<img src="https://x.supabase.co/mail/k3%20%E5%8B%BE%E4%B8%89.png" width="120" height="48" alt="k3 勾三"');
    expect(mail.html).toContain('<a href="https://jianzipufont.com/vnext#r7kq2m"');
    expect(mail.html).toContain('Drawn now.<br>Tell me what you think.');
    expect(mail.html).toContain('The opposite of &lt;zhong4&gt;');
    expect(mail.text).toContain('  Type k3 勾三');
    expect(mail.text).toContain('  輕 in the glossary: https://jianzipufont.com/vnext#r7kq2m');
  });
  it('says a message In next release is coming, and asks for its picture and row with the message', () => {
    const seen: string[] = [];
    const m = updateEmail([{ ...list[0], status: 'next' }], {
      row: (id, msg) => { seen.push(`row ${msg.status}`); return { label: '輕', url: `https://jianzipufont.com/vnext#${id}` }; },
      image: (ex, msg) => { seen.push(`image ${msg.status}`); return { src: 'https://x/p.png', width: 10, height: 10 }; },
    });
    expect(seen.sort()).toEqual(['image next', 'row next']);
    expect(m.html).toContain('<strong>Where it stands:</strong> in the next release of the font');
    expect(m.html).toContain('In the next release, type <code');
    expect(m.html).toContain("輕 in the next release's glossary</a>");
    expect(m.text).toContain('  In the next release, type k3 勾三');
  });
});
