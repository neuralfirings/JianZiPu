// The tab icons, all drawn from one 古 (scripts/favicon-gu.png: the character white on black, 512 px):
//   the font page (site/index.html)       white 古 on seal red                        site/favicon*.{ico,png}, site/apple-touch-icon.png
//   the next release's page (vnext.html)  red 古 on white in a dotted red frame       site/vnext-favicon*, site/vnext-apple-touch-icon.png
//   the Builder (app/)                    the font page's icon with a brush across 古  static/favicon*, static/apple-touch-icon.png, static/android-chrome-*
// Each also has a black copy (-local before the extension) that a page shows on localhost and 127.0.0.1, so a tab
// on your own computer is easy to tell from the live one (lib/favicon.ts in the Builder, the script after the icon
// links in the two pages). Run it after changing a design here:
//   cd app && npm run favicons
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const STATIC = resolve(HERE, '../static');
const SITE = resolve(HERE, '../../site');
const GU = 'data:image/png;base64,' + readFileSync(resolve(HERE, 'favicon-gu.png')).toString('base64');

const RED = '#a82222';
const BLACK = '#1c1916';
const WHITE = '#ffffff';

let uid = 0;
/** 古 in `color`, moved by `transform` (SVG, in the 512 box). */
function gu(color, transform = '') {
  const id = `gu${++uid}`;
  return `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><image href="${GU}" width="512" height="512"/></mask>` +
    `<g transform="${transform}"><rect width="512" height="512" fill="${color}" mask="url(#${id})"/></g>`;
}
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${body}</svg>`;

/** The font page: white 古 on a rounded square of `bg`. */
const site = (bg) => svg(`<rect width="512" height="512" rx="52" fill="${bg}"/>` + gu(WHITE));

/** The next release's page: 古 in `ink` on white, in a dotted frame of `ink` (40 dots, evenly round). */
const vnext = (ink) => svg(
  `<rect width="512" height="512" rx="52" fill="${WHITE}"/>` + gu(ink) +
  `<rect x="19" y="19" width="474" height="474" rx="44" fill="none" stroke="${ink}" stroke-width="30" stroke-linecap="round" pathLength="1000" stroke-dasharray="0 25"/>`
);

/** A calligraphy brush along +x from its tip at 0,0: the hairs, the ferrule and the handle, with gaps between. */
function brushShape(L, W) {
  const h = W / 2, b = W * 0.56, g = W * 0.2, hx = L * 0.36 + 2 * g;
  return `<path d="M0,0 C${L * 0.06},${-b * 0.25} ${L * 0.14},${-b} ${L * 0.25},${-b} L${L * 0.25},${b} C${L * 0.14},${b} ${L * 0.06},${b * 0.25} 0,0Z"/>` +
    `<rect x="${L * 0.25 + g}" y="${-b}" width="${L * 0.11}" height="${2 * b}" rx="${W * 0.08}"/>` +
    `<rect x="${hx}" y="${-h * 0.8}" width="${L - hx}" height="${h * 1.6}" rx="${h * 0.8}"/>`;
}

/** The Builder: the font page's square (a little smaller, to the bottom left) with a brush of the same colour across
 *  the right of 古, its handle out past the top right corner, the square and 古 cut away around it. */
function builder(bg) {
  const [x, y, side] = [0, 72, 440];
  const tf = 'translate(250 330) rotate(-45)';
  const shape = brushShape(330, 80);
  const id = `cut${++uid}`;
  const s = side / 512;
  return svg(
    `<mask id="${id}" maskUnits="userSpaceOnUse" x="-50" y="-50" width="612" height="612"><rect x="-50" y="-50" width="612" height="612" fill="#fff"/>` +
      `<g transform="${tf}" fill="#000" stroke="#000" stroke-width="32" stroke-linejoin="round">${shape}</g></mask>` +
    `<g mask="url(#${id})"><rect x="${x}" y="${y}" width="${side}" height="${side}" rx="${side * 0.1}" fill="${bg}"/>` +
      gu(WHITE, `translate(${x + side / 2} ${y + side / 2}) scale(${s}) translate(-256 -256)`) + '</g>' +
    `<g transform="${tf}" fill="${bg}">${shape}</g>`
  );
}

/** An .ico holding PNGs (every browser that reads .ico reads PNG entries). */
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(([size, data], i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, e); head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pngs.map(([, d]) => d)]);
}

// [folder, file prefix, design, black too, Android sizes too]
const SETS = [
  [SITE, '', site, true, false],
  [SITE, 'vnext-', vnext, true, false],
  [STATIC, '', builder, true, true]
];

const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
const page = await browser.newPage({ deviceScaleFactor: 1 });
async function png(markup, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${markup}`);
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

for (const [dir, prefix, design, black, android] of SETS) {
  for (const [colour, local] of [[RED, ''], ...(black ? [[BLACK, '-local']] : [])]) {
    const markup = design(colour);
    const sized = {};
    for (const size of [16, 32, 48, 180, ...(android && !local ? [192, 512] : [])]) sized[size] = await png(markup, size);
    writeFileSync(`${dir}/${prefix}favicon-16x16${local}.png`, sized[16]);
    writeFileSync(`${dir}/${prefix}favicon-32x32${local}.png`, sized[32]);
    writeFileSync(`${dir}/${prefix}favicon${local}.ico`, ico([[16, sized[16]], [32, sized[32]], [48, sized[48]]]));
    writeFileSync(`${dir}/${prefix}apple-touch-icon${local}.png`, sized[180]);
    if (sized[512]) {
      writeFileSync(`${dir}/android-chrome-192x192.png`, sized[192]);
      writeFileSync(`${dir}/android-chrome-512x512.png`, sized[512]);
    }
    console.log(`${dir.endsWith('static') ? 'app/static' : 'site'}/${prefix}favicon${local}: done`);
  }
}
await browser.close();
