import { describe, expect, it } from 'vitest';
import { byNewest, fontChoices, fontFor, NEXT, STABLE } from './feedbackFonts';

describe('the fonts an example is drawn in', () => {
  it('lists the candidates newest first', () => {
    expect(byNewest(['4.000-rc.2', '3.400-rc.1', '4.000-rc.10', '4.000-rc.1'])).toEqual(['4.000-rc.10', '4.000-rc.2', '4.000-rc.1', '3.400-rc.1']);
  });
  it('are Stable, the candidates in the bucket, then the next release', async () => {
    const c = { storage: { from: () => ({ list: async () => ({ data: [{ name: '4.000-rc.1.ttf' }, { name: '4.000-rc.1.json' }, { name: 'latest.json' }, { name: '4.000-rc.2.ttf' }] }) }) } };
    const got = await fontChoices(c as never, 'https://x.supabase.co/');
    expect(got.map((f) => f.label)).toEqual([STABLE.label, '4.000 RC2', '4.000 RC1', NEXT.label]);
    expect(got[1].url).toBe('https://x.supabase.co/storage/v1/object/public/glossary/rc/4.000-rc.2.ttf');
    expect(got[1].page).toBe('https://jianzipufont.com/vnext');
  });
  it('are Stable and the next release without Supabase (the local Builder signed out)', async () => {
    expect(await fontChoices(null, null)).toEqual([STABLE, NEXT]);
  });
});

describe('the font for a message', () => {
  it("is the next release's for one In next release, else the one chosen", () => {
    expect(fontFor('next', STABLE)).toBe(NEXT);
    expect(fontFor('done', STABLE)).toBe(STABLE);
  });
});
