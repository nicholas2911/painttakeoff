/* Count by strokes: kinds of nearly the same symbol, clutter over a copy, a
 * symbol drawn a bit differently each time. And what Quick Area takes for a
 * wall: floor patterns, lone thin lines, door swings, room labels. */
import { StrokeIndex, strokeCount, strokeCountOn } from '../app/src/measure/strokeKinds';
import { doorSwings, hatchLines, loneLines } from '../app/src/pdf/wallPicture';
import { prepareRoomFinder } from '../app/src/measure/quickArea';
import type { Seg } from '../app/src/pdf/dimensionCheck';

const errors: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) errors.push(name);
};
type L = [number, number, number, number];
const seg = ([x0, y0, x1, y1]: L): Seg => ({ x0, y0, x1, y1 });

// ---- an outlet: a circle of 12 strokes and two lines out of it ----
const outlet: L[] = [];
for (let i = 0; i < 12; i++) {
  const p = (k: number) => [4 * Math.cos((k * Math.PI) / 6), 4 * Math.sin((k * Math.PI) / 6)];
  outlet.push([...p(i), ...p(i + 1)] as L);
}
outlet.push([-1, -4, -1, 9], [1, -4, 1, 9]);
const slash: L[] = [[-3, 6, 3, 8]];
const cross: L[] = [[-6, -1, 6, -1], [-6, 1, 6, 1]];
const hatch = (at: number): L[] => Array.from({ length: 14 }, (_, i) => [-3 + 0, -3 + i * 0.45 + at, 3, -3 + i * 0.45 + at] as L);
/** Put down turned by quarter turns. */
const put = (ls: L[], x: number, y: number, q = 0): Seg[] =>
  ls.map((l) => {
    const t = (a: number, b: number) => (q === 0 ? [a, b] : q === 1 ? [-b, a] : q === 2 ? [-a, -b] : [b, -a]);
    const [a, b] = [t(l[0], l[1]), t(l[2], l[3])];
    return seg([x + a[0], y + a[1], x + b[0], y + b[1]]);
  });
const box = (x: number, y: number) => ({ x: x - 5, y: y - 5, w: 10, h: 15 });
{
  const page: Seg[] = [];
  for (let i = 0; i < 9; i++) page.push(...put(outlet, 50 + i * 40, 50, i % 4));
  for (let i = 0; i < 6; i++) page.push(...put([...outlet, ...slash], 50 + i * 40, 120, i % 4));
  for (let i = 0; i < 4; i++) page.push(...put([...outlet, ...cross], 50 + i * 40, 190, i % 4));
  for (let i = 0; i < 5; i++) page.push(...put(outlet, 50 + i * 40, 260, i % 4), ...put(hatch(i * 0.07), 50 + i * 40, 260));
  const ix = new StrokeIndex(page);
  const of = (y: number) => strokeCount(ix, box(50, y));
  const plain = of(50)!;
  check('plain outlets only, whichever way they face', plain.mine.length === 9 && plain.mine.every((p) => p.y < 70), String(plain.mine.length));
  check('the other kinds are offered, commonest first', plain.others.map((o) => o.length).join() === '6,5,4', plain.others.map((o) => o.length).join());
  check('outlets with a slash are a kind of their own', of(120)!.mine.length === 6);
  check('crossed ones too', of(190)!.mine.length === 4);
  check('and hatched ones, though no two hatches start alike', of(260)!.mine.length === 5);

  // A duct over one copy, a leader's arrow in another.
  const busy = new StrokeIndex([
    ...page,
    ...[[200, 47, 260, 47], [200, 53, 260, 53]].map((l) => seg(l as L)),
    ...[[168, 52, 172, 50], [172, 50, 169, 48], [169, 48, 190, 20]].map((l) => seg(l as L)),
  ]);
  check('a copy under a duct or a leader still counts', strokeCount(busy, box(50, 50))!.mine.length === 9);
  check('and so it does as the example', strokeCount(busy, box(210, 50))?.mine.length === 9, String(strokeCount(busy, box(210, 50))?.mine.length));

  // A drawing of the thing itself, with another pipe on each: all the same.
  // The same number of small signs, each with its own mark, stay apart.
  const oval = (a: number, b: number): L[] => Array.from({ length: 20 }, (_, i) => [a * Math.cos((i * Math.PI) / 10), b * Math.sin((i * Math.PI) / 10), a * Math.cos(((i + 1) * Math.PI) / 10), b * Math.sin(((i + 1) * Math.PI) / 10)] as L);
  const wc = [...oval(9, 12), ...oval(6, 9), [-10, 13, 10, 13], [-10, 13, -10, 21], [10, 13, 10, 21], [-10, 21, 10, 21]] as L[];
  const pipe: L[] = [[0, 2, 30, 30], [-6, 0, -30, 0], [3, 9, 3, 40], [-9, -10, 12, -9], [0, -20, 0, 5]];
  const wcs = new StrokeIndex(pipe.flatMap((p, i) => put([...wc, p, [p[0], p[1], p[0] + 3 + i, p[1] + 5]], 100 + i * 90, 100)));
  const found = strokeCount(wcs, { x: 88, y: 86, w: 24, h: 37 })?.mine.length;
  check('toilets with a pipe on each are all toilets', found === 5, String(found));
  const signs = new StrokeIndex(pipe.flatMap((_, i) => put([...outlet, [-3, -2 + i, 3, -1.4 + i * 0.7]], 100 + i * 40, 100)));
  const own = strokeCount(signs, { x: 95, y: 95, w: 10, h: 15 })?.mine.length;
  check('small signs with a mark of their own aren’t mixed up', own === 1, String(own));

  // Another sheet.
  const other = new StrokeIndex([...put(outlet, 300, 300), ...put(outlet, 340, 300, 1), ...put([...outlet, ...slash], 380, 300)]);
  const there = strokeCountOn(other, plain.model);
  check('the same kind on another sheet', there.mine.length === 2 && there.others.length === 1);
  check('none on a sheet without it', strokeCountOn(new StrokeIndex(put(cross, 100, 100)), plain.model).mine.length === 0);
  check('nothing to go by in an empty box', strokeCount(ix, { x: 500, y: 500, w: 10, h: 10 }) === null);
}
{
  // Diffusers: a square with its diagonals, and a duct stub on each its own.
  const diffuser: L[] = [[-9, -9, 9, -9], [9, -9, 9, 9], [9, 9, -9, 9], [-9, 9, -9, -9], [-9, -9, -3, -3], [9, -9, 3, -3], [9, 9, 3, 3], [-9, 9, -3, 3]];
  const page: Seg[] = [];
  for (let i = 0; i < 14; i++) page.push(...put([...diffuser, [-3, -8 + i * 0.4, 3, -8 + i * 0.4], [-2 - i * 0.05, 1, 2, 1 + i * 0.1]], 60 + i * 40, 60));
  // Return grilles: the same square, one line across.
  for (let i = 0; i < 4; i++) page.push(...put([...diffuser.slice(0, 4), [-9, -9, 9, 9]], 60 + i * 40, 160));
  const r = strokeCount(new StrokeIndex(page), { x: 50, y: 50, w: 20, h: 20 })!;
  check('a symbol with something different on each copy is still one symbol', r.mine.length === 14 && r.mine.every((p) => p.y < 100), String(r.mine.length));
}

// ---- walls (1:48, 59 points a metre) ----
const PPM = 72 / 0.0254 / 48;
{
  const room: L[] = [[0, 0, 400, 0], [0, -8, 400, -8], [0, 300, 400, 300], [0, 308, 400, 308], [0, 0, 0, 300], [-8, 0, -8, 300], [400, 0, 400, 300], [408, 0, 408, 300]];
  const tiles: L[] = Array.from({ length: 24 }, (_, i) => [i * 10 + 60, 0, i * 10 + 60, 300] as L);
  const all = [...room, ...tiles].map(seg);
  const off = hatchLines(all, PPM);
  check('even floor lines are a pattern, walls are not', off.size === 24 && all.slice(0, 8).every((s) => !off.has(s)), String(off.size));
  const bed: L[] = [[150, 100, 150, 220]];
  const segs = [...room, ...bed].map(seg);
  const lone = loneLines(segs, PPM);
  check('a single thin line is not surely a wall, a pair is', lone.has(segs[8]) && segs.slice(0, 8).every((s) => !lone.has(s)), String(lone.size));
  const arc = Array.from({ length: 8 }, (_, i) => {
    const p = (k: number): [number, number] => [100 + 50 * Math.cos((k * Math.PI) / 16), 100 + 50 * Math.sin((k * Math.PI) / 16)];
    return { a: p(i), b: p(i + 1), curve: false };
  });
  const doors = doorSwings(arc, PPM);
  check('a quarter circle of a door’s size is a door', doors.length === 1 && Math.hypot(doors[0].hinge[0] - 100, doors[0].hinge[1] - 100) < 0.5);
  check('a smaller one is not', doorSwings(arc.map((s) => ({ ...s, a: [s.a[0] / 5, s.a[1] / 5], b: [s.b[0] / 5, s.b[1] / 5] })), PPM).length === 0);
}
{
  // Two rooms side by side; in each a lone line cuts off a third. 1 px = 1 pt.
  const [W, H] = [700, 400];
  const paint = (lines: L[]) => {
    const data = new Uint8ClampedArray(W * H * 4).fill(255);
    for (const [x0, y0, x1, y1] of lines)
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) data.set([0, 0, 0], (y * W + x) * 4);
    return { data, width: W, height: H, colorSpace: 'srgb' } as ImageData;
  };
  const wall: L[] = [[50, 50, 650, 56], [50, 344, 650, 350], [50, 50, 56, 350], [644, 50, 650, 350], [347, 50, 353, 350]];
  const line: L[] = [[250, 57, 250, 343]];
  const walls = paint([...wall, ...line]);
  const at = (f: Parameters<typeof prepareRoomFinder>[1]) => {
    const r = prepareRoomFinder(walls, f).fillAt(150, 200, 1, 59);
    return r ? r.area.data.reduce((n, v) => n + v, 0) / (290 * 287) : 0;
  };
  const open = paint(wall);
  check('a fill stops at a thin line', at({}) < 0.72, at({}).toFixed(2));
  check('and goes on past it into the rest of the room', at({ open }) > 0.95 && at({ open }) < 1.05, at({ open }).toFixed(2));
  const two = { open, marks: [{ x: 150, y: 150 }, { x: 300, y: 150 }], labelled: true };
  check('but not into a place with a label of its own', at(two) < 0.72, at(two).toFixed(2));

  // A sofa across the room, 45 px (0.76 m) short of the wall: as narrow as a door.
  const sofa = paint([...wall, [225, 102, 226, 343], [260, 102, 261, 343], [225, 102, 261, 103]]);
  const past = (f: Parameters<typeof prepareRoomFinder>[1]) => {
    const r = prepareRoomFinder(sofa, f).fillAt(120, 200, 1, 59);
    return r ? r.area.data.reduce((n, v) => n + v, 0) / (290 * 287) : 0;
  };
  const m2 = (290 * 287) / 59 ** 2;
  check('a fill stops at a sofa', past({}) < 0.7, past({}).toFixed(2));
  const printed = past({ areas: [{ x: 120, y: 150, m2 }] });
  check('…and goes on past it when the plan prints a bigger room', printed > 0.85 && printed < 1.05, printed.toFixed(2));
  const small = past({ areas: [{ x: 120, y: 150, m2: m2 * 0.6 }] });
  check('…not when the size printed is this side of it', small < 0.7, small.toFixed(2));
  const other = past({ areas: [{ x: 120, y: 150, m2 }], marks: [{ x: 120, y: 150 }, { x: 305, y: 200 }] });
  check('…nor into another room’s label', other < 0.7, other.toFixed(2));
}

console.log(errors.length ? `errors: ${errors.join('; ')}` : 'errors: none');
if (errors.length) process.exitCode = 1;
