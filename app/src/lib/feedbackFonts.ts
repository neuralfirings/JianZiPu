// Review › Feedback's examples (k3 勾三): drawn in a font of the admin's choosing, the released one, Next's (the
// line the next release is made from: lines/next/<commit>.ttf, put online by the Release screen; before that,
// site/JianZiPu-vnext.ttf, built from main) or a release candidate's (rc/<tag>.ttf in the public glossary bucket, written by
// the Release screen's Build candidate), and drawn again as a PNG for the update email: email apps don't load a
// web font, so the email shows a picture of the notation, put on the web beside the candidates' fonts (mail/).
import type { SupabaseClient } from '@supabase/supabase-js';
import { BUCKET } from './glossaryStore';
import { filesUrl, loadLineInfo } from './lines';
import { day } from './pilot.svelte';

export type FontChoice = {
  key: string; label: string; url: string;
  /** The font page that shows the glossary in this font: a row's link in the email goes there. */
  page: string;
};

export const SITE = 'https://jianzipufont.com';
export const STABLE: FontChoice = { key: 'stable', label: 'Stable (the released font)', url: '/site/JianZiPu.ttf', page: `${SITE}/` };
/** Next before it's online: the font page's own copy, built from main by hand. */
export const NEXT: FontChoice = { key: 'next', label: 'Next release (built from main)', url: '/site/JianZiPu-vnext.ttf', page: `${SITE}/vnext` };

/** "4.000-rc.10" after "4.000-rc.9": the candidates, newest first. */
export function byNewest(tags: string[]): string[] {
  const parts = (t: string) => (t.match(/\d+/g) ?? []).map(Number);
  return [...tags].sort((a, b) => {
    const x = parts(a), y = parts(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
    return 0;
  });
}

/** The fonts to draw in: Stable, each release candidate in the bucket (newest first), Next (online when it is). */
export async function fontChoices(c: SupabaseClient | null, supabaseUrl: string | null | undefined, f: typeof fetch = fetch): Promise<FontChoice[]> {
  const rcs: FontChoice[] = [];
  let next = NEXT;
  if (c && supabaseUrl) {
    const info = await loadLineInfo(supabaseUrl, 'next', f);
    if (info?.ttf) next = { ...NEXT, label: `Next${info.date ? ` (${day(info.date)})` : ''}`, url: filesUrl(supabaseUrl) + info.ttf };
    const { data } = await c.storage.from(BUCKET).list('rc', { limit: 200 });
    const tags = byNewest((data ?? []).map((o) => o.name).filter((n) => /^[0-9][0-9A-Za-z.-]*\.ttf$/.test(n)).map((n) => n.replace(/\.ttf$/, '')));
    const base = `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}/rc/`;
    for (const t of tags) rcs.push({ key: `rc:${t}`, label: t.replace(/-rc\./, ' RC'), url: base + encodeURIComponent(t) + '.ttf', page: `${SITE}/vnext` });
  }
  return [STABLE, ...rcs, next];
}

/** The next release's font, for a message In next release: the one chosen when it's a candidate or Next, else the
 *  newest candidate (what /vnext offers to try), else Next. */
export const nextFontOf = (chosen: FontChoice, choices: FontChoice[]): FontChoice =>
  chosen.key !== STABLE.key ? chosen : choices.find((c) => c.key.startsWith('rc:')) ?? choices.find((c) => c.key === NEXT.key) ?? NEXT;
/** The font a message's example is drawn in: the next release's (`next`, nextFontOf) when it's in the next release, else the one chosen. */
export const fontFor = (status: string, chosen: FontChoice, next: FontChoice): FontChoice => (status === 'next' ? next : chosen);

const loaded = new Map<string, Promise<string>>();
/** Load a font for the page under a family of its own; its family name. */
export function loadFont(f: FontChoice): Promise<string> {
  let p = loaded.get(f.url);
  if (!p) {
    const family = 'jzp-fb-' + f.key.replace(/[^0-9A-Za-z]+/g, '-');
    p = fetch(f.url).then(async (r) => {
      if (!r.ok) throw new Error(`${f.label}: the font couldn't be loaded (${r.status})`);
      const face = new FontFace(family, await r.arrayBuffer());
      await face.load();
      document.fonts.add(face);
      return family;
    });
    p.catch(() => loaded.delete(f.url));
    loaded.set(f.url, p);
  }
  return p;
}

/** An example drawn in a loaded font, as the update email shows it: a PNG at twice its size (sharp on a phone),
 *  with its size in CSS pixels. `px`: the font size; ink past the em (a chord) grows the picture. */
export async function drawExample(text: string, family: string, px = 44): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = 2, pad = 6, font = `${px * scale}px "${family}"`;
  await document.fonts.load(font, text).catch(() => null);
  const c = document.createElement('canvas'), ctx = c.getContext('2d')!;
  // Chrome's canvas skips the font's positioning (GPOS: a word's parts in their places) and some of its substitutions
  // unless asked for full text layout, as the page does it; resizing the canvas resets these, so set them each time
  const shaped = () => {
    ctx.font = font;
    ctx.fontKerning = 'normal';
    (ctx as CanvasRenderingContext2D & { textRendering?: string }).textRendering = 'optimizeLegibility';
  };
  shaped();
  const m = ctx.measureText(text);
  const left = Math.max(0, m.actualBoundingBoxLeft), right = Math.max(m.width, m.actualBoundingBoxRight);
  const up = Math.max(px * scale * 0.8, m.actualBoundingBoxAscent), down = Math.max(px * scale * 0.2, m.actualBoundingBoxDescent);
  c.width = Math.ceil(left + right + pad * 2 * scale);
  c.height = Math.ceil(up + down + pad * 2 * scale);
  shaped();
  ctx.fillStyle = '#2b2724';   // the email's ink, on a transparent ground
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, left + pad * scale, up + pad * scale);
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("The example couldn't be drawn"))), 'image/png'));
  return { blob, width: c.width / scale, height: c.height / scale };
}

/** Put a drawn example on the web for the email (the public glossary bucket, mail/, named by the picture's own bytes, so
 *  the same drawing is one file and an email already sent keeps its picture); its address. */
export async function uploadExample(c: SupabaseClient, supabaseUrl: string, blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  const path = `mail/${[...bytes.slice(0, 10)].map((b) => b.toString(16).padStart(2, '0')).join('')}.png`;
  const { error } = await c.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: 'image/png', cacheControl: '31536000' });
  if (error) throw new Error(/mime type/i.test(error.message)
    ? "The glossary bucket doesn't take pictures yet: run supabase/013_feedback_next.sql, then copy again."
    : `The example's picture couldn't be put up: ${error.message}`);
  return `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}/${path}`;
}
