/* Comparing two versions of a sheet, dot by dot and word by word.
 *   node plan-changes-unit.mjs */
import { compareInk, findShift, movedBy, patches, spotsFrom, touches, wordChanges, type Ink } from '../app/src/pdf/planChanges';
import type { PageWord } from '../app/src/pdf/countText';
import type { Measurement } from '../app/src/measure/measureStore';

let fails = 0;
const check = (n: string, ok: boolean, d = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); };
const W = 1200, H = 900;
type Line = [number, number, number, number];
const sheet = (lines: Line[], dx = 0, dy = 0, border = true): Ink => {
  const px = new Uint8Array(W * H);
  const put = (x: number, y: number) => { if (x >= 0 && y >= 0 && x < W && y < H) px[y * W + x] = 2; };
  const rect = ([x, y, w, h]: Line, ox: number, oy: number) => { for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) put(x + i + ox, y + j + oy); };
  for (const l of lines) rect(l, dx, dy);
  if (border) for (const l of [[10, 10, W - 20, 2], [10, H - 12, W - 20, 2], [10, 10, 2, H - 20], [W - 12, 10, 2, H - 20]] as Line[]) rect(l, 0, 0);
  return { px, w: W, h: H };
};
// A house: outside walls, inside walls at uneven places, some doors.
const house: Line[] = [[200, 200, 700, 3], [200, 650, 700, 3], [200, 200, 3, 450], [897, 200, 3, 450], [430, 200, 3, 280], [430, 480, 210, 3], [640, 300, 3, 350], [700, 420, 197, 3], [510, 560, 60, 3], [250, 330, 90, 3]];
const spots = (a: Ink, b: Ink, words: ReturnType<typeof wordChanges> = []) => { const s = findShift(a, b); return { ...s, spots: spotsFrom(compareInk(a, b, s.dx, s.dy, 1), W, H, 1, words) }; };

let r = spots(sheet(house), sheet(house));
check('the same sheet: nothing changed', r.dx === 0 && r.dy === 0 && r.spots.length === 0);
r = spots(sheet(house), sheet([...house, [760, 500, 80, 3]]));
check('a new wall: one place, added, right where it is', r.spots.length === 1 && r.spots[0].kind === 'new' && r.spots[0].x < 760 && r.spots[0].x + r.spots[0].w > 840, JSON.stringify(r.spots));
r = spots(sheet(house), sheet(house.slice(0, -1)));
check('a wall gone: one place, taken out', r.spots.length === 1 && r.spots[0].kind === 'gone', JSON.stringify(r.spots));
r = spots(sheet(house), sheet(house.map((l) => (l[0] === 640 ? [652, 300, 3, 350] : l)) as Line[]));
check('a wall moved over: one place, changed', r.spots.length === 1 && r.spots[0].kind === 'both', JSON.stringify(r.spots));
r = spots(sheet(house), sheet(house, 1, 0, true));
check('a hair of a shift isn’t a change', r.spots.length === 0, JSON.stringify(r));
for (const [dx, dy] of [[37, -22], [-90, 14], [5, 3], [0, 60]]) {
  r = spots(sheet(house), sheet([...house, [760, 500, 80, 3]], dx, dy));
  check(`the drawing moved ${dx}, ${dy} inside its border: found, and only the new wall shows`, r.dx === dx && r.dy === dy && r.spots.length === 1 && r.spots[0].kind === 'new', JSON.stringify(r));
}
const dust = new Uint8Array(W * H);
for (let i = 0; i < 40; i++) dust[(i * 7919 * 13) % dust.length] = 2;
check('single stray dots are dust', patches(dust, W, H, 2).length === 0);
const lots = Array.from({ length: 300 }, (_, i): Line => [30 + (i % 25) * 45, 30 + Math.floor(i / 25) * 70, 12, 6]);
r = spots(sheet(house), sheet([...house, ...lots]));
check('hundreds of changes become places you can go through', r.spots.length > 0 && r.spots.length <= 40, `${r.spots.length}`);

// ---- words ----
const word = (s: string, cx: number, cy: number): PageWord => ({ s, cx, cy, hx: s.length * 2.5, hy: 4 });
const a = [word('2x6 @ 16"', 300, 300), word('KITCHEN', 500, 400), word("12'-0\"", 700, 200)];
check('same words: nothing', wordChanges(a, a, 0, 0).length === 0);
let w = wordChanges(a, [word('2x8 @ 16"', 300, 300), a[1], a[2]], 0, 0);
check('one figure changed: was, and is now', w.length === 1 && w[0].was[0] === '2x6 @ 16"' && w[0].now[0] === '2x8 @ 16"');
w = wordChanges(a, [word('2x6', 292, 300), word('@ 16"', 308, 300), a[1], a[2]], 0, 0);
check('the same words cut in other pieces: no change', w.length === 0, JSON.stringify(w));
w = wordChanges(a, [...a.map((x) => ({ ...x, cx: x.cx + 40, cy: x.cy - 9 })), word('PANTRY', 600, 500)], 40, -9);
check('words that moved with the drawing are the same; a new one shows', w.length === 1 && w[0].now[0] === 'PANTRY' && !w[0].was.length, JSON.stringify(w));
const s = spotsFrom(new Uint8Array(W * H), W, H, 1, wordChanges(a, [word('2x8 @ 16"', 300, 300), a[1], a[2]], 0, 0));
check('a changed figure is a place even when the dots look alike', s.length === 1 && s[0].kind === 'both' && s[0].was[0] === '2x6 @ 16"');
check('it takes in the line changed beside it', spotsFrom(compareInk(sheet(house), sheet([...house, [285, 306, 40, 3]]), 0, 0, 1), W, H, 1, wordChanges(a, [word('2x8 @ 16"', 300, 300), a[1], a[2]], 0, 0)).length === 1);

// ---- measured there ----
const box = { x: 100, y: 100, w: 50, h: 50 };
const m = (x: object) => ({ id: 'm', label: 'm', createdAt: 1, ...x }) as unknown as Measurement;
check('a wall through it', touches(m({ kind: 'length', points: [{ x: 0, y: 120 }, { x: 300, y: 125 }] }), box) && !touches(m({ kind: 'length', points: [{ x: 0, y: 90 }, { x: 300, y: 90 }] }), box));
check('a floor around it, or cut by it, not one beside it', touches(m({ kind: 'ceiling', points: [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 400 }, { x: 0, y: 400 }] }), box) && touches(m({ kind: 'ceiling', points: [{ x: 120, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 400 }, { x: 120, y: 400 }] }), box) && !touches(m({ kind: 'ceiling', points: [{ x: 200, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 400 }] }), box));
check('a door and a count', touches(m({ kind: 'opening', point: { x: 110, y: 140 } }), box) && touches(m({ kind: 'count', points: [{ x: 1, y: 1 }, { x: 149, y: 149 }] }), box) && !touches(m({ kind: 'count', points: [{ x: 1, y: 1 }] }), box));
check('a room', touches(m({ kind: 'area', maskRect: { qx: 140, qy: 140, qw: 90, qh: 90 } }), box) && !touches(m({ kind: 'area' }), box));
const there = movedBy(m({ kind: 'length', points: [{ x: 1, y: 2 }], totalMeters: 4 }), 10, -5) as { points: { x: number; y: number }[]; totalMeters: number };
check('moving a measurement keeps its size', there.points[0].x === 11 && there.points[0].y === -3 && there.totalMeters === 4);
check('a room and a door move too', (movedBy(m({ kind: 'area', maskRect: { qx: 1, qy: 1, qw: 9, qh: 9 } }), 3, 4) as { maskRect: { qx: number } }).maskRect.qx === 4 && (movedBy(m({ kind: 'opening', point: { x: 1, y: 1 } }), 3, 4) as { point: { y: number } }).point.y === 5);

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
if (fails) process.exitCode = 1;
