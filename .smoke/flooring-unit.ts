/* Flooring & Tile estimate maths (tools/flooring/estimate.ts).
 *   node flooring-unit.mjs
 * Expected numbers are worked by hand from the starting price book. */
import { estimate, rollFill, takeoff } from '../app/src/tools/flooring/estimate';
import { FLOORING_DEFAULTS } from '../app/src/tools/flooring/priceBook';
import { describeFloorCodes, starterCodes, tidyCode, withFloorCode } from '../app/src/tools/flooring/floorCodes';
import { flooringTool } from '../app/src/tools/flooring';
import { paintTool } from '../app/src/tools/paint';
import { wallsTool } from '../app/src/tools/walls';
import { TOOLS, setActiveTool, setToolsInUse } from '../app/src/tools/registry';
import { choiceOf, listSections, measureChoices, sectionOf, toolKnows } from '../app/src/measure/choices';

let fails = 0;
const check = (name: string, ok: boolean, d = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d ? `  (${d})` : ''}`);
};
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;
const M = 0.3048; // m per ft
const M2 = 0.09290304; // m² per sq ft
const book = structuredClone(FLOORING_DEFAULTS);
// LVP-1 plank (wood base), T-1 floor tile 12×24 (membrane, tile base),
// CPT-1 carpet, SV-1 sheet vinyl (cove), T-2 wall tile 3×6 (backer).
const codes = starterCodes();
const id = (code: string) => codes.find((c) => c.code === code)!.id;

let n = 0;
const room = (sf: number, perimFt: number) => ({
  id: `r${++n}`,
  kind: 'area',
  label: `Room ${n}`,
  floorAreaM2: sf * M2,
  perimeterM: perimFt * M,
  wallHeightM: 8 * M,
  wallAreaM2: perimFt * 8 * M2,
  cutouts: [],
  createdAt: 1,
});
const floor = (sf: number, perimFt: number) => ({
  id: `f${++n}`,
  kind: 'ceiling',
  purpose: 'floor',
  label: `Floor ${n}`,
  points: [],
  areaM2: sf * M2,
  perimeterM: perimFt * M,
  createdAt: 1,
});
const tileWall = (ft: number, hFt: number) => ({
  id: `t${++n}`,
  kind: 'length',
  purpose: 'tilewall',
  label: `Tile wall ${n}`,
  points: [],
  totalMeters: ft * M,
  wallHeightM: hFt * M,
  createdAt: 1,
});
const wall = (ft: number) => ({ ...tileWall(ft, 8), purpose: 'wall', label: 'Wall' });
const door = (assignedTo: string | null, openType = 'door') => ({
  id: `o${++n}`,
  kind: 'opening',
  label: 'D1',
  openType,
  point: { x: 0, y: 0 },
  sfM2: 21 * M2,
  assignedTo,
  createdAt: 1,
});
const page = (items: unknown[]) => ({ pageNum: 1, items: items as never[], defaultHeightM: 8 * M, deduct: true });
const tagged = (m: unknown, code: string) => withFloorCode(m as never, code === 'none' ? 'none' : id(code)) as unknown;
const scope = (e: ReturnType<typeof estimate>, s: string) => e.scopes.find((x) => x.id === s);

// ---- 1. a 12 × 15 room, untagged: LVP-1 with wood base, one door ----
{
  const r = room(180, 54);
  const t = takeoff([page([r, door(r.id)])], codes, book);
  const a = t.areas[0];
  check('untagged room counts as the first floor finish (LVP-1)', a?.code.code === 'LVP-1');
  check('area 180 sq ft', near(a.areaSF, 180, 1e-4), String(a.areaSF));
  check('base edge: 54 ft less one 36 in. door = 51 ft', near(a.edgeFt, 51, 1e-4), String(a.edgeFt));
  check('one transition (one door on a floored page)', t.transitions === 1);
  const e = estimate(t, book);
  const hf = scope(e, 'plank')!;
  check('cartons: 180 × 1.10 = 198 → 10 × 20 sq ft at $70', hf.materials[0].qty === 10 && near(hf.materials[0].cost, 700), JSON.stringify(hf.materials[0]));
  check('no foam underlay (LVP-1 has none)', hf.materials.length === 1);
  check('install: 180 / 35 = 5.14 hr, $334.29', near(hf.labourHours, 180 / 35, 1e-6) && near(hf.labourCost, 334.29));
  check('hard flooring price 1,034.29 × 1.25 = $1,292.86', near(hf.price, 1292.86));
  const base = scope(e, 'base')!;
  check('wood base: 51 × 1.10 = 56.1 ft → 4 × 16 ft at $36', base.materials[0].qty === 4 && near(base.materials[0].cost, 144), JSON.stringify(base.materials[0]));
  check('base labour 51 / 25 = 2.04 hr, $132.60', near(base.labourHours, 2.04, 1e-6) && near(base.labourCost, 132.6));
  check('base price 276.60 × 1.25 = $345.75', near(base.price, 345.75));
  const tr = scope(e, 'transitions')!;
  check('transition: $28 + 1/3 hr ($21.67) → $62.09', near(tr.cost, 49.67) && near(tr.price, 62.09), `${tr.cost} ${tr.price}`);
  check('estimate total $1,700.70', near(e.price, 1700.7), String(e.price));
  check('bar numbers: 180 sq ft floor, 51 ft base', near(e.floorSF, 180, 1e-4) && near(e.baseFt, 51, 1e-4));
}

// ---- 2. carpet: 12 × 15 in one strip; pad, tack strip ----
{
  const r = tagged(room(180, 54), 'CPT-1');
  const t = takeoff([page([r])], codes, book);
  const roll = t.areas[0].roll!;
  check('12 × 15 room: one 12 ft strip, 15 ft + 6 in. trim → 16 ft', roll.strips === 1 && roll.stripFt === 16 && roll.seams === 0, JSON.stringify(roll));
  const c = scope(estimate(t, book), 'carpet')!;
  check('carpet: 16 ft of 12 ft roll at $37.33 = $597.28', c.materials[0].qty === 16 && near(c.materials[0].cost, 597.28), JSON.stringify(c.materials[0]));
  check('pad: 20 sq yd × 1.05 = 21 sq yd, $115.50', c.materials[1].qty === 21 && near(c.materials[1].cost, 115.5), JSON.stringify(c.materials[1]));
  check('tack strip: 54 ft / 4 → 14 pcs, $16.80', c.materials[2].qty === 14 && near(c.materials[2].cost, 16.8), JSON.stringify(c.materials[2]));
  check('no seam tape on a seamless room', !c.materials.some((m) => m.item === 'Seam tape'));
  check('labour 20 sq yd / 12 = 1.67 hr, $108.33', near(c.labourCost, 108.33));
  check('carpet cost $837.91', near(c.cost, 837.91), String(c.cost));
  check('carpet has no base (CPT-1 base none)', !scope(estimate(t, book), 'base'));
}

// ---- 3. strips run whichever way uses less roll ----
{
  const f = rollFill(300, 70, 12, 6)!; // 15 × 20
  check('15 × 20: 2 strips × 16 ft across the long side (32 ft, not 42)', f.strips === 2 && f.stripFt === 16 && f.linearFt === 32, JSON.stringify(f));
  check('…one 15 ft seam', f.seams === 1 && near(f.seamFt, 15, 1e-9));
  const sq = rollFill(100, 36, 12, 6)!; // rounder than a square: treated as 10 × 10
  check('a shape rounder than a square is laid as a square', near(sq.lengthFt, 10, 1e-9) && near(sq.widthFt, 10, 1e-9), JSON.stringify(sq));
  const t = takeoff([page([tagged(room(300, 70), 'CPT-1')])], codes, book);
  const c = scope(estimate(t, book), 'carpet')!;
  check('seam tape 15 ft at $0.60', c.materials.some((m) => m.item === 'Seam tape' && m.qty === 15 && near(m.cost, 9)));
}

// ---- 4. a bathroom: T-1 floor (drawn), T-2 tile wall (untagged) ----
{
  const t = takeoff([page([tagged(floor(40, 26), 'T-1'), tileWall(10, 8)])], codes, book);
  check('untagged tile wall counts as the first wall tile (T-2)', t.areas[1]?.code.code === 'T-2');
  check('tile wall area 10 × 8 = 80 sq ft', near(t.areas[1].areaSF, 80, 1e-4));
  check('drawn floor: whole perimeter is base (26 ft)', near(t.areas[0].edgeFt, 26, 1e-4));
  check('no doors: no transitions', t.transitions === 0);
  const e = estimate(t, book);
  const tl = scope(e, 'tile')!;
  const item = (s: string) => tl.materials.find((m) => m.item.startsWith(s));
  check('T-1: 44 sq ft → 3 cartons at $69.75', item('T-1')?.qty === 3 && near(item('T-1')!.cost, 209.25), JSON.stringify(item('T-1')));
  check('T-2: 88 sq ft → 9 cartons at $32.50', item('T-2')?.qty === 9 && near(item('T-2')!.cost, 292.5), JSON.stringify(item('T-2')));
  check('thinset: 40/45 + 80/95 = 1.73 → 2 bags, $56', item('Thinset')?.qty === 2 && near(item('Thinset')!.cost, 56));
  check('grout: 40/275 + 80/75 = 1.21 → 2 bags, $60', item('Grout')?.qty === 2 && near(item('Grout')!.cost, 60));
  check('backer: 88 / 15 → 6 sheets, $96', item('Cement backer')?.qty === 6 && near(item('Cement backer')!.cost, 96));
  check('membrane: 44 sq ft at $1.75 = $77', item('Uncoupling')?.qty === 44 && near(item('Uncoupling')!.cost, 77));
  check('tile materials $790.75', near(tl.materialCost, 790.75), String(tl.materialCost));
  check('tile labour: 3.33 + 10 + 2 + 0.67 hr = $1,040.00', near(tl.labourHours, 16, 1e-6) && near(tl.labourCost, 1040), `${tl.labourHours} ${tl.labourCost}`);
  check('tile quantity words', tl.qty === '40 sq ft floor, 80 sq ft wall', tl.qty);
  const base = scope(e, 'base')!;
  check('tile base: 26 × 1.1 = 28.6 → 29 pieces at $6', base.materials[0].qty === 29 && near(base.materials[0].cost, 174));
  check('bar: 40 sq ft floor, 80 sq ft tile wall', near(e.floorSF, 40, 1e-4) && near(e.wallSF, 80, 1e-4));
}

// ---- 5. sheet vinyl with cove base; sliders and windows ----
{
  const r = tagged(room(80, 36), 'SV-1'); // 8 × 10
  const t = takeoff([page([r, door((r as { id: string }).id, 'slider'), door((r as { id: string }).id, 'window')])], codes, book);
  check('a slider takes 72 in. off the base; a window nothing', near(t.areas[0].edgeFt, 30, 1e-4), String(t.areas[0].edgeFt));
  check('the slider is a transition, the window is not', t.transitions === 1);
  const e = estimate(t, book);
  const sv = scope(e, 'sheet')!;
  // 8 × 10: the 12 ft roll covers the 10 ft side, so one strip runs the
  // 8 ft way (9 ft with trim), not the 10 ft way (11 ft).
  check('sheet vinyl: one strip × 9 ft (8 ft + trim)', sv.materials[0].qty === 9, JSON.stringify(sv.materials[0]));
  check('adhesive: 9 × 12 / 9 = 12 sq yd', sv.materials[1].qty === 12);
  const base = scope(e, 'base')!;
  check('cove base comes in 120 ft rolls: 33 ft → 1 roll at $168', base.materials[0].qty === 1 && near(base.materials[0].cost, 168));
}

// ---- 6. None leaves a room out; no codes = left out and counted ----
{
  const t = takeoff([page([tagged(room(100, 40), 'none'), room(50, 30)])], codes, book);
  check('"None" room left out, not counted as unpriced', t.areas.length === 1 && t.unpriced === 0);
  const t2 = takeoff([page([room(100, 40), tileWall(5, 5)])], [], book);
  check('no finishes: both left out and counted', t2.areas.length === 0 && t2.unpriced === 2);
  check('…and the estimate is empty', estimate(t2, book).scopes.length === 0);
  const t3 = takeoff([page([wall(20)])], codes, book);
  check('wall runs are not flooring', t3.areas.length === 0 && t3.unpriced === 0);
}

// ---- 7. prep, foam, patterns ----
{
  const c = codes.map((x) => (x.code === 'LVP-1' ? { ...x, prep: true, underlay: 'foam' as const, pattern: 'herringbone' as const } : x));
  const t = takeoff([page([room(100, 40)])], c, book);
  const e = estimate(t, book);
  const prep = scope(e, 'prep')!;
  check('prep: 100 / 50 = 2 bags, 1 hr', prep.materials[0].qty === 2 && near(prep.labourHours, 1, 1e-9));
  const hf = scope(e, 'plank')!;
  check('herringbone waste 20%: 120 sq ft → 6 cartons', hf.materials[0].qty === 6);
  check('foam: 110 sq ft → 2 rolls of 100', hf.materials[1].qty === 2);
}

// ---- 8. finish codes ----
{
  check('five starter finishes, one for walls', codes.length === 5 && codes.filter((c) => c.use === 'wall').length === 1);
  const w = tidyCode({ ...codes[0], use: 'wall' });
  check('a wall finish is tile with no base and a tile underlay', w.kind === 'tile' && w.base === 'none' && w.underlay === 'none');
  const cp = tidyCode({ ...codes[0], kind: 'carpet' });
  check('carpet always gets pad', cp.underlay === 'pad');
  check('template words', describeFloorCodes(JSON.stringify(codes)) === 'floor finishes LVP-1, T-1, CPT-1, SV-1, T-2');
  const line = flooringTool.projectCardLine!(
    [{ items: [room(100, 40), tagged(room(50, 30), 'none'), floor(20, 18)] as never[], deduct: true }],
    8 * M,
    'imperial',
  );
  check('card line counts rooms and floors, not "None"', line === '120 sq ft of floor', String(line));
}

// ---- 9. three tools in use: each prices only its own choices ----
{
  check('registry has Paint, Walls & Ceilings, Flooring & Tile first', TOOLS.map((t) => t.id).slice(0, 3).join() === 'paint,walls,flooring');
  const f = floor(10, 10) as never;
  const tw = tileWall(5, 5) as never;
  const r = room(10, 10) as never;
  check('a floor is a "floor"', choiceOf(f) === 'floor');
  check('Paint does not price a floor or a tile wall', !toolKnows(paintTool, f) && !toolKnows(paintTool, tw));
  check('Walls & Ceilings does not either', !toolKnows(wallsTool, f) && !toolKnows(wallsTool, tw));
  check('Flooring prices floors, tile walls and rooms', toolKnows(flooringTool, f) && toolKnows(flooringTool, tw) && toolKnows(flooringTool, r));
  check('Flooring does not price a wall run', !toolKnows(flooringTool, wall(5) as never));
  setToolsInUse([paintTool, wallsTool, flooringTool]);
  setActiveTool('flooring');
  check('Flooring tab: Floor and Tile wall', measureChoices().map((c) => c.id).join() === 'floor,tilewall');
  check('the list gets a Flooring section', listSections().some((s) => s.id === 'floors' && s.label === 'Flooring'));
  check('a floor sits in it', sectionOf(f)?.id === 'floors');
  setActiveTool('paint');
  check('Paint tab unchanged', measureChoices()[0].id === 'wall');
  setToolsInUse([paintTool]);
}

// ---- stairs ----
{
  const stair = (code: string, more = {}) => ({ id: `s${++n}`, name: 'Stairs', code: id(code), steps: 12, widthFt: 3, runIn: 10, riseIn: 7, qty: 1, ...more });
  const run = (stairs: ReturnType<typeof stair>[], items: unknown[] = []) => { const t = takeoff([{ pageNum: 1, items: items as never[], defaultHeightM: 8 * M, deduct: true }], codes, book, stairs); return { t, e: estimate(t, book) }; };
  const line = (e: ReturnType<typeof run>['e'], what: RegExp) => e.scopes.flatMap((s) => [...s.materials.map((m) => ({ name: m.item, qty: m.qty })), ...s.labour.map((l) => ({ name: l.task, qty: l.qty }))]).find((l) => what.test(l.name))?.qty;
  // 12 steps of 10 + 7 + 1 = 18 in. = 18 ft up the stairs, 3 ft wide = 54 sq ft.
  const c = run([stair('CPT-1')]);
  check('carpet stairs: 54 sq ft, 18½ → 19 ft of roll', near(c.t.stairs[0].sf, 54) && c.t.stairs[0].linearFt === 19, JSON.stringify([c.t.stairs[0].sf, c.t.stairs[0].linearFt]));
  check('…12 steps of work, no edges, pad and tack strip', line(c.e, /^Cover steps, carpet/) === 12 && line(c.e, /Stair edge/) === undefined && line(c.e, /pad/) === Math.ceil((54 / 9) * 1.05) && line(c.e, /Tack/) === (2 * 36) / 4);
  check('four 3 ft flights come off a 12 ft roll side by side, five take two cuts', run([stair('CPT-1', { qty: 4 })]).t.stairs[0].linearFt === 19 && run([stair('CPT-1', { qty: 5 })]).t.stairs[0].linearFt === 38);
  check('wider than the roll: two strips each', run([stair('CPT-1', { widthFt: 14 })]).t.stairs[0].linearFt === 38);
  const p = run([stair('LVP-1')]);
  check('plank stairs: 36 ft of edge, 54 sq ft + 10% in cartons of 20', line(p.e, /Stair edge/) === 36 && line(p.e, /LVP-1.*carton/) === 3 && line(p.e, /^Cover steps, plank/) === 12);
  check('…and the flat-floor work doesn’t count them', line(p.e, /Install boxed/) === undefined);
  const both = run([stair('LVP-1')], [room(200, 60)]);
  check('with a room: cartons for both together', line(both.e, /LVP-1.*carton/) === Math.ceil((254 * 1.1) / 20) && near(line(both.e, /Install boxed/)!, 200));
  check('no stairs: nothing changes', JSON.stringify(estimate(takeoff([{ pageNum: 1, items: [room(200, 60)] as never[], defaultHeightM: 8 * M, deduct: true }], codes, book), book).scopes.map((s) => s.id)) === JSON.stringify(['plank', 'base']));
  check('a finish that’s gone: the first floor finish', takeoff([], codes, book, [{ ...stair('CPT-1'), code: 'gone' }]).stairs[0].code.code === codes[0].code);
  check('no floor finishes left: none', takeoff([], codes.filter((x) => x.use === 'wall'), book, [stair('CPT-1')]).stairs.length === 0);
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
if (fails) process.exitCode = 1;
