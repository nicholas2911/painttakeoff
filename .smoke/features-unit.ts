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

console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
