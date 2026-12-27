// The email Save decisions + email… writes from a review's notes (lib/reviewDrafts.ts).
import { describe, it, expect } from 'vitest';
import { decisionText, emptyDraft, loadReviewDraft, mailPictures, reviewEmail, reviewSubject, saveReviewDraft, standing, type GlyphSummary, type ReviewSummary } from './reviewDrafts';

const g = (o: Partial<GlyphSummary>): GlyphSummary => ({ glyph: 'md_x', typed: 'x', status: 'added', svg: '<svg/>', parts: [{ title: 'Drawing', kept: true }], note: '', ...o });
const sum = (o: Partial<ReviewSummary> = {}): ReviewSummary => ({
  glyphs: [
    g({ glyph: 'cao1_md', typed: 'cao', parts: [{ title: 'Drawing', kept: false }, { title: 'Character entry', kept: false }], note: 'Too thin: thicken it.' }),
    g({ glyph: 'zhu4_md', typed: 'zhu4', parts: [{ title: 'Drawing', kept: true }, { title: 'Character entry', kept: false }] }),
    g({ glyph: 'dang4_md', typed: 'dang4', note: 'Lovely <b>work</b>' }),
    g({ glyph: 'ying2_md', typed: 'ying2' }),
    g({ glyph: 'yin1_md', typed: '' })
  ],
  others: [{ title: 'Word type · Standard', kept: true }], otherNote: '', kept: 5, total: 9, ...o
});

describe('the review email', () => {
  it('says where each glyph stands, in words', () => {
    const s = sum();
    expect(decisionText(s.glyphs[0])).toBe('Rejected');
    expect(decisionText(s.glyphs[1])).toBe('Approved: drawing. Rejected: character entry.');
    expect(decisionText(s.glyphs[2])).toBe('Approved');
    const open = g({ parts: [{ title: 'Drawing', kept: true }, { title: 'Character entry', kept: false, open: true }] });
    expect(decisionText(open)).toBe('Approved: drawing. Still deciding: character entry.');
    const fbk = g({ parts: [{ title: 'Drawing', kept: false, open: true, feedback: true }, { title: 'Character entry', kept: true }] });
    expect(decisionText(fbk)).toBe('Approved: character entry. Have Feedback: drawing.');
    expect(decisionText(g({ parts: [{ title: 'Drawing', kept: false, open: true, feedback: true }] }))).toBe('Have Feedback');
    expect(standing(fbk)).toBe('feedback');
    expect([standing(s.glyphs[0]), standing(s.glyphs[1]), standing(s.glyphs[2]), standing(open)]).toEqual(['rejected', 'partial', 'approved', 'open']);
  });
  it('Approved, Partially Approved, then Rejected, a card with its drawing for each glyph; the reply first', () => {
    const m = reviewEmail(sum(), { name: 'Yoyo Lee', title: 'New characters', reply: 'Thank you.\nMost are in.', requestId: 'r1', image: (x) => (x === 'cao1_md' || x === 'ying2_md' ? { src: `blob:${x}`, width: 30, height: 72 } : null) });
    expect(m.subject).toBe('Reviewed: New characters');
    expect(m.text).toContain('Hi Yoyo Lee,');
    expect(m.text).toContain('approved 5 of its 9 changes');
    expect(m.text.indexOf('Most are in.')).toBeLessThan(m.text.indexOf('Approved:'));
    expect(m.text).toContain('Approved:\n\n- dang4_md (a new glyph): Approved\n  Lovely <b>work</b>\n\n- ying2_md (a new glyph): Approved\n\n- yin1_md (a new glyph): Approved');
    expect(m.text).toContain('Rejected:\n\n- cao1_md (a new glyph): Rejected\n  Notes: Too thin: thicken it.');
    expect(m.text).toContain('Partially Approved:\n\n- zhu4_md (a new glyph): Approved: drawing. Rejected: character entry.');
    expect(m.text).not.toContain('Still deciding');
    expect(m.text).toContain('- Word type · Standard: Approved');
    expect(m.text).toContain('https://builder.jianzipufont.com/requests#r1');
    // what they wrote is escaped; the drawing is there for the glyph that has one drawn
    expect(m.html).toContain('Lovely &lt;b&gt;work&lt;/b&gt;');
    expect(m.html).toContain('<img src="blob:cao1_md" width="30" height="72" alt="cao1_md"');
    // an approved glyph with no note or example is drawn too
    expect(m.html).toContain('<img src="blob:ying2_md" width="30" height="72" alt="ying2_md"');
    expect(m.html).toContain('Thank you.<br>Most are in.');
    expect(m.text).not.toMatch(/!/);
  });
  it('a round of a longer review: some glyphs, Still deciding for the undecided, and it says the rest is to come', () => {
    const s = sum({ glyphs: [g({ glyph: 'dang4_md', typed: 'dang4' }), g({ glyph: 'da3zhai1_md', typed: '', parts: [{ title: 'Drawing', kept: false, open: true }], note: 'What is this one for?' }),
      g({ glyph: 'cao1_md', typed: 'cao', parts: [{ title: 'Drawing', kept: false, open: true, feedback: true }], note: 'Thicken it.' })],
      others: [], kept: 1, total: 9, rest: 6 });
    const m = reviewEmail(s, { name: 'Yoyo', title: 'T', reply: '', requestId: 'r1' });
    expect(m.subject).toBe('An update on your Change Request: T');
    expect(reviewSubject(s, 'T')).toBe(m.subject);
    expect(m.text).toContain("Here's where 3 of its glyphs stand; I'm still going through the rest.");
    expect(m.text).toContain('No decision yet (have feedback):\n\n- cao1_md (a new glyph): Have Feedback\n  Thicken it.\n\nStill deciding:\n\n- da3zhai1_md (a new glyph): Still deciding\n  What is this one for?');
    expect(m.text).not.toContain('Other changes');
    // undecided with nothing to say: left out
    const quiet = reviewEmail({ ...s, glyphs: [...s.glyphs, g({ glyph: 'md_xia', typed: 'xia', parts: [{ title: 'Drawing', kept: false, open: true }] })],
      others: [{ title: 'Layout 1', kept: false, open: true }] }, { title: 'T', reply: '', requestId: 'r1' });
    expect(quiet.text).not.toContain('md_xia');
    expect(quiet.text).not.toContain('Other changes');
    expect(quiet.text).toContain("Here's where 3 of its glyphs stand");
  });
  it('each of the Other changes in a box of its own, with your note on it after Notes:', () => {
    const at = { title: 'T', reply: '', requestId: 'r1' };
    const m = reviewEmail(sum({ glyphs: [], others: [{ title: 'Word type · Standard', kept: true, note: 'Nice spacing.' }, { title: 'Glossary · s2', kept: false, note: 'Give it a <title>.\nThen send it again.' }, { title: 'Glossary · footnotes', kept: true }] }), at);
    expect(m.text).toContain('Other changes:\n- Word type · Standard: Approved\n    Notes: Nice spacing.\n- Glossary · s2: Rejected\n    Notes: Give it a <title>.\n    Then send it again.\n- Glossary · footnotes: Approved\n');
    const boxes = m.html.split('<strong>Other changes</strong>')[1].split('<div style="border:1px solid').slice(1);
    expect(boxes).toHaveLength(3);
    expect(boxes[1]).toContain('<strong>Glossary · s2</strong>: <span style="color:#a3352b">Rejected</span>');
    expect(boxes[1]).toContain('<strong>Notes:</strong> Give it a &lt;title&gt;.<br>Then send it again.');
    expect(boxes[2]).not.toContain('Notes:');
    // undecided ones go in only once something is said about one of them
    const open = (note?: string) => reviewEmail(sum({ glyphs: [], others: [{ title: 'Layout 1', kept: false, open: true, note }], rest: 1 }), at).text;
    expect(open()).not.toContain('Other changes');
    expect(open('What is this for?')).toContain('- Layout 1: Still deciding\n    Notes: What is this for?');
  });
  it('a card in the glyph\'s for its character entry and glossary row: what each says, before where it changed, words as pictures', () => {
    const entry = { title: 'Character entry', kept: true, cells: [{ label: 'Latin Entry', now: [{ text: 'du' }], was: [{ text: 'duo <b>' }] }, { label: '简体', now: [{ text: '度' }] }] };
    const pic = { key: 'word:after:48:du', svg: '<svg viewBox="0 0 1 1"/>', px: 48 };
    const side = (o = {}) => ({ zh: ['度', '渡'], pinyin: 'dù', ascii: ['du', 'd<'], input: [{ text: 'du 度', html: '<b>du</b>' }, { text: ':du' }], output: [{ text: 'du', pic }], meaning: [], changed: [], ...o });
    const row = { title: 'Glossary row · du4_md', kept: false, row: { section: '1.3. Left hand', now: side({ changed: ['meaning'], meaning: [{ text: 'Pass ', html: '<em>Pass</em> ' }, { text: 'du', pic }] }), was: side({ changed: ['meaning'] }) } };
    const alone = { title: 'Glossary row · md_o', kept: false, gone: true, row: { section: '1.4. Slides', now: side() } };
    const s = sum({ glyphs: [g({ glyph: 'du4_md', typed: 'du', parts: [{ title: 'Drawing', kept: true }, entry, row] }), g({ glyph: 'lg_mo', typed: 'j', parts: [entry] })],
      others: [{ title: 'Word type · Standard', kept: true }, alone] });
    const m = reviewEmail(s, { title: 'T', reply: '', requestId: 'r1', image: (x) => (x === pic.key ? { src: 'blob:w', width: 20, height: 48 } : null) });
    const [mo, du] = m.html.split('<strong>du4_md');         // lg_mo comes first, under Approved
    expect(mo).toMatch(/<strong>Approved<\/strong>.*<strong>lg_mo<.*<strong>Partially Approved<\/strong>/);     // du4_md's glossary row wasn't approved
    for (const x of [mo, du]) expect(x).toContain('<strong>Character Entry</strong>: <span style="color:#2f6b3a">Approved</span>');
    expect(m.html).toContain('<strong>Glossary Row · du4_md</strong>: <span style="color:#a3352b">Rejected</span>');
    expect(m.html).toContain('before: duo &lt;b&gt;');
    // the row laid out as on the font page: a header, then Before and After, what changed tinted
    const [changed, taken] = [m.html.split('Glossary Row · du4_md')[1].split('Glossary Row · md_o')[0], m.html.split('Glossary Row · md_o')[1]];
    expect([...changed.matchAll(/<th[^>]*>([^<]*)/g)].map((x) => x[1])).toEqual(['中文', 'ASCII', 'Example', 'Definition']);
    expect(changed.indexOf('>Before<')).toBeLessThan(changed.indexOf('>After<'));
    expect(changed).toContain('d&lt;');
    expect(changed).toMatch(/<b>du<\/b><br>:du<\/td><td[^>]*>→<\/td><td align="center"><img src="blob:w"/);
    expect(changed.match(/background:#f8ebd0;[^>]*>/g)?.length).toBe(1);
    expect(changed).toMatch(/background:#f8ebd0;"><em>Pass<\/em> <img src="blob:w" width="20" height="48" alt="du"/);
    expect(taken).not.toMatch(/>Before<|>After<|>Definition<|#f8ebd0/);     // one row; no definition, so no column for it
    expect(m.html).toContain("The drawing isn't changed.");             // lg_mo: only its character entry did
    expect(m.html).toContain('<strong>Glossary Row · md_o</strong> (taken out)');
    expect(m.text).toContain('  Character Entry: Approved\n    Latin Entry: du (before: duo <b>)\n    简体: 度\n  Glossary Row · du4_md: Rejected\n    1.3. Left hand\n    Before: 度 渡 dù | du, d< | du 度 / :du → du\n    After: 度 渡 dù | du, d< | du 度 / :du → du | Pass du');
    // each picture once, however many cards show it
    expect(mailPictures(s).map((p) => [p.key, p.px])).toEqual([['du4_md', 72], ['word:after:48:du', 48], ['lg_mo', 72]]);
  });
  it('beside the drawing: the character entry and the areas, a box and a decision each', () => {
    const entry = (o = {}) => ({ title: 'Character entry', kept: true, cells: [{ label: 'Latin Entry', now: [{ text: 'lei' }] }], ...o });
    const area = (name: string, o = {}) => ({ title: `Area · ${name}`, area: name, kept: true, ...o });
    const mail = (o: Partial<GlyphSummary>) => reviewEmail(sum({ glyphs: [g({ glyph: 'lei2_md', typed: 'lei · 擂 · 雷', ...o })], others: [] }), { title: 'T', reply: '', requestId: 'r1', image: () => ({ src: 'blob:l', width: 72, height: 72 }) });
    const drawing = { title: 'Drawing', kept: true };
    const same = mail({ parts: [drawing, entry(), area('Character'), area('<Left>')], note: 'Nice.' });
    const boxed = '<div style="border:1px solid #ddd8d1;border-radius:6px;padding:10px 14px;margin:', ok = '<span style="color:#2f6b3a">Approved</span>';
    // titled by its name and Chinese; the drawing's box in one cell, the entry's and the areas' in the next, then the note
    expect(same.html).toContain('<strong>lei2_md · 擂 · 雷</strong>');
    expect(same.html).toContain(`${boxed}0"><p style="margin:0 0 8px"><strong>Glyph Design</strong>: ${ok}</p><p style="margin:0"><img src="blob:l"`);
    expect(same.html).toContain(`style="display:block;border:0"></p></div></td><td>${boxed}0"><p style="margin:0"><strong>Character Entry</strong>: ${ok}</p><table`);
    expect(same.html).toContain(`${boxed}10px 0 0"><p style="margin:0"><strong>Areas</strong>: ${ok}</p>`);
    expect(same.html).toContain('>Character</p><p style="margin:4px 0 0;font-size:14px">&lt;Left&gt;</p></div></td></tr></table><p style="margin:12px 0 0">Nice.</p>');
    expect(same.text).toContain('  Areas: Character: Approved, <Left>: Approved');
    // a drawing the request leaves alone: approved, as it's in the font already; a glyph with none says nothing
    const alone = mail({ status: 'changed', parts: [entry()] });
    expect(alone.html).toContain(`<strong>Glyph Design</strong>: ${ok}</p>`);
    expect(alone.html).toContain("The drawing isn't changed.");
    expect(mail({ status: 'added', svg: null, parts: [entry()] }).html).toContain('<strong>Glyph Design</strong></p>');
    const mixed = mail({ status: 'changed', parts: [drawing, entry({ kept: false }), area('Left', { gone: true }), area('Right', { kept: false, open: true, feedback: true })] });
    expect(mixed.html).toContain('<strong>Character Entry</strong>: <span style="color:#a3352b">Rejected</span>');
    expect(mixed.html).toContain(`<strong>Areas</strong></p><p style="margin:4px 0 0;font-size:14px">Left (taken out): ${ok}</p>`);
    expect(mixed.html).toContain('Right (added): <span style="color:#b45309">Have Feedback</span>');
  });
  it('a rejected glyph: its glossary row first, then Notes: in bold; elsewhere the note first, as it is', () => {
    const side = { zh: ['擂'], pinyin: '', ascii: ['lei'], input: [], output: [], meaning: [], changed: [] };
    const row = (kept: boolean) => ({ title: 'Glossary row', kept, row: { section: '1.3. Left hand', now: side } });
    const mail = (drawing: boolean, kept: boolean) => reviewEmail(sum({ glyphs: [g({ parts: [{ title: 'Drawing', kept: drawing }, row(kept)], note: 'Thicken it.', example: 'lei' })], others: [] }), { title: 'T', reply: '', requestId: 'r1' });
    const no = mail(false, false), some = mail(true, false);
    expect(no.html).toMatch(/<strong>Glossary Row<\/strong>.*<strong>Notes:<\/strong> Thicken it\.<\/p>.*For example/);
    expect(no.text).toMatch(/Glossary Row: Rejected[^]*\n  Notes: Thicken it\.\n  For example, lei/);
    expect(some.html).toMatch(/Thicken it\.<\/p>.*For example.*<strong>Glossary Row<\/strong>/);
    expect(some.html).not.toContain('Notes:');
  });
  it('an example on a glyph: its words, and their picture when it drew', () => {
    const s = sum();
    s.glyphs[0].example = 'cao shangcaoxia';
    s.glyphs[3].example = 'ying2 shang';
    const m = reviewEmail(s, { title: 'T', reply: '', requestId: 'r1', image: (x) => (x === 'example:cao1_md' ? { src: 'blob:e', width: 150, height: 64 } : null) });
    expect(m.text).toContain('  Notes: Too thin: thicken it.\n  For example, cao shangcaoxia (drawn in the HTML email)');
    expect(m.html).toContain('<img src="blob:e" width="150" height="64" alt="cao shangcaoxia"');
    expect(m.text).toContain('- ying2_md (a new glyph): Approved\n  For example, ying2 shang');
  });
  it('nothing approved: not taken this time, and no word of a release; a name that is an email address isn\'t used', () => {
    const s = sum({ glyphs: [g({ parts: [{ title: 'Drawing', kept: false }] })], others: [], kept: 0, total: 1 });
    const m = reviewEmail(s, { name: 'yo@example.com', title: 'T', reply: '', requestId: 'r1' });
    expect(m.subject).toBe('Not taken this time: T');
    expect(m.text.startsWith('Hi,\n')).toBe(true);
    expect(m.text).toContain("won't take its changes this time");
    expect(m.text).not.toContain('release candidate');
  });
});

describe('a review draft', () => {
  // the table's one row
  const table = (row: Record<string, unknown> | null = null) => {
    const t = { row, from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: t.row, error: null }) }) }),
      upsert: (r: Record<string, unknown>) => { t.row = r; return { select: () => ({ single: async () => ({ data: { updated_at: 'now' }, error: null }) }) }; } }) };
    return t;
  };
  it('keeps what was emailed beside the picks, and hands them back apart', async () => {
    const t = table(), d = { ...emptyDraft(), picks: { 'glyph:a': 'keep' as const }, emailed_at: 'x', emailed: { a: 'said' } };
    await saveReviewDraft(t as never, 'r1', d);
    const back = await loadReviewDraft(t as never, 'r1');
    expect(back?.picks).toEqual({ 'glyph:a': 'keep' });
    expect(back?.emailed).toEqual({ a: 'said' });
  });
  it('one emailed before that was kept says so (null); one never emailed has nothing', async () => {
    expect((await loadReviewDraft(table({ picks: {}, emailed_at: 'x' }) as never, 'r1'))?.emailed).toBeNull();
    expect((await loadReviewDraft(table({ picks: {}, emailed_at: null }) as never, 'r1'))?.emailed).toEqual({});
  });
});
