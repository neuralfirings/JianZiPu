// The lines a draft can be on (Stable, Candidate, Next): their names, which can be chosen, and reading them online.
import { describe, expect, it, vi } from 'vitest';
import { candidateReleased, choosable, lineInfo, lineTitle, loadLineData, loadLineInfo, newDraftLine, publishLine, type LineInfo, type LinePayload } from './lines';

const info = (line: LineInfo['line'], version: string | null, more: Partial<LineInfo> = {}): LineInfo =>
  ({ line, commit: 'c1', version, date: '2026-12-10T10:00:00Z', design_hash: 'd', csv_hash: 'c', data: `${line}/c1.json`, ...more });

describe('the lines', () => {
  it('are named for the picker', () => {
    expect(lineTitle(info('stable', '3.301'))).toBe('Stable 3.301');
    expect(lineTitle(info('candidate', '3.400-rc.2'))).toBe('Candidate 3.400-rc.2');
    expect(lineTitle(info('next', null))).toBe('Next');
    expect(lineTitle(null)).toBe('Stable');
  });

  it('leave out a candidate once its release is out, unless the draft is on it', () => {
    const lines = { stable: info('stable', '3.301'), candidate: info('candidate', '3.400-rc.2'), next: info('next', null) };
    expect(candidateReleased(lines.candidate, lines.stable)).toBe(false);
    expect(choosable(lines, 'next').map((l) => l.line)).toEqual(['stable', 'candidate', 'next']);
    const out = { ...lines, stable: info('stable', '3.400') };
    expect(candidateReleased(out.candidate, out.stable)).toBe(true);
    expect(candidateReleased(out.candidate, info('stable', '4.000'))).toBe(true);
    expect(choosable(out, 'next').map((l) => l.line)).toEqual(['stable', 'next']);
    expect(choosable(out, 'candidate').map((l) => l.line)).toEqual(['stable', 'candidate', 'next']);
  });

  it('start a new draft on Next when it is online', () => {
    expect(newDraftLine({ stable: info('stable', '3.301'), next: info('next', null) })).toBe('next');
    expect(newDraftLine({ stable: info('stable', '3.301') })).toBe('stable');
  });
});

describe('the lines online', () => {
  it('reads where a line stands, or nothing', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify(info('next', null))));
    expect((await loadLineInfo('https://x.supabase.co/', 'next', f as never))?.commit).toBe('c1');
    expect(String((f.mock.calls[0] as unknown[])[0])).toMatch(/^https:\/\/x\.supabase\.co\/storage\/v1\/object\/public\/lines\/next\/latest\.json\?t=/);
    expect(await loadLineInfo('https://x', 'next', (async () => new Response('', { status: 400 })) as never)).toBeNull();
    expect(await loadLineInfo('https://x', 'next', (async () => new Response('{"nope":1}')) as never)).toBeNull();
    expect(await loadLineInfo('https://x', 'next', (async () => { throw new Error('offline'); }) as never)).toBeNull();
  });

  it("reads a line's files, its spellings from the catalog", async () => {
    const files = { design: { version: 2 }, glyphs: [{ glyph: 'md_7', svg: true, areas: [], latin: 'qi' }], svgs: { md_7: '<svg/>' } };
    const d = await loadLineData('https://x', info('next', null), (async () => new Response(JSON.stringify(files))) as never);
    expect(d.svgs).toEqual({ md_7: '<svg/>' });
    expect(d.typing.md_7?.latin).toBe('qi');
    await expect(loadLineData('https://x', info('next', null), (async () => new Response('', { status: 404 })) as never)).rejects.toThrow(/Next couldn't be loaded \(404\)/);
  });

  it('puts a line online: its files and font first, latest.json last', async () => {
    const puts: { path: string; type: string; cache: string }[] = [];
    const c = { storage: { from: (b: string) => ({ upload: async (path: string, _body: Blob, o: { contentType: string; cacheControl: string }) => {
      expect(b).toBe('lines');
      puts.push({ path, type: o.contentType, cache: o.cacheControl });
      return { error: null };
    } }) } };
    const p = { ref: 'release/3.400', commit: 'abc', date: '2026-12-11', version: '3.400', design: {}, design_hash: 'd', csv_hash: 'c',
      glyphs: [{ glyph: 'yin1_md', svg: true }, { glyph: 'md_7', svg: true }, { glyph: 'not_drawn', svg: false }], svgs: {}, font: true } as unknown as LinePayload;
    const got = await publishLine(c as never, 'candidate', p, new Blob(['ttf']), '3.400-rc.1');
    expect(got).toEqual(lineInfo('candidate', p, '3.400-rc.1', true));
    expect(got.version).toBe('3.400-rc.1');
    expect(got.glyphs).toEqual(['md_7', 'yin1_md']);       // what its font has drawn, for the font page's draft rows
    expect(puts.map((x) => x.path)).toEqual(['candidate/abc.json', 'candidate/abc.ttf', 'candidate/latest.json']);
    expect(puts.map((x) => x.cache)).toEqual(['31536000', '31536000', '60']);
    // Next has no version, and without a font no ttf
    expect(lineInfo('next', p, '3.400', false)).toMatchObject({ version: null, ttf: null, data: 'next/abc.json' });
    expect(lineInfo('next', p, null, false).glyphs).toBeUndefined();
    const none = { storage: { from: () => ({ upload: async () => ({ error: { message: 'Bucket not found' } }) }) } };
    await expect(publishLine(none as never, 'next', p, null)).rejects.toThrow(/run supabase\/014_next\.sql/);
  });
});
