/* Quick Area perimeter: read from the room's outline, not by counting pixel
 * edges. Synthetic rooms with known wall lengths.
 *   node perimeter-unit.mjs */
import { outlinePerimeterPx, perimeterEdges, wallIslands } from '../app/src/measure/floodfill';

let fails = 0;
const check = (name: string, got: number, want: number, tolPct: number) => {
  const err = Math.abs(got / want - 1) * 100;
  const ok = err <= tolPct;
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${got.toFixed(1)} vs ${want.toFixed(1)} (${err.toFixed(1)}%)`);
};

const W = 600;
const H = 500;
const blank = () => new Uint8Array(W * H);
const inPoly = (px: number, py: number, poly: [number, number][]) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const polyMask = (poly: [number, number][]) => {
  const m = blank();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inPoly(x + 0.5, y + 0.5, poly)) m[y * W + x] = 1;
  return m;
};
const polyLen = (poly: [number, number][]) =>
  poly.reduce((s, p, i) => s + Math.hypot(poly[(i + 1) % poly.length][0] - p[0], poly[(i + 1) % poly.length][1] - p[1]), 0);
const oldEdges = (m: Uint8Array) => perimeterEdges({ fill: m, w: W, h: H, barrier: blank(), bigBarrier: blank() });
const R = 10; // close radius px (0.25 m at 40 px/m)
const TOL = 2;

// 1. Plain rectangle.
const rect: [number, number][] = [[100, 100], [400, 100], [400, 300], [100, 300]];
check('rectangle', outlinePerimeterPx(polyMask(rect), W, H, R, TOL), polyLen(rect), 2);

// 2. Rotated 30° — the old edge count reads the slanted walls as a staircase.
const c = Math.cos(Math.PI / 6);
const s = Math.sin(Math.PI / 6);
const rot = rect.map(([x, y]) => [300 + (x - 250) * c - (y - 200) * s, 250 + (x - 250) * s + (y - 200) * c] as [number, number]);
const rotM = polyMask(rot);
check('rotated 30°', outlinePerimeterPx(rotM, W, H, R, TOL), polyLen(rot), 2);
console.log(`  (old edge count: ${oldEdges(rotM)} → ${((oldEdges(rotM) / polyLen(rot) - 1) * 100).toFixed(0)}% over)`);

// 3. L-shaped room: the inside corner is kept (a little rounded).
const ell: [number, number][] = [[100, 100], [400, 100], [400, 200], [250, 200], [250, 400], [100, 400]];
check('L shape', outlinePerimeterPx(polyMask(ell), W, H, R, TOL), polyLen(ell), 3);

// 4. Rectangle with text tags and a symbol notched into its edges and holes
//    in the middle (what the fill leaves around labels).
const notched = polyMask(rect);
for (const [x, y, w, h] of [[150, 100, 12, 15], [200, 100, 8, 25], [400 - 14, 180, 14, 10], [300, 290, 15, 10], [100, 250, 6, 6]]) {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) notched[yy * W + xx] = 0;
}
for (const [x, y] of [[200, 200], [230, 205], [300, 160]]) {
  for (let yy = y; yy < y + 8; yy++) for (let xx = x; xx < x + 20; xx++) notched[yy * W + xx] = 0;
}
check('notched by tags', outlinePerimeterPx(notched, W, H, R, TOL), polyLen(rect), 3);
console.log(`  (old edge count: ${oldEdges(notched)} → ${((oldEdges(notched) / polyLen(rect) - 1) * 100).toFixed(0)}% over)`);

// 5. A real alcove (wider than twice the close radius) still counts.
const alcove: [number, number][] = [[100, 100], [220, 100], [220, 60], [280, 60], [280, 100], [400, 100], [400, 300], [100, 300]];
check('alcove kept', outlinePerimeterPx(polyMask(alcove), W, H, R, TOL), polyLen(alcove), 3);

// 6. Ragged edge (pixel noise along a wall) is straightened.
const ragged = polyMask(rect);
for (let x = 100; x < 400; x += 3) ragged[(299 - (x % 2)) * W + x] = 0;
check('ragged wall', outlinePerimeterPx(ragged, W, H, R, TOL), polyLen(rect), 3);

// 7. Empty mask.
// A wall standing in the room, and a table (an outline with floor inside).
{
  const room = polyMask(rect);
  const ink = blank();
  const [cx, cy] = [Math.round((rect[0][0] + rect[2][0]) / 2), Math.round((rect[0][1] + rect[2][1]) / 2)];
  for (let y = cy - 4; y < cy + 4; y++) for (let x = cx - 40; x < cx + 40; x++) (room[y * W + x] = 0), (ink[y * W + x] = 1);
  for (let y = cy + 20; y < cy + 50; y++) for (let x = cx - 20; x < cx + 20; x++) (room[y * W + x] = 0), (ink[y * W + x] = y === cy + 20 || x === cx - 20 ? 1 : 0);
  check('a wall standing in the room, not the table', outlinePerimeterPx(wallIslands(room, ink, W, H, 20), W, H, 0, TOL), 176, 6);
}
check('empty is 0', outlinePerimeterPx(blank(), W, H, R, TOL) + 1, 1, 0);

console.log(fails ? `\n${fails} FAIL` : '\nall pass');
process.exitCode = fails ? 1 : 0;
