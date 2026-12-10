// The font page's font (site/JianZiPu.ttf, served at /site/ by every Builder server), as 'JianZiPu page':
// what a glossary preview draws its <jzp> text in, as the page does. Loaded once, when first asked for.
let font: Promise<unknown> | null = null;
export function pageFont() {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return;
  font ??= new FontFace('JianZiPu page', 'url(/site/JianZiPu.ttf)').load().then((f) => document.fonts.add(f)).catch(() => null);
}
