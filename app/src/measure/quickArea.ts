/**
 * Quick Area engine: one click inside a room → the room's floor region and
 * its numbers. Pure (ImageData in, masks out) so the app and the accuracy
 * benchmark (.smoke/bench) run exactly the same code.
 */
import {
  barrierMap,
  bigBarrierMask,
  cleanBarrierMap,
  depthWithin,
  dilateMask,
  dilationDepth,
  erodeMask,
  fillFromPixel,
  floodFillFromBarrier,
  floorColour,
  growWithin,
  interiorPockets,
  maskPixelCount,
  notFloorMap,
  outlinePerimeterPx,
  wallIslands,
  perimeterEdges,
  type FillMask,
} from './floodfill';

export interface RoomFill {
  /** The room's solid floor region (fill + interior pockets), in raster px. */
  area: FillMask;
  /** Wall lines thickened 2 px — what cut-out floods stop against. */
  barrier: Uint8Array;
  /** Big connected barrier runs = real walls (for the perimeter). */
  bigBarrier: Uint8Array;
  /** Cleaned barrier map (text/symbols removed) — for diagnostics. */
  cleaned: Uint8Array;
  /** Barrier thickening (px) that sealed the room off from its doorways. */
  sealPx: number;
  /** Extra wall pixels to reach the wall centres / the walls' far faces
   *  (how plans often print room areas). Only with a known scale. */
  wallBands?: WallBands;
}

export interface WallBands {
  /** Pixels between the room's inside faces and the wall centrelines. */
  centrePx: number;
  /** Pixels between the inside faces and the far faces of its walls. */
  outsidePx: number;
}

/** Thickest wall counted (m): a cavity wall with finishes. Double-line
 *  walls up to this thick are read as solid. */
const MAX_WALL_M = 0.45;

/**
 * Plans print room areas to the inside faces (net), the wall centrelines or
 * the outside of the walls. The fill measures inside faces — what you paint.
 * This finds the wall band around the room so the other two can be shown:
 * close the drawn wall lines (a double-line wall becomes solid), then split
 * each wall pixel between this room and whatever space lies on the other
 * side of it, by distance (the centreline); the far face is all of it.
 * Works on a crop around the room.
 */
export function wallBands(
  room: Uint8Array,
  cleaned: Uint8Array,
  w: number,
  h: number,
  pxPerM: number,
  debug?: { centre: Uint8Array; outside: Uint8Array },
): WallBands {
  const maxWall = Math.max(2, Math.round(MAX_WALL_M * pxPerM));
  const closeR = Math.max(1, Math.round(maxWall / 2));
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let i = 0; i < room.length; i++) {
    if (!room[i]) continue;
    const x = i % w;
    const y = (i / w) | 0;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) return { centrePx: 0, outsidePx: 0 };
  const pad = maxWall + closeR + 3;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  const n = cw * ch;
  const R = new Uint8Array(n);
  const B = new Uint8Array(n);
  for (let y = 0; y < ch; y++) {
    const src = (y + y0) * w + x0;
    for (let x = 0; x < cw; x++) {
      R[y * cw + x] = room[src + x];
      B[y * cw + x] = cleaned[src + x];
    }
  }
  // Closing: dilate the lines by closeR, then erode back by closeR.
  const dil = dilationDepth(B, cw, ch, closeR);
  const outside = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (dil[i] > closeR) outside[i] = 1;
  const ero = dilationDepth(outside, cw, ch, closeR);
  // Wall = closed lines not in the room; other = open space not in the room.
  // 0 other space, 1 room, 2 wall.
  const cls = new Uint8Array(n);
  for (let i = 0; i < n; i++) cls[i] = R[i] ? 1 : ero[i] > closeR || B[i] ? 2 : 0;

  // Distance through wall pixels from the room, and from the space on the
  // other side. A wall pixel belongs to a wall between the two when the two
  // distances add up to no more than one wall's thickness — that leaves out
  // blocked-off corners (door swings, casework) with no space behind them.
  const blockFor = (keep: number) => {
    const b = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (cls[i] !== 2 && cls[i] !== keep) b[i] = 1;
    return b;
  };
  const other = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (cls[i] === 0) other[i] = 1;
  const dR = dilationDepth(R, cw, ch, maxWall + 1, blockFor(1));
  const dO = dilationDepth(other, cw, ch, maxWall + 1, blockFor(0));
  let centre = 0;
  let outsidePx = 0;
  for (let i = 0; i < n; i++) {
    if (cls[i] !== 2) continue;
    const a = dR[i];
    const b = dO[i];
    if (a > maxWall || b > maxWall || a + b > maxWall + 1) continue;
    outsidePx++;
    const part = a < b ? 1 : a === b ? 0.5 : 0;
    centre += part;
    if (debug) {
      const o = ((i / cw) | 0) * w + y0 * w + x0 + (i % cw);
      if (part) debug.centre[o] = 1;
      else debug.outside[o] = 1;
    }
  }
  return { centrePx: Math.round(centre), outsidePx };
}

/** Smaller than this = nothing enclosed at the click (a gap between lines).
 *  In m² when the scale is known, else raster pixels. */
const MIN_ROOM_M2 = 0.3;
const MIN_ROOM_PX = 200;
/** …and for a closet looked at with a thinner seal, where less than this is
 *  just the space beside a shelf. */
const MIN_CLOSET_M2 = 0.8;
/** How far past the seal a click looks for its room (raster pixels). */
const NEAR_PX = 6;
/** A click this close to open floor (raster pixels) is on a line beside it… */
const ON_LINE_PX = 3;
/** …and open floor this small, shut in by lines, is part of the line. */
const SPECK_PX = 60;
/** A fill this small (raster pixels) is a corner the seal left over, not the
 *  room. */
const SMALL_FILL_PX = 200;
/** Doorways up to this wide (m) get sealed, so a fill stays in its room.
 *  House doors are 0.8–0.9 m, a US 3'-0" door with its frame is 0.98 m;
 *  corridors (1.1 m+) stay open. */
const DOOR_SEAL_M = 1;

/** Seal radii (px) to try, smallest first. With a known scale the first try
 *  closes a real doorway at this page's zoom; without one, fixed steps. */
function sealSteps(pointsPerPixel: number, pointsPerMeter?: number): number[] {
  if (!pointsPerMeter || !(pointsPerMeter > 0)) return [6, 12, 18];
  const pxPerM = pointsPerMeter / pointsPerPixel;
  const d = Math.min(SEAL_MAX / 2, Math.max(4, Math.round((DOOR_SEAL_M / 2) * pxPerM)));
  return [d, Math.round(d * 1.5), d * 2];
}

/** A fill covering a quarter of the sheet and spanning most of it, right out to
 *  its margins, escaped the building (open plan edge, site diagram) — not a
 *  room. One big room drawn to fill the sheet keeps clear of the margins. */
function isSheetLeak(m: FillMask): boolean {
  let n = 0;
  let x0 = m.width, x1 = 0, y0 = m.height, y1 = 0;
  for (let i = 0; i < m.data.length; i++) {
    if (!m.data[i]) continue;
    n++;
    const x = i % m.width;
    const y = (i / m.width) | 0;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (n < m.width * m.height * 0.25 || (x1 - x0 < m.width * 0.8 && y1 - y0 < m.height * 0.8)) return false;
  const [mx, my] = [m.width * MARGIN, m.height * MARGIN];
  return [x0 < mx, y0 < my, x1 > m.width - mx, y1 > m.height - my].filter(Boolean).length > 1;
}

/** A sheet's margin, of its width or height. */
const MARGIN = 0.05;

/** Deepest doorway seal any click can ask for: enough for a house at 1:48 on
 *  letter paper, where a metre is 120 pixels. */
const SEAL_MAX = 120;

/** Quick Area for one page raster. The work that doesn't depend on where
 *  you click — cleaning the wall map, measuring how far every pixel is from
 *  a wall — is done once here and reused by every click on the page. */
export interface RoomFinder {
  fillAt(bx: number, by: number, pointsPerPixel: number, pointsPerMeter?: number): RoomFill | null;
}

/** A straight horizontal or vertical line, raster pixels. */
export interface PixelLine {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Take lines that aren't walls off the wall map, but only where they cross
 *  open floor: a grid line often runs along a wall or inside it, and there
 *  its pixels are the wall's too. */
export function eraseLines(map: Uint8Array, w: number, h: number, lines: PixelLine[]): void {
  const src = map.slice();
  for (const l of lines) {
    const horiz = Math.abs(l.x1 - l.x0) >= Math.abs(l.y1 - l.y0);
    const along = horiz ? 1 : w; // step along the line
    const across = horiz ? w : 1;
    const c = Math.floor(horiz ? l.y0 : l.x0);
    const n = horiz ? w : h;
    const m = horiz ? h : w;
    const from = Math.max(0, Math.floor(Math.min(horiz ? l.x0 : l.y0, horiz ? l.x1 : l.y1)) - 1);
    const to = Math.min(n - 1, Math.ceil(Math.max(horiz ? l.x0 : l.y0, horiz ? l.x1 : l.y1)) + 1);
    if (c < 4 || c > m - 5) continue;
    for (let k = from; k <= to; k++) {
      const o = k * along + c * across;
      if (src[o - 3 * across] || src[o - 2 * across] || src[o + 2 * across] || src[o + 3 * across]) continue;
      for (let d = -1; d <= 1; d++) map[o + d * across] = 0;
    }
  }
}

/** What Quick Area knows of a page beside its walls. */
export interface PlanFacts {
  /** Lines that aren't walls (grid and section lines): a fill runs straight
   *  through them. */
  notWalls?: PixelLine[];
  /** The page drawn once more without its lone thin lines. They may be a
   *  dimension, a bed or a shelf, or a wall drawn as one line: a fill crosses
   *  them only into floor that fits the room (see piecesOfRoom). */
  open?: ImageData;
  /** Across the doorways: lines that shut them. */
  doors?: PixelLine[];
  /** Where rooms are labelled, raster pixels. */
  marks?: Mark[];
  /** Every room has a label, by the look of it. */
  labelled?: boolean;
  /** Room sizes printed on the plan. */
  areas?: (Mark & { m2: number })[];
}

interface Mark {
  x: number;
  y: number;
}

/** A wall map, and how many dilation passes reach each pixel from a wall:
 *  every seal width (and the 2 px barrier) is a threshold of that one map. */
function wallMap(img: ImageData, notWalls: PixelLine[], floor?: [number, number, number]) {
  const { width: w, height: h } = img;
  // Clean the map first: text, tags, fixture outlines and dashes must not act
  // as walls, or the fill splits around them.
  const all = floor ? notFloorMap(img, floor) : barrierMap(img, 0);
  if (notWalls.length) eraseLines(all, w, h, notWalls);
  const { cleaned } = cleanBarrierMap(all, w, h);
  const depth = dilationDepth(cleaned, w, h, SEAL_MAX);
  const sealed = new Map<number, Uint8Array>();
  const sealedAt = (D: number) => {
    let m = sealed.get(D);
    if (!m) sealed.set(D, (m = depthWithin(depth, D)));
    return m;
  };
  return { cleaned, sealedAt };
}

/** `img`: the page's walls (see pdf/wallPicture), or just the page. */
export function prepareRoomFinder(img: ImageData, facts: PlanFacts = {}): RoomFinder {
  const dark = finderOn(img, facts);
  let pale: { key: string; finder: RoomFinder } | null = null;
  const marks = facts.marks ?? [];
  return {
    fillAt(bx, by, pointsPerPixel, pointsPerMeter) {
      const room = dark.fillAt(bx, by, pointsPerPixel, pointsPerMeter);
      const names = (r: RoomFill) => marksIn(marks, r.area.data, img.width, img.height).length;
      if (room && names(room) < 2) return room;
      // No closed room, or two of them in one: the walls may be drawn in light
      // grey, or in white on a dark sheet. Look again for anything that isn't
      // the colour of the floor.
      const floor = floorColour(img, bx, by);
      const key = floor.join();
      if (pale?.key !== key) pale = { key, finder: finderOn(img, facts, floor) };
      const again = pale.finder.fillAt(bx, by, pointsPerPixel, pointsPerMeter);
      return room && !(again && names(again) === 1) ? room : again;
    },
  };
}

/** `floor`: its colour, to take everything else for a wall; without it, what
 *  is drawn dark. */
function finderOn(img: ImageData, facts: PlanFacts, floor?: [number, number, number]): RoomFinder {
  const w = img.width;
  const h = img.height;
  const { notWalls = [], open, doors = [], marks = [], labelled = false, areas = [] } = facts;
  const { cleaned, sealedAt } = wallMap(img, notWalls, floor);
  const barrier = sealedAt(2);
  // Thick lines only (3 px+), for the furniture pass — built on first use.
  let thickDepth: Uint8Array | null = null;
  const thickSealedAt = (D: number) => {
    if (!thickDepth) {
      const core = dilateMask(erodeMask(cleaned, w, h, 1), w, h, 1);
      const thick = new Uint8Array(cleaned.length);
      for (let i = 0; i < thick.length; i++) if (cleaned[i] && core[i]) thick[i] = 1;
      // Walls filled in grey, too pale to be lines themselves, are thick too.
      if (!floor) {
        const solid = notFloorMap(img, floorColour(img, w / 2, h / 2, Math.max(w, h), 5));
        const inside = erodeMask(solid, w, h, 2);
        const body = dilateMask(inside, w, h, 3);
        for (let i = 0; i < thick.length; i++) if (body[i] && (solid[i] || cleaned[i])) thick[i] = 1;
      }
      // A door stays shut, thin as its line is.
      for (const l of doors) {
        const n = Math.ceil(Math.max(Math.abs(l.x1 - l.x0), Math.abs(l.y1 - l.y0), 1));
        for (let k = 0; k <= n; k++) {
          const x = Math.round(l.x0 + ((l.x1 - l.x0) * k) / n);
          const y = Math.round(l.y0 + ((l.y1 - l.y0) * k) / n);
          for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) thick[j * w + i] = 1;
        }
      }
      thickDepth = dilationDepth(thick, w, h, SEAL_MAX);
    }
    return depthWithin(thickDepth, D);
  };
  const beyondLines = open ? wallMap(open, notWalls, floor) : null;
  let bigBarrier: Uint8Array | null = null;

  return {
    fillAt(bx, by, pointsPerPixel, pointsPerMeter) {
      const steps = sealSteps(pointsPerPixel, pointsPerMeter);
      const reach = (D: number) => D * 1.5 + NEAR_PX;
      const fillWith = (D: number, min: number) => fillNear(cleaned, sealedAt(D), w, h, bx, by, reach(D), min);
      const pixels = (m2: number) => (pointsPerMeter && pointsPerMeter > 0 ? Math.max(30, m2 * (pointsPerMeter / pointsPerPixel) ** 2) : MIN_ROOM_PX);

      const m2 = pointsPerMeter && pointsPerMeter > 0 ? (pointsPerPixel / pointsPerMeter) ** 2 : 0;
      /** The one size printed on this floor, or 0. */
      const printedOn = (m: Uint8Array, r: number) => {
        const [a, ...more] = m2 ? marksIn(areas, m, w, h, r) : [];
        return a && !more.length ? a.m2 : 0;
      };
      /** A sofa across the room, or an opening as narrow as a door, stops the
       *  fill halfway. Where the plan prints the room's size and the fill is well
       *  short of it, the floor past them is taken in too, if no other room is
       *  labelled there and the size comes out nearer what's printed. */
      const upToPrinted = (room: Uint8Array, D: number): Uint8Array => {
        const size = (m: Uint8Array) => maskPixelCount(growWithin(m, cleaned, w, h, D)) * m2;
        const printedIn = (m: Uint8Array) => printedOn(m, D);
        let now = size(room);
        const own = printedIn(room);
        if (own && now > own * SHORT) return room;
        for (const wider of [() => thickSealedAt(D), () => sealedAt(Math.max(3, Math.round(D * 0.6)))]) {
          const wide = fillNear(cleaned, wider(), w, h, bx, by, reach(D), 1);
          if (!wide || isSheetLeak({ data: wide, width: w, height: h, pointsPerPixel })) continue;
          const rest = piecesOfRoom(room, wide, w, h, marks, { x: bx, y: by }, PIECE_MAX, D, D + 6);
          if (!rest) continue;
          for (let i = 0; i < rest.length; i++) if (room[i]) rest[i] = 1;
          const printed = printedIn(rest);
          const then = size(rest);
          if (!printed || then > printed * OVER || Math.abs(Math.log(then / printed)) >= Math.abs(Math.log(now / printed))) continue;
          [room, now] = [rest, then];
        }
        return room;
      };

      /** From the open floor found (D px short of every wall) to the room. */
      const finish = (floor: Uint8Array, D: number, min: number): RoomFill | null => {
        const mask: FillMask = { data: floor, width: w, height: h, pointsPerPixel };
        if (isSheetLeak(mask)) return null;
        let data = absorbThinLinePockets(floor, thickSealedAt(D), w, h, bx, by, D);
        if (areas.length && m2) data = upToPrinted(data, D);
        let more: Uint8Array | null = null;
        if (beyondLines) {
          const wide = fillNear(beyondLines.cleaned, beyondLines.sealedAt(D), w, h, bx, by, reach(D), 1);
          if (wide && !isSheetLeak({ ...mask, data: wide })) more = piecesOfRoom(data, wide, w, h, marks, { x: bx, y: by }, labelled ? PIECE_MAX_LABELLED : PIECE_MAX, D);
          if (more) for (let i = 0; i < more.length; i++) if (more[i]) data[i] = 1;
        }
        // The fill stopped D px short of every wall (the barrier was thickened
        // to seal doors). Grow it back D px, never across a drawn line, so the
        // area reaches the true wall faces. At a door it can only bulge D px
        // into the opening — the thickened seal still holds.
        const grown = growWithin(data, cleaned, w, h, D);
        if (more) {
          more = growWithin(more, beyondLines!.cleaned, w, h, D);
          // Not when that takes it well past the size printed in it.
          const printed = printedOn(grown, 4);
          if (printed) {
            const now = maskPixelCount(grown) * m2;
            const then = more.reduce((n, v, i) => n + (v || grown[i] ? 1 : 0), 0) * m2;
            if (then > printed * OVER && then / printed > printed / now) more = grown;
          }
          for (let i = 0; i < grown.length; i++) if (more[i]) grown[i] = 1;
        }
        // Judge "is this a room" AFTER growing back: a strong seal shrinks a
        // small room (a 2 m² office) to a sliver first.
        if (maskPixelCount(grown) < pixels(min)) return null;
        // Nor when what was taken in past the lines ran off the building.
        if (isSheetLeak({ ...mask, data: grown })) return null;
        // The room's solid region: the fill plus its interior pockets (text
        // counters, fixture interiors). No wall pixels are added — area stays
        // net of the wall lines.
        const pockets = interiorPockets(grown, barrier, w, h);
        for (let i = 0; i < grown.length; i++) if (pockets[i]) grown[i] = 1;
        bigBarrier ??= bigBarrierMask(cleaned, w, h);
        return {
          area: { ...mask, data: grown },
          barrier,
          bigBarrier,
          cleaned,
          sealPx: D,
          wallBands:
            pointsPerMeter && pointsPerMeter > 0
              ? wallBands(grown, cleaned, w, h, pointsPerMeter / pointsPerPixel)
              : undefined,
        };
      };

      // A closet narrower than a doorway is all "doorway" to the full seal.
      // So for a click in a tight spot look with thinner ones first, and keep
      // the most that stays in the closet (reaching real open floor means it
      // went out through the door).
      const open = sealedAt(steps[0]);
      if (bx >= 0 && by >= 0 && bx < w && by < h && open[Math.floor(by) * w + Math.floor(bx)]) {
        let best: { m: Uint8Array; D: number; n: number } | null = null;
        for (const part of [0.75, 0.5, 0.35]) {
          const D = Math.max(3, Math.round(steps[0] * part));
          const m = fillWith(D, 1);
          if (!m) continue;
          let out = 0;
          for (let i = 0; i < m.length; i++) if (m[i] && !open[i]) out++;
          if (out >= SMALL_FILL_PX) continue;
          const n = maskPixelCount(growWithin(m, cleaned, w, h, D));
          if (n >= pixels(MIN_ROOM_M2) && n > (best?.n ?? 0)) best = { m, D, n };
        }
        const closet = best && finish(best.m, best.D, MIN_CLOSET_M2);
        if (closet) return closet;
      }

      // A room: fill against a D-dilated barrier (seals door openings).
      // Escalate only if the result looks like a leak (a huge fraction of the
      // sheet).
      let sealPx = steps[0];
      let data = fillWith(sealPx, SMALL_FILL_PX);
      for (const D of steps.slice(1)) {
        if (!data || maskPixelCount(data) < w * h * 0.25) break;
        sealPx = D;
        data = fillWith(D, SMALL_FILL_PX);
      }
      if (!data) return null;
      // Two rooms' labels in one fill: see if a wide opening joins them.
      const inside = marksIn(marks, data, w, h);
      if (inside.length > 1) {
        const own = inside.reduce((b, m) => (Math.hypot(m.x - bx, m.y - by) < Math.hypot(b.x - bx, b.y - by) ? m : b));
        for (const part of [1.25, 1.5]) {
          const D = Math.min(SEAL_MAX, Math.round(steps[0] * part));
          const m = fillWith(D, SMALL_FILL_PX);
          const left = m ? marksIn(marks, m, w, h) : [];
          if (left.length !== 1 || left[0] !== own) continue;
          [data, sealPx] = [m!, D];
          break;
        }
      }
      return finish(data, sealPx, MIN_ROOM_M2);
    },
  };
}

/** A fill is well short of the printed size under this share of it, and too
 *  big over this one. */
const SHORT = 0.9;
const OVER = 1.15;

/** The room labels that stand in a fill (or within `r` pixels of it). */
function marksIn<T extends Mark>(marks: T[], m: Uint8Array, w: number, h: number, r = 4): T[] {
  return marks.filter((p) => {
    const cx = Math.round(p.x);
    const cy = Math.round(p.y);
    for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++)
      for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) if (m[y * w + x]) return true;
    return false;
  });
}

/** Biggest piece of floor behind a lone line that still counts as this room's,
 *  against the room so far. Where every room is labelled the labels tell rooms
 *  apart, so a click on a bed may bring in the bedroom round it. */
const PIECE_MAX = 3;
const PIECE_MAX_LABELLED = 20;

/**
 * The floor in `wide` (filled without the plan's lone thin lines) that belongs
 * to `room` (filled with them): pieces just across a line from it, not much
 * bigger than it, with no other room's label on them. Null when there is none.
 */
function piecesOfRoom(
  room: Uint8Array,
  wide: Uint8Array,
  w: number,
  h: number,
  marks: Mark[],
  click: Mark,
  most: number,
  sealPx: number,
  /** A label may stand this far from the floor it's on (a table under it). */
  labelReach = 6,
): Uint8Array | null {
  const n = room.length;
  const id = new Int32Array(n); // piece each pixel is in, 0 = none
  const size = [0];
  const stack = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if (!wide[i] || room[i] || id[i]) continue;
    const k = size.length;
    let top = 0;
    let c = 0;
    stack[top++] = i;
    id[i] = k;
    while (top > 0) {
      const j = stack[--top];
      c++;
      const x = j % w;
      let q: number;
      if (x > 0 && wide[(q = j - 1)] && !room[q] && !id[q]) { id[q] = k; stack[top++] = q; }
      if (x < w - 1 && wide[(q = j + 1)] && !room[q] && !id[q]) { id[q] = k; stack[top++] = q; }
      if (j >= w && wide[(q = j - w)] && !room[q] && !id[q]) { id[q] = k; stack[top++] = q; }
      if (j < n - w && wide[(q = j + w)] && !room[q] && !id[q]) { id[q] = k; stack[top++] = q; }
    }
    size.push(c);
  }
  if (size.length === 1) return null;

  /** The piece a label stands on: 0 = the room, -1 = neither. */
  const pieceAt = (m: Mark): number => {
    for (let r = 0; r <= labelReach; r++)
      for (let y = Math.max(0, Math.round(m.y) - r); y <= Math.min(h - 1, Math.round(m.y) + r); y++)
        for (let x = Math.max(0, Math.round(m.x) - r); x <= Math.min(w - 1, Math.round(m.x) + r); x++) {
          const i = y * w + x;
          if (room[i]) return 0;
          if (id[i]) return id[i];
        }
    return -1;
  };
  const labels = marks.map((m) => ({ k: pieceAt(m), d: Math.hypot(m.x - click.x, m.y - click.y) })).filter((l) => l.k >= 0);
  // No label in the room yet? Then the nearest one is its own.
  const own = labels.some((l) => l.k === 0) ? null : labels.reduce<(typeof labels)[number] | null>((b, l) => (!b || l.d < b.d ? l : b), null);
  const others = new Set(labels.filter((l) => l !== own).map((l) => l.k));

  const reach = Math.min(250, sealPx * 2 + 4);
  const near = depthWithin(dilationDepth(room, w, h, reach), reach);
  const beside = new Set<number>();
  for (let i = 0; i < n; i++) if (id[i] && near[i]) beside.add(id[i]);

  const roomPx = maskPixelCount(room);
  const mine = size.map((c, k) => beside.has(k) && !others.has(k) && (k === own?.k || c <= most * roomPx));
  if (!mine.includes(true)) return null;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (mine[id[i]]) out[i] = 1;
  return out;
}

/** The open floor nearest the click, at least `min` pixels of it, that can be
 *  reached without crossing a line: a click near a wall belongs to the room
 *  it's in, not to the bigger one behind the wall. */
function fillNear(
  walls: Uint8Array,
  sealed: Uint8Array,
  w: number,
  h: number,
  bx: number,
  by: number,
  reach: number,
  min: number,
): Uint8Array | null {
  const sx = Math.floor(bx);
  const sy = Math.floor(by);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return null;
  /** Open pixel nearest the click, not one already looked from. */
  const openNear = (r: number, skip: Set<number>): number => {
    let best = -1;
    let bestD = Infinity;
    for (let y = Math.max(0, sy - r); y <= Math.min(h - 1, sy + r); y++)
      for (let x = Math.max(0, sx - r); x <= Math.min(w - 1, sx + r); x++) {
        const i = y * w + x;
        const d = (x - sx) ** 2 + (y - sy) ** 2;
        if (d < bestD && !walls[i] && !skip.has(i)) [best, bestD] = [i, d];
      }
    return best;
  };
  const small: Uint8Array[] = []; // pockets tried
  const seen = new Set<number>();
  let start = openNear(ON_LINE_PX, seen);
  while (start >= 0) {
    const before = seen.size;
    seen.add(start);
    let front = [start];
    for (let d = 0; d <= reach && front.length; d++) {
      const next: number[] = [];
      for (const i of front) {
        if (!sealed[i] && !small.some((m) => m[i])) {
          const { data } = fillFromPixel(sealed, w, h, i);
          if (maskPixelCount(data) >= min) return data;
          small.push(data);
        }
        const x = i % w;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
          if (j >= 0 && j < walls.length && !walls[j] && !seen.has(j)) {
            seen.add(j);
            next.push(j);
          }
      }
      front = next;
    }
    // Shut in a speck between lines (a crossing, a letter)? That's part of
    // the line: look from the floor beside it.
    if (front.length || seen.size - before > SPECK_PX) return null;
    start = openNear(ON_LINE_PX * 2, seen);
  }
  return null;
}

/**
 * Flood the room around raster pixel (bx, by). Returns null when the click
 * isn't inside a closed shape (or the fill escaped across the sheet).
 * pointsPerMeter (the page scale) sizes the doorway seal; without it the
 * seal falls back to fixed pixel steps. One-off; for several clicks on a
 * page, keep a prepareRoomFinder(img) and call fillAt.
 */
export function fillRoomAt(
  img: ImageData,
  bx: number,
  by: number,
  pointsPerPixel: number,
  pointsPerMeter?: number,
): RoomFill | null {
  return prepareRoomFinder(img).fillAt(bx, by, pointsPerPixel, pointsPerMeter);
}

/**
 * Furniture, dimension lines and door swings are drawn thin; walls are
 * drawn thick. A sofa or table drawn against a wall joins the wall network,
 * so the fill stops at it and the room comes out short. Re-fill treating only
 * thick lines (3 px+) as barriers: each extra piece that fill reaches was
 * cut off by thin lines alone. Keep the pieces that are small next to the
 * room (furniture footprints, a strip behind a dimension line) and drop big
 * ones — those are a neighbouring room behind a thinly drawn partition.
 */
const THIN_POCKET_MAX = 0.12; // of the room, per piece

function absorbThinLinePockets(
  room: Uint8Array,
  thickSealed: Uint8Array,
  w: number,
  h: number,
  bx: number,
  by: number,
  sealPx: number,
): Uint8Array {
  const wide = floodFillFromBarrier(thickSealed, w, h, bx, by);
  if (!wide || isSheetLeak(wide)) return room;
  let roomPx = 0;
  for (let i = 0; i < room.length; i++) if (room[i]) roomPx++;
  const n = room.length;
  const out = room.slice();
  // Only pieces right behind a line of this room's: the thick-line fill can
  // wander off through a thin partition and find corners of other rooms.
  const reach = Math.min(250, sealPx * 2 + 4);
  const beside = depthWithin(dilationDepth(room, w, h, reach), reach);
  const seen = new Uint8Array(n);
  const stack = new Int32Array(n);
  const piece: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!wide.data[i] || room[i] || seen[i]) continue;
    piece.length = 0;
    let top = 0;
    stack[top++] = i;
    seen[i] = 1;
    while (top > 0) {
      const j = stack[--top];
      piece.push(j);
      const x = j % w;
      let k: number;
      if (x > 0 && !seen[(k = j - 1)] && wide.data[k] && !room[k]) { seen[k] = 1; stack[top++] = k; }
      if (x < w - 1 && !seen[(k = j + 1)] && wide.data[k] && !room[k]) { seen[k] = 1; stack[top++] = k; }
      if (j >= w && !seen[(k = j - w)] && wide.data[k] && !room[k]) { seen[k] = 1; stack[top++] = k; }
      if (j < n - w && !seen[(k = j + w)] && wide.data[k] && !room[k]) { seen[k] = 1; stack[top++] = k; }
    }
    if (piece.length <= roomPx * THIN_POCKET_MAX && piece.some((j) => beside[j])) for (const j of piece) out[j] = 1;
  }
  return out;
}

/** Floor area and outer-wall perimeter of a filled room, in metres. */
export function roomNumbers(opts: {
  /** The room's solid region before cut-outs. */
  base: FillMask;
  /** base minus any cut-outs (what the area counts). */
  composite: Uint8Array;
  barrier: Uint8Array;
  bigBarrier: Uint8Array;
  /** The page's lines and solids. */
  cleaned?: Uint8Array;
  holes?: Uint8Array[];
  polys?: Uint8Array[];
  pointsPerMeter: number;
}): { floorAreaM2: number; perimeterM: number } {
  const mPerPx = opts.base.pointsPerPixel / opts.pointsPerMeter;
  const pxPerM = 1 / mPerPx;
  const { width: w, height: h, data } = opts.base;
  // The walls' length, from the room's straightened outline (see
  // outlinePerimeterPx): notches under OUTLINE_CLOSE_M wide are bridged.
  let px = outlinePerimeterPx(data, w, h, OUTLINE_CLOSE_M * pxPerM, Math.max(1.5, OUTLINE_TOL_M * pxPerM));
  // A wall or column out in the room has faces of its own.
  if (opts.cleaned) px += outlinePerimeterPx(wallIslands(data, opts.cleaned, w, h, ISLAND_M * pxPerM), w, h, 0, Math.max(1.5, OUTLINE_TOL_M * pxPerM));
  // Walls shared with a cut-out don't count: take off the same share of
  // the edge that touches cut-outs.
  if ((opts.holes?.length ?? 0) > 0 || (opts.polys?.length ?? 0) > 0) {
    const edgesOf = (holes: Uint8Array[], polys: Uint8Array[]) =>
      perimeterEdges({ fill: data, w, h, barrier: opts.barrier, bigBarrier: opts.bigBarrier, holes, polys });
    const all = edgesOf([], []);
    if (all > 0) px *= edgesOf(opts.holes ?? [], opts.polys ?? []) / all;
  }
  return {
    floorAreaM2: maskPixelCount(opts.composite) * mPerPx * mPerPx,
    perimeterM: px * mPerPx,
  };
}

/** Notches in a room's outline narrower than twice this (m) — text tags,
 *  symbols and door stops against a wall — don't add to its perimeter. */
const OUTLINE_CLOSE_M = 0.25;
/** Shortest wall or column standing in a room that counts (m). */
const ISLAND_M = 0.3;
/** Outline wobble (m) straightened out before measuring. */
const OUTLINE_TOL_M = 0.05;
