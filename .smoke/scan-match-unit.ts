/* Count on a scanned sheet: a made-up one, tilted a little, with rough edges,
 * dust, wires and room names over the symbols, and the answer known. */
import { countInPicture } from '../app/src/measure/scanMatch';
import { countRasterScale, type InkRaster } from '../app/src/measure/symbolMatch';

const errors: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) errors.push(name);
};

const W = 3000;
const H = 2000;
let seed = 7;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
type P = [number, number];

/** A sheet on paper: what is drawn comes out a hair turned, with rough edges. */
function sheet() {
  const ink = new Uint8Array(W * H);
  const line = (a: P, b: P, pen = 5) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2) + 1;
    for (let i = 0; i <= n; i++) {
      const x0 = a[0] + ((b[0] - a[0]) * i) / n;
      const y0 = a[1] + ((b[1] - a[1]) * i) / n;
      const x = x0 + (y0 - H / 2) * 0.003;
      const y = y0 - (x0 - W / 2) * 0.003;
      const r = pen / 2 + (rnd() - 0.5) * 0.8;
      for (let Y = Math.ceil(y - r); Y <= y + r; Y++) for (let X = Math.ceil(x - r); X <= x + r; X++) if (X >= 0 && Y >= 0 && X < W && Y < H && Math.hypot(X - x, Y - y) <= r) ink[Y * W + X] = 1;
    }
  };
  const poly = (pts: P[], pen?: number) => pts.slice(1).forEach((p, i) => line(pts[i], p, pen));
  const ring = (x: number, y: number, r: number, pen?: number) => poly(Array.from({ length: 33 }, (_, i): P => [x + r * Math.cos((i * Math.PI) / 16), y + r * Math.sin((i * Math.PI) / 16)]), pen);
  const dust = (n: number) => {
    for (let i = 0; i < n; i++) ink[Math.floor(rnd() * W * H)] = 1;
  };
  return { ink, line, poly, ring, dust, page: { ink, width: W, height: H } as InkRaster, at: ([x, y]: P): P => [x + (y - H / 2) * 0.003, y - (x - W / 2) * 0.003] };
}
type Sheet = ReturnType<typeof sheet>;

/** An outlet: a circle and two bars; its stem to the right, turned q quarters. */
function outlet(s: Sheet, [x, y]: P, q = 0, slash = false) {
  const t = (a: number, b: number): P => (q === 0 ? [x + a, y + b] : q === 1 ? [x - b, y + a] : q === 2 ? [x - a, y - b] : [x + b, y - a]);
  s.ring(x, y, 24);
  s.line(t(-22, -9), t(50, -9));
  s.line(t(-22, 9), t(50, 9));
  if (slash) s.line(t(-34, 34), t(34, -34));
}
const DIGIT: Record<string, P[]> = {
  '1': [[8, 0], [8, 24]],
  '2': [[0, 0], [14, 0], [14, 12], [0, 12], [0, 24], [14, 24]],
  '3': [[0, 0], [14, 0], [14, 12], [3, 12], [14, 12], [14, 24], [0, 24]],
};
/** A type mark: a number in a hexagon. */
function mark(s: Sheet, [x, y]: P, n: string) {
  s.poly(Array.from({ length: 7 }, (_, i): P => [x + 40 * Math.cos((i * Math.PI) / 3), y + 40 * Math.sin((i * Math.PI) / 3)]), 3);
  s.poly(DIGIT[n].map(([a, b]): P => [x - 7 + a, y - 12 + b]), 3.5);
}

const box = (s: Sheet, p: P, x0: number, y0: number, x1: number, y1: number) => {
  const [x, y] = s.at(p);
  return { x: x + x0, y: y + y0, w: x1 - x0, h: y1 - y0 };
};
const right = (s: Sheet, got: { x: number; y: number }[], yes: P[], far = 40) => {
  const hit = yes.filter((p) => got.some((g) => Math.hypot(g.x - s.at(p)[0], g.y - s.at(p)[1]) < far)).length;
  return { hit, wrong: got.length - hit, says: `${hit} of ${yes.length}, ${got.length - hit} wrong` };
};

// ---- outlets, turned every way, on walls and wires ----
{
  const s = sheet();
  const plain: P[] = [];
  const slashed: P[] = [];
  for (let i = 0; i < 40; i++) {
    const p: P = [200 + (i % 10) * 270, 250 + Math.floor(i / 10) * 420];
    outlet(s, p, i % 4, i % 3 === 2);
    (i % 3 === 2 ? slashed : plain).push(p);
  }
  // A wall across a whole row, a wire over some, and a room name behind one.
  s.line([40, 262], [2960, 262], 3);
  s.line([700, 40], [780, 1960], 2);
  s.poly(DIGIT['2'].map(([a, b]): P => [plain[3][0] - 10 + a * 1.4, plain[3][1] - 40 + b * 1.4]), 2);
  s.dust(2500);
  const r = countInPicture(s.page, box(s, [plain[7][0], plain[7][1]], -60, -60, 60, 60));
  const a = right(s, r.mine, plain);
  check('outlets on a scan are found, turned any way, with lines over them', a.hit >= plain.length - 1, a.says);
  check('…and none with a slash through it', a.wrong === 0);
  const alike = right(s, r.others[0] ?? [], slashed);
  check('…those are shown as a kind of their own', alike.hit >= slashed.length - 3 && alike.wrong === 0, `${alike.says}, ${r.others.length} kinds`);
  const b = right(s, countInPicture(s.page, box(s, slashed[4], -60, -60, 60, 60)).mine, slashed);
  check('a slashed one boxed counts the slashed ones', b.hit >= slashed.length - 1 && b.wrong === 0, b.says);

  // The same symbol on another sheet.
  const t = sheet();
  const there: P[] = [[400, 400], [1500, 900], [2600, 1700]];
  there.forEach((p, i) => outlet(t, p, i));
  outlet(t, [900, 1500], 0, true);
  const c = right(t, countInPicture(t.page, box(s, plain[7], -60, -60, 60, 60), 1, s.page).mine, there);
  check('and on another sheet', c.hit === 3 && c.wrong === 0, c.says);
}

// ---- marks that differ by one number ----
{
  const s = sheet();
  const by: Record<string, P[]> = { '1': [], '2': [], '3': [] };
  for (let i = 0; i < 24; i++) {
    const p: P = [250 + (i % 6) * 480, 250 + Math.floor(i / 6) * 450];
    const n = String((i % 3) + 1);
    mark(s, p, n);
    by[n].push(p);
  }
  // Hatching, blackened patches and big letters are not a symbol.
  for (let i = 0; i < 60; i++) s.line([20 + i * 48, 1800], [50 + i * 48, 1950], 2);
  for (let y = 1700; y < 1770; y++) for (let x = 200; x < 900; x++) s.ink[y * W + x] = 1;
  s.dust(2500);
  for (const n of ['1', '2', '3']) {
    const r = right(s, countInPicture(s.page, box(s, by[n][2], -48, -44, 48, 44)).mine, by[n]);
    check(`a mark with a ${n} counts only those`, r.hit === 8 && r.wrong === 0, r.says);
  }
  const t = Date.now();
  countInPicture(s.page, box(s, by['1'][0], -48, -44, 48, 44));
  check('a count takes a moment', Date.now() - t < 4000, `${Date.now() - t} ms`);
}

// ---- nothing to go by ----
{
  const s = sheet();
  check('an empty box counts nothing', countInPicture(s.page, { x: 100, y: 100, w: 80, h: 80 }).mine.length === 0);
  s.line([10, 10], [60, 60]);
  check('a box over the edge of the sheet is no problem', countInPicture(s.page, { x: -20, y: -20, w: 90, h: 90 }).mine.length <= 1);
}
check('a scan is drawn at one sharpness for every symbol', countRasterScale(10, 10, 2448, 1688, true) === countRasterScale(90, 40, 2448, 1688, true));
check('…and a huge one within the memory limit', 6000 * 4000 * countRasterScale(10, 10, 6000, 4000, true) ** 2 <= 110_100_000);

console.log('errors:', errors.length ? errors : 'none');
