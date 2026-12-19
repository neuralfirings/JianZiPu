// A feedback message's glossary row (feedback.glossary_id, supabase/012): the row's id (r7kq2m, lib/glossary.ts), chosen
// from the glossary's rows in Review › Feedback, shown by its 中文 and linked on the font page.
import * as T from './typing';
import { isRowId, rowById, type GlossaryRows, type GRow } from './glossary';
import type { Choice } from './components/SearchPick.svelte';

/** A row's 中文: a word's own, a glyph's 简体 and 繁體 spellings (its name when it has none). */
export const zhOfRow = (r: GRow, typing: T.Typing) => ('word' in r ? r.word : T.allSpells(typing[r.glyph], ['simplified', 'traditional']).join(' · ') || r.glyph);
export const pinyinOfRow = (r: GRow, typing: T.Typing) => ('word' in r ? '' : typing[r.glyph]?.pinyin ?? '');

/** The glossary's rows to choose from, in page order, each by its id (a row gets one when the glossary is saved: one
 *  added since isn't listed), grouped by section. */
export function rowChoices(rows: GlossaryRows, typing: T.Typing, title: (section: string) => string): Choice[] {
  return Object.entries(rows).flatMap(([section, list]) => list.filter((r) => isRowId(r.id)).map((r) => {
    const py = pinyinOfRow(r, typing);
    return { value: r.id!, label: `${zhOfRow(r, typing)}${py ? ` · ${py}` : ''}`, note: r.id, group: title(section),
      search: `${r.id} ${'word' in r ? r.glyphs.join(' ') : `${r.glyph} ${typing[r.glyph]?.latin ?? ''} ${typing[r.glyph]?.latin_alt ?? ''}`} ${title(section)}` };
  }));
}

/** A row by its id, as a message shows it ("輕", with its section); null when no row has it (removed, or not saved yet). */
export function rowNamed(rows: GlossaryRows, typing: T.Typing, id: string | null | undefined): { label: string; section: string } | null {
  const got = rowById(rows, id);
  return got ? { label: zhOfRow(got.row, typing).split(' · ')[0], section: got.section } : null;
}

/** Its link on a font page (the released glossary, or the next release's): the page anchors a row by its id. */
export const rowUrl = (page: string, id: string) => `${page.replace(/#.*$/, '')}#${id}`;

/** The glossary row a message sent from a row of the font page is about: its link's anchor (the page anchors each row
 *  by its id, jianzipufont.com/vnext#rmpgt2), for a message not linked to a row yet. Null for any other message, and
 *  for an old link that anchors a row by its number. */
export function rowOfLink(f: { kind: string; link: string | null; glossary_id: string | null }): string | null {
  if (f.kind !== 'row' || f.glossary_id || !f.link) return null;
  const id = f.link.split('#')[1] ?? '';
  return isRowId(id) ? id : null;
}
