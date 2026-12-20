import { describe, expect, it } from 'vitest';
import { byNewest, fontChoices, fontFor, nextFontOf, NEXT, STABLE } from './feedbackFonts';

describe('the fonts an example is drawn in', () => {
  it('lists the candidates newest first', () => {
    expect(byNewest(['4.000-rc.2', '3.400-rc.1', '4.000-rc.10', '4.000-rc.1'])).toEqual(['4.000-rc.10', '4.000-rc.2', '4.000-rc.1', '3.400-rc.1']);
  });
  it('are Stable, the candidates in the bucket, then the next release', async () => {
    const c = { storage: { from: () => ({ list: async () => ({ data: [{ name: '4.000-rc.1.ttf' }, { name: '4.000-rc.1.json' }, { name: 'latest.json' }, { name: '4.000-rc.2.ttf' }] }) }) } };
    const got = await fontChoices(c as never, 'https://x.supabase.co/', (async () => new Response('', { status: 400 })) as never);
    expect(got.map((f) => f.label)).toEqual([STABLE.label, '4.000 RC2', '4.000 RC1', NEXT.label]);
    expect(got[1].url).toBe('https://x.supabase.co/storage/v1/object/public/glossary/rc/4.000-rc.2.ttf');
    expect(got[1].page).toBe('https://jianzipufont.com/vnext');
  });
  it("take Next's font from the lines bucket once it's online", async () => {
    const c = { storage: { from: () => ({ list: async () => ({ data: [] }) }) } };
    const info = { line: 'next', commit: 'abc', version: null, date: '2026-12-12T10:00:00Z', design_hash: 'd', csv_hash: 'c', data: 'next/abc.json', ttf: 'next/abc.ttf' };
    const got = await fontChoices(c as never, 'https://x.supabase.co', (async () => new Response(JSON.stringify(info))) as never);
    expect(got.map((f) => f.key)).toEqual(['stable', 'next']);
    expect(got[1].url).toBe('https://x.supabase.co/storage/v1/object/public/lines/next/abc.ttf');
    expect(got[1].label).toMatch(/^Next \(/);
    expect(nextFontOf(STABLE, got)).toBe(got[1]);
  });
  it('are Stable and the next release without Supabase (the local Builder signed out)', async () => {
    expect(await fontChoices(null, null)).toEqual([STABLE, NEXT]);
  });
});

describe('the font for a message', () => {
  it("is the next release's for one In next release, else the one chosen", () => {
    const rc2 = { key: 'rc:4.000-rc.2', label: '4.000 RC2', url: 'x/rc/4.000-rc.2.ttf', page: NEXT.page };
    const rc1 = { ...rc2, key: 'rc:4.000-rc.1', label: '4.000 RC1' };
    expect(fontFor('next', STABLE, rc2)).toBe(rc2);
    expect(fontFor('done', STABLE, rc2)).toBe(STABLE);
    // Stable chosen: the newest candidate; a candidate or Next chosen: that one; no candidate: Next
    expect(nextFontOf(STABLE, [STABLE, rc2, rc1, NEXT])).toBe(rc2);
    expect(nextFontOf(rc1, [STABLE, rc2, rc1, NEXT])).toBe(rc1);
    expect(nextFontOf(NEXT, [STABLE, rc2, NEXT])).toBe(NEXT);
    expect(nextFontOf(STABLE, [STABLE, NEXT])).toBe(NEXT);
  });
});
