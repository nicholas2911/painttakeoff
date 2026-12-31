/* Stage 2 browser harness (bundled by run.mjs). Renders a page exactly like
 * the app's Viewer.getPageRaster (1600 px max side, inherent rotation, white
 * background) and runs the app's own Quick Area engine at page-space points. */
import * as pdfjs from '../../app/node_modules/pdfjs-dist/build/pdf.mjs';
import { prepareRoomFinder, roomNumbers, wallBands, type RoomFinder } from '../../app/src/measure/quickArea';
import { pageSegments } from '../../app/src/pdf/dimensionCheck';
import { notWallLines } from '../../app/src/pdf/planLines';
import { readRoomPlan } from '../../app/src/pdf/wallPicture';
import { perimeterEdges } from '../../app/src/measure/floodfill';
import { readPageLines } from '../../app/src/pdf/scaleNotes';
import { roomNameInRoom } from '../../app/src/pdf/roomNames';
import { fillRoomAt as fillRoomAtV083 } from './quickArea-v083';
import { readAreaLabels, printedAreaInRoom } from '../../app/src/pdf/areaLabels';
import { findSymbols, countRasterScale } from '../../app/src/measure/symbolMatch';
import { fillRoomAt as fillRoomAtSeal } from './quickArea-seal';

pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs';
const RASTER_MAX = 1600; // = Viewer.getPageRaster default

let doc: any = null;
let docUrl = '';
const raster = new Map<number, { canvas: HTMLCanvasElement; img: ImageData; scale: number }>();

async function open(url: string) {
  if (docUrl === url) return;
  if (doc) await doc.destroy();
  raster.clear();
  doc = await pdfjs.getDocument({ url, isEvalSupported: false }).promise;
  docUrl = url;
}

async function pageRaster(n: number, fixedScale?: number) {
  const hit = raster.get(n);
  if (hit && (fixedScale === undefined || hit.scale === fixedScale)) return hit;
  const page = await doc.getPage(n);
  const vp1 = page.getViewport({ scale: 1 });
  const scale = fixedScale ?? Math.min(RASTER_MAX / vp1.width, RASTER_MAX / vp1.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(vp1.width * scale));
  canvas.height = Math.max(1, Math.round(vp1.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale }), background: '#ffffff' }).promise;
  const r = { canvas, img: ctx.getImageData(0, 0, canvas.width, canvas.height), scale };
  raster.clear(); // one page at a time keeps memory flat on huge sets
  raster.set(n, r);
  return r;
}

// One finder per page, scale and engine (as in the app).
let finder: { key: string; f: RoomFinder } | null = null;
async function finderFor(r: { img: ImageData; scale: number }, pageNum: number, ppm: number, lines: boolean) {
  const key = `${docUrl}|${pageNum}|${ppm}|${r.scale}|${lines}`;
  if (finder?.key !== key) {
    const plan = lines ? await readRoomPlan(await doc.getPage(pageNum), r.scale, ppm) : null;
    finder = { key, f: prepareRoomFinder(plan?.walls ?? r.img, plan ?? undefined) };
  }
  return finder.f;
}

/** Try each page-space point in order; the first that lands inside a closed
 *  shape wins. Returns the fill's floor area (m²) and timing. */
async function measure(url: string, pageNum: number, points: { x: number; y: number }[], pointsPerMeter: number, withImage: boolean, engine: 'current' | 'v083' | 'seal' | 'nolines' = 'current', rasterMax?: number) {
  await open(url);
  const t0 = performance.now();
  const vp1 = (await doc.getPage(pageNum)).getViewport({ scale: 1 });
  const r = await pageRaster(pageNum, rasterMax && rasterMax / Math.max(vp1.width, vp1.height));
  const tRender = performance.now() - t0;
  for (let i = 0; i < points.length; i++) {
    const bx = points[i].x * r.scale;
    const by = points[i].y * r.scale;
    if (bx < 0 || by < 0 || bx >= r.img.width || by >= r.img.height) continue;
    const t1 = performance.now();
    const room =
      engine === 'v083'
        ? fillRoomAtV083(r.img, bx, by, 1 / r.scale)
        : engine === 'seal'
          ? fillRoomAtSeal(r.img, bx, by, 1 / r.scale, pointsPerMeter)
          : (await finderFor(r, pageNum, pointsPerMeter, engine !== 'nolines')).fillAt(bx, by, 1 / r.scale, pointsPerMeter);
    const tFill = performance.now() - t1;
    if (!room) continue;
    const nums = roomNumbers({
      base: room.area,
      composite: room.area.data,
      barrier: room.barrier,
      bigBarrier: room.bigBarrier,
      cleaned: room.cleaned,
      pointsPerMeter,
    });
    // The pre-v0.8.9 perimeter (pixel edges) — for before/after comparison.
    const perimeterEdgeM =
      perimeterEdges({ fill: room.area.data, w: room.area.width, h: room.area.height, barrier: room.barrier, bigBarrier: room.bigBarrier }) /
      r.scale / pointsPerMeter;
    // The room name Quick Area would fill in from the plan's text.
    let planName: string | null = null;
    try {
      const lines = await readPageLines(await doc!.getPage(pageNum));
      if (lines) planName = roomNameInRoom(lines.lines, { ...room.area, pointsPerPixel: 1 / r.scale }, points[i]);
    } catch {
      /* no text */
    }
    // Does the app see the printed size, so it can say when the room doesn't fit it?
    const seen = printedAreaInRoom(await readAreaLabels(await doc!.getPage(pageNum)), { ...room.area, pointsPerPixel: 1 / r.scale }, points[i])?.label.m2 ?? null;
    let png: string | null = null;
    if (withImage) {
      let bandsDbg: { centre: Uint8Array; outside: Uint8Array } | undefined;
      if ('cleaned' in room) {
        bandsDbg = { centre: new Uint8Array(room.area.data.length), outside: new Uint8Array(room.area.data.length) };
        wallBands(room.area.data, room.cleaned, r.img.width, r.img.height, pointsPerMeter * r.scale, bandsDbg);
      }
      png = overlay(r, room.area.data, bx, by, bandsDbg);
    }
    const m2PerPx = (1 / r.scale / pointsPerMeter) ** 2;
    const bands = 'wallBands' in room ? room.wallBands : undefined;
    const centreAreaM2 = bands ? nums.floorAreaM2 + bands.centrePx * m2PerPx : null;
    const outsideAreaM2 = bands ? nums.floorAreaM2 + bands.outsidePx * m2PerPx : null;
    return { ok: true, pointIndex: i, floorAreaM2: nums.floorAreaM2, centreAreaM2, outsideAreaM2, perimeterM: nums.perimeterM, perimeterEdgeM, planName, seen, sealPx: room.sealPx, tRender, tFill, png };
  }
  return { ok: false, tRender, png: withImage ? overlay(r, null, points[0].x * r.scale, points[0].y * r.scale) : null };
}

/** Crop around the click with the fill tinted blue — for eyeballing failures. */
function overlay(r: { canvas: HTMLCanvasElement; img: ImageData }, fill: Uint8Array | null, bx: number, by: number, bands?: { centre: Uint8Array; outside: Uint8Array }) {
  const w = r.img.width;
  const h = r.img.height;
  let x0 = bx, x1 = bx, y0 = by, y1 = by;
  if (fill) {
    for (let i = 0; i < fill.length; i++)
      if (fill[i]) {
        const x = i % w, y = (i / w) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
  }
  const pad = 80;
  x0 = Math.max(0, Math.min(x0, bx) - pad); y0 = Math.max(0, Math.min(y0, by) - pad);
  x1 = Math.min(w, Math.max(x1, bx) + pad); y1 = Math.min(h, Math.max(y1, by) + pad);
  const cw = Math.max(1, Math.round(x1 - x0)), ch = Math.max(1, Math.round(y1 - y0));
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(r.canvas, x0, y0, cw, ch, 0, 0, cw, ch);
  const im = ctx.getImageData(0, 0, cw, ch);
  if (fill)
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++) {
        const src = (y + Math.round(y0)) * w + x + Math.round(x0);
        const o = (y * cw + x) * 4;
        if (bands?.centre[src]) { im.data[o] = 0; im.data[o + 1] = 200; im.data[o + 2] = 0; continue; }
        if (bands?.outside[src]) { im.data[o] = 255; im.data[o + 1] = 140; im.data[o + 2] = 0; continue; }
        if (!fill[src]) continue;
        im.data[o] = im.data[o] * 0.5 + 40; im.data[o + 1] = im.data[o + 1] * 0.5 + 90; im.data[o + 2] = 255;
      }
  ctx.putImageData(im, 0, 0);
  ctx.fillStyle = '#e00';
  ctx.beginPath(); ctx.arc(bx - x0, by - y0, 5, 0, Math.PI * 2); ctx.fill();
  return c.toDataURL('image/png');
}

/** RGBA bytes of a page raster (base64), for offline CPU/identity tests. */
async function dumpRaster(url: string, pageNum: number) {
  await open(url);
  const r = await pageRaster(pageNum);
  const bytes = new Uint8Array(r.img.data.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { w: r.img.width, h: r.img.height, scale: r.scale, b64: btoa(bin) };
}

/** App's printed-area check for one click: fill the room, then find the plan's
 *  printed area inside it (the same code the Quick Area card uses). */
async function printedCheck(url: string, pageNum: number, points: { x: number; y: number }[], pointsPerMeter: number) {
  await open(url);
  const r = await pageRaster(pageNum);
  const labels = await readAreaLabels(await doc.getPage(pageNum));
  for (const pt of points) {
    const room = (await finderFor(r, pageNum, pointsPerMeter, true)).fillAt(pt.x * r.scale, pt.y * r.scale, 1 / r.scale, pointsPerMeter);
    if (!room) continue;
    const hit = printedAreaInRoom(labels, room.area, pt);
    const near = labels.reduce((b, l) => (Math.hypot(l.x - pt.x, l.y - pt.y) < Math.hypot(b.x - pt.x, b.y - pt.y) ? l : b), labels[0]);
    let dbg = '';
    if (near) {
      const m = room.area;
      const s = m.pointsPerPixel;
      let hits = 0, tot = 0;
      for (let y = Math.floor((near.y - near.h / 2) / s); y <= Math.ceil((near.y + near.h / 2) / s); y++)
        for (let x = Math.floor((near.x - near.w / 2) / s); x <= Math.ceil((near.x + near.w / 2) / s); x++) { tot++; if (m.data[y * m.width + x]) hits++; }
      let any = 0; for (let i = 0; i < m.data.length; i++) if (m.data[i]) any++;
      dbg = `near ${near.text} at ${near.x.toFixed(0)},${near.y.toFixed(0)} box ${near.w.toFixed(0)}x${near.h.toFixed(0)} share ${hits}/${tot} · mask px ${any} · ppp ${s.toFixed(3)} · mask ${m.width}x${m.height}`;
    }
    return { ok: true, labels: labels.length, hit: hit ? { text: hit.label.text, m2: hit.label.m2, rooms: hit.rooms } : null, dbg };
  }
  return { ok: false, labels: labels.length, hit: null, dbg: 'no room at the click' };
}

/** Symbol counting on a real page: box (page points) → matches, plus the
 *  sheet (or a crop) as a PNG with the hits circled. */
async function symbolCount(url: string, pageNum: number, box: { x: number; y: number; w: number; h: number }, threshold?: number, crop?: { x: number; y: number; w: number; h: number }) {
  await open(url);
  const vp = (await doc.getPage(pageNum)).getViewport({ scale: 1 });
  const r = await pageRaster(pageNum, countRasterScale(box.w, box.h, vp.width, vp.height));
  const t0 = performance.now();
  const hits = findSymbols(r.img, { x: box.x * r.scale, y: box.y * r.scale, w: box.w * r.scale, h: box.h * r.scale }, { threshold});
  const ms = performance.now() - t0;
  const c = document.createElement('canvas');
  const cr = crop ? { x: crop.x * r.scale, y: crop.y * r.scale, w: crop.w * r.scale, h: crop.h * r.scale } : { x: 0, y: 0, w: r.canvas.width, h: r.canvas.height };
  c.width = cr.w; c.height = cr.h;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(r.canvas, -cr.x, -cr.y);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#0066ff';
  ctx.strokeRect(box.x * r.scale - cr.x, box.y * r.scale - cr.y, box.w * r.scale, box.h * r.scale);
  for (const m of hits) { ctx.strokeStyle = m.score < 0.1 ? '#00a040' : '#e07000'; ctx.beginPath(); ctx.arc(m.x - cr.x, m.y - cr.y, 14, 0, Math.PI * 2); ctx.stroke(); }
  return { n: hits.length, ms, scale: r.scale, scores: hits.map((m) => +m.score.toFixed(2)), png: c.toDataURL('image/png') };
}

/** A page with the lines Quick Area ignores drawn over it in red. */
async function ignoredLines(url: string, pageNum: number, pointsPerMeter: number, rasterMax?: number, crop?: { x: number; y: number; w: number; h: number }) {
  await open(url);
  const vp = (await doc.getPage(pageNum)).getViewport({ scale: 1 });
  const r = await pageRaster(pageNum, rasterMax && rasterMax / Math.max(vp.width, vp.height));
  const lines = notWallLines(await pageSegments(await doc.getPage(pageNum)), pointsPerMeter, 2 / r.scale);
  const a = crop ?? { x: 0, y: 0, w: vp.width, h: vp.height };
  const c = document.createElement('canvas');
  c.width = a.w * r.scale;
  c.height = a.h * r.scale;
  const ctx = c.getContext('2d')!;
  ctx.translate(-a.x * r.scale, -a.y * r.scale);
  ctx.drawImage(r.canvas, 0, 0);
  ctx.strokeStyle = 'rgba(255,0,0,.7)';
  ctx.lineWidth = 2;
  for (const l of lines) {
    ctx.beginPath();
    ctx.moveTo(l.x0 * r.scale, l.y0 * r.scale);
    ctx.lineTo(l.x1 * r.scale, l.y1 * r.scale);
    ctx.stroke();
  }
  return { n: lines.length, png: c.toDataURL('image/png') };
}

/** The walls-only picture Quick Area works on, or part of it (points). */
async function wallsOnly(url: string, pageNum: number, pointsPerMeter: number, scale: number, crop: { x: number; y: number; w: number; h: number }, withLone = true) {
  await open(url);
  const page = await doc.getPage(pageNum);
  const plan = await readRoomPlan(page, scale, pointsPerMeter);
  const img = withLone ? plan.walls : plan.open!;
  const c = document.createElement('canvas');
  c.width = crop.w * scale;
  c.height = crop.h * scale;
  c.getContext('2d')!.putImageData(img, -crop.x * scale, -crop.y * scale);
  return c.toDataURL('image/png');
}

(window as any).bench = { wallsOnly, ignoredLines, measure, dumpRaster, printedCheck, symbolCount };
(window as any).benchReady = true;
