// How to type a {{u}} word: what it was typed as, shaped (its glyphs and the text each came from), written back
// with each glyph's main spelling in 简体 and in ASCII. The font page does the same with HarfBuzz and its spelling
// table (site/index.html rewrite(), builder/jzpbuild/glossary.py spelling_table): keep the three alike.
import * as T from './typing';

/** Each glyph's main spelling in each script, as the page's table: glyph → [ASCII, 简体, 繁體, 简体 starting a word]. */
export function spellingTable(t: T.Typing): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const partner: Record<string, string> = {};
  for (const [g, s] of Object.entries(t)) if (s.vert_variant) partner[s.vert_variant] = g;
  // a vertical form may have no row of its own here: it's written with its partner's spellings
  for (const g of new Set([...Object.keys(t), ...Object.keys(partner)])) {
    const r = t[g], p = t[partner[g] ?? ''];
    // each field's main spelling (the first, where it holds several), a vertical form's from its partner
    const one = (...fs: (keyof T.Spelling)[]) => {
      for (const x of [r, p]) for (const f of fs) { const v = x ? T.main(x[f]) : ''; if (v) return v; }
      return '';
    };
    const ascii = one('latin', 'latin_alt', 'common'), simp = one('simplified', 'traditional'), trad = one('traditional', 'simplified');
    if (ascii || simp) out[g] = [ascii, simp, trad];
  }
  // the hui decimals the font makes from two spellings (md_7.5: 7.5, 七半), with 七徽半 for one that starts a word
  const zh: Record<number, string> = {};
  for (let n = 1; n <= 13; n++) { const v = T.main(t[`md_${n}`]?.simplified); if (v) zh[n] = v; }
  for (let h = 1; h <= 13; h++) for (let d = 1; d <= 9; d++) {
    if (!zh[h] || !zh[d] || out[`md_${h}.${d}`]) continue;
    const sep = h === 10 && d <= 3 ? '徽' : '', dec = d === 5 ? '半' : zh[d];
    const c = zh[h] + sep + dec;
    out[`md_${h}.${d}`] = [`${h}.${d}`, c, c, zh[h] + '徽' + dec];
  }
  return out;
}

const TO_ASCII: Record<string, string> = { '，': ',', '｜': '|', '：': ':' }, TO_ZH: Record<string, string> = { ',': '，', '|': '｜' };

/** `text` as shaped (`glyphs`, and each one's `clusters`: where in the text it came from) written in ASCII (0) or
 *  简体 (1): each glyph by its main spelling, what no glyph spells kept as typed, a comma or bar in that script's form. */
export function spellOut(text: string, typed: { glyphs: string[]; clusters?: number[] }, table: Record<string, string[]>, to: 0 | 1): string {
  const marks = to === 0 ? TO_ASCII : TO_ZH;
  const mark = (s: string) => [...s].map((ch) => marks[ch] ?? ch).join('');
  const chars = [...text];
  const clusters = typed.clusters ?? typed.glyphs.map((_, i) => i);
  const starts = [...new Set(clusters)].sort((a, b) => a - b);
  let out = chars.slice(0, starts[0] ?? chars.length).join('');
  starts.forEach((c, k) => {
    const src = chars.slice(c, k + 1 < starts.length ? starts[k + 1] : chars.length).join('');
    const spelled = typed.glyphs.filter((_, i) => clusters[i] === c).map((g) => {
      const sp = table[g];
      return sp && to > 0 && sp[3] && (!out || /\s$/.test(out)) ? sp[3] : sp?.[to];
    }).filter(Boolean);
    out += spelled.length ? spelled.join('') + [...src].filter((ch) => ch in TO_ASCII || ch in TO_ZH).map((ch) => marks[ch] ?? ch).join('') : mark(src);
  });
  return out;
}

/** Every spelling of every glyph (each field's, the alternatives too) → its glyph. */
export function spellingIndex(t: T.Typing): Map<string, string> {
  const out = new Map<string, string>();
  for (const [g, r] of Object.entries(t))
    for (const f of ['latin', 'latin_alt', 'common', 'simplified', 'traditional'] as const)
      for (const v of T.spells(r[f])) if (!out.has(v)) out.set(v, g);
  return out;
}

/** The tooltip of a {{u}} word: how to type it with the main spellings, in 简体 then in ASCII ("掐起 · c"), whichever
 *  spelling it was typed with. A word that is one glyph's spelling (after a colon or two) is that glyph's; any other
 *  is written back a glyph at a time from how it was typed (`typed`). Nothing when no glyph spells it. */
export function typeHint(text: string, typed: { glyphs: string[]; clusters?: number[] } | null, table: Record<string, string[]>, index?: Map<string, string>): string {
  const [, colons, rest] = /^([:：]*)(.*)$/su.exec(text.trim())!;
  const g = index?.get(rest);
  let zh: string, ascii: string;
  if (g && table[g]) { zh = colons + table[g][1]; ascii = colons.replace(/：/g, ':') + table[g][0]; }
  else if (typed?.glyphs.length) { zh = spellOut(text, typed, table, 1); ascii = spellOut(text, typed, table, 0); }
  else return '';
  zh ||= ascii; ascii ||= zh;
  if (zh === ascii) return zh === text.trim() && !g ? '' : zh;
  return `${zh} · ${ascii}`;
}
