import type { PagePoint } from '../types';

/** Page-space corners of the painted part of a room's tinted mask image
 *  (the image spans `rect`). Empty when the image can't be read. */
export async function maskBounds(
  dataUrl: string,
  rect: { qx: number; qy: number; qw: number; qh: number },
): Promise<PagePoint[]> {
  const img = new Image();
  img.src = dataUrl;
  try {
    await img.decode();
  } catch {
    return [];
  }
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return [];
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const cx = c.getContext('2d', { willReadFrequently: true });
  if (!cx) return [];
  cx.drawImage(img, 0, 0);
  const d = cx.getImageData(0, 0, w, h).data;
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] === 0) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return [];
  const sx = rect.qw / w;
  const sy = rect.qh / h;
  return [
    { x: rect.qx + x0 * sx, y: rect.qy + y0 * sy },
    { x: rect.qx + (x1 + 1) * sx, y: rect.qy + (y1 + 1) * sy },
  ];
}
