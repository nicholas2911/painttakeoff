import { readSheetFile, parseCsv } from '../app/src/sheetFile';
import { changesFrom, costOf, guessColumns, itemsOf, ItemSearch, monthsOld, newSupplier, offersFor, perOf, perUnit, priceOf, sourceOf, withCosts, withoutCost, type Buy, type Cost } from '../app/src/suppliers';

const errors: string[] = [];
const check = (n: string, ok: boolean, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const named = (b: BlobPart, name: string) => Object.assign(new Blob([b]), { name });

// ---- reading files ----
const table = [
  ['Smith Supply Ltd. price list'], [],
  ['Item #', 'Description', 'UOM', 'List Price', 'Your Net'],
  ['00123', 'NMD90 14/2 WHT 150M', 'RL', 180.5, 98.4252],
  ['A-77', 'RECEPT DUPLEX 15A TR WHT & "SAFE"', 'EA', 3.1, 1.89],
  ['B9', 'BREAKER 1P 15A', 'EA', 20, 9.75],
  ['X1', 'Not for sale', 'EA', '', ''],
];
const xlsx = (globalThis as unknown as { makeXlsx(sheets: Record<string, unknown[][]>): ArrayBuffer }).makeXlsx({ Notes: [['Terms'], ['Net 30']], Prices: table });
const sheets = await readSheetFile(named(xlsx, 'list.xlsx'));
check('reads an Excel file with two sheets', sheets.map((s) => s.name).join() === 'Notes,Prices', JSON.stringify(sheets.map((s) => [s.name, s.rows.length])));
const rows = sheets[1].rows;
check('…words, codes with leading zeros, & and quotes, and numbers', rows[2][0] === '00123' && rows[3][1] === 'RECEPT DUPLEX 15A TR WHT & "SAFE"' && rows[2][4] === 98.4252, JSON.stringify(rows[2]));
const cols = guessColumns(rows);
check('finds the columns, and your net price over the list price', JSON.stringify(cols) === JSON.stringify({ code: 0, name: 1, unit: 2, price: 4 }), JSON.stringify(cols));
const items = itemsOf(rows, cols);
check('items are the rows with a price', items.length === 3 && items[0].code === '00123' && items[0].price === 98.4252);

const csv = 'Code;Description;Unité;Prix\r\n001;"Fil 14/2; blanc";RL;"98,43 $"\r\n002;Boîte;EA;"1 234,50 $"\r\n';
const fr = await readSheetFile(named(csv, 'liste.csv'));
const frItems = itemsOf(fr[0].rows, guessColumns(fr[0].rows));
check('reads a Quebec CSV: semicolons, quotes, comma decimals', frItems.length === 2 && frItems[0].price === 98.43 && frItems[0].code === '001' && frItems[1].price === 1234.5, JSON.stringify(frItems));
const old = await readSheetFile(named(Uint8Array.from([...'Code,Description,Price\nA,Bo'].map((c) => c.charCodeAt(0)).concat(0xee, ...[...'te,2.50\n'].map((c) => c.charCodeAt(0)))), 'old.csv'));
check('…and an old Windows one (î)', old[0].rows[1][1] === 'Boîte', String(old[0].rows[1][1]));
check('a comma inside quotes and a new line stay in the cell', JSON.stringify(parseCsv('a,"b, ""c""\nd",e')) === JSON.stringify([['a', 'b, "c"\nd', 'e']]));
check('prices as people write them', priceOf('$1,234.50') === 1234.5 && priceOf('12,75 $') === 12.75 && priceOf('1.234,50') === 1234.5 && priceOf('1,234') === 1234 && Number.isNaN(priceOf('Call')) && Number.isNaN(priceOf('')) && priceOf('.09') === 0.09);
const says = async (b: BlobPart, name: string) => { try { await readSheetFile(named(b, name)); return ''; } catch (e) { return (e as Error).message; } };
check('says what to do with a PDF, an old .xls, a broken file and an empty one', /PDF/.test(await says('x', 'a.pdf')) && /\.xls/.test(await says('x', 'a.xls')) && /can’t? read|isn’t an Excel/.test(await says(xlsx.slice(0, 400), 'a.xlsx')) && /no table/.test(await says('', 'a.csv')));
// A file made to hurt: names that would write onto every object.
const evil = await readSheetFile(named('__proto__,Description,Price\n__proto__,constructor,5\n', 'evil.csv'));
const evilItems = itemsOf(evil[0].rows, guessColumns(evil[0].rows));
new ItemSearch(evilItems).find('constructor', 3);
check('a hostile file changes nothing of the app’s', (({}) as Record<string, unknown>).polluted === undefined && Object.keys(Object.prototype).length === 0);

// ---- how many in one ----
const P: [string, string, string, string, number | null][] = [
  ['ft', 'RL', 'NMD90 14/2 WHT 150M', '', 492.13], ['ft', 'EA', "14/2 NMD 75' coil", '', 75], ['ft', 'FT', 'anything', '', 1], ['ft', 'MFT', 'THHN 12', '', 1000],
  ['ft', 'M', 'THHN 12', '', null], ['ft', 'MTR', 'PEX 1/2', '', 3.28084], ['ft', 'EA', 'PEX 1/2 in x 100 ft', '', 100],
  ['sheet', 'EA', 'Gypsum 1/2 4x12', '', 1], ['sheet', 'MSF', 'Gypsum 1/2 4x8', '', 31.25], ['sheet', 'LIFT', 'Gypsum', '', null],
  ['gallon', 'EA', 'Eggshell 3.78L', '', 1], ['gallon', 'PL', 'Eggshell 18.9 L', '', 4.99], ['gallon', 'EA', 'Eggshell 5 gal', '', 5],
  ['sq ft', 'CTN', 'LVP Oak 23.64 SF/ctn', '', 23.64], ['sq ft', 'SQ', 'Shingles', '', 100], ['sq ft', 'BDL', 'Shingles', '', null],
  ['each', 'EA', 'Breaker', '', 1], ['each', 'BX', 'Wire nuts 100/box', '', 100], ['each', 'BX', 'Screws', '', null], ['each', 'PAIL', 'Mud 17L', 'Mud pail', 1], ['each', 'C', 'Straps', '', null],
  ['m³', 'M3', '20 MPa', '', 1], ['kg', 'KG', '10M bar', '', 1],
];
for (const [ours, unit, name, mine, want] of P) { const got = perOf(ours, { unit, name }, mine); check(`one “${name}” (${unit}) in ${ours}: ${want ?? 'asked'}`, got === null ? want === null : want !== null && Math.abs(got - want) < 0.01, String(got)); }
check('$98.4252 for 492.13 ft is $0.2 a foot', perUnit(98.4252, 492.13) === 0.2);

// ---- matching ----
const search = new ItemSearch(items);
check('14/2 NMD90 finds the wire', search.find('14/2 NMD90', 1)[0]?.item.code === '00123');
check('Duplex receptacle finds RECEPT DUPLEX', search.find('Duplex receptacle', 1)[0]?.item.code === 'A-77');
check('part of a word finds it too', search.find('break', 1)[0]?.item.code === 'B9');
const big = Array.from({ length: 20000 }, (_, i) => ({ code: `C${i}`, name: `Part ${i} ${['steel', 'copper', 'pvc'][i % 3]} ${i % 97}/2 elbow`, unit: 'EA', price: 1 + (i % 50) }));
const t0 = performance.now();
const s2 = new ItemSearch(big);
for (let i = 0; i < 60; i++) s2.find(`copper elbow ${i}/2 part`, 6);
check('20,000 items stay quick', performance.now() - t0 < 1500, `${Math.round(performance.now() - t0)} ms`);

// ---- what a new file changes ----
const buy = (path: string, price: number | null, unit = 'each'): Buy => ({ tool: 'electrical', toolName: 'Electrical', path, name: path, group: '', unit, price });
const { changes, missing } = changesFrom(
  [{ tool: 'electrical', path: 'w', code: '00123', per: 492.13 }, { tool: 'electrical', path: 'r', code: 'A-77', per: 1 }, { tool: 'electrical', path: 'gone', code: 'ZZ', per: 1 }, { tool: 'x', path: 'y', code: 'B9', per: 1 }],
  items, [buy('w', 0.19, 'ft'), buy('r', 0.5), buy('gone', 4)],
);
check('new prices, and a big jump is flagged', changes.length === 2 && changes[0].price === 0.2 && !changes[0].odd && changes[1].odd);
check('an item missing from the file is reported, not zeroed', missing.length === 1 && missing[0].path === 'gone');

// ---- found in the big audit of 0.14.2 ----
check('per 100 and per 1000 are asked, not taken as one', perOf('each', { unit: 'C', name: 'DUP RECEPT 15A' }, 'Duplex receptacle') === null && perOf('each', { unit: 'M', name: 'WIRE NUT' }, 'Lamp') === null && perOf('pail', { unit: 'pail', name: 'MUD' }, 'Mud pail') === 1);
check('Quebec prices to three decimals', priceOf('0,985') === 0.985 && priceOf('1.234,567') === 1234.567 && priceOf('1,234') === 1234 && priceOf('2,985', true) === 2.985 && priceOf('1.234,50 $') === 1234.5);
{
  const cols = { code: 0, name: 1, unit: 2, price: 3 };
  const one = (...p: string[]) => itemsOf([['Code', 'Description', 'Unit', 'Price'], ...p.map((x, i) => [`A${i}`, 'Thing', 'EA', x])], cols).map((x) => x.price).join();
  check('…the rest of the column says which "2,985" is', one('2,985', '12,75') === '2.985,12.75' && one('2,985', '12.75') === '2985,12.75' && one('2,985', '1,200') === '2985,1200' && one('2,985 $', '3,100 $') === '2.985,3.1', one('2,985', '12,75'));
  const two = itemsOf([['Code', 'Description', 'Unit', 'Price'], ['A1', 'Plate', 'BX', 150], ['A1', 'Plate', 'EA', 2], ['B', 'Box', 'EA', 1], ['B', 'Box', 'EA', 9]], cols);
  check('one code by the box and by the piece: both are there', two.map((x) => `${x.code}=${x.price}`).join() === 'A1 · BX=150,A1 · EA=2,B=1', JSON.stringify(two));
}
check('a tab file with commas in its descriptions', JSON.stringify(parseCsv('Code\tName\tPrice\nA\tTee, copper, 1/2, wrot\t2.5\nB\tElbow, copper, 3/4, wrot, long\t3')[1]) === JSON.stringify(['A', 'Tee, copper, 1/2, wrot', '2.5']));
check('a semicolon file with commas in quotes and in prices', JSON.stringify(parseCsv('Code;Nom;Prix\nA;"Té, cuivre, 1/2, a, b";2,50\nB;"Coude, cuivre, c, d";3,10')[1]) === JSON.stringify(['A', 'Té, cuivre, 1/2, a, b', '2,50']));

// ---- saved costs, side by side ----
{
  const buy = (price: number | null): Buy => ({ tool: 'walls', toolName: 'Walls', path: 'a.b', name: 'Board', group: 'Board', unit: 'sheet', price });
  const c = (price: number, per = 1, path = 'a.b', on = 5): Cost => ({ tool: 'walls', path, price, per, on });
  const who = (id: string, ...costs: Cost[]) => ({ ...newSupplier(id, { name: id }), costs });
  const low = (price: number | null, ...v: number[]) => { const { by, apart } = offersFor(buy(price), v.map((x, i) => who(`s${i}`, c(x)))); return `${[...by].filter(([, o]) => o.lowest).map(([id]) => id).join()}${apart ? ' apart' : ''}`; };
  check('the lowest of three', low(null, 15, 14, 16) === 's1');
  check('one cost alone, or all the same, isn’t “lowest”', low(null, 15) === '' && low(null, 15, 15) === '');
  check('two that tie for lowest are both marked', low(null, 14, 15, 14) === 's0,s2');
  check('a roll beside a foot: far apart, so neither is called lowest', low(null, 0.2, 98.43) === ' apart');
  check('one that’s far off your price isn’t compared', low(15, 14, 15, 3) === 's0 apart', low(15, 14, 15, 3));
  check('by the roll, compared by the foot', costOf(c(98.43, 492.13)) === 0.2 && (() => { const { by } = offersFor(buy(null), [who('a', c(98.43, 492.13)), who('b', c(0.21))]); return by.get('a')!.lowest && !by.get('b')!.lowest; })());
  const s = withCosts(who('a', c(1), c(2, 1, 'x.y')), [c(3, 1, 'a.b', 9)]);
  check('a new cost takes the old one’s place; the others keep theirs and their day', s.costs.length === 2 && s.costs.find((x) => x.path === 'a.b')!.price === 3 && s.costs.find((x) => x.path === 'x.y')!.on === 5);
  check('taking one out leaves the rest', withoutCost(s, buy(null)).costs.map((x) => x.path).join() === 'x.y');
  const used = { 'walls|a.b': { supplier: 'a', v: 3, on: 1 } };
  check('whose price it is, until you type another over it or they’re removed', sourceOf(buy(3), used, [s])?.id === 'a' && sourceOf(buy(3.5), used, [s]) === null && sourceOf(buy(null), used, [s]) === null && sourceOf(buy(3), used, []) === null);
  const DAY = 86400000;
  check('old after three months', monthsOld(0, 80 * DAY) === 0 && monthsOld(0, 95 * DAY) === 3 && monthsOld(0, 200 * DAY) === 6);
}

console.log(errors.length ? `\n${errors.length} FAILED:\n${errors.join('\n')}` : '\nALL PASS');
if (errors.length) process.exitCode = 1;
