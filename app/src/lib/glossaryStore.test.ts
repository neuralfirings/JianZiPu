// The glossary kept online: the file the page loads, a version's note, and a Change Request's kept rows.
import { describe, expect, it } from 'vitest';
import { changeNote, publishedFile, waitingLines, candidatePage, candidateFile, candidateToRefresh, previewPage, type GlossaryDoc, type Rendered } from './glossaryStore';
import { isGlossaryId, keptGlossary, snapshot } from './requests';
import { makeBundle } from './bundle';
import type { Design } from './api';

const layout = { groups: [{ id: 'right', title: '2. Right hand', sections: ['2a'] }], sections: { '2a': { title: '2a. Strokes' } } };
const doc = (rows: GlossaryDoc['rows']): GlossaryDoc => ({ rows, layout });
const R: Rendered = { ok: true, html: '<table></table>', nav: '<a></a>', rows: 3, waiting: [], problems: [], font: '3.301', new: ['md_new'] };

describe('the published file', () => {
  it('holds the glossary, its HTML and the font it was written with', () => {
    const f = publishedFile(doc({ '2a': [{ glyph: 'lg_gou' }] }), R, 7, new Date('2026-12-01T10:00:00Z'));
    expect(f).toMatchObject({ id: 7, font: '3.301', html: '<table></table>', nav: '<a></a>', count: 3, published_at: '2026-12-01T10:00:00.000Z' });
    expect(f.rows['2a']).toEqual([{ glyph: 'lg_gou' }]);
    expect(f.rc).toBeUndefined();
  });
  it("a candidate's names its version, its font file and the glyphs new in it", () => {
    const f = publishedFile(doc({}), R, null, new Date(), { version: '3.400-rc.2', ttf: 'rc/3.400-rc.2.ttf' });
    expect(f).toMatchObject({ font: '3.400-rc.2', rc: '3.400-rc.2', ttf: 'rc/3.400-rc.2.ttf', fresh: ['md_new'] });
    expect(candidatePage('3.400-rc.2')).toBe('https://jianzipufont.com/?rc=3.400-rc.2#glossary');
  });
  it("names the candidate the preview page offers", () => {
    expect(candidateFile('v4.000-rc.1', 'me/JianZiPu', new Date('2026-12-11T09:00:00Z'))).toEqual({
      version: '4.000', tag: '4.000-rc.1', ttf: 'rc/4.000-rc.1.ttf', date: '2026-12-11T09:00:00.000Z',
      notes_url: 'https://github.com/me/JianZiPu/releases/tag/v4.000-rc.1' });
    expect(candidateFile('4.000-rc.2').notes_url).toBe('https://github.com/neuralfirings/JianZiPu/releases/tag/v4.000-rc.2');
    expect(previewPage()).toBe('https://jianzipufont.com/vnext');
  });
  it("writes the offered candidate's page again only from its own release branch", () => {
    const offered = candidateFile('4.000-rc.2');
    expect(candidateToRefresh(['v4.000-rc.1', 'v4.000-rc.2'], offered)).toBe('4.000-rc.2');
    expect(candidateToRefresh(['v4.000-rc.1'], offered)).toBeNull();      // the branch is behind what the page offers
    expect(candidateToRefresh(['v4.000-rc.2'], null)).toBeNull();         // the page offers none
    expect(candidateToRefresh(undefined, offered)).toBeNull();            // not on a release branch (or hosted)
  });
  it('says which rows wait for the font', () => {
    expect(waitingLines([{ section: '2a', name: '引上', glyphs: ['yin3_md'] }], (s) => `title of ${s}`)).toEqual(['引上 (title of 2a) waits for yin3_md']);
  });
});

describe("a version's note", () => {
  it('counts rows added, edited and removed, and names the subtitles', () => {
    const a = doc({ '2a': [{ glyph: 'lg_gou' }, { glyph: 'lg_tiao', meaning: 'out' }, { glyph: 'lg_mo' }] });
    const b = doc({ '2a': [{ glyph: 'lg_gou' }, { glyph: 'lg_tiao', meaning: 'outward' }, { glyph: 'lg_ti' }] });
    expect(changeNote(a, b)).toBe('1 row added, 1 row edited, 1 row removed in 2a');
    expect(changeNote(a, a)).toBe('no changes');
    // ids given at a save aren't edits
    expect(changeNote(a, doc({ '2a': a.rows['2a'].map((r, i) => ({ id: `r2222${i + 2}`, ...r })) }))).toBe('no changes');
    expect(changeNote(a, doc({ '2a': [a.rows['2a'][1], a.rows['2a'][0], a.rows['2a'][2]] }))).toBe('1 subtitle reordered in 2a');
    expect(changeNote(a, { rows: a.rows, layout: { ...layout, sections: { '2a': { title: 'Strokes' } } } })).toBe('titles or descriptions');
  });
});

describe("a Change Request's kept glossary rows", () => {
  const design = { version: 2, areas: {}, layouts: [] } as unknown as Design;
  const base = { '2a': [{ glyph: 'lg_gou' }] };
  const theirs = { '2a': [{ glyph: 'lg_gou' }, { glyph: 'lg_new', meaning: 'a new stroke' }, { word: '勾新', glyphs: ['lg_gou', 'lg_new'] }] };
  const draft = makeBundle({ design, typing: {}, svgs: {}, baseDesign: design, baseTyping: {}, baseSvgs: {}, base: { commit: null, design_hash: '', csv_hash: '' },
    author: {}, glossary: theirs, baseGlossary: base, glossaryLayout: layout, baseGlossaryLayout: layout });
  const ids = ['glossary-row:2a:g:lg_new', 'glossary-row:2a:w:勾新'];
  const request = { bundle: snapshot(draft, {}, ids).bundle };

  it('go into the glossary as it is now, beside what it gained since', () => {
    // the glossary online moved on since the draft started: another row came in
    const cur = { design, typing: {}, svgs: {}, glossary: { '2a': [{ glyph: 'lg_gou' }, { glyph: 'lg_tiao' }] }, glossaryLayout: layout };
    const got = keptGlossary(request, [ids[0]], {}, cur)!;
    expect(got.n).toBe(1);
    expect(got.glossary['2a'].map((r) => ('glyph' in r ? r.glyph : r.word)).sort()).toEqual(['lg_gou', 'lg_new', 'lg_tiao']);
    // the other row wasn't kept, and keeping the same one again brings nothing
    expect(keptGlossary(request, [ids[0]], {}, { ...cur, glossary: got.glossary })).toBeNull();
    expect(keptGlossary(request, ['glyph:lg_new'], {}, cur)).toBeNull();
  });
  it('are told from font changes by their id', () => {
    expect(['glossary-row:2a:g:x', 'glossary:2a', 'glossary-titles'].every(isGlossaryId)).toBe(true);
    expect(['glyph:x', 'spelling:x', 'design:area:hui'].some(isGlossaryId)).toBe(false);
  });
});
