/** Makes every logo file from the two drawings in app/src/brand:
 *    logo.svg        the logo
 *    logo-small.svg  the same with fewer details, for 32 pixels and under
 *
 *  To change the logo: replace those two (256 x 256 drawings), then
 *    node brand/make-logo.mjs
 *  and commit what changed. Needs Chrome or Edge.
 */
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => path.join(root, ...p);
const { chromium } = createRequire(at('.smoke', 'package.json'))('playwright-core');

const big = readFileSync(at('app/src/brand/logo.svg'), 'utf8');
const small = readFileSync(at('app/src/brand/logo-small.svg'), 'utf8');

const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage();

/** The drawing at a size. `fill` paints the corners and `scale` leaves room
 *  round it, for places that cut pictures into a circle. */
const draw = (svg, size, { fill = '', scale = 1 } = {}) =>
  page.evaluate(
    async ([svg, size, fill, scale]) => {
      const img = new Image();
      img.src = `data:image/svg+xml,${encodeURIComponent(svg.replace('<svg ', `<svg width="${size}" height="${size}" `))}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      if (fill) {
        g.fillStyle = fill;
        g.fillRect(0, 0, size, size);
      }
      const s = size * scale;
      g.drawImage(img, (size - s) / 2, (size - s) / 2, s, s);
      return { png: c.toDataURL('image/png').split(',')[1], rgba: Array.from(g.getImageData(0, 0, size, size).data) };
    },
    [svg, size, fill, scale],
  );
const png = async (...a) => Buffer.from((await draw(...a)).png, 'base64');

/** One picture inside an .ico: plain pixels, which every Windows part reads. */
function bmp(size, rgba) {
  const head = Buffer.alloc(40);
  head.writeUInt32LE(40, 0);
  head.writeInt32LE(size, 4);
  head.writeInt32LE(size * 2, 8);
  head.writeUInt16LE(1, 12);
  head.writeUInt16LE(32, 14);
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4;
      const to = ((size - 1 - y) * size + x) * 4;
      px[to] = rgba[from + 2];
      px[to + 1] = rgba[from + 1];
      px[to + 2] = rgba[from];
      px[to + 3] = rgba[from + 3];
    }
  return Buffer.concat([head, px, Buffer.alloc(Math.ceil(size / 32) * 4 * size)]);
}

const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const pics = [];
for (const s of sizes) {
  const d = await draw(s <= 32 ? small : big, s);
  pics.push(s === 256 ? Buffer.from(d.png, 'base64') : bmp(s, d.rgba));
}
const dir = Buffer.alloc(6 + 16 * sizes.length);
dir.writeUInt16LE(1, 2);
dir.writeUInt16LE(sizes.length, 4);
let offset = dir.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  dir[o] = dir[o + 1] = s % 256;
  dir.writeUInt16LE(1, o + 4);
  dir.writeUInt16LE(32, o + 6);
  dir.writeUInt32LE(pics[i].length, o + 8);
  dir.writeUInt32LE(offset, o + 12);
  offset += pics[i].length;
});
mkdirSync(at('app/build'), { recursive: true });
// The app, its shortcuts, the installer, the updater's window and the uninstaller.
writeFileSync(at('app/build/icon.ico'), Buffer.concat([dir, ...pics]));

// The download page, link previews and emails (mail programs don't show SVG).
copyFileSync(at('app/src/brand/logo.svg'), at('download-page/logo.svg'));
copyFileSync(at('app/src/brand/logo-small.svg'), at('download-page/logo-small.svg'));
writeFileSync(at('download-page/logo.png'), await png(big, 512));

// Discord cuts pictures into a circle: green to the edges, room round the drawing.
const green = big.match(/<rect[^>]*fill="(#[0-9a-f]{6})"/i)?.[1] ?? '#1f5c45';
writeFileSync(at('brand/discord.png'), await png(big, 1024, { fill: green, scale: 0.86 }));

await browser.close();
console.log('Logo files made.');
