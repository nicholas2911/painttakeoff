/* When we change one of our example numbers: people who have the app get the
 * new example, and nothing they typed or accepted moves.
 *   node examples-unit.mjs */
const store = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
import { bookAsks, freshExamples, loadMine } from '../app/src/tools/shared/mine';
import { rateAt } from '../app/src/tools/shared/rates';
import * as W from '../app/src/tools/walls/priceBook';
import { GROUPS } from '../app/src/tools/walls/asks';
import * as C from '../app/src/tools/concrete/priceBook';
import { STANDARD } from '../app/src/tools/concrete/asks';
import { GROUPS as COG } from '../app/src/tools/concrete/views/ConcreteRatesModal';

let fails = 0;
const check = (name: string, ok: boolean, d: unknown = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d !== '' ? `  (${d})` : ''}`); };
const paths = bookAsks(GROUPS).map((a) => a.path);
const open = (tool: string, key: string, load: () => any, d: any, ps: string[]) => { const book = load(); const mine = loadMine(tool, key, book, d, ps); return { book: freshExamples(book, mine, d, ps), mine }; };
const walls = () => open('walls', W.WALLS_BOOK_KEY, W.loadWallsPriceBook, W.WALLS_DEFAULTS, paths);
const old = { ...structuredClone(W.WALLS_DEFAULTS), labourRate: 72, hangWallPerHr: 4, hangCeilingPerHr: 3, finishSFHr: { 0: 0, 1: 300, 2: 200, 3: 150, 4: 100, 5: 60 } };

store.set(W.WALLS_BOOK_KEY, JSON.stringify(old));
store.set('pt:v1:mine:walls', JSON.stringify(['labourRate', 'hangCeilingPerHr']));
let x = walls();
check('an example nobody accepted becomes the new one', x.book.hangWallPerHr === 2.5 && x.book.finishSFHr[4] === 70, `${x.book.hangWallPerHr}, ${x.book.finishSFHr[4]}`);
check('…a number they accepted stays, though it was ours', x.book.hangCeilingPerHr === 3 && x.book.labourRate === 72);
check('…and which are theirs doesn’t change', [...x.mine].join() === 'labourRate,hangCeilingPerHr');

// A book from before the app kept that list.
store.delete('pt:v1:mine:walls');
x = walls();
check('an old book: our old examples aren’t taken for theirs', !x.mine.has('hangWallPerHr') && !x.mine.has('finishSFHr.4') && x.mine.has('labourRate') && x.book.hangWallPerHr === 2.5, [...x.mine].join());

const cp = bookAsks(COG, STANDARD).map((a) => a.path);
store.set(C.CONCRETE_BOOK_KEY, JSON.stringify({ ...structuredClone(C.CONCRETE_DEFAULTS), formSfHr: { footing: 6, wall: 6.5, pad: 9 } }));
const c = open('concrete', C.CONCRETE_BOOK_KEY, C.loadConcretePriceBook, C.CONCRETE_DEFAULTS, cp);
check('concrete: wall forms get the new example, their pad speed stays', rateAt(c.book, 'formSfHr.wall') === 13 && rateAt(c.book, 'formSfHr.pad') === 9 && c.mine.has('formSfHr.pad') && !c.mine.has('formSfHr.wall'));

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
if (fails) process.exitCode = 1;
