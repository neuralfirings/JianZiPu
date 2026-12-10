<script lang="ts">
  // Glyphs > Glossary: the font page's glossary (site/glossary.json), a section at a time, rows in
  // page order. A row is one glyph or a word written together (:少息); its ASCII, Chinese and
  // pinyin come from the spellings, its meaning is its own; in a usage section, its example word
  // too (Usage: type it in ASCII or Chinese and the other is made from the glyphs' spellings). Drag a
  // row by its grip to move it (a finger: press and hold the grip first); fold a section by its
  // title. + Add types a glyph or a word as in the font (unsaved spellings and new glyphs
  // included). Every edit is one undo step, saved with Save. Above the sections, Not in the glossary
  // lists the glyphs with spellings that no row shows (what the glossary check asks for); drag one into a
  // section to add it there. The font page's coming characters (lib/upcoming.ts) show as faded rows in their
  // sections; Use for my glyph… starts a row from one (its place, definition, and the 中文 and pinyin into
  // empty spellings, which is what Send Change Request matches it by). Only coming characters filters to them.
  import { fitJzp } from '$lib/jzpBox';
  import * as I from '$lib/icons';
  import { api, type WordPiece } from '$lib/api';
  import { app } from '$lib/state.svelte';
  import { MARKERS } from '$lib/vertical';
  import { Hold } from '$lib/hold';
  import * as T from '$lib/typing';
  import { cleanCustom, exampleHtml, exampleText, footerHtml, glyphsOfRow, isCustom, isWord, leftOut, mainSpellings, markdown, markWordIn, meaningHtml, missingNotes, notesOf, marksGlyph, moveRow, newId, refuse, rowKey, rowName, usageFrom, usesOf, verticalTemplate,
    type GRow, type Section } from '$lib/glossary';
  import GlossaryExample from './GlossaryExample.svelte';
  import SearchPick from './SearchPick.svelte';
  import { hosted } from '$lib/hosted.svelte';
  import { publicGhosts, stageLabel, suggestGhost, type Ghost } from '$lib/upcoming';
  import Glyph from './Glyph.svelte';
  import { pageFont } from '$lib/pageFont';
  import { JZP_WORD, jzpWords, withDrawnWords } from '$lib/glossaryDrafts';

  let { q = '', focus = null, onnotice, onopen }: {
    q?: string;
    /** from List view's Glossary column: the glyph to show, in this section ('' = it's in none yet) */
    focus?: { sid: string; glyph: string } | null;
    onnotice?: (text: string, undo?: boolean) => void;
    onopen?: (glyph: string) => void;
  } = $props();
  // the glyph shown: from List view, then wherever it's added from here
  let shownGlyph = $state<{ sid: string; glyph: string } | null>(null);
  $effect(() => { shownGlyph = focus; });

  let sections = $derived(app.glossarySections);
  let saved = $derived(JSON.parse(app.savedGlossaryJson) as Record<string, GRow[]>);
  let savedLayout = $derived(JSON.parse(app.savedLayoutJson) as typeof app.glossaryLayout);
  const rowsOf = (sid: string) => app.glossary[sid] ?? [];
  const sec = (sid: string) => sections.find((s) => s.id === sid)!;
  /** What a subtitle's rows show where they have no example of their own. */
  const layoutTip = (s: Section) => (s.usage ? `Each glyph in the default example ${s.usage.filter(Boolean).join(' / ')}` : 'Each typed on its own, after a colon where it needs one');

  // ---------------------------------------------------------------- the glyph panel
  /** A word's glyphs to choose from for the glyph panel, under the button that asked (fixed to the window:
   *  a phone's table scrolls sideways and would cut a menu inside it). */
  let picking = $state<{ key: string; glyphs: string[]; top: number; right: number } | null>(null);
  function openGlyph(r: GRow, key: string, e: MouseEvent) {
    const gs = [...new Set(glyphsOfRow(r))];
    if (gs.length < 2) { picking = null; onopen?.(gs[0]); return; }
    if (picking?.key === key) { picking = null; return; }
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    picking = { key, glyphs: gs, top: b.bottom + 4, right: Math.max(8, innerWidth - b.right) };
    document.querySelector<HTMLElement>('body > .tip')?.setAttribute('hidden', '');   // the button's tip (shown on focus) would cover it
  }
  $effect(() => {
    if (!picking) return;
    const close = (e: Event) => { if (!(e.target instanceof Element && e.target.closest('.pick, [data-picks]'))) picking = null; };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') picking = null; };
    const gone = () => (picking = null);
    addEventListener('pointerdown', close); addEventListener('keydown', key); addEventListener('scroll', gone, true);
    return () => { removeEventListener('pointerdown', close); removeEventListener('keydown', key); removeEventListener('scroll', gone, true); };
  });

  // ---------------------------------------------------------------- what a row shows

  /** No default example: each row typed on its own (a "vertical" section, as they were called). */
  const vertical = (s: Section) => !s.usage;
  function asciiOf(g: string): string[] {
    const sp = T.get(app.typing, g), p = T.partners(app.typing);
    const own = T.allSpells(sp, ['latin', 'latin_alt', 'common']);    // a field may hold several spellings, space-separated
    const v = sp.vert_variant ? T.get(app.typing, sp.vert_variant) : null;
    return own.length || !p[g] ? [...own, ...T.allSpells(v, ['latin', 'latin_alt', 'common'])] : T.spells(T.shown(app.typing, g, 'latin').value);
  }
  const zhOf = (g: string) => { const s = T.get(app.typing, g); return [...new Set([...T.spells(s.simplified || T.shown(app.typing, g, 'simplified').value), ...T.spells(s.traditional)])]; };
  const pyOf = (g: string) => T.get(app.typing, g).pinyin || T.shown(app.typing, g, 'pinyin').value;
  /** The colon a vertical word starts with, unless the font sets it vertically by itself (shang, not :shang). */
  const colonFor = (...gs: string[]) => (gs.some((g) => app.verticalOnly.has(g)) ? '' : ':');
  /** The row is typed on its own after a colon: a vertical section's row or a word, unless its own example isn't a
   *  vertical word (/ in Vibratos and Slides with the example s9/k3 is spelled /, not :/). As alone() in glossary.py. */
  const alone = (r: GRow, s: Section) => (vertical(s) || isWord(r)) && !(r.usage?.some((l) => l.trim()) && !r.usage.some((l) => /^[:：]/.test(l.trim())));
  function ascii(r: GRow, s: Section): string {
    if (isWord(r)) return (alone(r, s) ? colonFor(...r.glyphs) : '') + r.glyphs.map((g) => asciiOf(g)[0] ?? '?').join('');
    if (!alone(r, s)) return asciiOf(r.glyph).join(', ');
    // each spelling with its own glyph's colon: 散's 0 needs one, its vertical form's san doesn't
    const sp = T.get(app.typing, r.glyph), v = sp.vert_variant;
    const own = T.allSpells(sp, ['latin', 'latin_alt', 'common']);
    const theirs = v ? T.allSpells(T.get(app.typing, v), ['latin', 'latin_alt', 'common']) : [];
    if (!own.length && !theirs.length) return asciiOf(r.glyph).map((a) => colonFor(r.glyph) + a).join(', ');
    return [...own.map((a) => colonFor(r.glyph) + a), ...theirs.map((a) => colonFor(v) + a)].join(', ');
  }
  function chinese(r: GRow, s: Section): string {
    if (isWord(r)) return (alone(r, s) ? colonFor(...r.glyphs) : '') + r.glyphs.map((g) => zhOf(g)[0] ?? '?').join('');
    const pre = alone(r, s) ? colonFor(r.glyph) : '';
    return zhOf(r.glyph).map((z) => pre + z).join(' · ');  // as the font page writes it: 轮 · 輪
  }
  /** A cell's spellings stacked a line each: `main` always shown, `rest` folded under "N more" when the cell is long. */
  type Stack = { main: string[]; rest: string[] };
  /** 中文: its first simplified and first traditional spelling, then the others. */
  function zhStack(r: GRow, s: Section): Stack {
    const all = (isCustom(r) ? r.custom.zh ?? '' : chinese(r, s)).split(' · ').map((x) => x.trim()).filter(Boolean);
    if (isCustom(r) || isWord(r)) return { main: all.slice(0, 1), rest: all.slice(1) };
    const sp = T.get(app.typing, r.glyph), pre = alone(r, s) ? colonFor(r.glyph) : '';
    const firsts = [T.spells(sp.simplified || T.shown(app.typing, r.glyph, 'simplified').value)[0], T.spells(sp.traditional)[0]];
    const main = [...new Set(firsts.filter(Boolean).map((z) => pre + z))].filter((z) => all.includes(z));
    if (!main.length) main.push(...all.slice(0, 1));
    return { main, rest: all.filter((z) => !main.includes(z)) };
  }
  /** ASCII: its Latin spelling (the first), then the others. */
  function asciiStack(r: GRow, s: Section): Stack {
    const all = (isCustom(r) ? r.custom.ascii ?? '' : ascii(r, s)).split(',').map((x) => x.trim()).filter(Boolean);
    return { main: all.slice(0, 1), rest: all.slice(1) };
  }
  /** A cell folds its other spellings when they all run longer than this many characters (中文 is twice as wide). */
  const ZH_FOLD = 8, ASCII_FOLD = 16;
  /** The Output column's size, px per font unit: {{u}} in a definition, description or the foot of the page is
   *  drawn at the same size (--jzp-size, its em), as on the page. */
  const OUT_SCALE = 0.04;
  /** 中文 stacks a line each only when its spellings run longer than this (分开 · 分開 stays on one line), as on the page. */
  const ZH_STACK = 4;
  /** Spellings folded: by cell (row key + zh/ascii), those opened. */
  let openSp = $state<Record<string, boolean>>({});
  const pinyin = (r: GRow) => glyphsOfRow(r).map(pyOf).filter(Boolean).join(' ');
  /** Why a row's glyph can't be drawn yet: it's in no area (a new glyph not added to one in Layouts). Its
   *  example then also keeps the colon, since only an area the font sets vertically drops it. */
  function noAreaNote(r: GRow): string {
    const areas = Object.values(app.design?.areas ?? {});
    const lost = glyphsOfRow(r).filter((g) => !areas.some((a) => a.glyphs.includes(g)));
    if (!lost.length) return '';
    const one = lost.length === 1;
    return `${lost.join(', ')} ${one ? "isn't" : "aren't"} in an area yet, so the font can't draw ${one ? 'it' : 'them'}, and the row is typed after a colon. Add ${one ? 'it' : 'them'} to an area in Layouts › Area Properties: in a vertical one, the colon goes.`;
  }
  /** Not in the glossary: glyphs with spellings that no row shows (vertical forms count as their partner),
   *  in the Glyphs screen's order; the search narrows it like the rows. Dragged as section OUT. */
  const OUT = '~out';
  let outGlyphs = $derived.by(() => {
    if (!sections.length) return [];
    const uses = usesOf(app.glossary, sections), t = q.trim().toLowerCase();
    return app.glyphs.map((r) => r.glyph).filter((g) => leftOut(app.typing, g, uses, true)
      && (!t || [g, ...asciiOf(g), ...zhOf(g), pyOf(g)].join(' ').toLowerCase().includes(t)));
  });
  let outFolded = $state(false);
  /** The row a drag holds: a glossary row, or a glyph from Not in the glossary (a row of its own). */
  const dragged = (sid: string, i: number): GRow | undefined => (sid === OUT ? (outGlyphs[i] ? { glyph: outGlyphs[i] } : undefined) : rowsOf(sid)[i]);
  /** A glyph the row names that this Builder's font hasn't got: kept from a Change Request and not released yet
   *  (the glossary is saved apart from the font), or renamed or deleted elsewhere. */
  const lost = (r: GRow) => glyphsOfRow(r).filter((g) => !app.known.has(g) && !(g in app.typing) && !(g in app.svgs));
  /** Not in the saved file at this place: marked until Save. */
  const changed = (sid: string, i: number) => JSON.stringify(saved[sid]?.[i] ?? null) !== JSON.stringify(rowsOf(sid)[i]);
  const matches = (r: GRow, s: Section) => {
    const t = q.trim().toLowerCase();
    return !t || [rowName(r), ...glyphsOfRow(r), ascii(r, s), chinese(r, s), pinyin(r), r.meaning ?? ''].join(' ').toLowerCase().includes(t);
  };

  // ---------------------------------------------------------------- coming characters
  /** The font page's coming characters (Planned, Draft design, In release; each with a section). */
  let ghosts = $state<Ghost[]>([]);
  $effect(() => { const url = hosted.config?.supabase_url; if (url) void publicGhosts(url).then((g) => (ghosts = g)); });
  let comingOnly = $state(false);
  /** A row's 中文 as the page names it (a coming character's `after`). */
  const rowZh = (r: GRow) => (isWord(r) ? r.word : zhOf(r.glyph)[0] ?? '');
  /** Each coming character a glyph row in its section stands for (its spellings match it, as Send Change
   *  Request's suggestion does; the page likewise hides a coming row once its 中文 is in the section): id → glyph. */
  let linked = $derived.by(() => {
    const out: Record<string, string> = {};
    for (const g of ghosts) {
      const r = (app.glossary[g.section] ?? []).find((x) => !isWord(x) && suggestGhost(app.typing[x.glyph], [g]) === g.id);
      if (r && !isWord(r)) out[g.id] = r.glyph;
    }
    return out;
  });
  let linkedTo = $derived(Object.fromEntries(Object.entries(linked).map(([id, g]) => [g, ghosts.find((x) => x.id === id)!])));
  /** A section's coming characters not stood for by a row yet: each after the row it names (index), else at the end (-1). */
  const ghostsIn = (sid: string) => ghosts.filter((g) => g.section === sid && !linked[g.id])
    .map((g) => ({ g, at: g.after ? rowsOf(sid).findIndex((r) => rowZh(r) === g.after) : -1 }));
  const hasComing = (sid: string) => ghosts.some((g) => g.section === sid);
  // their drawings, fetched (the content policy loads images only from the Builder): id → blob: URL
  let ghostPics = $state<Record<string, string>>({});
  /** A drawing's size on screen. A whole example word is drawn in font units (1000 to the em): it's set at the
   *  rows' own examples' size (0.04 px a unit), so a draft row reads like the rows around it. A lone glyph's
   *  drawing (its own small box) keeps a fixed size. */
  let ghostSizes = $state<Record<string, { w: number; h: number }>>({});
  const EX_SCALE = 0.04;
  function drawingSize(svg: string): { w: number; h: number } | null {
    const vb = svg.match(/viewBox="([^"]+)"/)?.[1]?.trim().split(/[\s,]+/).map(Number);
    if (!vb || vb.length !== 4 || !(vb[2] > 0) || !(vb[3] > 0)) return null;
    if (vb[3] < 700) return { w: Math.round((40 * vb[2]) / vb[3]), h: 40 };
    return { w: Math.max(16, Math.round(vb[2] * EX_SCALE)), h: Math.min(160, Math.round(vb[3] * EX_SCALE)) };
  }
  const fetchingPics = new Set<string>();
  $effect(() => {
    for (const g of ghosts) {
      if (!g.drawing || fetchingPics.has(g.id)) continue;
      fetchingPics.add(g.id);
      void fetch(g.drawing).then((r) => (r.ok ? r.blob() : null)).then(async (b) => {
        if (!b) return;
        const size = /svg/.test(b.type) ? drawingSize(await b.text()) : null;
        if (size) ghostSizes = { ...ghostSizes, [g.id]: size };
        ghostPics = { ...ghostPics, [g.id]: URL.createObjectURL(b) };
      }).catch(() => {});
    }
  });
  $effect(() => () => { for (const u of Object.values(ghostPics)) URL.revokeObjectURL(u); });
  const plainLine = (t: string) => t.replace(/<\/?r>/g, '');
  /** The glyphs a coming character could be drawn by, with no glossary row yet: the ones its 中文 or pinyin
   *  matches and the ones new in this draft (not in the font), matches first; all of them when there are none such. */
  function candidates(g: Ghost): string[] {
    const used = new Set(Object.values(app.glossary).flat().flatMap(glyphsOfRow));
    const all = app.glyphs.map((r) => r.glyph).filter((x) => !used.has(x) && x in app.svgs && !app.control.includes(x));
    const match = (x: string) => !!suggestGhost(app.typing[x], [g]), fresh = (x: string) => !(x in app.mainSvgs);
    const near = all.filter((x) => match(x) || fresh(x)).sort((a, b) => Number(match(b)) - Number(match(a)));
    return near.length ? near : all;
  }
  let using = $state<{ g: Ghost; top: number; right: number } | null>(null);
  function openUse(g: Ghost, e: MouseEvent) {
    if (using?.g.id === g.id) { using = null; return; }
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    using = { g, top: b.bottom + 4, right: Math.max(8, innerWidth - b.right) };
  }
  $effect(() => {
    if (!using) return;
    const close = (e: Event) => { if (!(e.target instanceof Element && e.target.closest('.usemenu, [data-use]'))) using = null; };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') using = null; };
    addEventListener('pointerdown', close); addEventListener('keydown', key);
    return () => { removeEventListener('pointerdown', close); removeEventListener('keydown', key); };
  });
  /** Start a row from a coming character: the glyph's row where the faded one was, with its definition, and
   *  its 中文 and pinyin in the glyph's empty spellings. One undo step. */
  function useGhost(g: Ghost, glyph: string) {
    using = null;
    const rows = JSON.parse(JSON.stringify(app.glossary)) as Record<string, GRow[]>;
    const list = (rows[g.section] ??= []);
    const at = g.after ? list.findIndex((r) => rowZh(r) === g.after) : -1;
    list.splice(at >= 0 ? at + 1 : list.length, 0, { glyph, ...(g.meaning ? { meaning: g.meaning } : {}) });
    const typing = JSON.parse(JSON.stringify(app.typing)) as T.Typing;
    const sp = (typing[glyph] ??= T.empty());
    const [zs, zt] = g.zh.split(/\s*·\s*/).map((x) => x.trim());
    const filled: string[] = [];
    if (!sp.simplified && !sp.traditional) { sp.simplified = zs ?? ''; if (zt && zt !== zs) sp.traditional = zt; filled.push('中文'); }
    if (!sp.pinyin && g.pinyin) { sp.pinyin = g.pinyin; filled.push('pinyin'); }
    app.applyChanges(`${glyph} for the coming ${zs}`, { glossary: rows, typing });
    const noAscii = !sp.latin && !sp.latin_alt && !sp.common;
    onnotice?.(`Added ${glyph} to ${sec(g.section)?.title ?? g.section} for the coming ${zs}${filled.length ? `, with its ${filled.join(' and ')}` : ''}.${noAscii ? ' Give it an ASCII spelling in List view.' : ''} Send Change Request links it.`, true);
  }

  // ---------------------------------------------------------------- edits

  function edit(label: string, fn: (rows: Record<string, GRow[]>) => Record<string, GRow[]>) {
    app.editGlossary(label, fn);
  }
  /** A section title's rows without a subtitle: the first untitled subtitle under it. */
  /** The section title a dragged row is over (its rows without a subtitle take it). */
  let dropTitle = $state<string | null>(null);
  const untitledOf = (gid: string) => layout.groups.find((g) => g.id === gid)?.sections.find((id) => !layout.sections[id]?.title.trim());
  function move(from: { sid: string; index: number }, to: { sid: string; index: number }) {
    if (from.sid === OUT) { addOut(from.index, to); return; }
    const r = rowsOf(from.sid)[from.index];
    if (!r) return;
    if (to.sid.startsWith('new:')) {                 // straight under a section title: a subtitle without a title, first
      const gid = to.sid.slice(4), src = sec(from.sid), id = newId('', taken());
      const g = layout.groups.find((x) => x.id === gid)!;
      app.editGlossaryLayout(`Move ${rowName(r)} under ${g.title}`, (l, rows) => {
        l.sections[id] = { title: '', ...(src.usage ? { usage: src.usage } : {}) };
        l.groups.find((x) => x.id === gid)!.sections.unshift(id);
        rows[from.sid] = rows[from.sid].filter((_, j) => j !== from.index);
        rows[id] = [r];
        return { layout: l, rows };
      });
      onnotice?.(`Moved ${rowName(r)} under ${g.title}, with no subtitle.`, true);
      return;
    }
    if (from.sid === to.sid && (to.index === from.index || to.index === from.index + 1)) return;
    if (from.sid !== to.sid) {
      const why = refuse(app.glossary, r, sec(to.sid));
      if (why) { onnotice?.(why); return; }
    }
    // the last entry out of the rows straight under a section title: that block goes too
    if (from.sid !== to.sid && !layout.sections[from.sid]?.title.trim() && rowsOf(from.sid).length === 1) {
      app.editGlossaryLayout(`Move ${rowName(r)} to ${to.sid}`, (l, rows) => {
        const out = moveRow(rows, from, to);
        delete out[from.sid]; delete l.sections[from.sid];
        for (const g of l.groups) g.sections = g.sections.filter((x) => x !== from.sid);
        return { layout: l, rows: out };
      });
    } else edit(from.sid === to.sid ? `Move ${rowName(r)} in ${from.sid}` : `Move ${rowName(r)} to ${to.sid}`, (rows) => moveRow(rows, from, to));
    if (from.sid !== to.sid) onnotice?.(`Moved ${rowName(r)} to ${sec(to.sid).title || 'under its section title'}.`, true);
  }
  /** A definition box as tall as its text, wrapping in its column (`use:grow={value}`: refits when the value changes). */
  /** A definition taller than 3 lines is folded to 3, as on the page: those with more (by row key), and those opened. */
  let overDefs = $state<Record<string, boolean>>({});
  let openDefs = $state<Record<string, boolean>>({});
  /** Tells `set` whether the folded definition has more than it shows, as it's drawn and when its width changes. */
  /** Each {{u}} word's box grown to its ink (lib/jzpBox.ts), measured again when the words change. */
  function fitBoxes(node: HTMLElement) {
    let queued = false;
    const run = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; void fitJzp(node); }); };
    const mo = new MutationObserver(run);
    mo.observe(node, { childList: true, subtree: true, characterData: true });
    void document.fonts?.ready.then(run);
    run();
    return { destroy: () => mo.disconnect() };
  }
  function overflows(node: HTMLElement, set: (over: boolean) => void) {
    let tell = set;
    // its height unclamped against its 3 lines (not scrollHeight: a big {{u}} glyph's ink pokes past its line, which isn't more text)
    const check = () => {
      if (node.classList.contains('open')) return;
      const clamped = node.offsetHeight;
      node.style.display = 'block';
      const full = node.offsetHeight;
      node.style.display = '';
      tell(full > clamped + 2);
    };
    // measured again when its width, its words, a drawing in it ({{u}}, a draft's) or the fonts change
    const ro = new ResizeObserver(check), mo = new MutationObserver(check);
    ro.observe(node);
    mo.observe(node, { childList: true, subtree: true, characterData: true });
    node.addEventListener('load', check, true);
    void document.fonts?.ready.then(check);
    check();
    return { update(s: (over: boolean) => void) { tell = s; check(); }, destroy() { ro.disconnect(); mo.disconnect(); node.removeEventListener('load', check, true); } };
  }
  function grow(el: HTMLTextAreaElement, _value?: string) {
    const fit = () => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    el.addEventListener('input', fit);
    fit();
    return { update: () => queueMicrotask(fit), destroy: () => { ro.disconnect(); el.removeEventListener('input', fit); } };
  }
  function setMeaning(sid: string, i: number, v: string) {
    const r = rowsOf(sid)[i], m = v.replace(/\s*\n\s*/g, ' ').trim();
    if (!r || (r.meaning ?? '') === m) return;
    edit(`${rowName(r)}: definition in ${sid}`, (rows) => {
      const list = [...rows[sid]];
      const { meaning: _, ...rest } = list[i];
      list[i] = (m ? { ...rest, meaning: m } : rest) as GRow;
      return { ...rows, [sid]: list };
    });
  }
  function remove(sid: string, i: number) {
    const r = rowsOf(sid)[i];
    if (!layout.sections[sid]?.title.trim() && rowsOf(sid).length === 1) {   // the last entry straight under a section title
      app.editGlossaryLayout(`Remove ${rowName(r)}`, (l, rows) => {
        delete rows[sid]; delete l.sections[sid];
        for (const g of l.groups) g.sections = g.sections.filter((x) => x !== sid);
        return { layout: l, rows };
      });
    } else edit(`Remove ${rowName(r)} from ${sid}`, (rows) => ({ ...rows, [sid]: rows[sid].filter((_, j) => j !== i) }));
    onnotice?.(`Removed ${rowName(r)}${sec(sid)?.title ? ` from ${sec(sid).title}` : ''}.`, true);
  }

  // ---------------------------------------------------------------- section titles and subtitles

  let layout = $derived(app.glossaryLayout);
  /** The foot of the page being edited (null: not). */
  let footEdit = $state<string | null>(null);
  /** The footnotes ([^1]: … at the foot of the page) that the descriptions and definitions point to, numbered:
   *  the ones being typed, while the box is open. */
  let notes = $derived(notesOf(footEdit ?? layout.footer));
  /** [^label] written somewhere the footnotes don't have: [label, where]. */
  let noNote = $derived(missingNotes(layout, app.glossary));
  // {{u}} in a description, a definition or the foot of the page is drawn in the font page's font, as there
  $effect(() => pageFont());
  /** The definition being typed in (`<subtitle>:<row>`); the others show as the page does. */
  let defEdit = $state<string | null>(null);
  /** Leaving an editor's box for somewhere outside it keeps what's typed, as Done does (its own buttons don't). */
  function keepOnLeave(save: () => void) {
    return (e: FocusEvent) => {
      const box = e.currentTarget as HTMLElement, to = e.relatedTarget as Node | null;
      if (!to || !box.contains(to)) save();
    };
  }
  function saveFoot() {
    if (footEdit === null) return;
    const v = footEdit.trim();
    footEdit = null;
    if (v === (layout.footer ?? '')) return;
    editLayout(v ? 'Foot of the page' : 'Empty the foot of the page', (l) => { if (v) l.footer = v; else delete l.footer; });
  }
  /** Subtitles no section title holds: not on the page until they're put under one. */
  let loose = $derived(sections.filter((x) => !x.hidden && !layout.groups.some((g) => g.sections.includes(x.id))));
  /** Switch a section title or a subtitle on or off the page: one undo step. */
  function toggleShown(kind: 'g' | 's', id: string) {
    const o = kind === 'g' ? layout.groups.find((g) => g.id === id)! : layout.sections[id];
    editLayout(`${o.hidden ? 'Show' : 'Hide'} ${o.title} ${o.hidden ? 'on' : 'from'} the page`, (l) => {
      const x: { hidden?: boolean } = kind === 'g' ? l.groups.find((g) => g.id === id)! : l.sections[id];
      if (x.hidden) delete x.hidden; else x.hidden = true;
    });
  }
  let titleEdit = $state<{ key: string; value: string; nav?: string } | null>(null);
  let descEdit = $state<{ key: string; value: string } | null>(null);
  /** {{u}} words with a glyph the font page's font hasn't got: drawn by the design here (word → SVG), shown tagged
   *  as drafts (their tooltip says so), as Publish stores them for the page. Those being typed in a box count too. */
  let drawnWords = $state<Record<string, string>>({});
  let wordsKey = $derived([...new Set([...jzpWords({ rows: app.glossary, layout }),
    ...[descEdit?.value ?? '', footEdit ?? ''].flatMap((t) => [...t.matchAll(JZP_WORD)].map((m) => m[1]))])].join('\n'));
  $effect(() => {
    const words = wordsKey ? wordsKey.split('\n') : [];
    void app.drawnWords(words).then((d) => (drawnWords = d)).catch(() => {});
    void app.wordHints(words).then((h) => (wordHints = h)).catch(() => {});
  });
  /** How to type each {{u}} word ("打圆 · dayuan"): its tooltip. */
  let wordHints = $state<Record<string, string>>({});
  const dw = (html: string) => withDrawnWords(html, drawnWords, wordHints);
  let newSub = $state<Record<string, { title: string }>>({});
  let newGroup = $state('');
  /** The one add box showing: `row:<subtitle>`, `sub:<section title>` or `group`; the rest are a + button. */
  let opened = $state<string | null>(null);
  const open = (key: string) => { opened = key; addNote = null; };
  const close = () => { opened = null; };
  let layoutNote = $state<{ key: string; text: string } | null>(null);
  const taken = () => [...layout.groups.map((g) => g.id), ...Object.keys(layout.sections)];

  function editLayout(label: string, fn: (l: typeof layout, rows: Record<string, GRow[]>) => void) {
    app.editGlossaryLayout(label, (l, rows) => { fn(l, rows); return { layout: l, rows }; });
  }
  function saveTitle() {
    if (!titleEdit) return;
    const { key, value, nav } = titleEdit, v = value.trim();
    titleEdit = null;
    const [kind, id] = [key.slice(0, 1), key.slice(2)];
    // a subtitle may have none: its rows sit straight under the section title
    if (!v && kind === 'g') { layoutNote = { key, text: 'A section title can\'t be empty.' }; return; }
    if (kind === 'g') {
      const g = layout.groups.find((x) => x.id === id)!;
      if (g.title === v && (g.nav ?? '') === (nav ?? '').trim()) return;
      editLayout(`Section title: ${v}`, (l) => { const x = l.groups.find((y) => y.id === id)!; x.title = v; if (nav?.trim()) x.nav = nav.trim(); else delete x.nav; });
    } else if (layout.sections[id].title !== v) editLayout(v ? `Subtitle: ${v}` : 'No subtitle', (l) => { l.sections[id].title = v; });
  }
  function saveDesc() {
    if (!descEdit) return;
    const { key, value } = descEdit, v = value.trim();
    descEdit = null;
    const [kind, id] = [key.slice(0, 1), key.slice(2)];
    const cur = kind === 'g' ? layout.groups.find((x) => x.id === id)?.description : layout.sections[id]?.description;
    if ((cur ?? '') === v) return;
    editLayout(`Description of ${kind === 'g' ? layout.groups.find((x) => x.id === id)?.title : layout.sections[id].title}`, (l) => {
      const o: { description?: string } = kind === 'g' ? l.groups.find((x) => x.id === id)! : l.sections[id];
      if (v) o.description = v; else delete o.description;
    });
  }
  function addGroup() {
    const t = newGroup.trim();
    if (!t) return;
    const id = newId(t, taken());
    editLayout(`New section title: ${t}`, (l) => { l.groups.push({ id, title: t, sections: [] }); });
    newGroup = '';
  }
  function addSub(gid: string) {
    const f = newSub[gid];
    const t = f?.title.trim();
    if (!t) return;
    const id = newId(t, taken());
    editLayout(`New subtitle: ${t}`, (l, rows) => {
      l.sections[id] = { title: t };                    // no default example: add one under its title
      l.groups.find((g) => g.id === gid)!.sections.push(id);
      rows[id] = [];
    });
    newSub = { ...newSub, [gid]: { title: '' } };
  }
  /** A subtitle's default example, one language at a time (k: 0 ASCII, 1 中文); both empty: none, each row on its own. */
  function setDefault(id: string, k: 0 | 1, value: string) {
    const cur = layout.sections[id]?.usage ?? ['', ''];
    if ((cur[k] ?? '') === value.trim()) return;
    const next = [...cur] as [string, string];
    next[k] = value.trim();
    if (next.some(Boolean) && !next.some((t) => t.includes('{}') || /<r>/.test(t))) {
      layoutNote = { key: `ex:${id}`, text: 'Put {} where the row\'s glyph goes: s9{}k3, 名九{}勾三.' };
      return;
    }
    layoutNote = null;
    const t = layout.sections[id].title || 'the entries';
    editLayout(next.some(Boolean) ? `Default example of ${t}` : `No default example for ${t}`, (l) => {
      if (next.some(Boolean)) l.sections[id].usage = next; else delete l.sections[id].usage;
    });
  }
  function deleteGroup(gid: string) {
    const g = layout.groups.find((x) => x.id === gid)!;
    if (g.sections.length) { layoutNote = { key: `g:${gid}`, text: 'Delete or move its subtitles first.' }; return; }
    editLayout(`Delete the section title ${g.title}`, (l) => { l.groups = l.groups.filter((x) => x.id !== gid); });
    onnotice?.(`Deleted the section title ${g.title}.`, true);
  }
  function deleteSub(sid: string) {
    const n = rowsOf(sid).length, t = layout.sections[sid].title;
    if (n) { layoutNote = { key: `s:${sid}`, text: `It has ${n} row${n === 1 ? '' : 's'}: move or remove them first.` }; return; }
    editLayout(`Delete the subtitle ${t}`, (l, rows) => {
      delete l.sections[sid]; delete rows[sid];
      for (const g of l.groups) g.sections = g.sections.filter((x) => x !== sid);
    });
    onnotice?.(`Deleted the subtitle ${t}.`, true);
  }
  /** Put a subtitle no section title holds under one (at its end). */
  function adopt(sid: string, gid: string) {
    if (!gid) return;
    editLayout(`Put ${layout.sections[sid].title} under ${layout.groups.find((g) => g.id === gid)?.title}`, (l) => {
      l.groups.find((g) => g.id === gid)!.sections.push(sid);
    });
  }

  // ---------------------------------------------------------------- folding

  const FOLD_KEY = 'jzp-glossary-folded';
  let folded = $state<string[]>((() => { try { return JSON.parse(localStorage.getItem(FOLD_KEY) ?? '[]'); } catch { return []; } })());
  $effect(() => { const v = JSON.stringify(folded); try { localStorage.setItem(FOLD_KEY, v); } catch { /* not kept */ } });
  /** Folded, unless a search or a glyph from List view needs it open. */
  const isFolded = (sid: string) => folded.includes(sid) && !q.trim() && !comingOnly && shownGlyph?.sid !== sid;
  const fold = (sid: string) => (folded = folded.includes(sid) ? folded.filter((x) => x !== sid) : [...folded, sid]);
  // section titles fold too: everything under one (its description, subtitles and add button) goes
  const GFOLD_KEY = 'jzp-glossary-folded-titles';
  let gfolded = $state<string[]>((() => { try { return JSON.parse(localStorage.getItem(GFOLD_KEY) ?? '[]'); } catch { return []; } })());
  $effect(() => { const v = JSON.stringify(gfolded); try { localStorage.setItem(GFOLD_KEY, v); } catch { /* not kept */ } });
  const groupFolded = (gid: string) => gfolded.includes(gid) && !q.trim() && !comingOnly
    && !(shownGlyph?.sid && layout.groups.find((g) => g.id === gid)?.sections.includes(shownGlyph.sid));
  const gfold = (gid: string) => (gfolded = gfolded.includes(gid) ? gfolded.filter((x) => x !== gid) : [...gfolded, gid]);

  // ---------------------------------------------------------------- Example: a row's example word

  /** The example a row shows: its own, else a glyph in a usage section the section's, else the row
   *  typed on its own after a colon (a vertical section's row, and a word anywhere). */
  const templateOf = (r: GRow, s: Section): [string, string] => {
    if (isCustom(r)) return ['', ''];
    const t = r.usage || (s.usage && !isWord(r) ? s.usage : verticalTemplate(app.typing, r, app.verticalOnly)) || ['', ''];
    // a line whose glyph has no spelling in that language (the placeholder * has no Chinese) is empty, not ":"
    const sp = isWord(r) ? ['', ''] : mainSpellings(app.typing, r.glyph);
    return [t[0].includes('{}') && !sp[0] ? '' : t[0], t[1].includes('{}') && !sp[1] ? '' : t[1]];
  };
  /** What {} stands for in each language: the glyph's main spellings (a word has none: it's written out). */
  const spellsOf = (r: GRow): [string, string] => (isWord(r) ? ['', ''] : mainSpellings(app.typing, r.glyph));
  /** The example as typed in the font (ASCII, else Chinese), to draw it. */
  function exampleOf(r: GRow, s: Section): string {
    const [a, z] = templateOf(r, s), [sa, sz] = spellsOf(r);
    return a ? exampleText(a, sa) : z ? exampleText(z, sz) : '';
  }
  /** The example as shown: a word's own spelling marked <r>…</r> in it (one saved before words were). */
  const shownTpl = (r: GRow, s: Section): [string, string] => (isWord(r) ? markWordIn(templateOf(r, s), app.typing, r.glyphs) : templateOf(r, s));
  /** The row's glyphs in red when the example has more in it than the row itself, a glyph or a word alike
   *  (s9k3 for 名, s9k6 daiqi for 带起; not :san or :daiqi on their own). */
  const marked = (r: GRow, s: Section) => marksGlyph(shownTpl(r, s));
  /** The glyphs to draw red: the row's, and their vertical forms (a word is typed after a colon). */
  const marks = (r: GRow) => glyphsOfRow(r).flatMap((g) => [g, T.get(app.typing, g).vert_variant].filter(Boolean));
  /** Faded: a usage row showing its section's default example, not one of its own. */
  const shared = (r: GRow, s: Section) => !!s.usage && !isWord(r) && !r.usage;
  // ---------------------------------------------------------------- custom rows (every cell written by hand)

  /** A custom row's Output, word by word (each drawn on its own, side by side), its red marks taken off. */
  /** A custom row's Output line, word by word, with the text of each word marked <r>…</r> (a mark may
   *  cross a space: s9<r>xuyan 6</r>). */
  function outParts(line: string): { word: string; marked: string[] }[] {
    const out: { word: string; marked: string[] }[] = [];
    let on = false;
    for (const tok of line.split(/\s+/).filter(Boolean)) {
      let word = '', cur = '';
      const marked: string[] = [];
      for (const bit of tok.split(/(<\/?r>)/)) {
        if (bit === '<r>') { on = true; continue; }
        if (bit === '</r>') { on = false; if (cur) marked.push(cur); cur = ''; continue; }
        word += bit;
        if (on) cur += bit;
      }
      if (cur) marked.push(cur);
      if (word) out.push({ word, marked });
    }
    return out;
  }
  /** What a custom row's Output draws: each word, and each marked text alone (what glyphs it types, to draw them red). */
  const outTokens = (r: GRow) => (isCustom(r) ? (r.custom.output ?? []).flatMap(outParts).flatMap((p) => [p.word, ...p.marked]) : []);
  /** The glyphs to draw red in an Output word: what its marked text types, and their vertical partners (the
   *  text alone may type a glyph's other form). */
  const outMarks = (p: { marked: string[] }) => p.marked.flatMap((m) => (typedAs[m] ?? '').split(' ').filter(Boolean))
    .flatMap((g) => [g, T.get(app.typing, g).vert_variant, T.partners(app.typing)[g]].filter(Boolean) as string[]);
  /** A custom row's text with its <r>…</r> marks drawn red (everything else escaped). */
  const redHtml = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!).replace(/&lt;r&gt;/g, '<span class="red">').replace(/&lt;\/r&gt;/g, '</span>');
  type CustomEdit = { sid: string; i: number; zh: string; ascii: string; pinyin: string; glyphs: string[]; input: string; output: string; pick: string; note: string | null;
    /** Advanced turned off on a custom row: it asks before it goes back to generated rows. */
    leaving?: boolean };
  let customEdit = $state<CustomEdit | null>(null);
  /** Open the editor: a custom row's cells, or (Make this row custom) a row's generated cells as a start. */
  function openCustom(s: Section, i: number) {
    const r = rowsOf(s.id)[i];
    if (!r) return;
    rowEdit = null; rowNote = null;
    if (isCustom(r)) {
      const c = r.custom;
      customEdit = { sid: s.id, i, zh: c.zh ?? '', ascii: c.ascii ?? '', pinyin: c.pinyin ?? '', glyphs: [...r.glyphs],
        input: (c.input ?? []).join('\n'), output: (c.output ?? []).join('\n'), pick: '', note: null };
    } else {
      const [a, z] = lines(r, s), ex = exampleOf(r, s);
      customEdit = { sid: s.id, i, zh: chinese(r, s), ascii: ascii(r, s), pinyin: pinyin(r), glyphs: glyphsOfRow(r),
        input: [z, a].filter(Boolean).join('\n'), output: ex, pick: '', note: null };
    }
  }
  /** Glyphs a custom row could stand for: any with a spelling, by its 中文 and name. */
  // every glyph, those with no spellings of their own too: a vertical form (bo1la4_md) by its partner's, after a colon
  let glyphChoices = $derived.by(() => {
    const partner = T.partners(app.typing);
    return [...new Set([...Object.keys(app.typing), ...Object.keys(app.svgs)])].sort().map((g) => {
      const own = T.get(app.typing, g), p = partner[g] ? T.get(app.typing, partner[g]) : null;
      const sp = T.allSpells(own, ['simplified', 'traditional', 'latin', 'latin_alt']).length || !p ? own : p, colon = sp === own ? '' : ':';
      const zh = T.allSpells(sp, ['simplified', 'traditional']).map((z) => colon + z).join(' · ');
      return { value: g, label: zh ? `${zh} · ${g}` : g, search: [sp.latin, sp.latin_alt, sp.common, sp.pinyin].filter(Boolean).map((v) => colon + v).join(' ') };
    });
  });
  /** Glyphs whose Chinese spelling is in the 中文 typed, or whose ASCII one is in the ASCII typed: offered, never added by themselves. */
  function suggested(e: CustomEdit): string[] {
    const zhWords = e.zh.split(/[\s·,，、:：]+/).filter(Boolean), words = e.ascii.split(/[\s,，、]+/).map((x) => x.replace(/^:/, '')).filter(Boolean);
    return Object.keys(app.typing).filter((g) => {
      if (e.glyphs.includes(g)) return false;
      const sp = T.get(app.typing, g);
      return T.allSpells(sp, ['simplified', 'traditional']).some((c) => zhWords.includes(c))
        || T.allSpells(sp, ['latin', 'latin_alt']).some((l) => words.includes(l));
    }).slice(0, 6);
  }
  function addStands(g: string) { if (customEdit && g && !customEdit.glyphs.includes(g)) customEdit.glyphs = [...customEdit.glyphs, g]; if (customEdit) customEdit.pick = ''; }
  $effect(() => { if (customEdit?.pick) addStands(customEdit.pick); });
  /** A new custom row from + Add an entry's Advanced (`i` -1: it goes at the end), started from what was typed.
   *  `sid`: the subtitle, or `grp:<id>` for an entry straight under a section title (a subtitle of its own, as
   *  addToGroup makes). */
  function newCustom(sid: string) {
    rowEdit = null; rowNote = null;
    const t = (adding[sid] ?? '').trim(), zh = /[\u3400-\u9fff\uf900-\ufaff]/.test(t);
    customEdit = { sid, i: -1, zh: zh ? t.replace(/^[:：]/, '') : '', ascii: zh ? '' : t, pinyin: '', glyphs: [], input: t, output: '', pick: '', note: null };
    opened = null;
  }
  /** Save the custom row in place (or, new, at the end): one undo step. Other rows of its glyphs stay: a glyph
   *  may have several rows (牵 and 牵甲, each with its own definition). */
  function saveCustom() {
    const e = customEdit;
    if (!e) return;
    const split = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean);
    const first = (t: string) => t.split(/[\s·,，、]+/).map((x) => x.replace(/^[:：]/, '')).find(Boolean);
    // its name: its 中文, else its ASCII, else its glyph (a row for a term like 虚 stands for no glyph)
    const word = first(e.zh) || first(e.ascii) || e.glyphs[0];
    if (!word) { e.note = 'Write its 中文 or ASCII, or pick a glyph it stands for.'; return; }
    const old = rowsOf(e.sid)[e.i];
    const row: GRow = { word, glyphs: [...e.glyphs], ...(old?.meaning ? { meaning: old.meaning } : {}),
      custom: cleanCustom({ zh: e.zh, ascii: e.ascii, pinyin: e.pinyin, input: split(e.input), output: split(e.output) }) };
    const clash = rowsOf(e.sid).some((x, k) => k !== e.i && rowKey(x) === rowKey(row));
    if (clash) { e.note = `${e.sid} has a row named ${word} already: change the 中文.`; return; }
    const fresh = e.i < 0;
    if (e.sid.startsWith('grp:')) {                // straight under a section title: in an untitled subtitle of its own
      const gid = e.sid.slice(4), g = layout.groups.find((x) => x.id === gid);
      if (!g) return;
      const id = newId('', taken());
      app.editGlossaryLayout(`Add the custom row ${word} under ${g.title}`, (l, rows) => {
        l.sections[id] = { title: '' };
        l.groups.find((x) => x.id === gid)!.sections.unshift(id);
        rows[id] = [row];
        return { layout: l, rows };
      });
      customEdit = null; adding[e.sid] = '';
      onnotice?.(`Added the custom row ${word} under ${g.title}.`, true);
      return;
    }
    edit(`${fresh ? 'Add the custom row' : 'Custom row'} ${word} ${fresh ? 'to' : 'in'} ${e.sid}`, (rows) => {
      if (fresh) rows[e.sid] = [...(rows[e.sid] ?? []), row];
      else rows[e.sid][e.i] = row;
      return rows;
    });
    customEdit = null;
    onnotice?.(fresh ? `Added the custom row ${word} at the end of ${e.sid}: drag it where it goes.` : `${word} is a custom row: every cell as you wrote it.`, true);
  }
  /** Back to generated rows: one plain row per glyph it stood for, in its place. */
  function uncustom(sid: string, i: number) {
    const r = rowsOf(sid)[i];
    if (!r || !isCustom(r)) return;
    // a glyph the section has a row of already keeps that one
    const have = new Set(rowsOf(sid).filter((x, k) => k !== i && !isWord(x)).map((x) => (x as { glyph: string }).glyph));
    const back = r.glyphs.filter((g) => !have.has(g));
    edit(`${r.word}: generated again`, (rows) => { rows[sid].splice(i, 1, ...back.map((g, k) => ({ glyph: g, ...(k === 0 && r.meaning ? { meaning: r.meaning } : {}) }))); return rows; });
    customEdit = null;
  }

  // every example in view, drawn by one request through the unsaved spellings (as Try it does)
  let drawn = $state<Record<string, WordPiece[]>>({});
  /** What each example line types (both lines, so a row whose two lines disagree says so). */
  let typedAs = $state<Record<string, string>>({});
  const glyphsKey = (gs: string[]) => gs.filter((g) => !MARKERS.includes(g)).join(' ');
  /** The two lines of a row's example, as typed text: [ASCII, 中文] ('' where there's none). */
  const lines = (r: GRow, s: Section): [string, string] => {
    const [a, z] = templateOf(r, s), [sa, sz] = spellsOf(r);
    return [a ? exampleText(a, sa) : '', z ? exampleText(z, sz) : ''];
  };
  /** Both lines typed, and they give different glyphs: the page's two spellings of it disagree. */
  const disagree = (r: GRow, s: Section) => {
    const [a, z] = lines(r, s);
    return !!a && !!z && a in typedAs && z in typedAs && typedAs[a] !== typedAs[z];
  };
  let drawKey = '';
  let drawTimer: ReturnType<typeof setTimeout> | null = null;
  $effect(() => {
    const words = [...new Set(sections.filter((s) => !isFolded(s.id))
      .flatMap((s) => rowsOf(s.id).flatMap((r) => [exampleOf(r, s), ...lines(r, s), ...outTokens(r)])).filter((w) => w && !(w in typedAs)))];
    const typed = app.typedWith, design = app.design;
    const key = JSON.stringify([words, typed.rows.length, Object.keys(typed.svgs)]);
    if (!words.length || !design || key === drawKey) return;
    if (drawTimer) clearTimeout(drawTimer);
    drawTimer = setTimeout(async () => {
      drawKey = key;
      try {
        const r = await api.words(design, words, typed);
        if (r.ok) {
          drawn = { ...drawn, ...Object.fromEntries(r.words.map((w) => [w.word, w.pieces])) };
          typedAs = { ...typedAs, ...Object.fromEntries(r.words.map((w) => [w.word, glyphsKey(w.glyphs)])) };
        }
      } catch { /* the example shows as text only */ }
    }, 250);
  });
  // a spelling or a drawing changed: draw the examples again
  $effect(() => { JSON.stringify(app.typing); Object.keys(app.extraSvgs).join(); drawn = {}; typedAs = {}; drawKey = ''; });

  let editing = $state<string | null>(null);          // `${sid}:${i}:${'a' | 'z'}`
  let usageNote = $state<{ key: string; level: 'error' | 'warn'; text: string } | null>(null);
  let usageBusy = $state<string | null>(null);

  /** The example, typed in either language on either line (what was typed decides which it is): the
   *  other is made from the glyphs' spellings and typed back to check it gives the same glyphs. Empty:
   *  the row's own example goes, and it shows the default again. `line`: the line clicked (1: 中文). */
  async function setUsage(sid: string, i: number, value: string, line: boolean) {
    const zh0 = line;
    editing = null;
    const r = rowsOf(sid)[i], s = sec(sid), key = `${sid}:${i}`;
    if (!r || !app.design) return;
    const cur = templateOf(r, s), [sa, sz] = spellsOf(r);
    const text = value.trim();
    if (text === exampleText(cur[zh0 ? 1 : 0], zh0 ? sz : sa)) return;
    usageNote = null;
    const put = (u: [string, string] | null) => edit(u ? `${rowName(r)}: example in ${sid}` : `${rowName(r)}: the default example in ${sid}`, (rows) => {
      const list = [...rows[sid]];
      const { usage: _, ...rest } = list[i];
      list[i] = (u ? { ...rest, usage: u } : rest) as GRow;
      return { ...rows, [sid]: list };
    });
    if (!text) { if (r.usage) put(null); return; }
    usageBusy = key;
    try {
      const typed = (await api.words(app.design, [text], app.typedWith)).words?.[0] as unknown as { glyphs: string[]; texts: string[]; clusters?: number[] } | undefined;
      if (!typed?.texts) { usageNote = { key, level: 'error', text: "It couldn't be typed: is the Builder's server running?" }; return; }
      const u = usageFrom(text, typed, isWord(r) ? r.glyphs : r.glyph, app.typing);
      if ('error' in u) { usageNote = { key, level: 'error', text: u.error }; return; }
      const zh = u.zh;                       // the language typed, whichever line it was typed on
      const otherLang = zh ? 'ASCII' : 'Chinese';
      let other = u.other;
      if (other === null) {
        other = cur[zh ? 0 : 1];
        usageNote = { key, level: 'warn', text: `The ${otherLang} example can't be made automatically, since ${u.missing.join(', ')} has no ${otherLang} spelling yet: click it to type it yourself.` };
      }
      put(zh ? [other, u.source] : [u.source, other]);
    } catch (e) { usageNote = { key, level: 'error', text: (e as Error).message }; }
    finally { usageBusy = null; }
  }

  // ---------------------------------------------------------------- editing a row: type it again

  /** How the row was entered, to edit it: what was typed, else its ASCII spelling, else its Chinese. */
  function entryOf(r: GRow, s: Section): string {
    if (r.typed) return r.typed;
    const a = ascii(r, s).split(', ')[0];
    return a && !a.includes('?') ? a : chinese(r, s).split(' · ')[0] || rowName(r);
  }
  let rowEdit = $state<{ sid: string; i: number; text: string } | null>(null);
  let rowNote = $state<{ sid: string; i: number; text: string } | null>(null);
  let rowBusy = $state(false);
  async function saveRow() {
    if (!rowEdit) return;
    const { sid, i, text } = rowEdit, old = rowsOf(sid)[i];
    if (!old) { rowEdit = null; return; }
    if (text.trim() === entryOf(old, sec(sid))) { rowEdit = null; return; }
    rowBusy = true; rowNote = null;
    try {
      const r = await resolve(text);
      if ('error' in r) { rowNote = { sid, i, text: r.error }; return; }
      const why = refuse(app.glossary, r, sec(sid), i);
      if (why) { rowNote = { sid, i, text: why }; return; }
      // the meaning stays; the example too while the glyph is the same
      const keepUsage = old.usage && JSON.stringify(glyphsOfRow(old)) === JSON.stringify(glyphsOfRow(r)) ? { usage: old.usage } : {};
      const next = { ...r, ...(old.meaning ? { meaning: old.meaning } : {}), ...keepUsage, typed: text.trim() } as GRow;
      edit(`Edit ${rowName(old)} in ${sid}`, (rows) => ({ ...rows, [sid]: rows[sid].map((x, j) => (j === i ? next : x)) }));
      rowEdit = null;
      // typed without the colon where the page still needs it: say why it stays (lun alone is the right hand's 轮)
      const t = text.trim(), gs = glyphsOfRow(next);
      if (!/^[:：]/.test(t) && alone(next, sec(sid)) && colonFor(...gs) === ':') {
        const v = !isWord(next) ? app.typing[gs[0]]?.vert_variant : '';
        usageNote = { key: `${sid}:${i}`, level: 'warn', text: v
          ? `${t} without the colon types ${gs[0]}; its vertical form, ${v}, needs the colon, so the page keeps :${t}.`
          : `${t} without the colon isn't set vertically, so the page keeps :${t}.` };
      }
    } catch (e) { rowNote = { sid, i, text: (e as Error).message }; }
    finally { rowBusy = false; }
  }

  /** The row's pencil: opens its editor (a custom row's is the advanced one), or closes it when it's open (as Cancel). */
  const editOpen = (sid: string, i: number) => (rowEdit?.sid === sid && rowEdit.i === i) || (customEdit?.sid === sid && customEdit.i === i);
  function toggleEdit(s: Section, i: number) {
    const r = rowsOf(s.id)[i];
    if (!r) return;
    if (editOpen(s.id, i)) { rowEdit = null; rowNote = null; customEdit = null; return; }
    if (isCustom(r)) { openCustom(s, i); return; }
    customEdit = null; rowNote = null;
    rowEdit = { sid: s.id, i, text: entryOf(r, s) };
  }
  /** The editor's Advanced switch: on, every cell by hand (a custom row); off, type the row again. Off on a
   *  custom row asks first: it would go back to generated rows. */
  function setAdvanced(s: Section, i: number, on: boolean) {
    const r = rowsOf(s.id)[i];
    if (!r) return;
    if (on) { openCustom(s, i); return; }
    if (isCustom(r)) { if (customEdit) customEdit.leaving = true; return; }
    customEdit = null; rowNote = null;
    rowEdit = { sid: s.id, i, text: entryOf(r, s) };
  }

  // ---------------------------------------------------------------- + Add

  let adding = $state<Record<string, string>>({});
  let addNote = $state<{ sid: string; level: 'error' | 'ok'; text: string } | null>(null);
  let busy = $state<string | null>(null);

  /** What typing `text` gives: one glyph, or a word's glyphs and the Chinese they spell (少息). */
  async function resolve(text: string): Promise<GRow | { error: string }> {
    const t = text.trim().replace(/^[:：]/, '');
    if (!t) return { error: 'Type a glyph or a word as in the font (k, 勾, :shaoxi), or a glyph name (lg_gou).' };
    if (app.known.has(t) || t in app.typing || t in app.svgs) return { glyph: t };
    if (!app.design) return { error: 'Nothing loaded yet.' };
    const r = await api.typingPreview({ design: app.design, rows: T.toRecords(app.typing), words: [':' + t], roundtrip: false,
      svg_names: app.extraGlyphs, svgs: app.extraSvgs });
    if (!r.ok || !r.words?.length) return { error: r.error ?? "it couldn't be typed" };
    const typed = r.words[0];
    // a vertical form counts as its glyph (:san types md_san2, the row is md_san's)
    const horizontal = Object.fromEntries(Object.entries(app.typing).filter(([, s]) => s.vert_variant).map(([g, s]) => [s.vert_variant, g]));
    const gs = typed.glyphs.filter((g) => !MARKERS.includes(g)).map((g) => horizontal[g] ?? g);
    const stray = typed.glyphs.map((g, i) => ({ g, text: typed.texts?.[i] ?? g }))
      .filter(({ g }) => !MARKERS.includes(g) && (g === '.notdef' || !app.known.has(g))).map(({ text }) => text);
    const lacking = new Set(Object.values(r.missing_chars ?? {}).flat().join(''));
    if (stray.length && stray.every((x) => [...x].every((ch) => lacking.has(ch) || /[㐀-鿿]/.test(ch))))
      return { error: `${stray.join(' ')} isn't in the font yet (Build font once, or add the base font), so it can't be typed in Chinese here: type it in Latin (:shaoxi), or give the glyph name.` };
    if (stray.length) return { error: `${stray.join(' ')} isn't a glyph's spelling: check the spellings, or give the glyph name.` };
    if (!gs.length) return { error: 'That types no glyph.' };
    if (gs.length === 1) return { glyph: gs[0] };
    const zh = gs.map((g) => zhOf(g)[0]);
    return { word: zh.every(Boolean) ? zh.join('') : t, glyphs: gs };
  }

  async function add(sid: string) {
    busy = sid; addNote = null;
    try {
      const r = await resolve(adding[sid] ?? '');
      if ('error' in r) { addNote = { sid, level: 'error', text: r.error }; return; }
      const why = refuse(app.glossary, r, sec(sid));
      if (why) { addNote = { sid, level: 'error', text: why }; return; }
      const typed = (adding[sid] ?? '').trim();
      edit(`Add ${rowName(r)} to ${sid}`, (rows) => ({ ...rows, [sid]: [...(rows[sid] ?? []), { ...r, typed }] }));
      addNote = { sid, level: 'ok', text: `Added ${rowName(r)}${isWord(r) ? ` (${r.glyphs.join(' + ')})` : ''} at the end: drag it where it goes.` };
      adding[sid] = '';
      if (shownGlyph?.sid === '' && glyphsOfRow(r).includes(shownGlyph.glyph)) shownGlyph = { sid, glyph: shownGlyph.glyph };
    } catch (e) { addNote = { sid, level: 'error', text: (e as Error).message }; }
    finally { busy = null; }
  }

  /** An entry straight under a section title (its rows without a subtitle, made first): the default
   *  example of its first subtitle, so it reads like its neighbours. */
  async function addToGroup(gid: string) {
    const key = `grp:${gid}`;
    busy = key; addNote = null;
    try {
      const r = await resolve(adding[key] ?? '');
      if ('error' in r) { addNote = { sid: key, level: 'error', text: r.error }; return; }
      const g = layout.groups.find((x) => x.id === gid)!, near = g.sections.map((id) => sections.find((x) => x.id === id)).find((x) => x && x.title);
      const id = newId('', taken()), typed = (adding[key] ?? '').trim();
      app.editGlossaryLayout(`Add ${rowName(r)} under ${g.title}`, (l, rows) => {
        l.sections[id] = { title: '', ...(near?.usage ? { usage: near.usage } : {}) };
        l.groups.find((x) => x.id === gid)!.sections.unshift(id);
        rows[id] = [{ ...r, typed }];
        return { layout: l, rows };
      });
      adding[key] = '';
      opened = `row:${id}`;                                   // carry on adding in its own box
    } catch (e) { addNote = { sid: key, level: 'error', text: (e as Error).message }; }
    finally { busy = null; }
  }

  /** A glyph from Not in the glossary dropped into a section (or straight under a section title). */
  function addOut(index: number, to: { sid: string; index: number }) {
    const g = outGlyphs[index];
    if (!g) return;
    const r: GRow = { glyph: g };
    if (to.sid.startsWith('new:')) {
      const gid = to.sid.slice(4), grp = layout.groups.find((x) => x.id === gid)!, id = newId('', taken());
      const near = grp.sections.map((x) => sections.find((y) => y.id === x)).find((x) => x && x.title);
      app.editGlossaryLayout(`Add ${g} under ${grp.title}`, (l, rows) => {
        l.sections[id] = { title: '', ...(near?.usage ? { usage: near.usage } : {}) };
        l.groups.find((x) => x.id === gid)!.sections.unshift(id);
        rows[id] = [r];
        return { layout: l, rows };
      });
      onnotice?.(`Added ${g} under ${grp.title}, with no subtitle.`, true);
    } else {
      const why = refuse(app.glossary, r, sec(to.sid));
      if (why) { onnotice?.(why); return; }
      edit(`Add ${g} to ${to.sid}`, (rows) => { const list = [...(rows[to.sid] ?? [])]; list.splice(to.index, 0, r); return { ...rows, [to.sid]: list }; });
      onnotice?.(`Added ${g} to ${sec(to.sid).title || 'under its section title'}.`, true);
    }
    if (shownGlyph?.glyph === g && !shownGlyph.sid) shownGlyph = null;
  }

  // a glyph from List view's "not in the glossary": which section to put it in
  let target = $state('');
  function addFocused() {
    if (!shownGlyph || !target) return;
    const r: GRow = { glyph: shownGlyph.glyph };
    const why = refuse(app.glossary, r, sec(target));
    if (why) { onnotice?.(why); return; }
    edit(`Add ${shownGlyph.glyph} to ${target}`, (rows) => ({ ...rows, [target]: [...(rows[target] ?? []), r] }));
    shownGlyph = { sid: target, glyph: shownGlyph.glyph };
  }
  $effect(() => {
    if (!shownGlyph?.sid) return;
    const el = document.querySelector(`[data-sid="${CSS.escape(shownGlyph.sid)}"][data-glyphs~="${CSS.escape(shownGlyph.glyph)}"]`);
    el?.scrollIntoView({ block: 'center' });
  });

  // ---------------------------------------------------------------- drag

  let drag = $state<{ sid: string; index: number; x: number; y: number; name: string } | null>(null);
  let drop = $state<{ sid: string; index: number } | null>(null);
  let root = $state<HTMLElement>();
  let scrollTimer: ReturnType<typeof setInterval> | null = null;
  let lastY = 0;

  function grab(e: PointerEvent, sid: string, index: number) {
    if (e.button !== 0) return;
    e.preventDefault();
    const name = rowName(dragged(sid, index)!);
    const begin = () => { drag = { sid, index, x: e.clientX, y: e.clientY, name }; drop = null; };
    const hold = e.pointerType === 'mouse' ? null : new Hold({ onlift: begin, ontap: () => {} });
    if (hold) hold.down(e.clientX, e.clientY); else begin();
    const mv = (ev: PointerEvent) => {
      if (hold && !hold.move(ev.clientX, ev.clientY)) return;
      if (!drag) return;
      ev.preventDefault();
      drag = { ...drag, x: ev.clientX, y: ev.clientY };
      lastY = ev.clientY;
      drop = targetAt(ev.clientX, ev.clientY);
    };
    const up = () => {
      if (hold) hold.up();
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', esc);
      if (scrollTimer) { clearInterval(scrollTimer); scrollTimer = null; }
      const d = drag, t = drop;
      drag = null; drop = null;
      if (d && t) move({ sid: d.sid, index: d.index }, t);
    };
    const cancel = () => { drop = null; up(); };
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') cancel(); };
    window.addEventListener('pointermove', mv, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', esc);
    // near the top or bottom of the list, keep scrolling while the row is held there
    scrollTimer = setInterval(() => {
      const box = scroller();
      if (!drag || !box) return;
      const r = box.getBoundingClientRect(), edge = 48;
      const dy = lastY < r.top + edge ? -14 : lastY > r.bottom - edge ? 14 : 0;
      if (dy) { box.scrollTop += dy; drop = targetAt(drag.x, drag.y); }
    }, 30);
  }
  const scroller = () => root?.closest<HTMLElement>('.grid-wrap') ?? null;
  const entries = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`;

  // ---------------------------------------------------------------- dragging section titles and subtitles

  /** A section title ('g') or a subtitle ('s') being moved, and where it would land: before or after
   *  another of its kind, or (a subtitle) at the top of a section title (`id` ''). */
  let headDrag = $state<{ kind: 'g' | 's'; id: string; name: string; x: number; y: number } | null>(null);
  let headDrop = $state<{ kind: 'g' | 's'; id: string; before: boolean; gid?: string } | null>(null);

  function headTarget(kind: 'g' | 's', x: number, y: number): typeof headDrop {
    const el = document.elementFromPoint(x, y);
    if (!el) return headDrop;
    if (kind === 'g') {
      const g = el.closest<HTMLElement>('section.grp[data-gid]');
      if (!g) return headDrop;
      const r = g.getBoundingClientRect();
      return { kind, id: g.dataset.gid!, before: y < r.top + Math.min(r.height / 2, 60) };
    }
    const sec = el.closest<HTMLElement>('section.sec[data-sid]');
    if (sec) {
      const gid = sec.closest<HTMLElement>('section.grp[data-gid]')?.dataset.gid;
      if (!gid) return headDrop;
      const r = sec.getBoundingClientRect();
      return { kind, id: sec.dataset.sid!, gid, before: y < r.top + Math.min(r.height / 2, 30) };
    }
    const h2 = el.closest<HTMLElement>('h2[data-gid]');
    if (h2) return { kind, id: '', gid: h2.dataset.gid!, before: true };
    return headDrop;
  }

  function grabHead(e: PointerEvent, kind: 'g' | 's', id: string) {
    if (e.button !== 0) return;
    e.preventDefault();
    const name = kind === 'g' ? layout.groups.find((g) => g.id === id)?.title ?? id : layout.sections[id]?.title ?? id;
    const begin = () => { headDrag = { kind, id, name, x: e.clientX, y: e.clientY }; headDrop = null; };
    const hold = e.pointerType === 'mouse' ? null : new Hold({ onlift: begin, ontap: () => {} });
    if (hold) hold.down(e.clientX, e.clientY); else begin();
    const mv = (ev: PointerEvent) => {
      if (hold && !hold.move(ev.clientX, ev.clientY)) return;
      if (!headDrag) return;
      ev.preventDefault();
      headDrag = { ...headDrag, x: ev.clientX, y: ev.clientY };
      lastY = ev.clientY;
      headDrop = headTarget(kind, ev.clientX, ev.clientY);
    };
    const finish = (apply: boolean) => {
      if (hold) hold.up();
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', esc);
      if (scrollTimer) { clearInterval(scrollTimer); scrollTimer = null; }
      const d = headDrag, t = headDrop;
      headDrag = null; headDrop = null;
      if (apply && d && t) moveHead(d.kind, d.id, t);
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') cancel(); };
    window.addEventListener('pointermove', mv, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', esc);
    scrollTimer = setInterval(() => {
      const box = scroller();
      if (!headDrag || !box) return;
      const r = box.getBoundingClientRect(), edge = 48;
      const dy = lastY < r.top + edge ? -14 : lastY > r.bottom - edge ? 14 : 0;
      if (dy) { box.scrollTop += dy; headDrop = headTarget(kind, headDrag.x, headDrag.y); }
    }, 30);
  }

  /** Move a section title among the others, or a subtitle within its section title or to another. */
  function moveHead(kind: 'g' | 's', id: string, t: NonNullable<typeof headDrop>) {
    if (t.id === id) return;
    if (kind === 'g') {
      const from = layout.groups.findIndex((g) => g.id === id);
      let to = layout.groups.findIndex((g) => g.id === t.id) + (t.before ? 0 : 1);
      if (to === from || to === from + 1) return;
      if (to > from) to--;
      editLayout(`Move the section title ${layout.groups[from].title}`, (l) => { const [g] = l.groups.splice(from, 1); l.groups.splice(to, 0, g); });
      return;
    }
    const gTo = t.gid!;
    editLayout(`Move the subtitle ${layout.sections[id].title}`, (l) => {
      for (const g of l.groups) g.sections = g.sections.filter((x) => x !== id);
      const target = l.groups.find((g) => g.id === gTo)!;
      const at = t.id === '' ? 0 : target.sections.indexOf(t.id) + (t.before ? 0 : 1);
      target.sections.splice(Math.max(0, at), 0, id);
    });
  }

  /** The gap under the pointer: before the row it's over (upper half) or after it (lower half);
   *  over a section's add line or folded title: at its end; over an open section's title: at its top. */
  function targetAt(x: number, y: number): { sid: string; index: number } | null {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]');
    if (!el) return drop;
    dropTitle = el.dataset.drop === 'group' ? el.dataset.gid! : null;
    const sid = el.dataset.sid!, i = Number(el.dataset.i);
    if (el.dataset.drop === 'end') return { sid, index: rowsOf(sid).length };
    if (el.dataset.drop === 'start') return { sid, index: 0 };
    if (el.dataset.drop === 'group') {               // a section title: its rows without a subtitle, made if need be
      const u = untitledOf(el.dataset.gid!);
      return u ? { sid: u, index: rowsOf(u).length } : { sid: `new:${el.dataset.gid}`, index: 0 };
    }
    const r = el.getBoundingClientRect();
    return { sid, index: y < r.top + r.height / 2 ? i : i + 1 };
  }
  const gapBefore = (sid: string, i: number) => !!drag && drop?.sid === sid && drop.index === i;
  const okDrop = $derived.by(() => {
    if (!drag || !drop || drop.sid === drag.sid || drop.sid.startsWith('new:')) return true;
    return !refuse(app.glossary, dragged(drag.sid, drag.index)!, sec(drop.sid));
  });
</script>

{#snippet subtitle(s: Section & { description?: string })}
    {@const rows = rowsOf(s.id)}
    {@const shown = rows.map((r, i) => ({ r, i })).filter(({ r }) => matches(r, s) && (!comingOnly || (!isWord(r) && !!linkedTo[r.glyph])))}
    {@const coming = ghostsIn(s.id)}
    {#if comingOnly ? hasComing(s.id) : !q.trim() || shown.length}
    {@const usage = !!s.usage}
    {@const plain = !s.title.trim()}
    <section class="sec" class:plain class:off={s.hidden} aria-labelledby="gs-{s.id}" data-sid={s.id}
      class:hd-before={headDrop?.kind === 's' && headDrop.id === s.id && headDrop.before} class:hd-after={headDrop?.kind === 's' && headDrop.id === s.id && !headDrop.before}
      class:lifted={headDrag?.kind === 's' && headDrag.id === s.id}>
      {#if !plain}
      <h3 id="gs-{s.id}" data-drop={isFolded(s.id) ? 'end' : 'start'} data-sid={s.id} data-i={rows.length} class:gap={!!drag && isFolded(s.id) && drop?.sid === s.id} class:no={!okDrop && drop?.sid === s.id}>
        <button class="quiet g hg" onpointerdown={(e) => grabHead(e, 's', s.id)} disabled={!!q.trim()}
          aria-label="Drag the subtitle {s.title} to move it" data-tip={q.trim() ? 'Clear the search to drag' : 'Drag to move the subtitle · a finger: press and hold first'}><I.Grip size={14} /></button>
        <button class="quiet fold" onclick={() => fold(s.id)} aria-expanded={!isFolded(s.id)} aria-controls="gb-{s.id}" data-tip={layoutTip(s)}>
          {#if isFolded(s.id)}<I.Folded size={14} />{:else}<I.Unfolded size={14} />{/if}{#if s.title}<span>{s.title}</span>{:else}<span class="untitled">No subtitle</span>{/if}</button>
        <span class="count">({entries(rows.length)})</span>
        {#if JSON.stringify(saved[s.id] ?? []) !== JSON.stringify(rows) || JSON.stringify(savedLayout.sections[s.id] ?? null) !== JSON.stringify(layout.sections[s.id] ?? null)}<span class="pill draft"><I.Unsaved size={12} /> unsaved</span>{/if}
        <span class="hact">
          <button class="quiet ic" onclick={() => toggleShown('s', s.id)} aria-pressed={!layout.sections[s.id]?.hidden}
            aria-label="{layout.sections[s.id]?.hidden ? 'Show' : 'Hide'} {s.title} on the page"
            data-tip={layout.sections[s.id]?.hidden ? 'Hidden from the page: click to show it' : s.hidden ? 'Hidden with its section title' : 'On the page: click to hide it'}>
            {#if layout.sections[s.id]?.hidden}<I.Hidden size={14} />{:else}<I.Shown size={14} />{/if}</button>
          <button class="quiet ic" onclick={() => (titleEdit = { key: `s:${s.id}`, value: s.title })} aria-label="Rename the subtitle {s.title}" data-tip="Rename the subtitle"><I.EditRow size={14} /></button>
          <button class="quiet ic" onclick={() => { descEdit = { key: `s:${s.id}`, value: s.description ?? '' }; folded = folded.filter((x) => x !== s.id); }} aria-label="Describe {s.title}" data-tip="{s.description ? 'Edit' : 'Add'} its description"><I.Description size={14} /></button>
          <button class="quiet ic" onclick={() => deleteSub(s.id)} aria-label="Delete the subtitle {s.title}" data-tip={rows.length ? 'Delete the subtitle (move or remove its rows first)' : 'Delete the subtitle (Undo brings it back)'}><I.Close size={14} /></button>
        </span></h3>
      {@render editors(`s:${s.id}`, s.description ?? '', 'glossary-subdesc', isFolded(s.id))}
      {/if}
      {#if plain || !isFolded(s.id)}
      <div class="defex">
        <span class="small muted" data-tip={'What a row without an example of its own shows, {} for its glyph (s9{}k3). Empty: each row is typed on its own, after a colon where it needs one.'}>Default example</span>
        {#each [0, 1] as k (k)}
          <input type="text" class="meaning" class:mono={k === 0} class:zh={k === 1} value={s.usage?.[k] ?? ''} spellcheck="false"
            placeholder={k ? '中文' : s.usage ? 'ASCII' : 'none: each row on its own'}
            aria-label="Default example of {s.title || 'the entries'} in {k ? 'Chinese' : 'ASCII'}"
            onchange={(e) => setDefault(s.id, k as 0 | 1, (e.target as HTMLInputElement).value)} />
        {/each}
        {#if layoutNote?.key === `ex:${s.id}`}<span class="small bad" role="status"><I.Problem size={12} /> {layoutNote.text}</span>{/if}
      </div>
      <div class="scroll" id="gb-{s.id}">
      <table class:usage>
        <colgroup><col class="c-grip" /><col class="c-z" /><col class="c-a" /><col class="c-p" /><col class="c-in" /><col class="c-out" /><col class="c-m" /><col class="c-act" /></colgroup>
        <thead><tr><th></th><th>中文</th><th>ASCII</th><th>拼音</th><th title={usage ? "How to type the example word the page shows for it, its glyph in red: click a line to type it, in ASCII or Chinese; the other is made from the glyphs' spellings. Faded: the section's default example, with this row's glyph in it, until you give the row its own." : "How to type what the page shows for it, on its own after a colon: click a line to type another, in ASCII or Chinese; the other is made from the glyphs' spellings."}>Input</th><th class="out" title="The Input as the font sets it">Output</th><th>Definition</th><th></th></tr></thead>
        <tbody>
          {#each shown as { r, i } (rowKey(r) + i)}
            {@const gone = lost(r)}
            {@const tpl = shownTpl(r, s)}
            {@const sp = spellsOf(r)}
            {@const key = `${s.id}:${i}`}
            <tr data-drop="row" data-sid={s.id} data-i={i} data-glyphs={glyphsOfRow(r).join(' ')}
              class:changed={changed(s.id, i)} class:on={shownGlyph?.sid === s.id && glyphsOfRow(r).includes(shownGlyph.glyph)}
              class:lifted={drag?.sid === s.id && drag.index === i}
              class:gap-before={gapBefore(s.id, i)} class:gap-after={gapBefore(s.id, i + 1) && i === rows.length - 1}
              class:no={!okDrop && drop?.sid === s.id}>
              <td class="grip"><button class="quiet g" onpointerdown={(e) => grab(e, s.id, i)} disabled={!!q.trim()}
                aria-label="Drag {rowName(r)} to move it" data-tip={q.trim() ? 'Clear the search to drag' : 'Drag to move · a finger: press and hold first'}><I.Grip size={14} /></button></td>
              {#if rowEdit?.sid === s.id && rowEdit.i === i}
                <td colspan="3" class="redit">
                  <!-- svelte-ignore a11y_autofocus -->
                  <input type="text" bind:value={rowEdit.text} autofocus spellcheck="false" aria-label="Type {rowName(r)} again"
                    onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void saveRow(); } else if (e.key === 'Escape') { rowEdit = null; rowNote = null; } }} />
                  <button class="sm" onclick={saveRow} disabled={rowBusy}>{#if rowBusy}<I.Working size={14} />{/if} Done</button>
                  <button class="sm quiet" onclick={() => { rowEdit = null; rowNote = null; }}>Cancel</button>
                  {#if rowNote?.sid === s.id && rowNote.i === i}<span class="small bad" role="status"><I.Problem size={12} /> {rowNote.text}</span>{/if}
                  <div class="advlink"><button class="linkish small" onclick={() => setAdvanced(s, i, true)} data-tip="Write every cell by hand: a custom row">Advanced</button></div>
                </td>
              {:else if isCustom(r)}
              <td class="zh"><span class="tag custom above" data-tip="Every cell written by hand. Stands for {r.glyphs.join(', ')}">custom</span>{@render stack(zhStack(r, s), `${key}:zh`, ZH_FOLD, ZH_STACK)}</td>
              <td class="mono">{@render stack(asciiStack(r, s), `${key}:ascii`, ASCII_FOLD)}</td>
              <td class="py">{r.custom.pinyin ?? ''}</td>
              {:else}
              <td class="zh">{#if !isWord(r) && linkedTo[r.glyph]}<span class="tag coming above" data-tip="Its 中文 matches the font page's coming {linkedTo[r.glyph].zh} ({stageLabel(linkedTo[r.glyph])}): Send Change Request links them">for coming {linkedTo[r.glyph].zh.split(' · ')[0]}</span>{/if}{@render stack(zhStack(r, s), `${key}:zh`, ZH_FOLD, ZH_STACK)}{#if noAreaNote(r)} <button type="button" class="noarea" data-tip={noAreaNote(r)} aria-label={noAreaNote(r)}><I.Warn size={12} /></button>{/if}</td>
              <td class="mono">{@render stack(asciiStack(r, s), `${key}:ascii`, ASCII_FOLD)}</td>
              <td class="py">{pinyin(r)}</td>
              {/if}
              {#if isCustom(r)}
              <td class="use"><div class="lines">{#each r.custom.input ?? [] as l, k (k)}<span class="line cl" class:mono={!/[\u3400-\u9fff]/.test(l)}>{@html redHtml(l)}</span>{/each}</div>
                {#if gone.length}<span class="muted small waits"><I.Draft size={12} /> waits for {gone.join(', ')}</span>{/if}</td>
              <td class="out">{#each r.custom.output ?? [] as l, k (k)}<span class="outline">{#each outParts(l) as p, j (j)}{#if drawn[p.word]}<GlossaryExample pieces={drawn[p.word]} mark={outMarks(p)} scale={OUT_SCALE} />{:else}<span class="muted mono small">{p.word}</span>{/if}{/each}</span>{/each}</td>
              {:else}
              <td class="use" class:def={shared(r, s)}>
                  <div class="lines">
                    {#each [1, 0] as k (k)}
                      {#if editing === `${key}:${k}`}
                        <!-- svelte-ignore a11y_autofocus -->
                        <input type="text" class:zh={k === 1} class:mono={k === 0} value={exampleText(tpl[k], sp[k])} autofocus spellcheck="false"
                          aria-label="{k ? 'Chinese' : 'ASCII'} example for {rowName(r)}"
                          onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); } else if (e.key === 'Escape') { editing = null; } }}
                          onblur={(e) => { if (editing === `${key}:${k}`) void setUsage(s.id, i, (e.target as HTMLInputElement).value, k === 1); }} />
                      {:else}
                        <button class="line" class:zh={k === 1} class:mono={k === 0} disabled={usageBusy === key}
                          onclick={() => { usageNote = null; editing = `${key}:${k}`; }}
                          data-tip={shared(r, s) ? "The section's default example, with this glyph in it: click to give this row its own" : 'Click to change it; the other line follows'}>
                          {#if tpl[k]}{@html exampleHtml(tpl[k], sp[k], marked(r, s))}{:else}<span class="muted">{k ? '中文' : 'ASCII'} example</span>{/if}</button>
                      {/if}
                    {/each}
                  </div>
                {#if gone.length}<span class="muted small waits" data-tip="This Builder's font has no {gone.join(', ')}. A glyph kept from a Change Request arrives with its release: until then the font page leaves this row out. If the glyph was renamed or deleted, edit the row or remove it."><I.Draft size={12} /> waits for {gone.join(', ')}</span>{/if}
                {#if usageBusy === key}<span class="small muted"><I.Working size={12} /> typing it…</span>{/if}
                {#if disagree(r, s) && usageNote?.key !== key}
                  {@const [la, lz] = lines(r, s)}
                  <span class="small note" role="status"><I.Warn size={12} /> {lz} and {la} type different glyphs: click a line to fix it.</span>
                {/if}
                {#if usageNote?.key === key}<span class="small note" class:bad={usageNote.level === 'error'} role="status">{#if usageNote.level === 'error'}<I.Problem size={12} />{:else}<I.Warn size={12} />{/if} {usageNote.text}</span>{/if}
              </td>
              <td class="out" class:def={shared(r, s)}>
                {#if drawn[exampleOf(r, s)]}
                  <button class="ga vert" data-picks onclick={(e) => openGlyph(r, `${key}:out`, e)} aria-label={isWord(r) ? `Choose a glyph of ${rowName(r)} to show` : `Show ${glyphsOfRow(r)[0]}`}
                    aria-haspopup={isWord(r) ? 'menu' : undefined} aria-expanded={isWord(r) ? picking?.key === `${key}:out` : undefined}
                    data-tip={picking?.key === `${key}:out` ? null : `${exampleOf(r, s)} as the font sets it · click: ${isWord(r) ? 'choose a glyph to show' : glyphsOfRow(r)[0]} in the glyph panel`}>
                    <GlossaryExample pieces={drawn[exampleOf(r, s)]} mark={marked(r, s) ? marks(r) : []} scale={OUT_SCALE} /></button>
                {/if}
              </td>
              {/if}
              <td class="def">{#if r.meaning && defEdit !== `${s.id}:${i}`}
                <!-- as the page shows it (footnotes, links, bold…); focus or a click gives the text to edit -->
                <div class="meaning shown" class:open={openDefs[key]} use:overflows={(o) => (overDefs[key] = o)} role="button" tabindex="0"
                  aria-label="Definition of {rowName(r)} in {s.id}: {r.meaning}. Edit it" data-tip="Click to edit the definition"
                  onfocus={() => (defEdit = `${s.id}:${i}`)}>{@html dw(meaningHtml(r.meaning, notes))}</div>
                {#if overDefs[key] || openDefs[key]}
                  <!-- taller than 3 lines: folded, as the page folds it -->
                  <button class="quiet sm defmore" aria-expanded={!!openDefs[key]} onclick={() => (openDefs[key] = !openDefs[key])}>{openDefs[key] ? 'Less' : 'More'}</button>
                {/if}
              {:else}
                <!-- svelte-ignore a11y_autofocus -->
                <textarea class="meaning" rows="1" use:grow={r.meaning ?? ''} value={r.meaning ?? ''} aria-label="Definition of {rowName(r)} in {s.id}" placeholder="its definition"
                  autofocus={defEdit === `${s.id}:${i}`} onblur={() => { if (defEdit === `${s.id}:${i}`) defEdit = null; }}
                  onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }}
                  onchange={(e) => { const t = e.target as HTMLTextAreaElement; setMeaning(s.id, i, t.value); t.value = app.glossary[s.id]?.[i]?.meaning ?? ''; }}></textarea>
              {/if}
                {#if (r.meaning ?? '').length > 2000}<span class="bad small toolong"><I.Problem size={12} /> {(r.meaning ?? '').length} characters: the most is 2000, so the glossary can't be published until this is shorter</span>{/if}</td>
              <td class="act">
                {#if glyphsOfRow(r).length}
                <button class="quiet ic" data-picks onclick={(e) => openGlyph(r, key, e)}
                  aria-label={isWord(r) ? `Choose a glyph of ${rowName(r)} to show in the glyph panel` : `Show ${glyphsOfRow(r)[0]} in the glyph panel`}
                  aria-haspopup={isWord(r) ? 'menu' : undefined} aria-expanded={isWord(r) ? picking?.key === key : undefined}
                  data-tip={picking?.key === key ? null : isWord(r) ? 'Show one of its glyphs in the glyph panel' : `Show ${glyphsOfRow(r)[0]} in the glyph panel`}><I.GlyphPanel size={14} /></button>{/if}
                <button class="quiet ic" onclick={() => toggleEdit(s, i)} aria-pressed={editOpen(s.id, i)}
                  aria-label={editOpen(s.id, i) ? `Close the editor of ${rowName(r)}` : `Edit ${rowName(r)}`}
                  data-tip={editOpen(s.id, i) ? 'Close the editor (as Cancel)' : isCustom(r) ? 'Edit its cells' : 'Edit: type it again, as it was entered'}><I.EditRow size={14} /></button>
                <button class="quiet ic" onclick={() => remove(s.id, i)} aria-label="Remove {rowName(r)} from {s.id}" data-tip="Remove from this section (Undo brings it back)"><I.Close size={14} /></button>
              </td>
            </tr>
            {#if customEdit?.sid === s.id && customEdit.i === i}{@render customEditor(customEdit, r)}{/if}
            {#each coming.filter((x) => x.at === i) as { g } (g.id)}{@render ghostRow(g)}{/each}
          {/each}
          {#each coming.filter((x) => x.at < 0 || (comingOnly && !shown.some((y) => y.i === x.at))) as { g } (g.id)}{@render ghostRow(g)}{/each}
          {#if !comingOnly}
          <tr class="addrow" data-drop="end" data-sid={s.id} data-i={rows.length} class:gap-before={gapBefore(s.id, rows.length) && !rows.length}
            class:no={!okDrop && drop?.sid === s.id}>
            <td colspan="8" class="addcell">
              {#if !rows.length}<span class="muted small empty">No entries yet{drag ? ': drop here' : ''}.</span>{/if}
              <span class="add">
                {#if opened === `row:${s.id}`}
                  <!-- svelte-ignore a11y_autofocus -->
                  <input type="text" bind:value={adding[s.id]} placeholder={s.usage ? 'A glyph: k, 勾 or lg_gou' : 'A glyph or a word: 勾, :shaoxi'}
                    aria-label="Add to {s.title}" spellcheck="false" autofocus
                    onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void add(s.id); } else if (e.key === 'Escape') close(); }} />
                  <button class="sm" onclick={() => add(s.id)} disabled={busy === s.id || !adding[s.id]?.trim()}>{#if busy === s.id}<I.Working size={14} />{/if} Add an entry</button>
                  <button class="sm quiet" onclick={close}>Done</button>
                  <span class="advlink addadv"><button class="linkish small" onclick={() => newCustom(s.id)} data-tip="Write every cell by hand: a custom row">Advanced</button></span>
                {:else if !(customEdit?.sid === s.id && customEdit.i < 0)}
                  <button class="sm quiet" onclick={() => open(`row:${s.id}`)}><I.Plus size={14} /> Add an entry</button>
                {/if}
                {#if addNote?.sid === s.id}<span class="small" class:bad={addNote.level === 'error'} role="status">{#if addNote.level === 'error'}<I.Problem size={12} />{:else}<I.Check size={12} />{/if} {addNote.text}</span>{/if}
              </span>
            </td>
          </tr>
          {#if customEdit?.sid === s.id && customEdit.i < 0}{@render customEditor(customEdit, null)}{/if}
          {/if}
        </tbody>
      </table>
      </div>
      {/if}
    </section>
    {/if}
  {/snippet}

{#snippet stack(st: Stack, id: string, limit: number, stackOver = 0)}
  <!-- folded when the spellings run longer than `limit` characters in all: the main ones, then "N more";
       stacked a line each, or (`stackOver`: 中文 no longer than that) on one line with a faint dot between -->
  {@const fold = st.rest.length > 0 && [...st.main, ...st.rest].join('').length > limit}
  {@const inline = stackOver > 0 && [...st.main, ...st.rest].join('').replace(/:/g, '').length <= stackOver}
  {#each fold && !openSp[id] ? st.main : [...st.main, ...st.rest] as z, k (k)}{#if inline}{#if k}<span class="sep">{' · '}</span>{/if}<span class="nw">{z}</span>{:else}<span class="spl">{z}</span>{/if}{/each}
  {#if fold}<button class="quiet sm spmore" aria-expanded={!!openSp[id]} onclick={(e) => { e.stopPropagation(); openSp[id] = !openSp[id]; }}
    data-tip={openSp[id] ? 'Fold the other spellings' : st.rest.join(', ')}>{openSp[id] ? 'Less' : `${st.rest.length} more`}</button>{/if}
{/snippet}

{#snippet customEditor(e: CustomEdit, r: GRow | null)}
  <tr class="cedit"><td colspan="8">
    <div class="cform">
      <div class="row"><button class="chip sm adv" aria-pressed="true"
        onclick={() => { if (e.i < 0) { customEdit = null; open(e.sid.startsWith('grp:') ? e.sid : `row:${e.sid}`); } else setAdvanced(sec(e.sid), e.i, false); }}
        data-tip={!r ? 'Back to typing the entry' : isCustom(r) ? 'Back to typing the row: one generated row per glyph' : 'Back to typing the row again'}>Advanced</button></div>
      {#if e.leaving && r}
      <div class="banner info" role="status"><span class="ic"><I.Info size={14} /></span>
        <span>Without Advanced, {rowName(r)} goes back to generated rows: one per glyph it stands for ({glyphsOfRow(r).join(', ')}), each typed from its spellings. Its hand-written cells go (Undo brings them back).</span>
        <span class="row"><button class="sm" onclick={() => uncustom(e.sid, e.i)}>Back to generated rows</button>
        <button class="sm quiet" onclick={() => (e.leaving = false)}>Stay advanced</button></span></div>
      {:else}
      <p class="small muted">{!r ? 'A new custom row: every cell written by hand, nothing made from the spellings. Pick the glyphs it stands for; it goes at the end of the section.' : isCustom(r) ? 'A custom row: every cell is written by hand, nothing is made from the spellings.' : "Advanced makes this a custom row: every cell written by hand, nothing made from the spellings. For a row like 牵 · 牽 that stands for two glyphs, or an example with a note in it. Its cells start as the row's now."}</p>
      <div class="cgrid">
        <label>中文 <input type="text" bind:value={e.zh} placeholder="牵 · 牽" spellcheck="false" /></label>
        <label>ASCII <input type="text" class="mono" bind:value={e.ascii} placeholder="qian, Q" spellcheck="false" /></label>
        <label>拼音 <input type="text" bind:value={e.pinyin} placeholder="qiān" spellcheck="false" /></label>
      </div>
      <div class="stands">
        <span class="lbl">Stands for</span>
        {#each e.glyphs as g (g)}<span class="chip">{g}<button class="quiet ic" onclick={() => (e.glyphs = e.glyphs.filter((x) => x !== g))} aria-label="Remove {g}" data-tip="Remove"><I.Close size={12} /></button></span>{/each}
        <SearchPick id="cg-{e.sid}-{e.i}" bind:value={e.pick} choices={glyphChoices.filter((c) => !e.glyphs.includes(c.value))} label="Add a glyph it stands for" placeholder="Add a glyph…" search="Search by 中文, spelling or name" />
        {#each suggested(e) as g (g)}<button class="sm quiet sugg" onclick={() => addStands(g)} data-tip="Its spelling is in what you typed">add {app.charOf(g) || g} · {g}?</button>{/each}
      </div>
      <p class="small muted">The glyphs this row is for (none, for a term like 虚 that isn't a glyph of its own): the glossary check counts them as having a row, and the row waits for the font until all of them are released. Their other rows stay: a glyph can have several (牵, 牵甲), each with its own definition.</p>
      <div class="cgrid two">
        <label>Input <span class="muted small">(a line each; &lt;r&gt;…&lt;/r&gt; shows red)</span>
          <textarea rows="3" bind:value={e.input} spellcheck="false" placeholder={'<r>牵</r>中七，七｜散六\n<r>牽</r>中七，七｜散六\n<r>qian</r>d7,7|06'}></textarea></label>
        <label>Output <span class="muted small">(a line each, drawn in the font; &lt;r&gt;…&lt;/r&gt; draws red)</span>
          <textarea rows="3" class="mono" bind:value={e.output} spellcheck="false" placeholder={'<r>qian</r>d7,7|06\n<r>牽</r>d7,7|06'}></textarea></label>
      </div>
      {#if e.note}<p class="small bad" role="status"><I.Problem size={12} /> {e.note}</p>{/if}
      <div class="row">
        <button class="primary sm" onclick={saveCustom}>{!r ? 'Add the row' : isCustom(r) ? 'Save the row' : 'Make it custom'}</button>
        <button class="sm" onclick={() => (customEdit = null)}>Cancel</button>
        {#if r && isCustom(r)}<span class="spacer"></span><button class="sm quiet" onclick={() => uncustom(e.sid, e.i)} data-tip="One generated row per glyph it stands for, in its place">Back to generated rows</button>{/if}
      </div>
      {/if}
    </div>
  </td></tr>
{/snippet}

{#snippet ghostRow(g: Ghost)}
  <tr class="ghost-row {g.stage}">
    <td class="grip"></td>
    <td class="zh">{g.zh}</td>
    <td class="mono">{#if g.ascii}{g.ascii}{:else}<span class="tbd">—</span>{/if}</td>
    <td>{g.pinyin ?? ''}</td>
    <td class="use">{#if g.example}<div class="lines"><span class="zh">{plainLine(g.example[0])}</span><span class="mono">{plainLine(g.example[1])}</span></div>{/if}</td>
    <td class="out">{#if ghostPics[g.id]}<img class="gdraw" src={ghostPics[g.id]} alt="Draft drawing of {g.zh}" width={ghostSizes[g.id]?.w} height={ghostSizes[g.id]?.h} />{:else}<span class="notdrawn">not drawn yet</span>{/if}</td>
    <td class="def"><span class="pill sm {g.stage === 'planned' ? '' : g.stage === 'draft' ? 'draft' : 'info'}">{stageLabel(g)}</span>{#if g.meaning}<span class="gmean">{@html dw(meaningHtml(g.meaning, notes))}</span>{/if}</td>
    <td class="act">
      {#if g.stage === 'planned'}
        <button class="sm" data-use onclick={(e) => openUse(g, e)} aria-haspopup="menu" aria-expanded={using?.g.id === g.id}>Use for my glyph…</button>
      {:else}<span class="muted small">being drawn</span>{/if}
    </td>
  </tr>
{/snippet}

{#snippet editors(key: string, desc: string, cls: string, folded = false)}
  {#if titleEdit?.key === key}
    <div class="tedit">
      <!-- svelte-ignore a11y_autofocus -->
      <label class="fld"><span>Title</span>
        <input type="text" bind:value={titleEdit.value} autofocus placeholder={key.startsWith('s:') ? 'None: its rows sit under the section title' : ''}
          onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveTitle(); } else if (e.key === 'Escape') titleEdit = null; }} /></label>
      {#if key.startsWith('g:')}
        <label class="fld"><span>Name in the page's contents</span>
          <input type="text" class="nav" bind:value={titleEdit.nav} placeholder="optional, e.g. Left hand"
            onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveTitle(); } else if (e.key === 'Escape') titleEdit = null; }} /></label>
      {/if}
      <button class="sm" onclick={saveTitle}>Done</button>
      <button class="sm quiet" onclick={() => (titleEdit = null)}>Cancel</button>
    </div>
  {/if}
  {#if descEdit?.key === key}
    <div class="dedit" onfocusout={keepOnLeave(saveDesc)}>
      <!-- svelte-ignore a11y_autofocus -->
      <textarea bind:value={descEdit.value} rows="4" autofocus aria-label="Description"
        onkeydown={(e) => { if (e.key === 'Escape') descEdit = null; else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveDesc(); } }}></textarea>
      <div class="dprev {cls}">{@html dw(markdown(descEdit.value, notes))}</div>
      <p class="muted small">Markdown: a blank line starts a paragraph; **bold**, *italic*, `s9k3` for a typed example, [a link](https://…), “- ” for a list, [^1] for a footnote (written in Footnotes, at the end), {'{{u}}'} drawn in the font, and the page's &lt;u&gt;, &lt;jzp&gt; and &lt;small&gt;. Leaving the box, Done or Ctrl+Enter keeps it.</p>
      <div><button class="sm" onclick={saveDesc}>Done</button> <button class="sm quiet" onclick={() => (descEdit = null)}>Cancel</button></div>
    </div>
  {:else if desc && !folded}
    <button class="desc {cls}" onclick={() => (descEdit = { key, value: desc })} data-tip="Click to edit the description">{@html dw(markdown(desc, notes))}</button>
  {/if}
  {#if layoutNote?.key === key}<p class="small bad" role="status"><I.Problem size={12} /> {layoutNote.text}</p>{/if}
{/snippet}

<div class="gloss" bind:this={root} use:fitBoxes class:dragging={!!drag || !!headDrag} style="--jzp-size: {OUT_SCALE * 1000}px">
  <p class="muted small intro">
    The font page's glossary, a section at a time, in page order. A row is one glyph, or a word written together (:少息);
    its 中文, ASCII and 拼音 come from the spellings. Drag a row by its grip to move it, within a section or to another.
    Fold a section or a subsection by its title. The glossary is kept apart from the font: it reaches jianzipufont.com when an admin publishes it, not with a release.
    <span class="folds">
      <button class="lnk" onclick={() => (gfolded = layout.groups.map((g) => g.id))}>Fold all sections</button> ·
      <button class="lnk" onclick={() => (gfolded = [])}>Unfold all sections</button> ·
      <button class="lnk" onclick={() => (folded = sections.map((x) => x.id))}>Fold all subsections</button> ·
      <button class="lnk" onclick={() => (folded = [])}>Unfold all subsections</button>
    </span>
  </p>
  {#if !sections.length}
    <div class="banner info"><span class="ic"><I.Info /></span> This copy of the Builder has no site/glossary.json, so there's no glossary to edit here.</div>
  {/if}
  {#if ghosts.length}
    <div class="comingbar">
      <button class="chip" aria-pressed={comingOnly} onclick={() => (comingOnly = !comingOnly)}>Only coming characters ({ghosts.length})</button>
      <span class="muted small">Faded rows are the font page's <em>Coming next</em>. <strong>Use for my glyph…</strong> starts your glyph's row from one; Send Change Request then links them.</span>
    </div>
  {/if}
  {#if shownGlyph && !shownGlyph.sid}
    <div class="banner draft"><span class="ic"><I.Warn /></span>
      <span>{shownGlyph.glyph} isn't in the glossary, so the glossary check reports it. Add it to</span>
      <select bind:value={target} aria-label="Section to add {shownGlyph.glyph} to">
        <option value="" disabled>a section…</option>
        {#each sections as s (s.id)}<option value={s.id}>{s.title}</option>{/each}
      </select>
      <button onclick={addFocused} disabled={!target}>Add</button>
      <button class="quiet" onclick={() => (shownGlyph = null)} aria-label="Close" data-tip="Close"><I.Close size={14} /></button>
    </div>
  {/if}

  {#if outGlyphs.length && !comingOnly}
    <section class="outs" aria-labelledby="g-out">
      <h2 id="g-out">
        <button class="quiet fold gfold" onclick={() => (outFolded = !outFolded)} aria-expanded={!outFolded} aria-controls="gc-out">
          {#if outFolded}<I.Folded size={18} />{:else}<I.Unfolded size={18} />{/if}<span class="gt">Not in the glossary</span></button>
        <span class="count">({outGlyphs.length} {outGlyphs.length === 1 ? 'glyph' : 'glyphs'})</span>
        <span class="pill draft"><I.Warn size={12} /> the glossary check asks for these</span>
      </h2>
      {#if !outFolded}
        <p class="small muted">Glyphs with spellings that no entry shows. Drag one by its grip into a section, or onto a section title to put it straight under it.</p>
        <ul class="outlist" id="gc-out">
          {#each outGlyphs as g, i (g)}
            <li class:on={shownGlyph?.sid === '' && shownGlyph.glyph === g} class:lifted={drag?.sid === OUT && drag.index === i}>
              <button class="quiet g" onpointerdown={(e) => grab(e, OUT, i)}
                aria-label="Drag {g} into a section" data-tip="Drag into a section · a finger: press and hold first"><I.Grip size={14} /></button>
              <button class="ga" onclick={() => onopen?.(g)} aria-label="Show {g} in the glyph panel" data-tip="Show it in the glyph panel"><Glyph name={g} size={24} /></button>
              <span class="oname"><span class="mono">{g}</span> <span class="mono muted">{asciiOf(g).join(', ')}</span> <span class="zh">{zhOf(g).join(', ')}</span></span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  {#each layout.groups as g (g.id)}
    {@const subs = g.sections.map((id) => sections.find((x) => x.id === id)).filter((x) => !!x)}
    {#if comingOnly ? subs.some((x) => hasComing(x.id)) : !q.trim() || subs.some((x) => rowsOf(x.id).some((r) => matches(r, x)))}
    <section class="grp" aria-labelledby="gg-{g.id}" data-gid={g.id} class:off={g.hidden}
      class:hd-before={headDrop?.kind === 'g' && headDrop.id === g.id && headDrop.before} class:hd-after={headDrop?.kind === 'g' && headDrop.id === g.id && !headDrop.before}
      class:lifted={headDrag?.kind === 'g' && headDrag.id === g.id}>
      <h2 id="gg-{g.id}" data-gid={g.id} data-drop="group" class:hd-in={(headDrop?.kind === 's' && headDrop.gid === g.id && headDrop.id === '')
        || (!!drag && dropTitle === g.id)}>
        <button class="quiet g hg" onpointerdown={(e) => grabHead(e, 'g', g.id)} disabled={!!q.trim()}
          aria-label="Drag the section title {g.title} to move it" data-tip={q.trim() ? 'Clear the search to drag' : 'Drag to move the section title · a finger: press and hold first'}><I.Grip size={14} /></button>
        <button class="quiet fold gfold" onclick={() => gfold(g.id)} aria-expanded={!groupFolded(g.id)} aria-controls="gc-{g.id}">
          {#if groupFolded(g.id)}<I.Folded size={18} />{:else}<I.Unfolded size={18} />{/if}<span class="gt" class:untitled={!g.title}>{g.title || 'Untitled section'}</span></button>
        <span class="count" data-tip={[g.nav ? `“${g.nav}” in the page's contents` : '', g.hidden || !subs.some((x) => !x.hidden) ? 'not on the page' : ''].filter(Boolean).join(' · ') || undefined}>({entries(subs.reduce((n, x) => n + rowsOf(x.id).length, 0))})</span>
        {#if JSON.stringify(savedLayout.groups.find((x) => x.id === g.id) ?? null) !== JSON.stringify(g)}<span class="pill draft"><I.Unsaved size={12} /> unsaved</span>{/if}
        <span class="hact">
          <button class="quiet ic" onclick={() => toggleShown('g', g.id)} aria-pressed={!g.hidden}
            aria-label="{g.hidden ? 'Show' : 'Hide'} {g.title} on the page"
            data-tip={g.hidden ? 'Hidden from the page, with all its subtitles: click to show it' : 'On the page: click to hide it and its subtitles'}>
            {#if g.hidden}<I.Hidden size={14} />{:else}<I.Shown size={14} />{/if}</button>
          <button class="quiet ic" onclick={() => (titleEdit = { key: `g:${g.id}`, value: g.title, nav: g.nav ?? '' })} aria-label="Rename the section title {g.title}" data-tip="Rename the section title"><I.EditRow size={14} /></button>
          <button class="quiet ic" onclick={() => { descEdit = { key: `g:${g.id}`, value: g.description ?? '' }; gfolded = gfolded.filter((x) => x !== g.id); }} aria-label="Describe {g.title}" data-tip="{g.description ? 'Edit' : 'Add'} its description"><I.Description size={14} /></button>
          <button class="quiet ic" onclick={() => deleteGroup(g.id)} aria-label="Delete the section title {g.title}" data-tip={g.sections.length ? 'Delete the section title (delete or move its subtitles first)' : 'Delete the section title (Undo brings it back)'}><I.Close size={14} /></button>
        </span>
      </h2>
      {@render editors(`g:${g.id}`, g.description ?? '', 'glossary-desc', groupFolded(g.id))}
      {#if !groupFolded(g.id)}
      <div class="gbody" id="gc-{g.id}">
      {#if !untitledOf(g.id) && !q.trim()}
        {#if drag}
          <div class="gdrop" data-drop="group" data-gid={g.id} class:on={dropTitle === g.id}>Drop here to put it straight under {g.title || 'the section title'}, before its subtitles</div>
        {/if}
        <div class="add gadd">
          {#if opened === `grp:${g.id}`}
            <!-- svelte-ignore a11y_autofocus -->
            <input type="text" bind:value={adding[`grp:${g.id}`]} placeholder="A glyph or a word: 勾, :shaoxi" aria-label="Add an entry under {g.title}" spellcheck="false" autofocus
              onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addToGroup(g.id); } else if (e.key === 'Escape') close(); }} />
            <button class="sm" onclick={() => addToGroup(g.id)} disabled={busy === `grp:${g.id}` || !adding[`grp:${g.id}`]?.trim()}>{#if busy === `grp:${g.id}`}<I.Working size={14} />{/if} Add an entry</button>
            <button class="sm quiet" onclick={close}>Done</button>
            <span class="advlink addadv"><button class="linkish small" onclick={() => newCustom(`grp:${g.id}`)} data-tip="Write every cell by hand: a custom row">Advanced</button></span>
          {:else if customEdit?.sid !== `grp:${g.id}`}
            <button class="sm quiet" onclick={() => open(`grp:${g.id}`)} data-tip="An entry straight under the section title, before its subtitles"><I.Plus size={14} /> Add an entry</button>
          {/if}
          {#if addNote?.sid === `grp:${g.id}`}<span class="small" class:bad={addNote.level === 'error'} role="status"><I.Problem size={12} /> {addNote.text}</span>{/if}
        </div>
        {#if customEdit?.sid === `grp:${g.id}`}<table class="solo"><tbody>{@render customEditor(customEdit, null)}</tbody></table>{/if}
      {/if}
      {#each subs as s (s.id)}{@render subtitle(s)}{/each}
      {#if !q.trim()}
        {@const f = newSub[g.id] ?? { title: '' }}
        <div class="addsub">
          {#if opened === `sub:${g.id}`}
          <!-- svelte-ignore a11y_autofocus -->
          <input type="text" value={f.title} placeholder="Its title, e.g. 3f: Ornaments" aria-label="New subtitle under {g.title}" autofocus
            oninput={(e) => (newSub = { ...newSub, [g.id]: { ...f, title: (e.target as HTMLInputElement).value } })}
            onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSub(g.id); } else if (e.key === 'Escape') close(); }} />
          <button class="sm" onclick={() => { addSub(g.id); close(); }} disabled={!f.title.trim()}>Add subtitle</button>
          <button class="sm quiet" onclick={close}>Cancel</button>
          {:else}
          <button class="sm quiet" onclick={() => open(`sub:${g.id}`)}><I.Plus size={14} /> Add subtitle</button>
          {/if}
        </div>
      {/if}
      </div>
      {/if}
    </section>
    {/if}
  {/each}
  {#if loose.length && !q.trim()}
    <section class="grp">
      <h2><span class="gt untitled">Not under a section title</span></h2>
      <p class="muted small">The page doesn't show these until they're under a section title.</p>
      {#each loose as s (s.id)}
        <div class="adopt"><span>{s.title}</span>
          <select aria-label="Section title for {s.title}" onchange={(e) => adopt(s.id, (e.target as HTMLSelectElement).value)}>
            <option value="">Put it under…</option>
            {#each layout.groups as g (g.id)}<option value={g.id}>{g.title}</option>{/each}
          </select></div>
        {@render subtitle(s)}
      {/each}
    </section>
  {/if}
  {#if sections.length && !q.trim()}
    <div class="addgrp">
      {#if opened === 'group'}
        <!-- svelte-ignore a11y_autofocus -->
        <input type="text" bind:value={newGroup} placeholder="Its title, e.g. 5: Ornaments" aria-label="New section title" autofocus
          onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addGroup(); close(); } else if (e.key === 'Escape') close(); }} />
        <button onclick={() => { addGroup(); close(); }} disabled={!newGroup.trim()}>Add section title</button>
        <button class="quiet" onclick={close}>Cancel</button>
      {:else}
        <button class="quiet" onclick={() => open('group')}><I.Plus size={14} /> Add section title</button>
      {/if}
    </div>
  {/if}
  {#if sections.length && !q.trim() && !comingOnly}
    <section class="grp foot" aria-labelledby="g-foot">
      <h2 id="g-foot"><span class="gt">Foot of the page</span>
        {#if notes && Object.keys(notes).length}<span class="count">({Object.keys(notes).length} {Object.keys(notes).length === 1 ? 'footnote' : 'footnotes'})</span>{/if}</h2>
      <p class="muted small">Shown at the foot of the font page, above the copyright line, as written here: Markdown, as in the descriptions, with headings, listed in the page's contents (<code># Thank you</code> like How to type, <code>## Footnotes</code> like 1. Left Hand). A line <code>[^1]: Its source</code> is a footnote, numbered in the order written here, and footnotes together make a numbered list where they stand; <code>[^1]</code> in a description or a definition links to it.</p>
      {#if footEdit !== null}
        <div class="dedit" onfocusout={keepOnLeave(saveFoot)}>
          <!-- svelte-ignore a11y_autofocus -->
          <textarea bind:value={footEdit} rows="8" autofocus aria-label="Foot of the page" placeholder={'# Thank you\n\nTo … for their definitions.\n\n## Footnotes\n\n[^1]: Author, *Title* (year), page. [Where to find it](https://…)\n[^2]: …'}
            onkeydown={(e) => { if (e.key === 'Escape') footEdit = null; else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveFoot(); } }}></textarea>
          {#if footEdit.trim()}<div class="dprev notes">{@html dw(footerHtml(footEdit))}</div>{/if}
          <p class="muted small"><code>#</code> starts a heading (<code>##</code> the size of the page's section headings). Each footnote on a line starting <code>[^1]:</code> (a letter or a word works too: <code>[^smith]</code>); a line after it without a blank line between goes on it. Leaving the box, Done or Ctrl+Enter keeps it.</p>
          <div><button class="sm" onclick={saveFoot}>Done</button> <button class="sm quiet" onclick={() => (footEdit = null)}>Cancel</button></div>
        </div>
      {:else if layout.footer}
        <button class="desc notes" onclick={() => (footEdit = layout.footer ?? '')} data-tip="Click to edit the foot of the page">{@html dw(footerHtml(layout.footer))}</button>
      {:else}
        <button class="quiet" onclick={() => (footEdit = '')}><I.Plus size={14} /> Add text and footnotes</button>
      {/if}
      {#each noNote as [label, where] (label + where)}
        <p class="small bad" role="status"><I.Problem size={12} /> {where} points to [^{label}], which isn't a footnote here: the page shows it as typed. Add a line [^{label}]: … to the foot of the page.</p>
      {/each}
    </section>
  {/if}
  {#if q.trim() && !sections.some((s) => rowsOf(s.id).some((r) => matches(r, s)))}<p class="muted small">No row matches.</p>{/if}
</div>

{#if headDrag}
  <div class="ghost" style:left="{headDrag.x + 12}px" style:top="{headDrag.y - 12}px" aria-hidden="true">{headDrag.name}</div>
  <div class="sr" role="status">Moving {headDrag.name}</div>
{/if}
{#if drag}
  <div class="ghost" style:left="{drag.x + 12}px" style:top="{drag.y - 12}px" aria-hidden="true">{drag.name}</div>
  <div class="sr" role="status">Moving {drag.name}{drop ? ` to ${drop.sid}, place ${drop.index + 1}` : ''}</div>
{/if}

{#if picking}
  <div class="pick float" role="menu" aria-label="Show in the glyph panel" style="top: {picking.top}px; right: {picking.right}px">
    <span class="small muted">Show in the glyph panel</span>
    {#each picking.glyphs as g (g)}
      <button role="menuitem" onclick={() => { picking = null; onopen?.(g); }}>
        <span class="gbox"><Glyph name={g} size={26} /></span><span class="zh">{zhOf(g)[0] ?? ''}</span><span class="mono small">{g}</span></button>
    {/each}
  </div>
{/if}

{#if using}
  {@const cands = candidates(using.g)}
  <div class="pick usemenu float" role="menu" aria-label="Use the coming {using.g.zh} for a glyph" style="top: {using.top}px; right: {using.right}px">
    <span class="small muted">Which glyph draws {using.g.zh}? Its row goes {using.g.after ? `after ${using.g.after}` : 'at the end'}, with the definition.</span>
    {#each cands.slice(0, 12) as x (x)}
      <button role="menuitem" onclick={() => useGhost(using!.g, x)}>
        <span class="gbox"><Glyph name={x} size={26} /></span><span class="zh">{zhOf(x)[0] ?? ''}</span><span class="mono small">{x}</span>
        {#if !(x in app.mainSvgs)}<span class="tag">new</span>{/if}</button>
    {:else}
      <span class="small">Every glyph has a glossary row already. Draw the glyph first (Glyphs › New glyph), then come back.</span>
    {/each}
    {#if cands.length > 12}<span class="small muted">{cands.length - 12} more without a glossary row: search the glossary, or draw a new one first.</span>{/if}
  </div>
{/if}

<style>
  tr.cedit > td { background: var(--bg-panel); padding: var(--space-3) var(--space-4); }
  .cform { display: flex; flex-direction: column; gap: var(--space-3); max-width: 60rem; white-space: normal; }
  .cform p { margin: 0; }
  .cgrid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-3); }
  .cgrid.two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cgrid label { display: flex; flex-direction: column; gap: var(--space-1); font-size: var(--t-small); }
  .cgrid textarea { font-family: var(--font-cjk); resize: vertical; }
  .stands { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
  .stands .lbl { font-size: var(--t-small); }
  .stands .chip { display: inline-flex; align-items: center; gap: var(--space-1); font-family: var(--font-mono); }
  /* a row's badge (custom, for coming 掐撮二声) on its own line above its 中文 */
  .spl { display: block; line-height: 1.35; }
  .nw { white-space: nowrap; }
  td.zh .sep { color: var(--ink-faint); }
  .spmore { margin-top: 2px; padding: 0 var(--space-1); color: var(--link); font-family: var(--font-serif); font-size: var(--t-small); }
  /* the row's pencil while its editor is open: pressing it again closes it */
  td.act button[aria-pressed='true'] { background: var(--sel-bg); border-color: var(--sel-border); }
  td.zh .tag.above { display: block; width: fit-content; margin: 0 0 var(--space-1); }
  .line.cl { display: block; }
  .line.cl :global(.red), td.use .line.cl :global(.red) { color: var(--accent); }
  td.out .outline { display: flex; gap: var(--space-2); justify-content: center; align-items: center; }
  /* a row whose glyph is in no area: hover, tap or focus the warning for why */
  button.noarea { height: auto; padding: 0; border: 0; background: none; color: var(--status-draft); vertical-align: -1px; cursor: help; }
  .gloss { display: flex; flex-direction: column; gap: var(--space-5); padding-bottom: var(--space-7); }
  .gloss.dragging { user-select: none; cursor: grabbing; }
  /* the font page's coming characters, faded in their sections */
  .comingbar { display: flex; flex-wrap: wrap; gap: var(--space-3) var(--space-4); align-items: center; }
  .toolong { display: block; }
  tr.ghost-row td { background: var(--bg-field); border-bottom-style: dashed; color: var(--ink-muted); }
  tr.ghost-row.planned td.zh, tr.ghost-row.planned .gmean { opacity: .8; }
  tr.ghost-row .tbd { font-style: italic; color: var(--ink-faint); }
  tr.ghost-row .notdrawn { display: inline-grid; place-items: center; width: 48px; height: 48px; border: 1px dashed var(--border-strong); border-radius: var(--radius-sm); font-size: var(--t-caption); color: var(--ink-faint); text-align: center; line-height: 1.1; }
  tr.ghost-row .gdraw { display: block; margin: 0 auto; max-width: 100%; max-height: 160px; }
  tr.ghost-row .gdraw:not([width]) { max-width: 64px; max-height: 64px; }
  tr.ghost-row .gmean { display: block; margin-top: var(--space-1); }
  tr.ghost-row .lines { display: flex; flex-direction: column; }
  .pill.sm { height: 20px; padding: 0 var(--space-3); font-size: var(--t-caption); }
  .tag.coming { margin-left: var(--space-2); color: var(--status-draft); border-color: currentColor; font-family: var(--font-serif); }
  .usemenu { max-width: 360px; }
  .usemenu > span { padding: var(--space-2) var(--space-3); }
  .intro { margin: 0; max-width: 760px; }
  .banner select { height: 26px; }
  .sec h3 { margin: 0 0 var(--space-2); font-family: var(--font-display); font-size: 18px; font-weight: 600; display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
  /* switched off: faded, so it reads as not on the page (its eye switch stays clear) */
  .grp.off > :not(h2), .grp.off > h2 > :not(.hact), .sec.off > :not(h3), .sec.off > h3 > :not(.hact) { opacity: .45; }
  /* a computer has the width for the table; a phone scrolls it sideways (a scroller here also caught the wheel, and the page stopped scrolling) */
  .scroll { overflow: visible; }
  /* automatic layout: a column's width is its minimum, and a cell that doesn't wrap widens it; Definition (100%)
     takes what's left and wraps */
  /* the sizes of the font page's glossary (jianzipufont.com): 16 px text, 中文 in Kai, the example's two lines
     centred over each other, the glyph at 40 px (GlossaryExample's scale) */
  table { border-collapse: collapse; width: 100%; min-width: 760px; table-layout: auto; font-size: var(--t-panel); }
  .c-grip { width: 32px; } .c-a, .c-z, .c-p, .c-in, .c-out { width: 100px; } .c-m { width: 100%; } .c-act { width: 92px; }
  td:nth-child(-n+4) { white-space: nowrap; }
  th:nth-child(n+2):nth-child(-n+6) { min-width: 100px; }
  th { text-align: left; font-weight: 600; padding: var(--space-1) var(--space-2); border-bottom: 1px solid var(--border); white-space: nowrap; font-size: var(--t-caption); color: var(--ink-muted); }
  /* clip, not hidden: a hidden cell is a scroller, and the wheel over it stopped scrolling the page */
  td { padding: var(--space-2); border-bottom: 1px solid var(--hairline); vertical-align: middle; overflow: clip; text-overflow: ellipsis; }
  tr.changed td:first-child { box-shadow: inset 3px 0 0 var(--status-draft); }
  tr.on td { background: var(--sel-bg); }
  tr.lifted td { opacity: .4; }
  tr.gap-before td { box-shadow: inset 0 2px 0 var(--link); }
  tr.gap-after td { box-shadow: inset 0 -2px 0 var(--link); }
  tr.no.gap-before td, tr.no.gap-after td { box-shadow: inset 0 2px 0 var(--status-danger); }
  td.grip, td.act, td.use, td.out { text-overflow: clip; }
  td.grip { padding: 0 3px; }
  .grip .g { width: 24px; min-height: 24px; height: 24px; padding: 0; cursor: grab; touch-action: none; color: var(--ink-muted); }
  .grip .g:disabled { cursor: default; opacity: .4; }
  .redit { white-space: nowrap; }
  .redit input { width: 280px; height: 26px; font-family: var(--font-mono); margin-right: var(--space-2); }
  .redit .bad { margin-left: var(--space-2); white-space: normal; }
  /* Advanced: a link under the simple editor's box, a switch (on) in the custom-row one */
  .advlink { margin-top: var(--space-1); }
  /* under + Add an entry's box: the add row wraps, the link on a line of its own */
  .addadv { flex-basis: 100%; margin-top: 0; }
  table.solo { width: 100%; border-collapse: collapse; }
  .linkish { height: auto; padding: 0; border: 0; background: none; color: var(--link); text-decoration: underline; font: inherit; cursor: pointer; }
  .linkish.small { font-size: var(--t-small); }
  .cform .banner .row { gap: var(--space-2); flex: none; }
  .ga { display: inline-flex; width: 28px; height: 28px; align-items: center; justify-content: center; padding: 0; border: 1px solid transparent; border-radius: var(--radius-sm); background: transparent; cursor: pointer; vertical-align: middle; }
  .ga.vert { width: auto; height: auto; min-width: 28px; min-height: 28px; padding: 2px; }
  .ga:hover { border-color: var(--sel-border); background: var(--sel-bg); }
  .zh { font-family: var(--font-cjk); font-size: var(--t-panel); }
  .mono { font-family: var(--font-mono); }
  td.mono { font-size: var(--t-body); }
  td.py { font-size: var(--t-body); color: var(--ink-muted); }
  .meaning { width: 100%; height: 26px; border-color: transparent; background: transparent; }
  div.meaning.shown { display: block; height: auto; min-height: 26px; padding: 3px var(--space-2); border: 1px solid transparent; border-radius: var(--radius-sm); line-height: 1.4; cursor: text; }
  div.meaning.shown :global(a) { pointer-events: none; }
  div.meaning.shown:not(.open) { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; overflow: hidden; }
  .defmore { margin: 0 0 0 var(--space-1); padding: 0 var(--space-1); color: var(--link); }
  textarea.meaning { display: block; min-height: 26px; resize: none; overflow: hidden; padding: 3px var(--space-2); font: inherit; line-height: 1.4; white-space: pre-wrap; }
  td.def { padding-top: var(--space-1); padding-bottom: var(--space-1); }
  .meaning:hover { border-color: var(--border); }
  .meaning:focus { border-color: var(--link); background: var(--bg-field); }
  .act { white-space: nowrap; text-align: right; }
  .act .ic { width: 24px; min-height: 24px; height: 24px; padding: 0; }
  .sec h3 { padding: 2px 0; border-radius: var(--radius-sm); }
  .sec h3.gap { box-shadow: inset 0 -2px 0 var(--link); }
  .sec h3.gap.no { box-shadow: inset 0 -2px 0 var(--status-danger); }
  .fold { display: inline-flex; align-items: center; gap: var(--space-1); height: auto; min-height: 24px; padding: 0 var(--space-1) 0 0; font: inherit; color: var(--ink); }
  .lnk { margin-left: var(--space-2); border: 0; background: transparent; padding: 0; height: auto; min-height: 24px; color: var(--link); font-size: inherit; cursor: pointer; }
  td.use { padding-top: var(--space-1); padding-bottom: var(--space-1); white-space: normal; }
  td.out { padding-top: var(--space-1); padding-bottom: var(--space-1); }
  .pick { position: fixed; z-index: var(--z-popover); min-width: 200px; display: flex; flex-direction: column; padding: var(--space-2); }
  .pick > span { padding: var(--space-1) var(--space-3); }
  .pick button { display: flex; align-items: center; gap: var(--space-3); height: auto; min-height: var(--control-md); justify-content: flex-start; text-align: left; border: 0; background: transparent; font-weight: 400; }
  .pick button:hover { background: var(--bg-hover); }
  .pick { gap: 2px; }
  .gbox { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; overflow: hidden; border: 1px solid var(--hairline); border-radius: var(--radius-sm); background: var(--bg-field); }
  .defex { display: flex; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-1) var(--space-6); flex-wrap: wrap; }
  .defex input { width: 15rem; height: 24px; font-size: var(--t-small); }
  td.out, th.out { text-align: center; }
  .lines { display: flex; flex-direction: column; min-width: 0; }
  .line { display: block; width: 100%; text-align: center; border: 1px solid transparent; background: transparent; padding: 0 4px; min-height: 26px; height: auto; font-size: var(--t-panel); font-weight: 400; color: var(--ink); cursor: text; white-space: nowrap; overflow: clip; text-overflow: ellipsis; }
  .line:hover:not(:disabled) { border-color: var(--border); }
  .line:disabled { cursor: default; }
  .line :global(.r) { color: var(--accent); }
  td.use.def .line, td.out.def :global(svg.ex) { opacity: .55; }
  .lines input { height: 26px; width: 100%; font-size: var(--t-body); }
  .note { display: block; color: var(--status-draft); white-space: normal; }
  .note.bad { color: var(--status-danger); }
  .addrow td { border-bottom: 0; padding-top: var(--space-2); }
  td.addcell { padding-left: 0; }
  .gadd { padding: 0; }
  .gdrop { border: 1px dashed var(--border); border-radius: var(--radius-sm); padding: var(--space-2) var(--space-3); font-size: var(--t-small); color: var(--ink-muted); }
  .gdrop.on { border-color: var(--link); color: var(--link); background: var(--sel-bg); }
  .add { display: inline-flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
  .add input { width: 260px; height: 26px; font-family: var(--font-mono); }
  .empty { margin-right: var(--space-3); }
  .bad { color: var(--status-danger); }
  .small { font-size: var(--t-caption); }
  .ghost { position: fixed; z-index: 50; pointer-events: none; padding: 2px 8px; background: var(--bg-panel); border: 1px solid var(--sel-border); border-radius: var(--radius-sm); box-shadow: 0 4px 12px rgba(0,0,0,.15); font-size: var(--t-small); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  @media (max-width: 759.98px) {
    .scroll { overflow-x: auto; overflow-y: hidden; overscroll-behavior-x: contain; }
    table { min-width: 980px; }   /* it scrolls sideways here: room for the definition at the page's 16 px */
    .act .ic, .grip .g, .outlist .g { width: var(--control-sm); min-height: var(--control-sm); height: var(--control-sm); }
    .c-grip { width: 40px; } .c-act { width: 112px; }
    .add input { width: 100%; }
  }
  .outs { display: flex; flex-direction: column; gap: var(--space-3); padding-bottom: var(--space-5); border-bottom: 1px solid var(--border); }
  .outs h2 { margin: 0; font-family: var(--font-display); font-size: 22px; font-weight: 600; display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
  .outs p { margin: 0; }
  .outlist { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: var(--space-1) var(--space-4); max-height: 240px; overflow: auto; }
  .outlist li { display: flex; align-items: center; gap: var(--space-2); min-width: 0; border-radius: var(--radius-sm); }
  .outlist li.on { background: var(--sel-bg); }
  .outlist li.lifted { opacity: .4; }
  .outlist .g { width: 24px; min-height: 24px; height: 24px; padding: 0; cursor: grab; touch-action: none; color: var(--ink-muted); }
  .oname { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--t-small); }
  .grp { display: flex; flex-direction: column; gap: var(--space-4); padding-top: var(--space-2); }
  .grp + .grp { border-top: 1px solid var(--border); padding-top: var(--space-5); }
  /* 26 px and 18 px as asked: between the type scale's steps (--t-heading 22, --t-title 32; --t-panel 16) */
  .grp h2 { margin: 0; font-family: var(--font-display); font-size: 26px; font-weight: 600; display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
  .count { font-family: var(--font-serif); font-size: var(--t-small); font-weight: 400; color: var(--ink-muted); }
  .hg { width: 24px; min-height: 24px; height: 24px; padding: 0; cursor: grab; touch-action: none; color: var(--ink-muted); }
  .hg:disabled { cursor: default; opacity: .4; }
  section.lifted { opacity: .4; }
  section.hd-before { box-shadow: 0 -2px 0 var(--link); }
  section.hd-after { box-shadow: 0 2px 0 var(--link); }
  h2.hd-in { box-shadow: inset 0 -2px 0 var(--link); }
  .gbody { display: flex; flex-direction: column; gap: var(--space-4); }
  .gfold { font: inherit; font-size: inherit; font-weight: inherit; color: var(--ink); }
  .folds { white-space: nowrap; }
  .folds .lnk { margin-left: 0; }
  .gt.untitled { color: var(--ink-muted); font-style: italic; }
  .hact { display: inline-flex; gap: 2px; margin-left: var(--space-1); }
  .hact .ic { width: 24px; min-height: 24px; height: 24px; padding: 0; }
  button.desc { display: block; text-align: left; width: 100%; height: auto; padding: var(--space-1) var(--space-2); border: 1px solid transparent; background: transparent; font: inherit; font-size: var(--t-small); color: var(--ink); cursor: text; }
  button.desc:hover { border-color: var(--border); }
  .desc :global(p), .dprev :global(p) { margin: 0 0 var(--space-1); }
  .desc :global(text), .dprev :global(text) { font-family: var(--font-mono); background: var(--bg-sunken); padding: 0 3px; border-radius: 3px; }
  .tedit, .addsub, .addgrp, .adopt { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
  .tedit input { width: 360px; height: 28px; } .tedit input.nav { width: 240px; }
  .fld { display: inline-flex; flex-direction: column; gap: 2px; font-size: var(--t-caption); color: var(--ink-muted); font-family: var(--font-serif); font-weight: 400; }
  .sec h3 .untitled { color: var(--ink-muted); font-style: italic; font-weight: 400; }
  .dedit { display: flex; flex-direction: column; gap: var(--space-2); max-width: 760px; }
  .dedit textarea { width: 100%; font-family: var(--font-mono); font-size: var(--t-small); }
  .dprev { border-left: 2px solid var(--border); padding-left: var(--space-3); font-size: var(--t-small); }
  .notes :global(ol) { margin: 0 0 var(--space-2); padding-left: var(--space-7); }
  .notes :global(h2), .notes :global(h3), .notes :global(h4), .notes :global(h5), .notes :global(h6) { font-family: var(--font-display); margin: var(--space-3) 0 var(--space-1); font-size: var(--t-body); line-height: 1.3; }
  .notes :global(h3) { font-size: var(--t-heading); }
  .notes :global(h4) { font-size: var(--t-panel); }
  .notes :global(li) { margin-bottom: var(--space-1); }
  .gloss :global(sup.fnref) { line-height: 0; }
  /* {{u}}: a word in the font page's font, its em given it (a word has no advance of its own) */
  /* a draft {{u}}: its drawing in a jzp of its own, sized in font units like the font's (withDrawnWords); its tooltip says it's a draft */
  /* notation in running text (a definition, a description, the foot of the page) on a faint wash with a hairline edge,
     as Markdown's inline code is on GitHub, so it reads as notation,
     each in the same box: its em, grown to its ink where that goes past it (fitBoxes); a draft's drawing on the draft
     colour. Hovering shows how to type it (data-tip). */
  .gloss :global(jzp) { background: color-mix(in srgb, var(--ink) 5%, transparent); border: 1px solid var(--hairline); border-radius: var(--radius-lg); text-align: center; }
  .gloss :global(jzp.drawn) { background: var(--status-draft-bg); border-color: color-mix(in srgb, var(--status-draft) 25%, transparent); }
  .gloss :global(.jzp-draft) { white-space: nowrap; }
  .gloss :global([data-tip]:is(jzp, .jzp-draft)) { cursor: help; }
  .gloss :global(jzp) { display: inline-block; min-width: 1em; white-space: pre; font-family: 'JianZiPu page', var(--font-cjk); font-size: var(--jzp-size, 40px); line-height: 1; vertical-align: -0.2em; }
  .addsub input, .addgrp input { width: 300px; height: 26px; }
  .addgrp { padding-top: var(--space-4); border-top: 1px solid var(--border); }
  @media (max-width: 759.98px) {
    .hact .ic { width: var(--control-sm); min-height: var(--control-sm); height: var(--control-sm); }
    .tedit input, .tedit input.nav, .addsub input, .addgrp input { width: 100%; }
  }
</style>
