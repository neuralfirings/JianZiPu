// The email Save decisions writes from a review's notes (lib/reviewDrafts.ts).
import { describe, it, expect } from 'vitest';
import { decisionText, reviewEmail, type GlyphSummary, type ReviewSummary } from './reviewDrafts';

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
  it('says what was decided for each glyph, in words', () => {
    expect(decisionText(sum().glyphs[0])).toBe('Not taken this time');
    expect(decisionText(sum().glyphs[1])).toBe('Kept: drawing. Not taken this time: character entry.');
    expect(decisionText(sum().glyphs[2])).toBe('Kept');
  });
  it('a card for each glyph with a note or not kept as sent; the rest in one line; the reply first', () => {
    const m = reviewEmail(sum(), { name: 'Yoyo Lee', title: 'New characters', reply: 'Thank you.\nMost are in.', requestId: 'r1', image: (x) => (x === 'cao1_md' ? { src: 'blob:p', width: 30, height: 72 } : null) });
    expect(m.subject).toBe('Reviewed: New characters');
    expect(m.text).toContain('Hi Yoyo Lee,');
    expect(m.text).toContain('kept 5 of its 9 changes');
    expect(m.text.indexOf('Most are in.')).toBeLessThan(m.text.indexOf('cao1_md'));
    expect(m.text).toContain('- cao1_md · cao (a new glyph): Not taken this time\n  Too thin: thicken it.');
    expect(m.text).toContain('- zhu4_md · zhu4 (a new glyph): Kept: drawing. Not taken this time: character entry.');
    expect(m.text).toContain('Kept as you sent them: ying2_md (ying2), yin1_md');
    expect(m.text).toContain('- Word type · Standard: kept');
    expect(m.text).toContain('https://builder.jianzipufont.com/requests#r1');
    // what they wrote is escaped; the drawing is there for the glyph that has one drawn
    expect(m.html).toContain('Lovely &lt;b&gt;work&lt;/b&gt;');
    expect(m.html).toContain('<img src="blob:p" width="30" height="72" alt="cao1_md"');
    expect(m.html).toContain('Thank you.<br>Most are in.');
    expect(m.text).not.toMatch(/!/);
  });
  it('an example on a glyph: its words, and their picture when it drew; a kept glyph with one gets a card', () => {
    const s = sum();
    s.glyphs[0].example = 'cao shangcaoxia';
    s.glyphs[3].example = 'ying2 shang';
    const m = reviewEmail(s, { title: 'T', reply: '', requestId: 'r1', image: (x) => (x === 'example:cao1_md' ? { src: 'blob:e', width: 150, height: 64 } : null) });
    expect(m.text).toContain('  Too thin: thicken it.\n  For example, cao shangcaoxia (drawn in the HTML email)');
    expect(m.html).toContain('<img src="blob:e" width="150" height="64" alt="cao shangcaoxia"');
    expect(m.text).toContain('- ying2_md · ying2 (a new glyph): Kept\n  For example, ying2 shang');
    expect(m.text).toContain('Kept as you sent it: yin1_md');
  });
  it('nothing kept: not taken this time, and no word of a release; a name that is an email address isn\'t used', () => {
    const none = sum({ kept: 0, glyphs: [g({ parts: [{ title: 'Drawing', kept: false }] })], others: [] });
    const m = reviewEmail(none, { name: 'yo@example.com', title: 'T', reply: '', requestId: 'r1' });
    expect(m.subject).toBe('Not taken this time: T');
    expect(m.text.startsWith('Hi,')).toBe(true);
    expect(m.text).not.toContain('release candidate');
    expect(m.text).not.toContain('Other changes');
  });
});
