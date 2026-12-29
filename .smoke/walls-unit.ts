/* Walls & Ceilings estimate maths (tools/walls/estimate.ts).
 *   node walls-unit.mjs
 * Expected numbers are worked by hand from the starting price book. */
import { estimate, stockLength, takeoff } from '../app/src/tools/walls/estimate';
import { WALLS_DEFAULTS } from '../app/src/tools/walls/priceBook';
import { starterTypes, withCeilingType, withWallType } from '../app/src/tools/walls/wallTypes';
import { wallsTool } from '../app/src/tools/walls';
import { TOOLS, choiceDef, setActiveTool, setToolsInUse } from '../app/src/tools/registry';
import { paintTool } from '../app/src/tools/paint';
import { choicesFor, listSections, measureChoices, sectionOf } from '../app/src/measure/choices';

let fails = 0;
const check = (name: string, ok: boolean, d = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d ? `  (${d})` : ''}`);
};
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;
const M = 0.3048; // m per ft
const M2 = 0.09290304; // m² per sq ft
// The hours below are worked by hand at these speeds.
const book = { ...structuredClone(WALLS_DEFAULTS), hangWallPerHr: 4, hangCeilingPerHr: 3 };
book.finishSFHr[4] = 100;
const types = starterTypes(); // A wood 2×4, B wood 2×6 thermal, C steel 3⅝ sound; GYP-1 board, ACT-1 2×4 grid

let n = 0;
const wall = (ft: number, hFt: number, extra: Record<string, unknown> = {}, pts?: { x: number; y: number }[]) => ({
  id: `w${++n}`,
  kind: 'length',
  purpose: 'wall',
  label: `w${n}`,
  points: pts ?? [{ x: 0, y: 0 }, { x: ft, y: 0 }],
  totalMeters: ft * M,
  wallHeightM: hFt * M,
  createdAt: 1,
  ...extra,
});
const opening = (sf: number, assignedTo: string | null, openType = 'door') => ({
  id: `o${++n}`,
  kind: 'opening',
  label: 'D1',
  openType,
  point: { x: 0, y: 0 },
  sfM2: sf * M2,
  assignedTo,
  createdAt: 1,
});
const page = (items: unknown[], deduct = true) => ({ pageNum: 1, items: items as never[], defaultHeightM: 8 * M, deduct });
const typed = (m: unknown, id: string) => withWallType(m as never, id) as unknown;

// ---- 1. one 20 ft × 8 ft partition, type A (the default) ----
{
  const t = takeoff([page([wall(20, 8)])], types, book);
  const q = t.walls[0];
  check('untagged wall counts as the first type (A)', q?.type.code === 'A');
  check('face area 160 sq ft', near(q.faceSF, 160), String(q.faceSF));
  check('studs: 20 ft @ 16 in. = 15 + 1 = 16, 8 ft stock', q.studs[8] === 16, JSON.stringify(q.studs));
  check('plates: 3 × 20 ft = 60 ft', near(q.plateFt, 60));
  const e = estimate(t, book);
  const fr = e.scopes.find((s) => s.id === 'framing')!;
  check('framing: 18 studs (16 + 10% waste) at $6.80', fr.materials[0].qty === 18 && near(fr.materials[0].cost, 122.4), JSON.stringify(fr.materials[0]));
  check('framing: 5 plates, 16 ft, at $13.60', fr.materials[1].qty === 5 && near(fr.materials[1].cost, 68));
  check('framing: 2.5 hr at $65', near(fr.labourHours, 2.5) && near(fr.labourCost, 162.5));
  check('framing cost $352.90', near(fr.cost, 352.9), String(fr.cost));
  const bd = e.scopes.find((s) => s.id === 'board')!;
  check('board: 160 × 1.12 / 48 → 4 sheets 4×12 at $24', bd.materials[0].qty === 4 && near(bd.materials[0].cost, 96), JSON.stringify(bd.materials[0]));
  check('board: 1 box of screws', bd.materials[1].qty === 1 && near(bd.materials[1].cost, 28));
  check('board: hang 3.33 boards / 4 per hr = 0.83 hr', near(bd.labourHours, 160 / 48 / 4, 1e-4) && near(bd.labourCost, 54.17));
  check('board cost $178.17', near(bd.cost, 178.17), String(bd.cost));
  const fi = e.scopes.find((s) => s.id === 'finishing')!;
  check('finishing: 1 roll tape, 1 pail mud, 1 bead', fi.materials.map((m) => m.qty).join() === '1,1,1', fi.materials.map((m) => m.qty).join());
  check('finishing: Level 4 at 100 sq ft/hr = 1.6 hr', near(fi.labourHours, 1.6) && near(fi.labourCost, 104));
  check('finishing cost $140.50', near(fi.cost, 140.5));
  check('no insulation or grid on a plain partition', !e.scopes.some((s) => s.id === 'insulation' || s.id === 'grid'));
  check('cost $671.57', near(e.cost, 671.57), String(e.cost));
  check('price = scopes marked up 25%, to the cent', near(e.price, e.scopes.reduce((s, x) => s + x.price, 0), 1e-9) && near(e.price, 671.57 * 1.25, 0.02), String(e.price));
  check('markup line = price − cost', near(e.markupAmount, e.price - e.cost, 1e-9));
  check('totals: 4 sheets, 18 studs', e.sheets === 4 && e.studs === 18);
}

// ---- 2. both sides, 2 layers, a door placed on it ----
{
  const twoLayer = { ...types, walls: types.walls.map((t) => (t.code === 'A' ? { ...t, layers: 2 as const } : t)) };
  const w = wall(10, 8, { sides: 2 });
  const t = takeoff([page([w, opening(21, w.id)])], twoLayer, book);
  const q = t.walls[0];
  check('both sides: gross 2 × 80 = 160', near(q.grossSF, 160));
  check('door comes off both faces: 42', near(q.openingsSF, 42));
  check('face 118, board 2 layers 236', near(q.faceSF, 118) && near(q.boardSF, 236));
  check('door adds 2 jamb studs: 8 + 1 + 2 = 11', q.studs[8] === 11, JSON.stringify(q.studs));
  check('framing and plates count once on a two-sided wall', near(q.runFt, 10) && near(q.plateFt, 30));
}

// ---- 3. an unplaced window is shared by the page's walls (one face) ----
{
  const a = wall(12.5, 8); // 100 sq ft, A
  const b = typed(wall(37.5, 8), 'wt-b'); // 300 sq ft, B insulated
  const t = takeoff([page([a, b, opening(20, null, 'window')])], types, book);
  const qa = t.walls.find((x) => x.type.code === 'A')!;
  const qb = t.walls.find((x) => x.type.code === 'B')!;
  check('shared by face area: A takes 5', near(qa.openingsSF, 5), String(qa.openingsSF));
  check('…B takes 15', near(qb.openingsSF, 15));
  check('B insulation 300 − 15 = 285', near(qb.insulSF, 285), String(qb.insulSF));
  const e = estimate(t, book);
  const ins = e.scopes.find((s) => s.id === 'insulation')!;
  check('thermal batts 285 sq ft at $0.75', ins.materials[0].qty === 285 && near(ins.materials[0].cost, 213.75));
  check('install 285 / 150 = 1.9 hr', near(ins.labourHours, 1.9));
}

// ---- 4. small openings stay in; a page without deductions keeps them all ----
{
  const w = wall(20, 8);
  const small = { ...book, minDeductSF: 15 };
  check('opening under the minimum stays in the board', near(takeoff([page([w, opening(10, w.id)])], types, small).walls[0].openingsSF, 0));
  check('…one over it comes off', near(takeoff([page([w, opening(21, w.id)])], types, small).walls[0].openingsSF, 21));
  check('page set not to deduct: nothing comes off', near(takeoff([page([w, opening(21, w.id)], false)], types, book).walls[0].openingsSF, 0));
}

// ---- 5. a corner run: studs per segment ----
{
  const L = wall(20, 8, {}, [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]);
  check('two 10 ft legs: (8 + 1) × 2 = 18 studs', takeoff([page([L])], types, book).walls[0].studs[8] === 18);
}

// ---- 6. steel studs, to the deck ----
{
  const steel = { ...types, walls: types.walls.map((t) => (t.code === 'C' ? { ...t, extraHeightIn: 24 } : t)) };
  const t = takeoff([page([typed(wall(20, 8), 'wt-c')])], steel, book);
  const q = t.walls[0];
  check('24 in. past the ceiling: 10 ft studs', q.studs[10] === 16, JSON.stringify(q.studs));
  check('…and 20 × 10 = 200 sq ft of board', near(q.boardSF, 200));
  check('steel: track top and bottom = 40 ft', near(q.plateFt, 40));
  const e = estimate(t, book);
  const fr = e.scopes.find((s) => s.id === 'framing')!;
  check('track in 10 ft pieces: 40 × 1.1 / 10 → 5', fr.materials.find((m) => m.item.includes('track'))?.qty === 5);
  check('steel frames at 10 ft/hr: 2 hr', near(fr.labourHours, 2));
  const bd = e.scopes.find((s) => s.id === 'board')!;
  check('Type X board line', bd.materials[0].item.startsWith('⅝ in. Type X'));
  check('steel screws: 200 × 1.75 = 350 → 1 box', bd.materials[1].qty === 1);
  check('sound batts to the deck: 20 × 10 = 200 sq ft', near(e.scopes.find((s) => s.id === 'insulation')!.materials[0].qty, 200));
}

// ---- 7. rooms: board and finishing, no framing; ceilings by type ----
{
  const room = {
    id: 'r1',
    kind: 'area',
    label: 'Office',
    floorAreaM2: 100 * M2,
    perimeterM: 40 * M,
    wallHeightM: 8 * M,
    wallAreaM2: 320 * M2,
    cutouts: [],
    createdAt: 1,
  };
  const t1 = takeoff([page([room])], types, book);
  check('room walls: 40 × 8 = 320 sq ft as type A', near(t1.walls[0].faceSF, 320) && t1.walls[0].rooms === 1);
  check('…but no framing', near(t1.walls[0].runFt, 0) && Object.keys(t1.walls[0].studs).length === 0);
  check('a room has no ceiling until one is picked', t1.ceilings.length === 0);
  const t2 = takeoff([page([withCeilingType(room as never, 'ct-act')])], types, book);
  const c = t2.ceilings[0];
  check('room ceiling picked: ACT-1, 100 sq ft, 40 ft edge', c?.type.code === 'ACT-1' && near(c.areaSF, 100) && near(c.edgeFt, 40));
  const g = estimate(t2, book).scopes.find((s) => s.id === 'grid')!;
  const q = (s: string) => g.materials.find((m) => m.item.startsWith(s))?.qty;
  check('2×4 tile: 110 / 8 → 14 tiles → 2 cartons', q('Ceiling tile 2×4') === 2);
  check('mains: 100 × .25 × 1.1 / 12 → 3', q('Main runner') === 3);
  check('4 ft tees: 100 × .125 × 1.1 → 14', q('Cross tee, 4') === 14);
  check('no 2 ft tees on a 2×4 grid', q('Cross tee, 2') === undefined);
  check('wall angle: 44 / 10 → 5', q('Wall angle') === 5);
  check('hangers: 100 / 16 → 7', q('Hanger') === 7);
  check('grid labour 100 / 50 = 2 hr', near(g.labourHours, 2));
}

// ---- 8. ceilings drawn with Ceiling: first ceiling type; decks and siding left out ----
{
  const ceiling = { id: 'c1', kind: 'ceiling', label: 'c1', points: [], areaM2: 200 * M2, perimeterM: 60 * M, createdAt: 1 };
  const deck = { id: 'd1', kind: 'ceiling', purpose: 'deck', label: 'd1', points: [], areaM2: 300 * M2, perimeterM: 70 * M, createdAt: 1 };
  const siding = wall(30, 10, { purpose: 'siding', id: 's1' });
  const t = takeoff([page([ceiling, deck, siding, opening(15, 's1', 'window')])], types, book);
  check('ceiling counts as GYP-1, 200 sq ft', t.ceilings.length === 1 && t.ceilings[0].type.code === 'GYP-1' && near(t.ceilings[0].areaSF, 200));
  check('decks, siding and openings on siding are not walls', t.walls.length === 0);
  const e = estimate(t, book);
  const bd = e.scopes.find((s) => s.id === 'board')!;
  check('ceiling board: 200 × 1.12 / 48 → 5 sheets', bd.materials[0].qty === 5 && bd.materials[0].item.startsWith('½ in. ceiling'));
  check('ceilings hang at 3 boards/hr', near(bd.labourHours, 200 / 48 / 3, 1e-4));
}

// ---- 9. no types: left out and counted ----
{
  const t = takeoff([page([wall(10, 8), { id: 'c2', kind: 'ceiling', label: 'c', points: [], areaM2: 5, perimeterM: 9, createdAt: 1 }])], { walls: [], ceilings: [] }, book);
  check('walls and ceilings left out when the project has no types', t.unpricedWalls === 1 && t.unpricedCeilings === 1 && t.walls.length === 0);
  check('nothing to price → no scopes, $0', estimate(t, book).scopes.length === 0 && estimate(t, book).price === 0);
}

// ---- 10. stud stock and the tool's definition ----
check('stock lengths 8 → 8, 8.5 → 9, 13 → 14, 17 → 18', [stockLength(8), stockLength(8.5), stockLength(13), stockLength(17)].join() === '8,9,14,18');
check('Walls & Ceilings is a built tool', TOOLS.some((t) => t.id === 'walls'));
check('it shares Paint\'s Wall and Ceiling (measure once)', wallsTool.measureChoices.map((c) => c.id).join() === 'wall,ceiling' && choiceDef('wall') === wallsTool.measureChoices[0]);
check('it keeps wall types per project', wallsTool.projectKeyPrefixes.join() === 'pt:v1:walltypes:');
check('it does not price counts', wallsTool.pricesCounts === false);
{
  const line = wallsTool.projectCardLine!([{ items: [wall(20, 8), wall(10, 8)] as never[], deduct: true }], 8 * M, 'imperial');
  check('card line from wall runs: 30 ft of wall', /^30\b.* of wall$/.test(line ?? ''), line ?? 'null');
}

// ---- 11. two tools in use: the tab decides the choices, the list keeps every section ----
{
  setToolsInUse([paintTool, wallsTool]);
  const trim = wall(12, 8, { purpose: 'trim' });
  const siding = wall(12, 8, { purpose: 'siding' });
  setActiveTool('walls');
  check('Walls tab: step bar choices are Wall and Ceiling', measureChoices().map((c) => c.id).join() === 'wall,ceiling');
  check('…a trim run still shows Trim as what it is', choicesFor(trim as never).join() === 'wall,trim', choicesFor(trim as never).join());
  check('…the list keeps Paint\'s Outside section', listSections().map((g) => g.id).join() === 'outside' && sectionOf(siding as never)?.id === 'outside');
  setActiveTool('paint');
  check('Paint tab: its own choices again', choicesFor(trim as never).join() === 'wall,trim,siding,fascia,soffit');
  setToolsInUse([paintTool]);
}

// ---- 12. high walls take longer ----
{
  const lines = (items: unknown[], b = book) => estimate(takeoff([page(items)], types, b), b).scopes.flatMap((s) => s.labour);
  const hours = (l: { hours: number }[]) => l.reduce((s, x) => s + x.hours, 0);
  const flat = { ...book, high: { ...book.high, extra: 0, topExtra: 0 } };
  const at = (ft: number, b = book) => hours(lines([wall(20, ft)], b));
  check('10 ft is still a usual wall', near(at(10), at(10, flat), 1e-9) && !lines([wall(20, 10)]).some((l) => /high/.test(l.task)));
  check('11 ft: a quarter more time, all of it', near(at(11), at(11, flat) * 1.25, 1e-9), String(at(11)));
  check('16 ft: half as much again', near(at(16), at(16, flat) * 1.5, 1e-9));
  check('each on its own', near(hours(lines([wall(20, 8), wall(20, 11), wall(20, 16)])), at(8) + at(11) + at(16), 1e-9));
  const hi = wall(30, 12);
  const named = lines([wall(20, 8), hi, opening(20, hi.id)]);
  const hang = named.filter((l) => /^Hang/.test(l.task));
  check('a door comes off the wall it’s in', near(hang[0].qty * 48, 160) && near(hang[1].qty * 48, 30 * 12 - 20), JSON.stringify(hang.map((l) => l.qty * 48)));
  const loose = takeoff([page([wall(20, 8), wall(20, 12), opening(40, null)])], types, book).walls[0];
  check('a loose door comes off each its share', near(loose.high.faceSF[0], 160 - 16) && near(loose.high.faceSF[1], 240 - 24), JSON.stringify(loose.high.faceSF));
  const big = takeoff([page([wall(20, 8), (() => { const w = wall(2, 12); return w; })()].flatMap((w) => (w.totalMeters < 1 ? [w, opening(100, w.id)] : [w])))], types, book).walls[0];
  check('…and the parts always add up', near(big.high.faceSF.reduce((s, x) => s + x, 0), big.faceSF, 1e-9) && big.high.faceSF.every((x) => x >= 0));
  check('the materials don’t change', JSON.stringify(estimate(takeoff([page([wall(20, 16)])], types, book), book).scopes.map((s) => s.materialCost)) === JSON.stringify(estimate(takeoff([page([wall(20, 16)])], types, flat), flat).scopes.map((s) => s.materialCost)));
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
if (fails) process.exitCode = 1;
