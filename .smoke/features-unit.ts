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

import { taxRowsFor, loadBusiness, saveBusiness, PROVINCES } from '../app/src/quote/business';
import { marginFromMarkup, markupFromMargin } from '../app/src/quote/priceBook';
import { areaLabelsFromLines, printedAreaInRoom } from '../app/src/pdf/areaLabels';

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

console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
