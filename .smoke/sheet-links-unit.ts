/* Which page a sheet number is: read, named, or counted (and then said so).
 *   node sheet-links-unit.mjs */
import { linesFrom, type TextPiece } from '../app/src/pdf/findWords';
import { countOn, linksFrom, numberInName, refsOn, sameSize, sheetKey, sheetMap } from '../app/src/pdf/sheetLinks';
let fails = 0;
const check = (n: string, ok: boolean, d = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : `  (${d})`}`); };
const at = (s: string, x = 0, y = 0): TextPiece => ({ s, x, y, ux: 1, uy: 0, len: s.length * 5, h: 10 });
const refs = (s: string) => refsOn(linesFrom([at(s)])).map((r) => r.no).join(' ');
const map = (nos: (string | null)[], runs?: number[][]) => sheetMap(runs ?? [nos.map((_, i) => i + 1)], new Map(nos.flatMap((n, i): [number, string][] => (n ? [[i + 1, n]] : []))));
const guesses = (m: ReturnType<typeof map>) => [...m.guessed].map(([p, n]) => `${p}=${n}`).join(' ');

check('found: 3/A2.1, A-101 AND S1', refs('3/A2.1, A-101 AND S1.') === 'A2.1 A-101 S1', refs('3/A2.1, A-101 AND S1.'));
check('not: part of a word or a longer number', refs('XA2.1B4 1A2 AB1234 A1.2.3 ABCD12') === '', refs('XA2.1B4 1A2 AB1234 A1.2.3 ABCD12'));
const [box] = refsOn(linesFrom([at('SEE A2.1', 100, 200)]));
check('the box is around the number only', Math.abs(box.x - 120) < 0.1 && Math.abs(box.w - 20) < 0.1, JSON.stringify(box));
check('A 2.1, A-2.1 and a2.1 are one sheet', new Set(['A 2.1', 'A-2.1', 'a2.1', 'A2.1'].map(sheetKey)).size === 1);
check('…but A2-1 and A21 are not', sheetKey('A2-1') !== sheetKey('A21'));
check('a name the user gave: A3 – Party Room, S1.1: Roof', numberInName('A3 – Party Room') === 'A3' && numberInName('S1.1: Roof') === 'S1.1' && numberInName('A101') === 'A101');
check('…and ones that aren’t numbers', !numberInName('Page 5') && !numberInName('Second floor') && !numberInName('') && !numberInName('Unit A3'));
check('counting: A1 A9 A2.1 A101 S-01', countOn('A1', 2) === 'A3' && countOn('A9', 1) === 'A10' && countOn('A2.1', 1) === 'A2.2' && countOn('A101', 1) === 'A102' && countOn('S-01', 1) === 'S-02');
check('101 starts its hundred: no 100, no 199 to 200', countOn('F-101', -1) === null && countOn('A102', -1) === 'A101' && countOn('A199', 1) === null);
check('nothing before 1, or after a letter', countOn('A1', -1) === null && countOn('A1.1a', 1) === null);

check('every number read: nothing is guessed', guesses(map(['A1', 'A2', 'S1'])) === '' && map(['A1', 'A2', 'S1']).sure.get('S1') === 3);
check('one sheet with a number: the rest are counted from it', guesses(map([null, 'A2', null, null])) === '1=A1 3=A3 4=A4', guesses(map([null, 'A2', null, null])));
check('a gap both sides agree on', guesses(map(['A1', null, 'A3'])) === '2=A2');
check('a gap they don’t agree on says nothing', guesses(map(['A1.3', null, 'S1.4'])) === '', guesses(map(['A1.3', null, 'S1.4'])));
check('…but before the first of a new kind it can only be the last of the old', guesses(map(['A1.3', null, 'S1.1'])) === '2=A1.4', guesses(map(['A1.3', null, 'S1.1'])));
check('a counted number that another sheet really has says nothing', guesses(map(['A1', null, null, 'A3', null])) === '5=A4', guesses(map(['A1', null, null, 'A3', null])));
check('two sheets with the same number lead nowhere', map(['A1', 'A2', 'A2']).sure.has('A2') === false && map(['A1', 'A2', 'A2']).sure.get('A1') === 1);
check('no number anywhere: nothing at all', guesses(map([null, null, null])) === '' && map([null, null]).sure.size === 0);
check('one PDF is never counted from another', guesses(map(['A1', 'A2', null, null], [[1, 2], [3, 4]])) === '');
check('two counted to the same number say neither', guesses(map(['A1', null, null, 'A1', null, null], [[1, 2, 3], [4, 5, 6]])) === '');

check('letter pages bound in aren’t counted', [...sheetMap([[1, 2, 3, 4]], new Map([[2, 'A1']]), sameSize(new Map([[1, { w: 612, h: 792 }], [2, { w: 2592, h: 1728 }], [3, { w: 1728, h: 2592 }], [4, { w: 612, h: 792 }]]))).guessed].join() === '3,A2');
check('A1-S isn’t A1', refs('A1-S') === '', refs('A1-S'));
const m = map(['A1', 'A2', null]);
const list = refsOn(linesFrom([at('A1'), at('SEE A2', 0, 50), at('SEE A3', 0, 100), at('SEE A7', 0, 150)]));
const links = linksFrom(list, m, 1);
check('links: not to itself, not to a sheet that isn’t there', links.map((l) => `${l.no}>${l.page}`).join(' ') === 'A2>2 A3>3', JSON.stringify(links));
check('…and only the counted one is marked so', !links[0].counted && links[1].counted?.no === 'A2' && links[1].counted.page === 2);
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exitCode = fails ? 1 : 0;
