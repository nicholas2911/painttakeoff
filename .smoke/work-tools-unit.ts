/* v0.8.8 work tools: copy measurements to other pages (scale follows the
 * target page, openings follow their room) and the crew work order
 * (quantities match the quote, no prices).
 *   node work-tools-unit.mjs */
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};

import { copyMeasurements } from '../app/src/measure/copyPages';
import type { Measurement } from '../app/src/measure/measureStore';
import { workOrder } from '../app/src/tools/paint/workOrder';
import { paintCodeOf } from '../app/src/tools/paint/paintCodes';
import { computeGroups } from '../app/src/tools/paint/quote';
import { ONTARIO_DEFAULTS } from '../app/src/tools/paint/priceBook';

const errors: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) errors.push(name);
};
const near = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

const H = 2.4384;
const items: Measurement[] = [
  { id: 'r1', kind: 'area', label: 'Kitchen', floorAreaM2: 12, perimeterM: 14, wallHeightM: H, wallAreaM2: 14 * H, cutouts: [{ areaM2: 1, kind: 'flood' }], tools: { paint: { code: 'c1' } }, createdAt: 1 },
  { id: 'w1', kind: 'length', purpose: 'wall', label: 'Hall', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], totalMeters: 5, wallHeightM: H, createdAt: 2 },
  { id: 'c1', kind: 'ceiling', label: 'Ceiling 1', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], areaM2: 9, perimeterM: 12, createdAt: 3 },
  { id: 't1', kind: 'length', purpose: 'trim', label: 'Base', points: [{ x: 0, y: 0 }, { x: 50, y: 0 }], totalMeters: 3, createdAt: 4 },
  { id: 'd1', kind: 'opening', label: 'D1', openType: 'door', point: { x: 5, y: 5 }, sfM2: 1.95, assignedTo: 'r1', createdAt: 5 },
  { id: 'o2', kind: 'opening', label: 'W1', openType: 'window', point: { x: 6, y: 6 }, sfM2: 1.4, assignedTo: 'gone', createdAt: 6 },
  { id: 'k1', kind: 'count', label: 'Doors', points: [{ x: 1, y: 1 }, { x: 2, y: 2 }], countAs: 'door', createdAt: 7 },
];

// ---- copy at the same scale ----
const same = copyMeasurements(items, 40, 40);
check('same scale: same count', same.length === items.length);
check('every copy has a new id', same.every((m, i) => m.id !== items[i].id) && new Set(same.map((m) => m.id)).size === same.length);
const room = same[0] as Extract<Measurement, { kind: 'area' }>;
check('same scale: sizes unchanged', room.floorAreaM2 === 12 && room.perimeterM === 14 && (same[1] as any).totalMeters === 5);
const door = same[4] as Extract<Measurement, { kind: 'opening' }>;
check('door follows its room’s copy', door.assignedTo === room.id);
check('opening tied to a missing room goes page-wide', (same[5] as any).assignedTo === null);
check('labels and paint codes kept', room.label === 'Kitchen' && paintCodeOf(room) === 'c1');
check('points are copies, not shared', (same[1] as any).points[0] !== (items[1] as any).points[0]);

// ---- copy onto a page at half the scale (1:100 → 1:200: everything twice the size) ----
const half = copyMeasurements(items, 40, 20);
const r2 = half[0] as Extract<Measurement, { kind: 'area' }>;
check('other scale: lengths ×2', near((half[1] as any).totalMeters, 10) && near((half[3] as any).totalMeters, 6));
check('other scale: areas ×4', near(r2.floorAreaM2, 48) && near((half[2] as any).areaM2, 36) && near(r2.cutouts[0].areaM2, 4));
check('other scale: room walls follow the perimeter', near(r2.perimeterM, 28) && near(r2.wallAreaM2, 28 * H));
check('other scale: opening sizes stay real-world', (half[4] as any).sfM2 === 1.95);
check('no scale on either side: copied as is', (copyMeasurements(items, null, null)[0] as any).floorAreaM2 === 12);

// ---- work order ----
const pb = { ...ONTARIO_DEFAULTS };
const pages = [
  { pageNum: 2, items, defaultHeightM: H, deduct: true },
  { pageNum: 3, items: same, defaultHeightM: H, deduct: true },
];
const codes = [{ id: 'c1', code: 'PT-1', product: 'Regal', colour: 'White', sheen: 'Eggshell' as const }];
const wo = workOrder(pages, pb, (n) => `Sheet A-${n}`, codes);
check('one section per sheet', wo.sheets.length === 2 && wo.sheets[0].label === 'Sheet A-2');
const kitchen = wo.sheets[0].rows.find((r) => r.name === 'Kitchen');
check('room row has its paint code', kitchen?.code === 'PT-1' && kitchen?.kind === 'Room');
check('trim row is trim', wo.sheets[0].rows.find((r) => r.name === 'Base')?.kind === 'Trim');
const groups = computeGroups(pages, pb, 'room', (n) => `Sheet A-${n}`, codes);
const gWalls = groups.reduce((s, g) => s + g.walls.qty, 0);
check('wall total matches the quote’s per-room breakdown', near(wo.total.wallsSF, gWalls, 1e-6), `${wo.total.wallsSF.toFixed(2)} vs ${gWalls.toFixed(2)}`);
check('ceiling + trim totals match', near(wo.total.ceilingSF, groups.reduce((s, g) => s + g.ceilings.qty, 0), 1e-6) && near(wo.total.trimLF, groups.reduce((s, g) => s + g.trim.qty, 0), 1e-6));
const gHours = groups.reduce((s, g) => s + g.walls.hours + g.ceilings.hours + g.trim.hours, 0);
check('hours match the quote', gHours > 0 && near(wo.total.hours, gHours, 1e-6), `${wo.total.hours.toFixed(2)} vs ${gHours.toFixed(2)}`);
check('nothing in the work order is a price', !JSON.stringify(wo).match(/price|cost|\$/i));

if (errors.length) {
  console.log(`\n${errors.length} FAILED`);
  process.exit(1);
}
console.log('\nALL PASS');
