/**
 * The logo on your paperwork: any picture, cut to what's drawn on it and
 * made small enough to save with your business info on this computer.
 */
const MAX_W = 640;
const MAX_H = 320;
/** Longest saved picture, in characters (about 300 KB). */
const MAX_CHARS = 400_000;

function open(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file isn’t a picture the app can read. Use a PNG or a JPG.'));
    };
    img.src = url;
  });
}

function draw(img: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, w: number, h: number, paper = false) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('Couldn’t read that picture. Try another one.');
  if (paper) {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
  }
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return { c, g };
}

/** Where the picture isn't see-through or white: a logo with a wide empty
 *  border would print tiny. Null when nothing would show on white paper. */
export function inkBox(px: Uint8ClampedArray, w: number, h: number) {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (px[i + 3] < 24 || (px[i] > 244 && px[i + 1] > 244 && px[i + 2] > 244)) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** The picture as saved and printed (a data: address). */
export async function readLogo(file: File): Promise<string> {
  const img = await open(file);
  // A drawing (SVG) with no size of its own is drawn large.
  const iw = img.naturalWidth || 1200;
  const ih = img.naturalHeight || 600;
  const k = Math.min(1, 1600 / Math.max(iw, ih));
  const { c, g } = draw(img, 0, 0, iw, ih, iw * k, ih * k);
  const box = inkBox(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
  if (!box) throw new Error('That logo is white, so it wouldn’t show on white paper. Use a dark or coloured version.');
  const s = Math.min(1, MAX_W / box.w, MAX_H / box.h);
  const png = draw(c, box.x, box.y, box.w, box.h, box.w * s, box.h * s).c.toDataURL('image/png');
  if (png.length <= MAX_CHARS) return png;
  return draw(c, box.x, box.y, box.w, box.h, box.w * s, box.h * s, true).c.toDataURL('image/jpeg', 0.88);
}
