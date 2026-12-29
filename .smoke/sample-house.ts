// The app's own sample house (44 x 28 ft bungalow, new build, 8 ft ceilings)
// measured for every trade, in feet as drawn. What the floor plan can't show
// is written out and marked "assumed".
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const M = 0.3048;
const SF = M * M;
export const CEIL = 8;
let n = 0;
const id = () => `h${++n}`;
type P = [number, number];
const pt = ([x, y]: P) => ({ x, y });

export const len = (purpose: string, pts: P[], over: Any = {}, heightFt = CEIL): Any => ({
  id: id(), kind: 'length', purpose, label: purpose, points: pts.map(pt), createdAt: 1, wallHeightM: heightFt * M,
  totalMeters: pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0) * M, ...over,
});
/** A run of so many feet, drawn straight. */
export const run = (purpose: string, ft: number, over: Any = {}) => len(purpose, [[0, 0], [ft, 0]], over);
export const rect = (purpose: string | undefined, x1: number, y1: number, x2: number, y2: number, over: Any = {}): Any => ({
  id: id(), kind: 'ceiling', purpose, label: purpose ?? 'ceiling', createdAt: 1, points: ([[x1, y1], [x2, y1], [x2, y2], [x1, y2]] as P[]).map(pt),
  areaM2: (x2 - x1) * (y2 - y1) * SF, perimeterM: 2 * (x2 - x1 + y2 - y1) * M, ...over,
});
export const count = (tool: string, tag: Any, many: number, at: P = [20, 15]): Any => ({
  id: id(), kind: 'count', label: 'x', countAs: 'none', createdAt: 1, tools: { [tool]: tag }, points: Array.from({ length: many }, (_, i) => ({ x: at[0] + i * 3, y: at[1] })),
});
const opening = (openType: string, sf: number, assignedTo: string | null): Any => ({ id: id(), kind: 'opening', openType, label: 'o', point: { x: 0, y: 0 }, sfM2: sf * SF, assignedTo, createdAt: 1 });
export const page = (items: Any[]): Any => [{ pageNum: 1, items, defaultHeightM: CEIL * M, deduct: true }];

/** Rooms, wall face to wall face. */
export const ROOMS: [string, number, number, number, number][] = [
  ['Living room', 7.25, 7.25, 26.82, 23.02], ['Kitchen', 7.25, 23.38, 26.82, 34.75], ['Bedroom 1', 27.18, 7.25, 38.62, 19.02],
  ['Bedroom 2', 38.98, 7.25, 50.75, 19.02], ['Hall', 27.18, 19.38, 50.75, 23.02], ['Bath', 27.18, 23.38, 36.02, 34.75], ['Primary bedroom', 36.38, 23.38, 50.75, 34.75],
];
const W = 4; // windows 4 ft high (assumed)
const D = 6.67;
/** [kind, wide, rooms it opens on]; outside ones have one. */
export const OPENINGS: ['door' | 'window', number, string[]][] = [
  ['window', 6, ['Living room']], ['window', 4, ['Bedroom 1']], ['window', 4, ['Bedroom 2']], ['window', 4, ['Kitchen']], ['window', 2, ['Bath']], ['window', 5, ['Primary bedroom']],
  ['window', 4, ['Living room']], ['window', 4, ['Kitchen']], ['window', 4, ['Bedroom 2']], ['window', 4, ['Primary bedroom']],
  ['door', 3, ['Living room']], ['door', 3, ['Kitchen']],
  ['door', 3, ['Living room', 'Hall']], ['door', 3, ['Living room', 'Kitchen']], ['door', 2.5, ['Hall', 'Bath']], ['door', 2.67, ['Hall', 'Primary bedroom']], ['door', 2.67, ['Bedroom 1', 'Hall']], ['door', 2.67, ['Bedroom 2', 'Hall']],
];
const sfOf = (o: (typeof OPENINGS)[number]) => o[1] * (o[0] === 'door' ? D : W);

export const roomArea = ([label, x1, y1, x2, y2]: (typeof ROOMS)[number], over: Any = {}): Any => ({
  id: id(), kind: 'area', label, floorAreaM2: (x2 - x1) * (y2 - y1) * SF, perimeterM: 2 * (x2 - x1 + y2 - y1) * M, wallHeightM: CEIL * M,
  wallAreaM2: 2 * (x2 - x1 + y2 - y1) * CEIL * SF, cutouts: [], createdAt: 1, ...over,
});

/** Paint: every room's walls and ceiling, baseboard, doors and windows. */
export function paintPages() {
  const rooms = ROOMS.map((r) => roomArea(r));
  const faces = OPENINGS.flatMap((o) => o[2].map((r, i) => [o, rooms.find((x) => x.label === r)!.id, i] as const));
  const items = [...rooms, ...ROOMS.map((r) => rect(undefined, r[1], r[2], r[3], r[4]))];
  // The far side of an inside door comes off the other room's wall; it isn't a second door.
  const offs = faces.map(([o, room, i]) => ({ ...opening(i ? 'slider' : o[0], sfOf(o), room) }));
  const base = rooms.reduce((s, r) => s + r.perimeterM / M, 0) - OPENINGS.filter((o) => o[0] === 'door').reduce((s, o) => s + o[1] * o[2].length, 0);
  return page([...items, ...offs, run('trim', base)]);
}
/** Walls & Ceilings: outside walls (board one side), partitions, ceilings. */
export function wallPages(outside: string, partition: string) {
  const outer = len('wall', [[7, 7], [51, 7], [51, 35], [7, 35], [7, 7]], { tools: { walls: { type: outside } } });
  const p = (a: P, b: P) => len('wall', [a, b], { sides: 2, tools: { walls: { type: partition } } });
  const inner = [p([27, 7.25], [27, 34.75]), p([7.25, 23.2], [50.75, 23.2]), p([27, 19.2], [50.75, 19.2]), p([38.8, 7.25], [38.8, 19.2]), p([36.2, 23.2], [36.2, 34.75])];
  const by = [inner[0], inner[1], inner[1], inner[1], inner[2], inner[2]];
  let k = 0;
  const offs = OPENINGS.map((o) => opening(o[0], sfOf(o), o[2].length === 1 ? outer.id : by[k++].id));
  return page([outer, ...inner, ...offs, ...ROOMS.map((r) => rect(undefined, r[1], r[2], r[3], r[4]))]);
}
/** Flooring: vinyl plank everywhere but the bath; tile there and on the
 *  three tub walls (assumed 5 x 2.6 ft tub, 6 ft of tile above it). */
export function floorPages(codes: { plank: string; tile: string; wall: string }) {
  const rooms = ROOMS.map((r) => roomArea(r, { tools: { flooring: { code: r[0] === 'Bath' ? codes.tile : codes.plank } } }));
  const offs = OPENINGS.filter((o) => o[0] === 'door').map((o) => opening('door', sfOf(o), rooms.find((x) => x.label === o[2].at(-1))!.id));
  return page([...rooms, ...offs, len('tilewall', [[0, 0], [2.6, 0], [2.6, 5], [0, 5]], { tools: { flooring: { code: codes.wall } } }, 6)]);
}

/** Electrical: the plan's 20 outlets, and what this house needs besides
 *  (assumed: counter and outside GFCIs, lights, switches, basement). */
export function electricalPages(d: (code: string) => string, w: (code: string) => string) {
  const has: [string, number][] = [['R', 21], ['GFI', 5], ['RNG', 1], ['DRY', 1], ['S', 9], ['S3', 4], ['L', 13], ['FAN', 1], ['SM', 5], ['PNL', 1]];
  const home = (wire: string, ft: number, breaker?: string) => run('homerun', ft, { tools: { electrical: { wire: w(wire), ...(breaker ? { breaker } : {}) } } });
  return page([
    ...has.map(([c, k]) => count('electrical', { device: d(c) }, k)),
    ...Array.from({ length: 5 }, () => home('W-1', 30, 'el-baf')), ...Array.from({ length: 4 }, () => home('W-1', 30)), ...Array.from({ length: 3 }, () => home('W-2', 30)),
    home('W-3', 25), home('W-4', 25), run('circuit', 380, { tools: { electrical: { wire: w('W-1') } } }), run('circuit', 60, { tools: { electrical: { wire: w('W-2') } } }),
  ]);
}
/** Plumbing: one bath, kitchen and laundry over a basement (pipe assumed). */
export function plumbingPages(f: (code: string) => string, p: (code: string) => string, all: boolean) {
  const has: [string, number][] = [['WC', 1], ['LAV', 1], ['TUB', 1], ['KS', 1], ['DW', 1], ['WM', 1], ['FR', 1], ['HB', 2], ['VTR', 1], ...((all ? [['WH', 1], ['G', 1], ['FD', 1]] : []) as [string, number][])];
  const r = (purpose: string, ft: number, pipe: string) => run(purpose, ft, { tools: { plumbing: { pipe: p(pipe) } } });
  return page([
    ...has.map(([c, k]) => count('plumbing', { fixture: f(c) }, k)),
    r('coldwater', 30, 'P-2'), r('coldwater', 60, 'P-1'), r('hotwater', 25, 'P-2'), r('hotwater', 40, 'P-1'), r('drain', 25, 'D-3'), r('drain', 30, 'D-1'), r('vent', 35, 'D-1'), r('vent', 14, 'D-3'),
    ...(all ? [r('underslab', 30, 'U-1'), r('gaspipe', 35, 'G-2')] : []),
  ]);
}
/** HVAC: furnace, cooling, a trunk each way down the basement (assumed). */
export function hvacPages(x: (code: string) => string) {
  const has: [string, number][] = [['F', 1], ['AC', 1], ['SR', 11], ['RG', 4], ['T', 1]];
  const duct = (purpose: string, ft: number, size: number[]) => run(purpose, ft, { tools: { hvac: { size } } });
  return page([...has.map(([c, k]) => count('hvac', { item: x(c) }, k)), duct('supplyduct', 36, [16, 8]), duct('returnduct', 28, [20, 8]), duct('supplyduct', 60, [6]), run('lineset', 25), run('condensate', 10)]);
}
/** Concrete: a full basement under it (assumed; the plan shows none). */
export const concretePages = () => page([run('footing', 146), run('concwall', 146), rect('slab', 0, 0, 43.17, 27.17)]);
/** Exterior: a plain 6/12 gable roof with 1 ft overhangs (assumed). */
export function exteriorPages() {
  const walls = len('siding', [[0, 0], [44.5, 0], [44.5, 28.5], [0, 28.5], [0, 0]], {}, 9);
  const offs = OPENINGS.filter((o) => o[2].length === 1).map((o) => opening(o[0], sfOf(o), walls.id));
  const gable = rect('sidingarea', 0, 0, 28.5, 7.125 / 2);
  return page([walls, ...offs, gable, { ...gable, id: id() },
    rect('roof', -1, -1, 45.5, 14.25), rect('roof', -1, 14.25, 45.5, 29.5),
    len('eave', [[-1, -1], [45.5, -1]]), len('eave', [[-1, 29.5], [45.5, 29.5]]), len('ridge', [[-1, 14.25], [45.5, 14.25]]),
    ...([[-1, -1, 14.25], [-1, 14.25, 29.5], [45.5, -1, 14.25], [45.5, 14.25, 29.5]] as const).map(([x, a, b]) => len('rake', [[x, a], [x, b]])),
    run('soffit', 161), run('fascia', 161), run('gutter', 93)]);
}
