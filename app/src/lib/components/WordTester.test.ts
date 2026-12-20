// The Tester (Layouts panel, glyph editor): a word whose glyph is in no area draws empty, and it says why.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://x/glyphs/yin1_md/edit'), state: {} } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
const words = vi.hoisted(() => vi.fn());
vi.mock('$lib/api', async (orig) => ({ ...(await orig<object>()), api: { words } }));
import WordTester from './WordTester.svelte';
import { app } from '$lib/state.svelte';
import * as T from '$lib/typing';
import type { Design } from '$lib/api';

afterEach(() => { document.body.innerHTML = ''; words.mockReset(); });
const word = (w: string, glyphs: string[]) => ({ word: w, glyphs, layout: null, pieces: [] });

describe('the Tester', () => {
  it('says which glyph is in no area, and not for letters', async () => {
    const design = { version: 2, areas: { md: { size: [350, 350], glyphs: ['md_ming'] } }, layouts: {} } as unknown as Design;
    app.typing = { md_ming: { ...T.empty(), latin: 'ming' }, yin1_md: { ...T.empty(), latin: 'qwe' } };
    words.mockResolvedValue({ ok: true, words: [word('qwe', ['yin1_md']), word('ming', ['md_ming']), word('xyz', ['x', 'y', 'z'])] });
    const c = mount(WordTester, { target: document.body, props: { design, glyph: 'yin1_md' } });
    (document.querySelector('input[type="text"]') as HTMLInputElement).value = 'qwe ming xyz';
    document.querySelector('input[type="text"]')!.dispatchEvent(new Event('input'));
    flushSync();
    await vi.waitFor(() => expect(document.querySelector('.noarea')).not.toBeNull());
    expect(document.querySelector('.noarea')!.textContent).toMatch(/^yin1_md isn't in an area yet/);
    unmount(c);
  });
});
