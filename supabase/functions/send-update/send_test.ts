// deno test supabase/functions/send-update
import { assert, assertEquals } from 'jsr:@std/assert@1';
import { addressIn, checkRecipient, LIMITS, parseUpdate, resendBody } from './check.ts';

const id1 = 'e8171032-0000-4000-8000-000000000001', id2 = '64ebf90b-0000-4000-8000-000000000002';
const good = { from: 'hi@jianzipufont.com', to: 'yo@example.com', bcc: ['hi@jianzipufont.com'], subject: 'Updates on your JianZiPu Font feedback',
  html: '<p>Hi</p>', text: 'Hi\n', ids: [id1, id1] };

Deno.test('addresses, with or without a name', () => {
  assertEquals(addressIn('JianZiPu font <hi@jianzipufont.com>'), 'hi@jianzipufont.com');
  assertEquals(addressIn(' hi@jianzipufont.com '), 'hi@jianzipufont.com');
  assertEquals(addressIn('hi'), null);
  assertEquals(addressIn('a@b.c, d@e.f'), null);
});

Deno.test('an update is taken, its ids once each', () => {
  const p = parseUpdate(good);
  assert(p.ok);
  assertEquals(p.update.ids, [id1]);
});

Deno.test('an update without an address, subject, email or ids is refused, saying why', () => {
  const bad = (o: Record<string, unknown>) => { const p = parseUpdate({ ...good, ...o }); return p.ok ? null : p.error; };
  assertEquals(bad({ from: 'nancy' }), 'From: “nancy” isn\'t an email address.');
  assertEquals(bad({ to: 'Yo <yo@example.com>' }), 'To: “Yo <yo@example.com>” isn\'t an email address.');
  assertEquals(bad({ bcc: ['ok@x.org', 'oops'] }), 'BCC: “oops” isn\'t an email address.');
  assertEquals(bad({ bcc: Array(LIMITS.bcc + 1).fill('a@x.org') }), `BCC takes up to ${LIMITS.bcc} addresses.`);
  assert(bad({ subject: ' ' }));
  assert(bad({ html: '' }));
  assert(bad({ ids: ['not-an-id'] }));
  assert(bad({ ids: [] }));
  assertEquals(parseUpdate('nope'), { ok: false, error: 'Send the email as JSON.' });
});

Deno.test('it goes only to the person who sent the messages', () => {
  assertEquals(checkRecipient({ to: 'Yo@Example.com', ids: [id1] }, [{ id: id1, email: 'yo@example.com ' }]), null);
  assertEquals(checkRecipient({ to: 'yo@example.com', ids: [id1, id2] }, [{ id: id1, email: 'yo@example.com' }]), 'No message #64ebf90b.');
  assertEquals(checkRecipient({ to: 'yo@example.com', ids: [id1, id2] }, [{ id: id1, email: 'yo@example.com' }, { id: id2, email: 'kim@x.org' }]),
    "#64ebf90b isn't from yo@example.com.");
});

Deno.test('Resend is asked to send it, replies to the From address', () => {
  const p = parseUpdate(good);
  assert(p.ok);
  assertEquals(resendBody(p.update), { from: 'hi@jianzipufont.com', to: ['yo@example.com'], bcc: ['hi@jianzipufont.com'], reply_to: 'hi@jianzipufont.com',
    subject: 'Updates on your JianZiPu Font feedback', html: '<p>Hi</p>', text: 'Hi\n' });
  const q = parseUpdate({ ...good, bcc: [] });
  assert(q.ok && !('bcc' in resendBody(q.update)));
});
