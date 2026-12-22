import type { PDFPageProxy } from 'pdfjs-dist';
import { inkOf, type InkRaster } from '../measure/symbolMatch';

/** Pixels drawn at once: the page is drawn in strips, so a big sheet at a
 *  sharp scale never needs one huge canvas (4 bytes a pixel, twice). */
const STRIP_PX = 8_000_000;

/** Greys a trade sheet draws the building in, behind its own black work
 *  (luminance; anything lighter doesn't count as ink anyway). */
const GREY_FROM = 70;
const GREY_TO = 200;

function isGrey(style: unknown): boolean {
  const m = typeof style === 'string' && /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(style);
  if (!m) return false;
  const [r, g, b] = [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
  const lum = r * 0.299 + g * 0.587 + b * 0.114;
  return lum > GREY_FROM && lum < GREY_TO && Math.max(r, g, b) - Math.min(r, g, b) < 24;
}

/** Make this canvas ignore anything drawn in grey. */
function skipGrey(ctx: CanvasRenderingContext2D) {
  const { stroke, fill, fillText, strokeText } = ctx;
  const unless = (which: 'strokeStyle' | 'fillStyle', draw: (...a: never[]) => void) =>
    function (this: CanvasRenderingContext2D, ...a: never[]) {
      if (!isGrey(ctx[which])) draw.apply(ctx, a);
    };
  ctx.stroke = unless('strokeStyle', stroke) as typeof stroke;
  ctx.fill = unless('fillStyle', fill) as typeof fill;
  ctx.fillText = unless('fillStyle', fillText) as typeof fillText;
  ctx.strokeText = unless('strokeStyle', strokeText) as typeof strokeText;
}

interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The page (or `area` of it, in raster pixels) as ink / no-ink at `scale`
 *  pixels per page point. `noGrey` leaves out what is drawn in grey. */
export async function pageInk(
  page: PDFPageProxy,
  scale: number,
  opts: { noGrey?: boolean; area?: Area } = {},
): Promise<InkRaster> {
  const vp = page.getViewport({ scale });
  const a = opts.area ?? { x: 0, y: 0, w: vp.width, h: vp.height };
  const x0 = Math.floor(a.x);
  const y0 = Math.floor(a.y);
  const width = Math.max(1, Math.round(a.w));
  const height = Math.max(1, Math.round(a.h));
  const ink = new Uint8Array(width * height);
  const rows = Math.min(height, Math.max(64, Math.floor(STRIP_PX / width)));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = rows;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas');
  if (opts.noGrey) skipGrey(ctx);
  try {
    for (let y = 0; y < height; y += rows) {
      const viewport = page.getViewport({ scale, offsetX: -x0, offsetY: -y0 - y });
      await page.render({ canvasContext: ctx, viewport, background: '#ffffff' }).promise;
      const h = Math.min(rows, height - y);
      ink.set(inkOf(ctx.getImageData(0, 0, width, h), 0, 0, width, h), y * width);
    }
  } finally {
    canvas.width = canvas.height = 0; // free it now, not at the next clean-up
  }
  return { ink, width, height };
}

/** Is the boxed example drawn in black? Then a grey building behind it (and
 *  behind its copies) is best left out. */
export async function exampleIsBlack(page: PDFPageProxy, scale: number, area: Area): Promise<boolean> {
  const count = (r: InkRaster) => r.ink.reduce((n, v) => n + v, 0);
  const all = count(await pageInk(page, scale, { area }));
  return all > 0 && count(await pageInk(page, scale, { area, noGrey: true })) >= all * 0.6;
}
