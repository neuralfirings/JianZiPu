// The published glossary's drafts: rows whose glyphs aren't in the released font, drawn for the page.
import { describe, expect, it } from 'vitest';
import { BOX } from './svg';
import { draftId, draftRow, drawDrafts, drawnStyle, isDraftId, jzpWords, planDrafts, publishedDrafts, trialDesign, trialTyping, withDrawnWords } from './glossaryDrafts';
import type { Typing } from './typing';
import * as T from './typing';
import type { Design, WordPiece } from './api';

const SVG = (d: string) => `<svg viewBox="0 0 350 350" xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`;
const sp = (o: Record<string, string>) => ({ common: '', latin: '', latin_alt: '', simplified: '', traditional: '', pinyin: '', vert_variant: '', ...o });
const typing = {
  lg_gou: sp({ latin: 'k', simplified: '勾', pinyin: 'gōu' }),
  md_fu: sp({ latin: 'fu2', simplified: '伏', pinyin: 'fú' }),
  md_la: sp({ latin: 'la', simplified: '剌', pinyin: 'là' }),
  md_suo: sp({ latin: 'suoling', simplified: '索铃', traditional: '索鈴', pinyin: 'suǒ líng' })
} as unknown as Typing;
const svgs = { lg_gou: SVG('M0 0h9v9z'), md_fu: SVG('M1 1h9v9z'), md_la: SVG('M2 2h9v9z'), md_suo: SVG('M3 3h9v9z') };
const layout = { groups: [{ id: 'r', title: 'Right', sections: ['2a', '9'] }], sections: { '2a': { title: '2a', usage: ['0{}5', '散{}五'] as [string, string] }, '9': { title: 'Future' } } };
const rows = {
  '2a': [{ glyph: 'lg_gou' }, { glyph: 'md_fu', meaning: 'tap the strings' }, { word: '剌伏', glyphs: ['md_la', 'md_fu'], meaning: 'flick then tap' }, { glyph: 'md_gone' }],
  '9': [{ glyph: 'md_suo', meaning: 'like hanging bells' }]
};
const waiting = [
  { section: '2a', name: 'md_fu', glyphs: ['md_fu'] }, { section: '2a', name: '剌伏', glyphs: ['md_la', 'md_fu'] },
  { section: '2a', name: 'md_gone', glyphs: ['md_gone'] }, { section: '9', name: 'md_suo', glyphs: ['md_suo'] }
];
const piece = (glyph: string, x = 0): WordPiece => ({ word: '', layout: 'x', elements: [{ name: 'a', area: 'a', glyph, x, y: 0, size: [350, 350] }] } as unknown as WordPiece);

describe('drafts for rows that wait for the font', () => {
  it("plans each row's words, its place after the nearest row the page shows, and the example to draw", () => {
    const { plans, undrawn } = planDrafts(waiting, rows, layout, typing, svgs, new Set());
    expect(plans.map((p) => p.id)).toEqual(['g-md-fu', 'g-md-la-md-fu', 'g-md-suo']);
    expect(plans[0]).toMatchObject({ zh: '伏', pinyin: 'fú', ascii: 'fu2', meaning: 'tap the strings', section: '2a', after: '勾', glyphs: ['md_fu'],
      example: ['散<r>伏</r>五', '0<r>fu2</r>5'], word: '0fu25', mark: ['md_fu'] });       // the section's example, its glyph red
    expect(plans[1]).toMatchObject({ zh: '剌伏', ascii: 'lafu2', after: '勾', word: ':lafu2', mark: [] });   // a word: typed on its own; still after 勾
    expect(plans[2]).toMatchObject({ zh: '索铃 · 索鈴', after: null, word: ':suoling' });   // first in its subtitle
    expect(undrawn).toEqual([{ section: '2a', name: 'md_gone', why: 'this Builder has no drawing for md_gone' }]);
  });
  it('draws them from the live layout; a word that draws nothing is said', () => {
    const { plans } = planDrafts(waiting, rows, layout, typing, svgs, new Set());
    const laid = { '0fu25': [piece('lg_gou'), piece('md_fu', 400)], ':lafu2': [piece('md_la'), piece('md_fu', 0)] };
    const { drafts, undrawn } = drawDrafts(plans, laid, svgs, {}, []);
    expect(drafts.map((d) => d.id)).toEqual(['g-md-fu', 'g-md-la-md-fu']);
    expect(drafts[0].svg).toContain('#a3352b');                         // its glyph in the page's red
    expect(drafts[0]).not.toHaveProperty('word');
    expect(undrawn).toEqual([{ section: '9', name: '索铃 · 索鈴', why: "its example :suoling couldn't be drawn (check it in Build & test)" }]);
  });
  it("a glyph only a kept Change Request has is drawn in its example like the rest, from the request's file; alone when that can't be laid out", () => {
    const mine = { lg_gou: typing.lg_gou } as Typing;
    const { plans, undrawn } = planDrafts([waiting[0], waiting[1]], rows, layout, mine, { lg_gou: svgs.lg_gou }, new Set(),
      { typing: { md_fu: typing.md_fu }, svgs: { md_fu: svgs.md_fu } });
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ id: 'g-md-fu', zh: '伏', example: ['散<r>伏</r>五', '0<r>fu2</r>5'], word: '0fu25', mark: ['md_fu'], trial: true, alone: 'md_fu' });
    expect(plans[0]).not.toHaveProperty('waits');
    expect(undrawn[0].name).toBe('剌伏');                                // nothing knows its md_la
    const draw = (laid: Record<string, WordPiece[]>) => drawDrafts(plans, {}, { lg_gou: svgs.lg_gou }, { md_fu: svgs.md_fu }, [], undefined, laid).drafts[0];
    const d = draw({ '0fu25': [piece('lg_gou'), piece('md_fu', 400)] });
    expect(d).toMatchObject({ example: ['散<r>伏</r>五', '0<r>fu2</r>5'] });
    expect(d.svg).toContain('M0 0h9v9z');                               // the whole word…
    expect(d.svg).toContain('#a3352b');                                 // …its glyph red
    for (const k of ['trial', 'alone', 'word', 'mark']) expect(d).not.toHaveProperty(k);
    // not laid out, or laid out without it (its area went): the glyph alone, and no example that says otherwise
    expect(draw({})).toMatchObject({ svg: svgs.md_fu, example: null });
    expect(draw({ '0fu25': [piece('lg_gou')] })).toMatchObject({ svg: svgs.md_fu, example: null });
  });
  it("puts a request's glyphs in the areas it puts them in, the design here untouched", () => {
    const design = { areas: { a: { glyphs: ['lg_gou'] }, b: { glyphs: ['md_fu'] } }, layouts: [] } as unknown as Design;
    const d = trialDesign(design, { typing: {}, svgs: {}, areas: { md_fu: ['a', 'b', 'gone'] } });
    expect(d.areas).toEqual({ a: { glyphs: ['lg_gou', 'md_fu'] }, b: { glyphs: ['md_fu'] } });
    expect(design.areas.a.glyphs).toEqual(['lg_gou']);
  });
  describe('an approved row whose glyph was rejected', () => {
    const mine = { lg_gou: typing.lg_gou } as Typing, drawn = { lg_gou: svgs.lg_gou };
    const plan = (w: number, extra: Parameters<typeof planDrafts>[6]) => planDrafts([waiting[w]], rows, layout, mine, drawn, new Set(), extra);
    it('one character, nothing of it approved: its name and definition, no picture, no spelling', () => {
      const { plans, undrawn } = plan(0, { typing: {}, svgs: {}, names: { md_fu: typing.md_fu } });
      expect(undrawn).toEqual([]);
      expect(drawDrafts(plans, {}, drawn, {}, []).drafts).toEqual([{ id: 'g-md-fu', zh: '伏', pinyin: 'fú', ascii: null, meaning: 'tap the strings', section: '2a',
        after: '勾', glyphs: ['md_fu'], example: null, svg: null, waits: 'drawing', note: 'Its drawing is still being worked on.' }]);
    });
    it('one character, its spelling approved: how to type it, no picture', () => {
      const { plans } = plan(0, { typing: { md_fu: typing.md_fu }, svgs: {}, names: { md_fu: typing.md_fu } });
      expect(drawDrafts(plans, {}, drawn, {}, []).drafts[0]).toMatchObject({ ascii: 'fu2', example: ['散<r>伏</r>五', '0<r>fu2</r>5'], svg: null, waits: 'drawing' });
    });
    it('one character, only its drawing approved: the drawing, and that how to type it is open', () => {
      const { plans } = plan(0, { typing: {}, svgs: { md_fu: svgs.md_fu }, names: { md_fu: typing.md_fu } });
      expect(drawDrafts(plans, {}, drawn, { md_fu: svgs.md_fu }, []).drafts[0]).toMatchObject({ zh: '伏', ascii: null, example: null, svg: svgs.md_fu,
        waits: 'spelling', note: "How to type it isn't decided yet." });
    });
    it('several characters: the ones that stand drawn, an empty box for the rejected one; no picture when it is not in the layout', () => {
      const extra = { typing: { md_la: typing.md_la }, svgs: { md_la: svgs.md_la }, names: { md_la: typing.md_la, md_fu: typing.md_fu } };
      const { plans } = plan(1, extra);
      expect(plans[0]).toMatchObject({ word: ':lafu2', trial: true, boxes: ['md_fu'], ascii: null, example: null, note: '伏’s drawing is still being worked on.' });
      const d = drawDrafts(plans, {}, drawn, extra.svgs, [], undefined, { ':lafu2': [piece('md_la'), piece('md_fu', 400)] }).drafts[0];
      expect(d).toMatchObject({ waits: 'drawing', whole: true });
      expect(d.svg).toContain('M2 2h9v9z');
      expect(d.svg).toContain('stroke-dasharray');
      expect(d.svg).not.toContain('M1 1h9v9z');                            // never the rejected drawing
      expect(d).not.toHaveProperty('trial');
      expect(drawDrafts(plans, {}, drawn, extra.svgs, [], undefined, { ':lafu2': [piece('md_la')] }).drafts[0]).toMatchObject({ svg: null, waits: 'drawing' });
    });
    it('several characters, all approved but not here yet: an ordinary draft, laid out with them added', () => {
      const extra = { typing: { md_la: typing.md_la, md_fu: typing.md_fu }, svgs: { md_la: svgs.md_la, md_fu: svgs.md_fu }, names: {} };
      const { plans } = plan(1, extra), laid = { ':lafu2': [piece('md_la'), piece('md_fu', 400)] };
      const d = drawDrafts(plans, {}, drawn, extra.svgs, [], undefined, laid).drafts[0];
      expect(d).toMatchObject({ ascii: 'lafu2' });
      expect(d).not.toHaveProperty('waits');
      expect(drawDrafts(plans, {}, drawn, extra.svgs, []).undrawn[0].why).toContain('only in a Change Request');
    });
    it("lays a word out with a spelling of its own when the rejected one is typed for something else", () => {
      const t = trialTyping(mine, { typing: {}, svgs: {}, names: { md_fu: { ...typing.md_fu, latin: 'k' }, md_la: typing.md_la } }, ['md_fu', 'md_la']);
      expect(t.md_fu.latin).toBe('zzqaa');
      expect(t.md_la.latin).toBe('la');
      expect(BOX).toContain('viewBox="0 0 350 350"');
    });
  });
  it('gives each a link id of letters, digits and hyphens', () => {
    expect(draftId({ glyph: 'la4fu2_md' })).toBe('g-la4fu2-md');
    expect(draftId({ word: '剌伏', glyphs: ['md_la', 'md_fu'] })).toMatch(/^[a-z0-9][a-z0-9-]{0,39}$/);
  });
  it('reads the drafts the page shows, and finds a released one\'s glossary row by its id', async () => {
    const ok = (body: unknown) => (async () => ({ ok: true, json: async () => body })) as unknown as typeof fetch;
    const got = await publishedDrafts('https://x.supabase.co/', ok({ id: 9, drafts: [{ id: 'g-md-fu', zh: '伏', glyphs: ['md_fu'], svg: '<svg/>' }, { nope: 1 }] }));
    expect(got.map((d) => d.id)).toEqual(['g-md-fu']);
    expect(await publishedDrafts('https://x.supabase.co', (async () => ({ ok: false })) as unknown as typeof fetch)).toEqual([]);
    expect(await publishedDrafts('https://x.supabase.co', (async () => { throw new Error('offline'); }) as unknown as typeof fetch)).toEqual([]);
    expect(isDraftId('g-md-fu')).toBe(true);
    expect(isDraftId('u14')).toBe(false);
    expect(draftRow('g-md-la-md-fu', rows)).toEqual({ section: '2a', row: rows['2a'][2] });
    expect(draftRow('g-nothing', rows)).toBeNull();
  });
});

describe('a custom row', () => {
  it('is kept by the file with its cells, and drawn as a draft from its own words and Output', async () => {
    const { cleanRow, isCustom } = await import('./glossary');
    const r = cleanRow({ word: '牵', glyphs: ['md_fu', 'md_la'], custom: { zh: ' 牵 · 牽 ', input: ['<r>牵</r>勾', ''], output: ['fu2', '  '], extra: 1 } })!;
    expect(isCustom(r)).toBe(true);
    expect(r).toEqual({ word: '牵', glyphs: ['md_fu', 'md_la'], custom: { zh: '牵 · 牽', input: ['<r>牵</r>勾'], output: ['fu2'] } });
    const { plans } = planDrafts([{ section: '9', name: '牵', glyphs: ['md_fu'] }], { '9': [r] }, layout, typing, svgs, new Set());
    expect(plans[0]).toMatchObject({ zh: '牵 · 牽', example: ['<r>牵</r>勾', ''], word: 'fu2', mark: [], glyphs: ['md_fu', 'md_la'] });
  });
  it('is drawn when it stands for a vertical form, which has no spellings of its own (bo1la4_md)', () => {
    const t = { ...typing, xl_bola: { ...T.empty(), latin: 'BL', simplified: '拨剌', vert_variant: 'bo1la4_md' } } as Typing;
    const r = { word: '拨剌', glyphs: ['bo1la4_md'], custom: { zh: '拨剌', input: ['掐<r>拨剌</r>三声'], output: ['掐<r>拨剌</r>三声'] } };
    const { plans, undrawn } = planDrafts([{ section: '1', name: '拨剌', glyphs: ['bo1la4_md'] }], { '1': [r] }, layout, t, { ...svgs, bo1la4_md: SVG('M4 4h9v9z') }, new Set());
    expect(undrawn).toEqual([]);
    expect(plans[0]).toMatchObject({ word: '掐拨剌三声', glyphs: ['bo1la4_md'] });
  });
});

describe('{{u}} words', () => {
  it('lists the words a glossary writes in its definitions, descriptions and foot of the page, each once', () => {
    const doc = { rows: { '2a': [{ glyph: 'lg_gou', meaning: 'like {{an}}, or {{k}}' }, { glyph: 'md_fu', meaning: 'not {this}' }] },
      layout: { groups: [{ id: 'r', title: 'Right', description: 'see {{an}}', sections: ['2a'] }], sections: { '2a': { title: '2a', description: '{{s9k3}}' } }, footer: '# Thanks {{q}}' } };
    expect(jzpWords(doc as never).sort()).toEqual(['an', 'k', 'q', 's9k3']);
  });
  it("lists a custom row's Output lines too, their red marks left out (the font may not write them yet)", () => {
    const doc = { rows: { '2b': [{ word: 'bola', glyphs: ['xl_bola'], custom: { output: ['掐<r>拨剌</r>三声', ' k '] } }] }, layout: { sections: {} } };
    expect(jzpWords(doc as never)).toEqual(['掐拨剌三声', 'k']);
  });
  it('sizes a drawing as the font would: its viewBox in font units, 1000 to the em, its bottom below the baseline', () => {
    expect(drawnStyle('<svg viewBox="10 -880 600 1000">')).toBe('height:1em;width:auto;vertical-align:-0.12em');
    expect(drawnStyle('<svg>')).toBe('');
  });
  it('shows a drawn word as its drawing, a draft in its tooltip, and leaves the others to the font', () => {
    const out = withDrawnWords('A <jzp>an</jzp> and <jzp>k</jzp>', { an: '<svg viewBox="0 0 1 1"></svg>' });
    expect(out).toContain('<jzp class="drawn"><img src="data:image/svg+xml;charset=utf-8,%3Csvg');
    expect(out).toContain('alt="an" style="height:0.001em;width:auto;vertical-align:-0.001em" /></jzp></span> and <jzp>k </jzp>');
    expect(out).toContain('<span class="jzp-draft" data-tip="draft"><jzp class="drawn">');
    expect(withDrawnWords('<jzp>u+k</jzp>', {})).toBe('<jzp>u+k </jzp>');     // a space after it, as on the page: a Latin word's width
  });
  it('gives each word how to type it as its tooltip, a drawn one too', () => {
    const out = withDrawnWords('<jzp>an</jzp> <jzp>u+k</jzp> <jzp>s</jzp>', { an: '<svg viewBox="0 0 1 1"></svg>' }, { an: '安 · an', 'u+k': '挑+勾 · u+k', s: 'a "b"' });
    expect(out).toContain('<span class="jzp-draft" data-tip="draft: 安 · an"><jzp class="drawn">');
    expect(out).toContain('<jzp data-tip="挑+勾 · u+k">u+k </jzp> <jzp data-tip="a &quot;b&quot;">s </jzp>');
  });
});
