import * as T from './typing';
import { describe, expect, it } from 'vitest';
import { footerHtml, footnotes, meaningHtml, missingNotes, notesOf, rowExample, rowExampleMarked, byId, changedLayout, cleanLayout, glossarySearchText, leftOut, marksGlyph, markWordIn, markdown, newId, sectionList, titlesSummary, exampleHtml, exampleText, usageFrom, verticalTemplate, changedSections, cleanRows, cleanRow, isRowId, newRowId, rowById, withIds, describeUses, moveRow, refuse, renameInRows, sectionSummary, usesOf, type Section } from './glossary';

import type { Typing } from './typing';
import { empty } from './typing';

const g = (glyph: string, meaning?: string) => ({ glyph, ...(meaning ? { meaning } : {}) });
const w = (word: string, ...glyphs: string[]) => ({ word, glyphs });
const sections: Section[] = [{ id: '1a', title: '1a: A', usage: ['{}9k3', '{}九勾三'] }, { id: '3e', title: '3e: E' }, { id: '99', title: '99: Hidden', hidden: true }];

describe('the glossary rows', () => {
  it('moves a row within a section and to another, counting the gaps before the move', () => {
    const rows = { '1a': [g('a'), g('b'), g('c')], '3e': [g('x')] };
    expect(moveRow(rows, { sid: '1a', index: 0 }, { sid: '1a', index: 3 })['1a']).toEqual([g('b'), g('c'), g('a')]);
    expect(moveRow(rows, { sid: '1a', index: 2 }, { sid: '1a', index: 0 })['1a']).toEqual([g('c'), g('a'), g('b')]);
    expect(moveRow(rows, { sid: '1a', index: 1 }, { sid: '1a', index: 2 })['1a']).toEqual(rows['1a']);     // the gap after itself
    const m = moveRow(rows, { sid: '1a', index: 1 }, { sid: '3e', index: 0 });
    expect(m).toEqual({ '1a': [g('a'), g('c')], '3e': [g('b'), g('x')] });
    expect(rows['1a']).toHaveLength(3);                                                                       // not changed in place
    expect(moveRow(rows, { sid: '1a', index: 0 }, { sid: '4', index: 0 })['4']).toEqual([g('a')]);           // into an empty section
  });
  it('refuses only a row twice in one section', () => {
    expect(refuse({}, w('少息', 'a', 'b'), sections[0])).toBeNull();          // a word fits any section
    expect(refuse({ '3e': [g('a')] }, g('a'), sections[1])).toMatch(/already/);
    expect(refuse({ '3e': [g('a')] }, g('a'), sections[1], 0)).toBeNull();
    expect(refuse({ '3e': [g('a')] }, w('少息', 'a', 'b'), sections[1])).toBeNull();
  });
  it('says where a glyph is used, a section at a time', () => {
    const uses = usesOf({ '1a': [g('a')], '3e': [w('少息', 'a', 'b'), w('大息', 'c', 'b'), g('b')], '99': [g('d')] }, sections);
    expect(describeUses(uses.a, sections)).toEqual(['1a: own row', '3e: in 少息']);
    expect(describeUses(uses.b, sections)).toEqual(['3e: own row, in 少息, 大息']);
    expect(describeUses(uses.d, sections)).toEqual(['99 (hidden): own row']);
    expect(uses.e).toBeUndefined();
  });
  it('renames a glyph in its rows and words', () => {
    const r = renameInRows({ '1a': [g('a', 'm')], '3e': [w('少息', 'a', 'b')], '99': [g('c')] }, 'a', 'z');
    expect(r.rows).toEqual({ '1a': [g('z', 'm')], '3e': [w('少息', 'z', 'b')], '99': [g('c')] });
    expect(r.changed).toEqual(['1a', '3e']);
  });
  it('cleans rows from a draft and tells sections apart', () => {
    expect(cleanRows({ '1a': [{ glyph: ' a ', meaning: '' }, { nope: 1 }, { word: 'x', glyphs: [] }], '3e': 'no' })).toEqual({ '1a': [g('a')] });
    expect(cleanRows([])).toBeUndefined();
    // a custom row may stand for no glyph (a term like 虚); an ordinary word may not
    expect(cleanRows({ '1a': [{ word: '虚', glyphs: [], custom: { zh: '虚', ascii: 'xu' } }] })?.['1a'][0]).toMatchObject({ word: '虚', glyphs: [] });
    expect(cleanRows({ '3e': [{ word: '少息', glyphs: ['a', 'b'], typed: ' :shaoxi ' }, { glyph: 'k', typed: '' }] })).toEqual({ '3e': [{ word: '少息', glyphs: ['a', 'b'], typed: ':shaoxi' }, g('k')] });
    expect(cleanRows({ '1a': [{ glyph: 'a', usage: [' s9{} ', ''] }, { glyph: 'b', usage: ['', ''] }] })).toEqual({ '1a': [{ glyph: 'a', usage: ['s9{}', ''] }, g('b')] });
    expect(changedSections({ '1a': [g('a')], '3e': [] }, { '1a': [g('a')], '99': [g('b')] })).toEqual(['99']);
    expect(['99', '3x', '1a', '4', '1d-v', '1d'].sort(byId)).toEqual(['1a', '1d', '1d-v', '3x', '4', '99']);
  });
  it('sums up what changed in a section', () => {
    expect(sectionSummary([g('a'), g('b'), g('c')], [g('c'), g('a', 'x'), w('少息', 'a', 'b')]))
      .toEqual(['added 少息', 'removed b', 'moved c, a', 'definition of a']);
    expect(sectionSummary([g('a')], [{ glyph: 'a', usage: ['{}5', '{}五'] }])).toEqual(['example of a']);
  });
});

describe("a row's example word", () => {
  const sp = (o: Record<string, string>) => ({ ...empty(), ...o });
  const t: Typing = { md_ming: sp({ latin: 's', simplified: '名' }), md_9: sp({ common: '9', simplified: '九' }), lg_gou: sp({ latin: 'k', simplified: '勾' }),
    md_3: sp({ common: '3', simplified: '三' }), md_7: sp({ common: '7', simplified: '七' }), md_zhong: sp({ latin: 'd', simplified: '中' }),
    md_san: sp({ common: '0', simplified: '散' }), md_6: sp({ common: '6', simplified: '六' }), xl_cuo: sp({ latin: 'C', simplified: '撮' }), md_x: sp({ latin: 'zz' }) };
  const typed = (glyphs: string[], texts: string[]) => ({ glyphs, texts, clusters: texts.map((_, i) => i) });
  it('makes the Chinese from ASCII, the row glyph as {}', () => {
    const r = usageFrom('s9k3', typed(['md_ming', 'md_9', 'lg_gou', 'md_3'], ['s', '9', 'k', '3']), 'lg_gou', t);
    expect(r).toEqual({ source: 's9{}3', other: '名九{}三', zh: false, missing: [] });
  });
  it('marks a word in its example only when the example has more than the word', () => {
    const tw: Typing = { ...t, md_dai: sp({ latin: 'dai', simplified: '带' }), md_qi: sp({ latin: 'qi', simplified: '起' }) };
    const word = ['md_dai', 'md_qi'];
    expect(usageFrom('s9k6 daiqi', typed(['md_ming', 'md_9', 'lg_gou', 'md_6', 'space', 'md_dai', 'md_qi'], ['s', '9', 'k', '6', ' ', 'dai', 'qi']), word, { ...tw, md_6: sp({ common: '6', simplified: '六' }) }))
      .toMatchObject({ source: 's9k6 <r>daiqi</r>', other: '名九勾六 <r>带起</r>' });
    expect(usageFrom(':daiqi', typed(['blank_colon', 'md_dai', 'md_qi'], [':', 'dai', 'qi']), word, tw)).toMatchObject({ source: ':daiqi', other: ':带起' });
    // one saved before words were marked: marked where it's shown, red by the same rule as a glyph
    const old = markWordIn(['s9k6 daiqi', '名九勾六 带起'], tw, word);
    expect(old).toEqual(['s9k6 <r>daiqi</r>', '名九勾六 <r>带起</r>']);
    expect(marksGlyph(old)).toBe(true);
    expect(marksGlyph(markWordIn([':daiqi', ':带起'], tw, word))).toBe(false);
  });
  it('keeps the space between the words of an example in context', () => {
    const tt: Typing = { ...t, md_tc: sp({ latin: 'tc', simplified: '推出' }) };
    expect(usageFrom('名九勾三 推出', typed(['md_ming', 'md_9', 'lg_gou', 'md_3', 'space', 'md_tc'], ['名', '九', '勾', '三', ' ', '推出']), 'md_tc', tt))
      .toEqual({ source: '名九勾三 {}', other: 's9k3 {}', zh: true, missing: [] });
  });
  it('makes the ASCII from Chinese, commas and the chord bar included', () => {
    const r = usageFrom('撮中七，七｜散六', typed(['xl_cuo', 'md_zhong', 'md_7', 'md_7', 'blank_bar', 'md_san', 'md_6'], ['撮', '中', '七，', '七', '｜', '散', '六']), 'xl_cuo', t);
    expect(r).toEqual({ source: '{}中七，七｜散六', other: '{}d7,7|06', zh: true, missing: [] });
    // 十二 is the twelfth hui on its own (10.2 is 十徽二): nothing added, as the row's glyph or not
    const t12: Typing = { ...t, md_12: sp({ common: '12', simplified: '十二' }), md_5: sp({ common: '5', simplified: '五' }) };
    expect(usageFrom('s12k5', typed(['md_ming', 'md_12', 'lg_gou', 'md_5'], ['s', '12', 'k', '5']), 'md_12', t12)).toMatchObject({ other: '名{}勾五' });
    expect(usageFrom('s12k5', typed(['md_ming', 'md_12', 'lg_gou', 'md_5'], ['s', '12', 'k', '5']), 'lg_gou', t12)).toMatchObject({ other: '名十二{}五' });
    // a hui number then 半 (or a numeral) reads as a decimal in Chinese: a comma keeps them apart; and the
    // row's glyph keeps the spelling typed (bl, not banlun), marked
    const tb: Typing = { ...t, lg_banlun: sp({ latin: 'banlun', latin_alt: 'bl', simplified: '半轮' }) };
    expect(usageFrom('s9bl7', typed(['md_ming', 'md_9', 'lg_banlun', 'md_7'], ['s', '9', 'bl', '7']), 'lg_banlun', tb))
      .toMatchObject({ source: 's9<r>bl</r>7', other: '名九，{}七' });
    expect(usageFrom('s9banlun7', typed(['md_ming', 'md_9', 'lg_banlun', 'md_7'], ['s', '9', 'banlun', '7']), 'lg_banlun', tb))
      .toMatchObject({ source: 's9{}7' });
    expect(usageFrom('s9bl7', typed(['md_ming', 'md_9', 'lg_banlun', 'md_7'], ['s', '9', 'bl', '7']), 'md_ming', tb))
      .toMatchObject({ other: '{}九，半轮七' });
    expect(exampleText('s9<r>bl</r>7', 'banlun')).toBe('s9bl7');
    const p = usageFrom('5.4k3', typed(['md_5.4', 'lg_gou', 'md_3'], ['5.4', 'k', '3']), 'lg_gou', t);
    expect(p).toMatchObject({ other: '五点四{}三' });
  });
  it("says which part has no spelling in the other language, and refuses an example without the row's glyph", () => {
    expect(usageFrom('zzk', typed(['md_x', 'lg_gou'], ['zz', 'k']), 'lg_gou', t)).toMatchObject({ other: null, missing: ['zz'] });
    expect(usageFrom('s9', typed(['md_ming', 'md_9'], ['s', '9']), 'lg_gou', t)).toMatchObject({ error: expect.stringMatching(/doesn't type lg_gou \(勾\)/) });
  });
  it("makes a vertical row's example: a glyph as {} (its vertical form counts), a word written out, the colon kept", () => {
    const tv: Typing = { ...t, md_san: sp({ common: '0', simplified: '散', vert_variant: 'md_san2' }), md_san2: sp({ latin: 'san' }),
      md_da: sp({ latin: 'v', simplified: '大' }), md_xi: sp({ latin: 'xi', simplified: '息' }) };
    expect(usageFrom(':san5', typed(['blank_colon', 'md_san2', 'md_5'], [':', 'san', '5']), 'md_san', { ...tv, md_5: sp({ common: '5', simplified: '五' }) }))
      .toEqual({ source: ':{}5', other: ':{}五', zh: false, missing: [] });
    expect(usageFrom('：大息七', typed(['blank_colon', 'md_da', 'md_xi', 'md_7'], ['：', '大', '息', '七']), ['md_da', 'md_xi'], tv))
      .toEqual({ source: ':<r>大息</r>七', other: ':<r>vxi</r>7', zh: true, missing: [] });   // the word red: there's more
    expect(usageFrom(':v7', typed(['blank_colon', 'md_da', 'md_7'], [':', 'v', '7']), ['md_da', 'md_xi'], tv))
      .toMatchObject({ error: expect.stringMatching(/doesn't type md_xi \(息\)/) });
    expect(verticalTemplate(tv, { word: '大息', glyphs: ['md_da', 'md_xi'] })).toEqual([':vxi', ':大息']);
    expect(verticalTemplate(tv, { glyph: 'md_san' })).toEqual([':{}', ':{}']);
    // a glyph the font sets vertically by itself needs no colon, nor does a word holding one
    expect(verticalTemplate(tv, { glyph: 'md_da' }, new Set(['md_da']))).toEqual(['{}', '{}']);
    expect(verticalTemplate(tv, { word: '大息', glyphs: ['md_da', 'md_xi'] }, new Set(['md_xi']))).toEqual(['vxi', '大息']);
    expect(exampleHtml(':{}<r>|</r>', 'san', false)).toBe(':san|');
    // the glyph is marked when the example has more in it than the glyph
    expect([[':{}5', ':{}五'], ['s9{}k3', ''], ['{}', '{}'], [':{}', ':{}'], [':vxi', ':大息']].map((u) => marksGlyph(u as [string, string])))
      .toEqual([true, true, false, false, false]);
    expect(marksGlyph(['s9<r>bl</r>7', ''])).toBe(true);
    expect(marksGlyph([':<r>bl</r>', ':{}'])).toBe(false);
  });
  it('fills a template as text and as marked HTML', () => {
    expect(exampleText('{}d7,7<r>|</r>06', 'C')).toBe('Cd7,7|06');
    expect(exampleHtml('s9{}k3', '&gt;')).toBe('s9<span class="r">&amp;gt;</span>k3');
    expect(exampleHtml('{}d7<r>|</r>0', 'C')).toBe('<span class="r">C</span>d7<span class="r">|</span>0');
  });
});

describe('section titles, subtitles and descriptions', () => {
  it('reads a little Markdown, the same as the server', () => {
    expect(markdown('Preface with `:`. **Best** use *Chinese*.')).toBe('<p>Preface with <text>:</text>. <strong>Best</strong> use <em>Chinese</em>.</p>');
    expect(markdown('<u>Vertical only</u>\n<small>see [this](#glossary-left)</small>')).toBe('<p><u>Vertical only</u><br /><small>see <a href="#glossary-left">this</a></small></p>');
    expect(markdown('one\n\n- a\n- `s9k3`')).toBe('<p>one</p>\n<ul><li>a</li><li><text>s9k3</text></li></ul>');
    expect(markdown('ex: <jzp>Cs9,3|05</jzp>')).toBe('<p>ex: <jzp>Cs9,3|05</jzp></p>');
    const bad = markdown('<img src=x onerror=alert(1)> <script>x</script> <u onclick="x">u</u> [x](javascript:alert(1))');
    expect(bad).not.toMatch(/<img|<script|<u |href="javascript/);
  });
  it('orders subtitles by their section titles and names new ones', () => {
    const l = { groups: [{ id: 'b', title: 'B', sections: ['2a'] }, { id: 'a', title: 'A', sections: ['1a'] }],
      sections: { '1a': { title: '1a', usage: ['{}', '{}'] as [string, string] }, '2a': { title: '2a' }, '99': { title: 'h', hidden: true } } };
    expect(sectionList(l).map((x) => x.id)).toEqual(['2a', '1a', '99']);
    // visibility is its own switch; a hidden section title hides its subtitles; the old kind 'hidden' reads as one
    expect(sectionList({ ...l, groups: [...l.groups, { id: 'h', title: 'H', hidden: true, sections: ['99'] }] }).map((x) => !!x.hidden)).toEqual([false, false, true]);
    expect(sectionList({ groups: [{ id: 'x', title: 'X', hidden: true, sections: ['2a'] }], sections: { '2a': l.sections['2a'] } })[0].hidden).toBe(true);
    expect(cleanLayout({ groups: [], sections: { o: { title: 'old', kind: 'hidden' } } })!.sections.o).toEqual({ title: 'old', hidden: true });
    // an older file's kind: 'usage' always had a default example, 'vertical' none; no kind is written back
    const old = cleanLayout({ groups: [], sections: { u: { title: 'u', kind: 'usage' }, v: { title: 'v', kind: 'vertical', usage: ['{}', '{}'] }, e: { title: 'e', usage: ['', ' '] } } })!;
    expect(old.sections).toEqual({ u: { title: 'u', usage: ['{}', '{}'] }, v: { title: 'v' }, e: { title: 'e' } });
    expect(newId('3f: Ornaments', ['3e'])).toBe('3f');
    expect(newId('3e: Again', ['3e'])).toBe('3e-again');
    expect(newId('五', ['s1'])).toBe('s2');
    const m = { ...l, groups: [{ ...l.groups[0], title: 'B!' }, l.groups[1]], sections: { ...l.sections, '2a': { ...l.sections['2a'], description: 'd' } } };
    expect(changedLayout(l, m)).toEqual(['2a', 'titles']);
    expect(titlesSummary(l.groups, m.groups)).toEqual(['renamed: B → B!']);
  });
});

describe("List view's search in the Glossary column", () => {
  it('finds where a glyph is, and a glyph left out', () => {
    const sp = (o: Record<string, string>) => ({ ...empty(), ...o });
    const t: Typing = { a: sp({ latin: 'k' }), b: sp({ latin: 'u' }), c: sp({ pinyin: 'x' }) };
    const uses = usesOf({ '1a': [g('a')], '3e': [w('少息', 'a', 'x')] }, sections);
    expect(glossarySearchText(t, 'a', uses, sections)).toContain('1a: own row');
    expect(glossarySearchText(t, 'a', uses, sections)).toContain('3e: e');
    expect(glossarySearchText(t, 'b', uses, sections)).toBe('not in the glossary');
    expect(glossarySearchText(t, 'c', uses, sections)).toBe('');              // no spelling: nothing to show
  });
});

describe('Not in the glossary (the Glossary view\'s list to drag from)', () => {
  it('holds glyphs with spellings no row shows; a word, a hidden section or a vertical partner counts as in', () => {
    const sp = (o: Record<string, string>) => ({ ...empty(), ...o });
    const t: Typing = {
      a: sp({ latin: 'k' }), b: sp({ simplified: '勾' }), c: sp({ pinyin: 'x' }), d: sp({ latin: 'd' }),
      e: sp({ latin: 'e', vert_variant: 'f' }), f: sp({ latin: 'f' }), h: sp({ latin: 'h' })
    };
    const uses = usesOf({ '1a': [g('a')], '3e': [w('少息', 'h', 'x')], '99': [g('d')] }, sections);
    const out = Object.keys(t).filter((x) => leftOut(t, x, uses, true));
    expect(out).toEqual(['b', 'e']);           // c has only pinyin; f is e's vertical form; h is in a word, d in a hidden section
    expect(Object.keys(t).filter((x) => leftOut(t, x, uses, false))).toEqual([]);   // no glossary at all: nothing asked for
  });
});

describe('a row\'s own example, for Review', () => {
  const t = { yin3_md: { ...T.empty(), latin: 'yin3', simplified: '引', pinyin: 'yǐn' }, md_dai: { ...T.empty(), latin: 'dai', simplified: '带' }, md_qi: { ...T.empty(), latin: 'qi', simplified: '起' } };
  it('fills {} with the spellings, 中文 first', () => {
    expect(rowExample({ glyph: 'yin3_md', usage: ['<r>{}</r>shang9', '<r>{}</r>上九'] }, t)).toEqual(['引上九', 'yin3shang9']);
    expect(rowExample({ word: '带起', glyphs: ['md_dai', 'md_qi'], usage: ['s9k6 {}', '名九勾六 {}'] }, t)).toEqual(['名九勾六 带起', 's9k6 daiqi']);
    expect(rowExample({ glyph: 'yin3_md' }, t)).toBe(null);
    expect(rowExample({ glyph: 'yin3_md', usage: ['', ' '] }, t)).toBe(null);
  });

  it('as the page writes it: red only when the example has more than the row, and its own red marks kept', () => {
    expect(rowExampleMarked({ glyph: 'yin3_md', usage: ['<r>{}</r>shang9', '<r>{}</r>上九'] }, t)).toEqual(['<r>引</r>上九', '<r>yin3</r>shang9']);
    expect(rowExampleMarked({ glyph: 'yin3_md', usage: ['{}d7,7<r>|</r>06', '{}中七，七<r>｜</r>散六'] }, t)).toEqual(['<r>引</r>中七，七<r>｜</r>散六', '<r>yin3</r>d7,7<r>|</r>06']);
    expect(rowExampleMarked({ glyph: 'yin3_md', usage: ['{}', '{}'] }, t)).toEqual(['引', 'yin3']);            // the row on its own: black
  });
});

describe('{{spellings}}', () => {
  it('double braces draw a spelling in the font, as the page does (builder _inline); single ones stay', () => {
    expect(meaningHtml('A {{u}} movement, {x}', {})).toBe('A <jzp>u</jzp> movement, {x}');
    expect(markdown('Type {{s9k3}}, not `{{s9k3}}`', {})).toBe('<p>Type <jzp>s9k3</jzp>, not <text>{{s9k3}}</text></p>');
  });
});

describe('footnotes', () => {
  const foot = 'Sources, used with permission.\n\n[^1]: Smith, *Guqin Notation*, p. 12. [The book](https://example.com/b)\n[^lee]: Lee, a second\n  line of it.\n[^1]: again';
  it('the footer holds numbered footnotes and other text, as the page writes them (builder footer_html)', () => {
    const { rest, notes } = footnotes(foot);
    expect(notes).toEqual([{ label: '1', text: 'Smith, *Guqin Notation*, p. 12. [The book](https://example.com/b)' }, { label: 'lee', text: 'Lee, a second line of it.' }]);
    expect(rest).toContain('[^1]: again');
    expect(notesOf(foot)).toEqual({ '1': 1, lee: 2 });
    expect(footerHtml(foot)).toContain('<li id="fn-1">Smith, <em>Guqin Notation</em>, p. 12. <a href="https://example.com/b">The book</a></li><li id="fn-lee">Lee, a second line of it.</li>');
    expect(footerHtml('')).toBe('');
    expect(footerHtml(foot)).not.toContain('<h');
  });
  it('the foot of the page is written as given, headings and all, each run of footnotes a list where it stands', () => {
    const f = '# Thank you\n\nTo Smith and Lee.\n\n## Footnotes\n\n[^1]: Smith, p. 12\n\n[^lee]: Lee\n\nMore text.\n[^3]: three';
    expect(footerHtml(f)).toBe('<h3>Thank you</h3>\n<p>To Smith and Lee.</p>\n<h4>Footnotes</h4>\n<ol class="footnotes"><li id="fn-1">Smith, p. 12</li><li id="fn-lee">Lee</li></ol>\n<p>More text.</p>\n<ol class="footnotes" start="3"><li id="fn-3">three</li></ol>');
    expect(markdown('# Big\ntext\n### Small ###')).toBe('<h3>Big</h3>\n<p>text</p>\n<h5>Small</h5>');
  });
  it('[^1] in a description or a definition links to its footnote; one that isn\'t there stays as typed and is reported', () => {
    const n = notesOf(foot);
    expect(markdown('See [^lee] and [^9].', n)).toBe('<p>See <sup class="fnref"><a href="#fn-lee">2</a></sup> and [^9].</p>');
    expect(markdown('See [^1].')).toBe('<p>See [^1].</p>');
    expect(meaningHtml('A *slide*[^1] <b>', n)).toBe('A <em>slide</em><sup class="fnref"><a href="#fn-1">1</a></sup> &lt;b&gt;');
    const layout = cleanLayout({ groups: [{ id: 'g', title: 'G', description: '[^1]', sections: ['2a'] }], sections: { '2a': { title: 'Strokes' } }, footer: foot })!;
    expect(layout.footer).toBe(foot);
    expect(missingNotes(layout, { '2a': [{ glyph: 'lg_gou', meaning: 'x[^2] [^lee]' }] })).toEqual([['2', 'Strokes, lg_gou']]);
    expect(changedLayout(layout, { ...layout, footer: '' })).toEqual(['footer']);
  });
});

describe("a row's id", () => {
  it('is r and 5 characters with no look-alikes, never one already taken', () => {
    const id = newRowId(new Set());
    expect(isRowId(id)).toBe(true);
    expect(isRowId('r7kq2m')).toBe(true);
    expect(['r7kq2', 'r7kq2mm', 'x7kq2m', 'r0kq2m', 'rlkq2m', 'R7KQ2M'].some(isRowId)).toBe(false);
    // a random source that gives r22222 first, then r33333: the first is taken
    let n = 0;
    const src = (k: number) => new Uint8Array(k).fill(n++ === 0 ? 0 : 1);
    expect(newRowId(new Set(['r22222']), src)).toBe('r33333');
  });
  it('is kept by the file, and one that is not an id is left out', () => {
    expect(cleanRow({ id: 'r7kq2m', glyph: 'lg_gou' })).toEqual({ id: 'r7kq2m', glyph: 'lg_gou' });
    expect(cleanRow({ id: 'oops', glyph: 'lg_gou' })).toEqual({ glyph: 'lg_gou' });
  });
  it('is given to every row without one at a save, kept by the rest, and found again for a row made anew', () => {
    const before = { '1a': [{ id: 'r22222', ...g('a') }, { id: 'r33333', ...w('ab', 'a', 'b') }] };
    // b moved up, its id lost (the row made anew in an edit); c is new; a kept its own
    const now = { '1a': [w('ab', 'a', 'b'), { id: 'r22222', ...g('a', 'edited') }, g('c')] };
    const out = withIds(now, before);
    expect(out['1a'][0].id).toBe('r33333');
    expect(out['1a'][1]).toEqual({ id: 'r22222', glyph: 'a', meaning: 'edited' });
    expect(isRowId(out['1a'][2].id) && !['r22222', 'r33333'].includes(out['1a'][2].id!)).toBe(true);
    expect(withIds(out, before)).toBe(out);                                  // nothing to do: the same rows
  });
  it('is one row\'s only: a copy of a row (the same id twice) gets a new one', () => {
    const out = withIds({ '1a': [{ id: 'r22222', ...g('a') }], '3e': [{ id: 'r22222', ...g('b') }] });
    expect(out['1a'][0].id).toBe('r22222');
    expect(out['3e'][0].id).not.toBe('r22222');
  });
  it('finds its row and section', () => {
    const rows = { '1a': [g('a')], '3e': [{ id: 'r22222', ...g('b') }] };
    expect(rowById(rows, 'r22222')).toEqual({ row: { id: 'r22222', glyph: 'b' }, section: '3e' });
    expect(rowById(rows, 'r33333')).toBeNull();
    expect(rowById(rows, 'u12')).toBeNull();
  });
  it("isn't a change of the row", () => {
    expect(changedSections({ '1a': [g('a')] }, { '1a': [{ id: 'r22222', ...g('a') }] })).toEqual([]);
  });
});
