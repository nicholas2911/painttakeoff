/* Reading real plans: grid and section lines aren't walls (Quick Area), the
 * plan's own letters settle look-alike tags (Count), and thin symbols. */
import { notWallLines, sectionBars } from '../app/src/pdf/planLines';
import { measureDimensions, type DimText, type Seg } from '../app/src/pdf/dimensionCheck';
import { exampleText, isTypeText, keepSameText, sameText, type PageWord } from '../app/src/pdf/countText';
import { countRasterScale, findSymbols, trimToInk, type InkRaster } from '../app/src/measure/symbolMatch';
import { eraseLines, prepareRoomFinder } from '../app/src/measure/quickArea';

const errors: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) errors.push(name);
};

// ---- which lines aren't walls (1:96, 29.5 points a metre) ----
const PPM = 72 / 0.0254 / 96;
const v = (x: number, a: number, b: number): Seg => ({ x0: x, y0: a, x1: x, y1: b });
const h = (y: number, a: number, b: number): Seg => ({ x0: a, y0: y, x1: b, y1: y });
const dashed = (x: number, a: number, b: number, on = 18, off = 5) => {
  const out: Seg[] = [];
  for (let y = a; y < b; y += on + off) out.push(v(x, y, Math.min(b, y + on)));
  return out;
};
const covers = (ls: Seg[], x: number, y: number) => ls.some((l) => Math.abs(l.x0 - x) < 0.5 && Math.abs(l.x1 - x) < 0.5 && Math.min(l.y0, l.y1) <= y && Math.max(l.y0, l.y1) >= y);
{
  // A building 600×400 with double-line walls, three cross walls, a dashed
  // grid line through it, a section line, and even windows in one wall.
  const walls = [h(100, 100, 700), h(106, 106, 694), h(500, 100, 700), h(494, 106, 694), v(100, 100, 500), v(106, 106, 494), v(700, 100, 500), v(694, 106, 494)];
  for (const y of [200, 300, 400]) walls.push(h(y, 106, 694), h(y + 5, 106, 694));
  const lines = notWallLines([...walls, ...dashed(300, 40, 560), v(450, 30, 570)], PPM, 3);
  check('a dashed grid line is not a wall', covers(lines, 300, 150) && covers(lines, 300, 450));
  check('a section line through the building is not a wall', covers(lines, 450, 250));
  check('the building’s own walls stay', !lines.some((l) => [100, 106, 694, 700].includes(l.x0) || l.y0 === l.y1));
  const glass = notWallLines([...walls, ...dashed(300, 40, 560), v(302, 210, 295)], PPM, 3);
  check('a grid line standing on a glass wall stays there', !covers(glass, 300, 250) && covers(glass, 300, 150));
  const piers: Seg[] = [];
  for (let y = 100; y < 500; y += 80) piers.push(v(300, y, y + 70));
  check('wall between even windows (long pieces) is still a wall', notWallLines([...walls, ...piers], PPM, 3).length === 0);
  check('three strokes in a row aren’t a dashed line', notWallLines([...walls, v(300, 110, 120), v(300, 125, 135), v(300, 140, 150)], PPM, 3).length === 0);
  // A dimension line across a room, 2.4 points past its end marks, and a wall
  // the same length with the number beside it but its own second face.
  const tick = (x: number, y: number): Seg => ({ x0: x - 3, y0: y - 3, x1: x + 3, y1: y + 3 });
  const text = (m: number, cx: number, cy: number): DimText => ({ text: '', meters: m, cx, cy, dir: 'h', len: 20, fh: 8 });
  const across = [h(250, 103.6, 696.4), tick(106, 250), tick(694, 250)];
  const sized = (m: number) => notWallLines([...walls, ...across], PPM, 3, measureDimensions([text(m, 400, 245)], [...walls, ...across]));
  const cover = (ls: Seg[], x: number, y: number) => ls.some((l) => Math.abs(l.y0 - y) < 0.5 && l.x0 <= x && l.x1 >= x);
  check('a line as long as the size printed on it is a dimension line', cover(sized(588 / PPM), 300, 250));
  check('…one of another length might be a wall', !cover(sized(400 / PPM), 300, 250));
  check('…and a wall with a size printed by it stays', !cover(notWallLines(walls, PPM, 6, measureDimensions([text(588 / PPM, 400, 195)], walls)), 300, 200));
  check('a real dash pattern counts', covers(notWallLines([...walls, { ...v(300, 110, 480), dash: true }], PPM, 3), 300, 250));
}

// ---- a section line filled in as a sliver ----
{
  const walls = [h(100, 100, 700), h(106, 106, 694), h(500, 100, 700), h(494, 106, 694), v(100, 100, 500), v(106, 106, 494), v(700, 100, 500), v(694, 106, 494)];
  for (const y of [200, 300, 400]) walls.push(h(y, 106, 694), h(y + 5, 106, 694));
  const sliver = (x: number, wide: number): Seg[] => [{ x0: x, y0: 60, x1: x + 1, y1: 560 }, { x0: x + 1, y0: 560, x1: x + 1 + wide, y1: 560 }, { x0: x + 1 + wide, y0: 560, x1: x + wide, y1: 60 }, { x0: x + wide, y0: 60, x1: x, y1: 60 }];
  check('a section line filled in as a sliver isn’t a wall', sectionBars([...walls, ...sliver(300, 1)], PPM).size === 2);
  check('…a filled wall is', sectionBars([...walls, ...sliver(300, 4)], PPM).size === 0);
  check('…and so is a sliver with a second face beside it', sectionBars([...walls, ...sliver(300, 1), v(308, 60, 560)], PPM).size === 0);
  check('…and one nothing runs through', sectionBars([...sliver(300, 1)], PPM).size === 0);
}

// ---- rooms on a drawn plan ----
const W = 900;
const H = 600;
const paint = (segs: Seg[], thick = 2) => {
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  for (const s of segs)
    for (let y = Math.min(s.y0, s.y1); y <= Math.max(s.y0, s.y1) + (s.y0 === s.y1 ? thick - 1 : 0); y++)
      for (let x = Math.min(s.x0, s.x1); x <= Math.max(s.x0, s.x1) + (s.x0 === s.x1 ? thick - 1 : 0); x++) {
        const i = (Math.round(y) * W + Math.round(x)) * 4;
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
  return { data, width: W, height: H } as unknown as ImageData;
};
{
  const box = (x0: number, y0: number, x1: number, y1: number): Seg[] => [h(y0, x0, x1), h(y1, x0, x1), v(x0, y0, y1), v(x1, y0, y1)];
  const grid = v(300, 20, 580);
  // Room 1: 100–500 × 100–400. The grid line cuts it in two.
  const img = paint([...box(100, 100, 500, 400), grid]);
  const px = (f: { area: { data: Uint8Array } } | null) => (f ? f.area.data.reduce((n, q) => n + q, 0) : 0);
  const cut = px(prepareRoomFinder(img).fillAt(200, 250, 1, 20));
  const whole = px(prepareRoomFinder(img, { notWalls: [grid] }).fillAt(200, 250, 1, 20));
  check('the grid line cut the room in two before', cut < 65000, `${cut}`);
  check('…and the fill now runs through it', whole > 115000 && whole <= 120000, `${whole} of 119,000`);
  const map = new Uint8Array(W * H);
  for (let x = 100; x < 500; x++) for (let y = 250; y < 256; y++) map[y * W + x] = 1; // a wall
  for (let y = 100; y < 400; y++) map[y * W + 300] = 1;
  eraseLines(map, W, H, [grid]);
  check('a wall the grid line crosses keeps its pixels', map[252 * W + 300] === 1 && map[150 * W + 300] === 0);
  // A closet beside a big hall: a click by the shared wall is the closet's.
  const plan = paint([...box(100, 100, 160, 160), ...box(160, 60, 800, 500)]);
  const closet = prepareRoomFinder(plan).fillAt(150, 130, 1, 60);
  const n = px(closet);
  check('a click near the wall stays in its own closet', n > 2000 && n < 3700, `${n} of 3,364`);
  // Two far-apart thin pockets don't add up into the clicked room.
  const far = paint([...box(100, 100, 300, 300), ...box(600, 400, 660, 460)]);
  const a = prepareRoomFinder(far).fillAt(200, 200, 1, 20);
  check('only floor touching the room is counted', !!a && a.area.data[430 * W + 630] === 0);
}

// ---- the plan's letters ----
{
  const word = (s: string, cx: number, cy: number): PageWord => ({ s, cx, cy, hx: s.length * 3, hy: 3.5 });
  const words = [word('FD', 100, 100), word('FD', 200, 100), word('WC', 300, 100), word('FD', 400, 300), word('OC', 500, 500), word('OC', 600, 500), word('LS', 700, 500), word('101', 100, 700), word('102', 200, 700)];
  const ex = exampleText(words, { x: 94.5, y: 96.8, w: 11, h: 6.4 })!;
  check('a boxed tag is read as text', ex.only === 'FD');
  check('…and every FD is found, no WC', sameText(words, 'FD').length === 3);
  const oc = exampleText(words, { x: 490, y: 490, w: 20, h: 20 })!;
  check('a circle with OC in it is a symbol with text', !!oc && oc.only === null && oc.words[0].s === 'OC');
  const hits = [{ x: 500, y: 500, score: 0 }, { x: 600, y: 500, score: 0.3 }, { x: 700, y: 500, score: 0.05 }, { x: 800, y: 500, score: 0.05 }, { x: 900, y: 500, score: 0.3 }];
  check('OC is part of the symbol', isTypeText(oc, words, hits));
  const kept = keepSameText(oc, words, hits, 0.15).map((k) => k.x);
  check('LS in the same circle is dropped, a crossed OC is kept', kept.join() === '500,600,800', kept.join());
  const door = exampleText(words, { x: 88, y: 688, w: 24, h: 24 })!;
  check('a door number is not a type', !isTypeText(door, words, [{ x: 100, y: 700 }, { x: 200, y: 700 }]));
  check('no text in the box → the picture decides', exampleText(words, { x: 0, y: 0, w: 20, h: 20 }) === null);
}

// ---- symbols ----
{
  const ink = new Uint8Array(W * H);
  const set = (x: number, y: number) => (ink[y * W + x] = 1);
  // Strip lights: a 160 px bar with end caps and a dot, some lying down;
  // plus plain long lines everywhere.
  const bars: [number, number, boolean][] = [[100, 100, true], [200, 100, true], [300, 300, true], [500, 200, false], [500, 400, false]];
  for (const [x, y, up] of bars)
    for (let i = 0; i < 160; i++)
      for (let t = -8; t <= 8; t++) {
        const on = Math.abs(t) <= 1 || i < 3 || i > 156 || (Math.abs(i - 80) <= 5 && Math.abs(t) <= 5);
        if (on) up ? set(x + t, y + i) : set(x + i, y + t);
      }
  for (let y = 10; y < 590; y++) for (const x of [20, 40, 420, 760, 800, 840]) for (let t = 0; t < 3; t++) set(x + t, y);
  const page: InkRaster = { ink, width: W, height: H };
  const found = findSymbols(page, { x: 85, y: 95, w: 30, h: 170 });
  check('strip lights are found, lying down too, and plain lines aren’t', found.length === 5, `${found.length}`);
  const t = trimToInk(page, { x: 85, y: 90, w: 30, h: 180 })!;
  check('the box is trimmed to its ink', t.x === 92 && t.y === 100 && t.w === 17 && t.h === 160, JSON.stringify(t));
  check('a tag on a big sheet is drawn sharp', countRasterScale(14, 10, 3024, 2160) > 3);
  check('…within the memory limit', 3024 * 2160 * countRasterScale(14, 10, 3024, 2160) ** 2 <= 60_100_000);
  check('a long thin symbol keeps its line weight', countRasterScale(80, 8, 3024, 2160) >= 2.5);
}

console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
