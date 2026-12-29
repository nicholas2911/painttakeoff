/* Finding words on the drawings: pieces into lines, and where they are.
 *   node find-words-unit.mjs */
import { findIn, linesFrom, type TextPiece } from '../app/src/pdf/findWords';
let fails = 0;
const check = (n: string, ok: boolean, d = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); };
const at = (s: string, x: number, y: number, o: Partial<TextPiece> = {}): TextPiece => ({ s, x, y, ux: 1, uy: 0, len: s.length * 5, h: 10, ...o });
const find = (p: TextPiece[], q: string, whole = false) => findIn(linesFrom(p), q, whole, 1);

let h = find([at('HOBBY ROOM', 100, 200)], 'room');
check('any case, and the box is around that word only', h.length === 1 && Math.abs(h[0].x - 130) < 0.1 && Math.abs(h[0].w - 20) < 0.1 && h[0].y > 185 && h[0].y + h[0].h < 206, JSON.stringify(h));
check('a word cut in pieces', find([at('HOB', 100, 200), at('BY', 115, 200), at('ROOM', 130, 200)], 'hobby room').length === 1);
check('letters far apart, as in titles', find([...'KITCHEN'].map((c, i) => at(c, 100 + i * 11, 200)), 'kitchen').length === 1);
check('GWB 1 and GWB1 are the same', find([at('GWB1', 0, 0)], 'gwb 1').length === 1 && find([at('GWB 1', 0, 0)], 'gwb1').length === 1);
check('curly and straight marks, x and ×', find([at('12’–6” × 3’', 0, 0)], '12\'-6" x 3\'').length === 1);
check('HOBBY over ROOM', find([at('HOBBY', 100, 200), at('ROOM', 102, 212)], 'hobby room').length === 1);
check('…but not when they’re apart', find([at('HOBBY', 100, 200), at('ROOM', 400, 212)], 'hobby room').length === 0 && find([at('HOBBY', 100, 200), at('ROOM', 100, 290)], 'hobby room').length === 0);
check('two columns aren’t one line', find([at('TILE', 100, 200), at('CARPET', 300, 200)], 'tile carpet').length === 0);
const tags = [at('WC1', 0, 0), at('WC10', 0, 50), at('AWC1', 0, 100), at('(WC1)', 0, 150), at('WC1, WC1', 0, 200)];
check('part of a word, or whole words only', find(tags, 'wc1').length === 6 && find(tags, 'wc1', true).length === 4, `${find(tags, 'wc1').length}, ${find(tags, 'wc1', true).length}`);
h = find([at('SHOWER', 100, 200, { ux: 0, uy: -1 })], 'shower');
check('written upwards: a tall box', h.length === 1 && h[0].h > h[0].w * 2 && h[0].y < 172 && h[0].y + h[0].h <= 200.1, JSON.stringify(h[0]));
check('a slanted line still finds its words', find([at('SLOPE', 100, 100, { ux: Math.SQRT1_2, uy: Math.SQRT1_2 }), at('DOWN', 122, 122, { ux: Math.SQRT1_2, uy: Math.SQRT1_2 })], 'slope down').length === 1);
check('drawn twice for bold: found once', find([at('LOBBY', 100, 200), at('LOBBY', 100.4, 200)], 'lobby').length === 1);
check('nothing typed, or only spaces: nothing', find(tags, '  ').length === 0);
check('signs are plain signs, not patterns', find([at('A.1 (TYP)', 0, 0)], '(typ)').length === 1 && find([at('AB1', 0, 0)], 'A.1').length === 0);
const many = Array.from({ length: 6000 }, (_, i) => at(i % 9 ? `NOTE ${i}` : 'FIRE RATED', (i % 40) * 80, Math.floor(i / 40) * 14));
const t0 = performance.now();
const lines = linesFrom(many);
const n = findIn(lines, 'fire rated', false, 1).length;
const ms = performance.now() - t0;
check('a sheet with 6,000 notes is quick', n >= 666 && ms < 900, `${n}, ${Math.round(ms)} ms`);
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
if (fails) process.exitCode = 1;
