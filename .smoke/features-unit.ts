/* Logic checks for the research-round features (taxes by province, margin
 * pricing, paint codes, materials, scale safety…). Run: node features-unit.mjs */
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

import { taxRowsFor, loadBusiness, saveBusiness, PROVINCES } from '../app/src/invoice/business';
import { marginFromMarkup, markupFromMargin } from '../app/src/tools/paint/priceBook';
import { areaLabelsFromLines, printedAreaInRoom } from '../app/src/pdf/areaLabels';
import { computeGroups, computeQuote, pageTotals } from '../app/src/tools/paint/quote';
import { ONTARIO_DEFAULTS } from '../app/src/tools/paint/priceBook';
import { nextPaintCode, loadPaintCodes, paintCodeOf, savePaintCodes, withPaintCode, type PaintCode } from '../app/src/tools/paint/paintCodes';
import { migrateMeasurements } from '../app/src/tools/migrate';
import type { Measurement } from '../app/src/measure/measureStore';
import { gallonsFor, packSizes, paintOrder, paintOrderText } from '../app/src/tools/paint/materials';
import { loadProposal, saveProposal, scopeLines, taxPhrase, unitPrices, DEFAULT_EXCLUSIONS } from '../app/src/tools/paint/proposal';

const errors: string[] = [];
export const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) errors.push(name);
};
const onRate = (p: Parameters<typeof taxRowsFor>[0]) =>
  Math.round(taxRowsFor(p).filter((r) => r.on).reduce((s, r) => s + r.rate, 0) * 100000) / 1000;

// ---- taxes by province ----
check('Ontario: HST 13%', onRate('ON') === 13 && taxRowsFor('ON')[0].label === 'HST');
check('Nova Scotia: HST 14% (since Apr 2025)', onRate('NS') === 14);
check('NB / NL / PE: HST 15%', onRate('NB') === 15 && onRate('NL') === 15 && onRate('PE') === 15);
check('Alberta: GST 5% only', onRate('AB') === 5 && taxRowsFor('AB').length === 1);
check('Quebec: GST 5% + QST 9.975%', onRate('QC') === 14.975);
check('BC: GST on, PST row present but off', onRate('BC') === 5 && taxRowsFor('BC').some((r) => r.label === 'PST' && !r.on));
check('every province has tax rows', PROVINCES.every(([p]) => taxRowsFor(p).length > 0));
check('rows are fresh copies (editing one invoice can’t change the table)', taxRowsFor('ON') !== taxRowsFor('ON'));

// ---- business profile ----
store.clear();
check('no profile yet → Ontario, blank', loadBusiness().province === 'ON' && loadBusiness().name === '');
saveBusiness({ ...loadBusiness(), name: 'Smith Painting', taxNumber: '123456789 RT0001', province: 'NS' });
check('profile persists', loadBusiness().name === 'Smith Painting' && loadBusiness().province === 'NS');
localStorage.setItem('pt:v1:business', JSON.stringify({ name: 'X', province: 'ZZ' }));
check('unknown province in storage falls back to Ontario', loadBusiness().province === 'ON');

// ---- markup vs margin ----
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
check('30% markup = 23.08% profit margin', Math.abs(marginFromMarkup(0.3) - 0.230769) < 1e-5);
check('30% margin needs a 42.86% markup', Math.abs(markupFromMargin(0.3) - 0.428571) < 1e-5);
check('25% markup = 20% margin (research example)', near(marginFromMarkup(0.25), 0.2));
check('margin ↔ markup round-trips', [0, 0.1, 0.2, 0.35, 0.5, 0.8].every((m) => near(marginFromMarkup(markupFromMargin(m)), m)));
check('impossible 100% margin is capped, not infinite', Number.isFinite(markupFromMargin(1)) && markupFromMargin(1) === markupFromMargin(0.95));
check('negative margin is treated as 0', markupFromMargin(-0.2) === 0);

// ---- printed room areas ----
const ln = (str: string, x: number, y: number, h = 6) => ({ str, x, y, w: str.length * h * 0.5, h });
const labels = areaLabelsFromLines([
  ln('OFFICE 245 SF', 100, 100),
  ln('Bedroom 12,4 m2', 300, 100),
  ln('1,250 SQ FT', 500, 100),
  ln('TOTAL FLOOR AREA 2,400 SF', 100, 400),
  ln('GROSS 300 m²', 100, 450),
  ln('KITCHEN 14.5 m²', 700, 100),
  ln('SCALE 1:100', 700, 300),
]);
const m2Of = (t: string) => labels.find((l) => l.text.startsWith(t))?.m2 ?? -1;
check('reads "245 SF" as 22.8 m²', Math.abs(m2Of('245') - 22.76) < 0.01);
check('reads European "12,4 m2"', Math.abs(m2Of('12,4') - 12.4) < 1e-9);
check('reads "1,250 SQ FT" with a thousands comma', Math.abs(m2Of('1,250') - 116.13) < 0.01);
check('reads "14.5 m²"', Math.abs(m2Of('14.5') - 14.5) < 1e-9);
check('skips TOTAL / GROSS figures and scale notes', labels.length === 4, labels.map((l) => l.text).join(' | '));
const schedule = areaLabelsFromLines([ln('101 12.0 m2', 50, 50), ln('102 9.5 m2', 50, 58), ln('103 7.0 m2', 50, 66)]);
check('area-schedule columns (3+ stacked) are ignored', schedule.length === 0);
// a 100×100 px room at 1 pt/px with its label inside; a second label outside
const mask = { data: new Uint8Array(200 * 200), width: 200, height: 200, pointsPerPixel: 1 };
for (let y = 10; y < 110; y++) for (let x = 10; x < 110; x++) mask.data[y * 200 + x] = 1;
const inRoom = { text: '20 m2', m2: 20, x: 60, y: 60, w: 20, h: 6 };
const outRoom = { text: '15 m2', m2: 15, x: 160, y: 60, w: 20, h: 6 };
// the label's own ink is a hole in the fill
for (let y = 57; y <= 63; y++) for (let x = 50; x <= 70; x++) mask.data[y * 200 + x] = 0;
const hit = printedAreaInRoom([inRoom, outRoom], mask, { x: 30, y: 30 });
check('finds the label inside the fill, even when its ink is a hole', hit?.label === inRoom && hit.rooms === 1);
const leak = printedAreaInRoom([inRoom, { ...outRoom, x: 90 }], mask, { x: 30, y: 30 });
check('two labels in one fill → rooms = 2 (leak signal)', leak?.rooms === 2);
check('no label in the fill → null', printedAreaInRoom([outRoom], mask, { x: 30, y: 30 }) === null);

// ---- paint codes ----
const pt1: PaintCode = { id: 'a', code: 'PT-1', product: 'Regal Select', colour: 'Chantilly Lace', sheen: 'Eggshell' };
const pt2: PaintCode = { id: 'b', code: 'PT-2', product: 'Aura', colour: 'Hale Navy', sheen: 'Satin' };
check('next code skips taken tags', nextPaintCode([pt1, { ...pt2, code: 'pt-3' }]) === 'PT-2' && nextPaintCode([]) === 'PT-1');
store.clear();
savePaintCodes('proj', [pt1, { ...pt2, sheen: 'Shiny' as never }]);
const reloaded = loadPaintCodes('proj');
check('codes persist per project; unknown sheen → Eggshell', reloaded.length === 2 && reloaded[1].sheen === 'Eggshell' && loadPaintCodes('other').length === 0);
// Saved the pre-v0.9.1 way (m.paintCode): loading moves it to m.tools.paint.
const items: Measurement[] = migrateMeasurements([
  { id: 'w1', kind: 'length', purpose: 'wall', label: 'Hall', points: [], totalMeters: 10, wallHeightM: 2.5, paintCode: 'a', createdAt: 1 },
  { id: 'w2', kind: 'length', purpose: 'wall', label: 'Den', points: [], totalMeters: 6, wallHeightM: 2.5, paintCode: 'b', createdAt: 2 },
  { id: 'c1', kind: 'ceiling', label: 'Ceiling', points: [], areaM2: 20, perimeterM: 18, paintCode: 'a', createdAt: 3 },
  { id: 't1', kind: 'length', purpose: 'trim', label: 'Base', points: [], totalMeters: 12, createdAt: 4 },
  { id: 'w3', kind: 'length', purpose: 'wall', label: 'Gone', points: [], totalMeters: 4, wallHeightM: 2.5, paintCode: 'deleted', createdAt: 5 },
  { id: 'd1', kind: 'opening', label: 'D1', openType: 'door', point: { x: 0, y: 0 }, sfM2: 2, assignedTo: null, createdAt: 6 },
]);
check('old paint codes move to tools.paint on load', items.every((m) => !('paintCode' in m)) && paintCodeOf(items[0]) === 'a' && paintCodeOf(items[2]) === 'a' && !items[3].tools);
const pages = [{ pageNum: 1, items, defaultHeightM: 2.4, deduct: true }];
const byCode = computeGroups(pages, ONTARIO_DEFAULTS, 'code', undefined, [pt1, pt2]);
const total = computeQuote(pageTotals(items, 2.4, true), ONTARIO_DEFAULTS).totalPrice;
const sum = byCode.reduce((s, g) => s + g.totalPrice, 0);
check('per-code groups sum exactly to the quote total', Math.abs(sum - total) < 1e-6, `${sum.toFixed(2)} vs ${total.toFixed(2)}`);
check('groups: PT-1, PT-2, then No paint code', byCode.map((g) => g.title.split(' ·')[0]).join(',') === 'PT-1,PT-2,No paint code', byCode.map((g) => g.title).join(' | '));
// The 2 m² door isn't placed: it comes off all 50 m² of wall, so 1 m² off the hall's 25.
check('PT-1 holds the hall walls (less their share of the door) and the ceiling', Math.abs(byCode[0].walls.qty - 24 * 10.7639) < 1e-6 && Math.abs(byCode[0].ceilings.qty - 20 * 10.7639) < 1e-6);
check('a deleted code falls back to No paint code (with trim + door deduction)', byCode[2].detail === '2 measurements' && byCode[2].trim.qty > 0);

// ---- doors & frames ----
const withOpenings: Measurement[] = [
  ...items,
  { id: 'd2', kind: 'opening', label: 'D2', openType: 'door', point: { x: 0, y: 0 }, sfM2: 2, assignedTo: 'w1', createdAt: 7 },
  { id: 'n1', kind: 'opening', label: 'W1', openType: 'window', point: { x: 0, y: 0 }, sfM2: 1.4, assignedTo: 'w2', createdAt: 8 },
  { id: 's1', kind: 'opening', label: 'S1', openType: 'slider', point: { x: 0, y: 0 }, sfM2: 3.7, assignedTo: null, createdAt: 9 },
];
const pagesO = [{ pageNum: 1, items: withOpenings, defaultHeightM: 2.4, deduct: true }];
const totalsO = pageTotals(withOpenings, 2.4, true);
check('counts 2 doors + 1 window (sliders are prefinished)', totalsO.doorCount === 2 && totalsO.windowCount === 1);
const off = computeQuote(totalsO, ONTARIO_DEFAULTS);
check('off by default: no door line, price unchanged', !ONTARIO_DEFAULTS.doorsFrames && off.items.cost === 0);
const pbOn = { ...ONTARIO_DEFAULTS, doorsFrames: true };
const on = computeQuote(totalsO, pbOn);
const expectCost = 2 * (pbOn.doorRate + pbOn.frameRate) + 1 * pbOn.windowRate;
check('on: 2 × (door + frame) + 1 window, with markup', Math.abs(on.items.cost - expectCost) < 1e-9 && Math.abs(on.totalPrice - off.totalPrice - expectCost * (1 + pbOn.margin)) < 1e-6);
for (const grouping of ['project', 'page', 'room', 'code'] as const) {
  const gs = computeGroups(pagesO, pbOn, grouping, undefined, [pt1, pt2]);
  const s = gs.reduce((t, g) => t + g.totalPrice, 0);
  check(`${grouping} groups still sum to the total with doors on`, Math.abs(s - on.totalPrice) < 1e-6, `${s.toFixed(2)} vs ${on.totalPrice.toFixed(2)}`);
}
const rooms = computeGroups(pagesO, pbOn, 'room');
check('a door assigned to a wall is priced in that wall\'s group', rooms.find((g) => g.id === 'w1')?.items.doors === 1);
check('the unassigned door lands in "Not tied to a room"', rooms.find((g) => g.id.endsWith('-rest'))?.items.doors === 1);

// ---- symbol counts ----
const counted: Measurement[] = [
  ...withOpenings,
  { id: 'k1', kind: 'count', label: 'Door tags', points: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }], countAs: 'door', createdAt: 10 },
  { id: 'k2', kind: 'count', label: 'Win tags', points: [{ x: 4, y: 4 }], countAs: 'window', createdAt: 11 },
  { id: 'k3', kind: 'count', label: 'Lights', points: [{ x: 5, y: 5 }, { x: 6, y: 6 }], countAs: 'none', createdAt: 12 },
];
const totalsC = pageTotals(counted, 2.4, true);
check('counts priced as doors / windows add to the door and window counts', totalsC.doorCount === 5 && totalsC.windowCount === 2, `${totalsC.doorCount} doors, ${totalsC.windowCount} windows`);
check('a tally-only count changes nothing else', totalsC.netWallM2 === totalsO.netWallM2 && totalsC.ceilingM2 === totalsO.ceilingM2);
const onC = computeQuote(totalsC, pbOn);
const pagesC = [{ pageNum: 1, items: counted, defaultHeightM: 2.4, deduct: true }];
for (const grouping of ['project', 'page', 'room', 'code'] as const) {
  const gs = computeGroups(pagesC, pbOn, grouping, undefined, [pt1, pt2]);
  const s2 = gs.reduce((t, g) => t + g.totalPrice, 0);
  check(`${grouping} groups sum to the total with counted doors`, Math.abs(s2 - onC.totalPrice) < 1e-6, `${s2.toFixed(2)} vs ${onC.totalPrice.toFixed(2)}`);
}
const roomsC = computeGroups(pagesC, pbOn, 'room');
check('counted doors land in "Not tied to a room" (counts have no room)', roomsC.find((g) => g.id.endsWith('-rest'))?.items.doors === 4);
check('no group is made for a count itself', !roomsC.some((g) => g.id.startsWith('k')));

// ---- paint order ----
const ps = (g: number) => JSON.stringify(packSizes(g));
check('pack sizes: 13.2 gal → 2 pails + 4 cans → 3 pails', ps(13.2) === '{"pails":3,"cans":0}', ps(13.2));
check('pack sizes: 7.1 gal → 1 pail + 3 cans', ps(7.1) === '{"pails":1,"cans":3}', ps(7.1));
check('pack sizes: 0.4 gal → 1 can; 0 → nothing', ps(0.4) === '{"pails":0,"cans":1}' && ps(0) === '{"pails":0,"cans":0}');
check('gallons: 750 SF × 2 coats ÷ 375 × 1.10 = 4.4', Math.abs(gallonsFor(750, ONTARIO_DEFAULTS, false) - 4.4) < 1e-9);
check('gallons still computed in simple $/SF wall mode', gallonsFor(750, { ...ONTARIO_DEFAULTS, wallPricingMode: 'simple' }, false) > 0);
const codeGroups = computeGroups(pages, ONTARIO_DEFAULTS, 'code', undefined, [pt1, pt2]);
const order = paintOrder(codeGroups, [pt1, pt2], ONTARIO_DEFAULTS);
check('order: PT-1 (walls + ceilings), PT-2, untagged walls', order.map((l) => `${l.label}:${l.surfaces}`).join('|') === 'PT-1:walls + ceilings|PT-2:walls|Walls (no paint code):walls', order.map((l) => `${l.label}:${l.surfaces}`).join('|'));
const sf = (m2: number) => m2 * 10.7639;
check('PT-1 gallons = hall walls + ceiling', Math.abs(order[0].gallons - gallonsFor(sf(24), ONTARIO_DEFAULTS, false) - gallonsFor(sf(20), ONTARIO_DEFAULTS, false)) < 1e-9);
const twin = { ...pt2, id: 'c', code: 'PT-3', product: pt1.product, colour: pt1.colour, sheen: pt1.sheen };
const merged = paintOrder(computeGroups(pages.map((p) => ({ ...p, items: p.items.map((m) => (m.id === 'w2' ? withPaintCode(m, 'c') : m)) })), ONTARIO_DEFAULTS, 'code', undefined, [pt1, twin]), [pt1, twin], ONTARIO_DEFAULTS);
check('two codes with the same paint merge into one order line', merged[0].label === 'PT-1, PT-3' && merged.length === 2);
check('copyable text names product, colour, sheen and pack', paintOrderText(order, 'Job').includes('PT-1: Regal Select, Chantilly Lace, Eggshell —'));

// ---- proposal ----
check('tax phrase: ON', taxPhrase(taxRowsFor('ON')) === 'plus HST (13%)', taxPhrase(taxRowsFor('ON')));
check('tax phrase: QC lists both', taxPhrase(taxRowsFor('QC')) === 'plus GST (5%) and QST (9.975%)', taxPhrase(taxRowsFor('QC')));
check('tax phrase: BC skips the PST row that is off', taxPhrase(taxRowsFor('BC')) === 'plus GST (5%)', taxPhrase(taxRowsFor('BC')));
const up = unitPrices(ONTARIO_DEFAULTS);
const upOf = (l: string) => up.find((x) => x.label.startsWith(l))?.price ?? -1;
check('unit price: trim = $2.50 × 1.30', Math.abs(upOf('Additional trim') - 3.25) < 1e-9);
check('unit price: walls per SF matches the quote rate', Math.abs(upOf('Additional walls') - computeQuote({ ...pageTotals([], 2.4, true), netWallM2: 100 / 10.7639 }, ONTARIO_DEFAULTS).walls.price / 100) < 1e-9);
check('unit price: hour = $55 × 1.30', Math.abs(upOf('Extra work') - 71.5) < 1e-9);
const qOn = computeQuote(pageTotals(withOpenings, 2.4, true), pbOn);
const scope = scopeLines(qOn, pbOn, computeGroups(pagesO, pbOn, 'code', undefined, [pt1, pt2]), []);
check('scope: one line per paint code', scope.some((s) => s.startsWith('PT-1 · Regal Select')) && scope.some((s) => s.startsWith('PT-2')));
check('scope: doors and windows line', scope.includes('Doors and frames: 2 doors (both sides) and frames, 1 window casing'), scope.join(' | '));
const plain = scopeLines(qOn, pbOn, computeGroups(pagesO, pbOn, 'code', undefined, []), []);
check('scope without codes: walls / ceilings / trim lines', plain.some((s) => s.startsWith('Walls: ')) && plain.some((s) => s.startsWith('Ceilings: ')) && plain.some((s) => s.startsWith('Trim and baseboard: ')));
store.clear();
check('new project proposal starts from the defaults', loadProposal('p1').exclusions.length === DEFAULT_EXCLUSIONS.length && loadProposal('p1').showUnitPrices);
saveProposal('p1', { ...loadProposal('p1'), exclusions: ['Only this'], alternates: [{ id: 'a', text: 'Accent wall', amount: 250 }] });
check('proposal edits persist per project', loadProposal('p1').exclusions[0] === 'Only this' && loadProposal('p1').alternates[0].amount === 250 && loadProposal('p2').exclusions.length === DEFAULT_EXCLUSIONS.length);

console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
