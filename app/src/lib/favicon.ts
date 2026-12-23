// The Builder on your own computer (localhost, 127.0.0.1) shows its tab icon on black instead of seal red, so its
// tab is easy to tell from builder.jianzipufont.com's. The black copies are app/static/*-local.*, drawn by
// scripts/favicons.mjs (`npm run favicons`), which also draws the font pages' (site/, swapped the same way there).

export const isLocalHost = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');

/** `favicon-32x32.png` -> `favicon-32x32-local.png` (the query string, if any, stays). */
export const localIcon = (href: string) => href.replace(/(\.(?:png|ico))(\?|$)/, '-local$1$2');

export function useLocalIcons(doc: Document = document) {
  if (!isLocalHost(doc.location.hostname)) return;
  for (const link of doc.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]')) {
    const href = link.getAttribute('href');
    if (href && !href.includes('-local.')) link.setAttribute('href', localIcon(href));
  }
}
