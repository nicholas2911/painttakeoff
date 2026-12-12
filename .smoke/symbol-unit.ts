/* Symbol counting on a synthetic plan: walls, door swings in all 8
 * orientations, light fixtures, and look-alike distractors. */
import { findSymbols, type RasterLike } from '../app/src/measure/symbolMatch';

const errors: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) errors.push(name);
};

const W = 1400;
const H = 900;
function blank(): RasterLike {
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  return { data, width: W, height: H };
}
function dot(img: RasterLike, x: number, y: number, r = 1) {
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const xx = Math.round(x + dx);
      const yy = Math.round(y + dy);
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const i = (yy * W + xx) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 20;
    }
}
function line(img: RasterLike, x1: number, y1: number, x2: number, y2: number, r = 1) {
  const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 2);
  for (let i = 0; i <= n; i++) dot(img, x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n, r);
}
/** Door swing: a leaf line plus a quarter arc, in one of 8 orientations. */
function door(img: RasterLike, cx: number, cy: number, s: number, orient: number) {
  const pts: [number, number][] = [];
  // canonical: hinge at (0,0), leaf to (0,-s), arc from (0,-s) to (s,0)
  pts.push([0, 0], [0, -s]);
  const arc: [number, number][] = [];
  for (let a = 0; a <= 90; a += 3) arc.push([s * Math.sin((a * Math.PI) / 180), -s * Math.cos((a * Math.PI) / 180)]);
  const tf = ([x, y]: [number, number]): [number, number] => {
    let X = x - s / 2;
    let Y = y + s / 2;
    if (orient & 4) X = -X;
    for (let k = 0; k < (orient & 3); k++) [X, Y] = [-Y, X];
    return [cx + X, cy + Y];
  };
  const [a, b] = [tf(pts[0]), tf(pts[1])];
  line(img, a[0], a[1], b[0], b[1]);
  for (let i = 1; i < arc.length; i++) {
    const p = tf(arc[i - 1]);
    const q = tf(arc[i]);
    line(img, p[0], p[1], q[0], q[1], 0);
  }
}
/** Light fixture: a circle with an X. */
function fixture(img: RasterLike, cx: number, cy: number, r: number) {
  for (let a = 0; a < 360; a += 4) {
    const p = [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
    const q = [cx + r * Math.cos(((a + 4) * Math.PI) / 180), cy + r * Math.sin(((a + 4) * Math.PI) / 180)];
    line(img, p[0], p[1], q[0], q[1], 0);
  }
  const k = r * 0.7;
  line(img, cx - k, cy - k, cx + k, cy + k, 0);
  line(img, cx - k, cy + k, cx + k, cy - k, 0);
}

const img = blank();
// walls
line(img, 40, 40, 1360, 40, 2);
line(img, 40, 860, 1360, 860, 2);
line(img, 40, 40, 40, 860, 2);
line(img, 1360, 40, 1360, 860, 2);
line(img, 700, 40, 700, 860, 2);
line(img, 40, 450, 1360, 450, 2);
// 8 door swings, every orientation
const doors: [number, number][] = [
  [150, 150], [400, 160], [560, 330], [180, 600], [420, 700], [900, 180], [1150, 600], [960, 720],
];
doors.forEach(([x, y], i) => door(img, x, y, 44, i));
// 5 fixtures
const fixtures: [number, number][] = [[300, 300], [600, 120], [850, 350], [1100, 300], [1250, 780]];
for (const [x, y] of fixtures) fixture(img, x, y, 12);
// distractors: a plain circle, a box, a diagonal, a bigger circle-with-X, text-ish blocks
for (let a = 0; a < 360; a += 4) {
  const p = [1000 + 12 * Math.cos((a * Math.PI) / 180), 520 + 12 * Math.sin((a * Math.PI) / 180)];
  dot(img, p[0], p[1], 0);
}
line(img, 520, 520, 560, 520); line(img, 560, 520, 560, 560); line(img, 560, 560, 520, 560); line(img, 520, 560, 520, 520);
line(img, 780, 560, 840, 620);
fixture(img, 300, 780, 30);
for (let i = 0; i < 6; i++) line(img, 760 + i * 9, 800, 764 + i * 9, 812, 0);

const t0 = Date.now();
const doorHits = findSymbols(img, { x: 150 - 30, y: 150 - 30, w: 60, h: 60 });
const tDoor = Date.now() - t0;
const near = (hits: { x: number; y: number }[], pts: [number, number][], tol: number) =>
  pts.filter(([x, y]) => hits.some((h) => Math.hypot(h.x - x, h.y - y) < tol)).length;
check('finds all 8 door swings (every orientation)', near(doorHits, doors, 20) === 8, `${near(doorHits, doors, 20)}/8 of ${doorHits.length} hits`);
check('no false door hits', doorHits.length === 8, `${doorHits.length} hits`);
check(`door search is quick (<4 s)`, tDoor < 4000, `${tDoor} ms`);

const fixHits = findSymbols(img, { x: 300 - 18, y: 300 - 18, w: 36, h: 36 });
check('finds all 5 light fixtures', near(fixHits, fixtures, 10) === 5, `${near(fixHits, fixtures, 10)}/5 of ${fixHits.length} hits`);
check('ignores the plain circle, the box and the big fixture', fixHits.length === 5, `${fixHits.length} hits`);
const strict = findSymbols(img, { x: 300 - 18, y: 300 - 18, w: 36, h: 36 }, { threshold: 0.05 });
check('a very strict threshold still keeps the example itself', strict.some((h) => Math.hypot(h.x - 300, h.y - 300) < 6));
check('an empty box finds nothing', findSymbols(img, { x: 1200, y: 100, w: 40, h: 40 }).length === 0);

console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
