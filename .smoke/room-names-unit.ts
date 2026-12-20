/* Room names read off the plan for Quick Area (pdf/roomNames.ts).
 *   node room-names-unit.mjs */
import { looksLikeRoomName, niceRoomName, roomNameInRoom } from '../app/src/pdf/roomNames';
import { pageTotals, computeGroups } from '../app/src/tools/paint/quote';
import { ONTARIO_DEFAULTS } from '../app/src/tools/paint/priceBook';

let fails = 0;
const check = (name: string, ok: boolean, d = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d ? `  (${d})` : ''}`);
};

for (const s of ['HOBBY ROOM', 'Office 2.04', 'MASTER BEDROOM', 'KITCHEN/LIVING', 'Bed 1', 'JANITOR', 'ELEV LOBBY'])
  check(`name: ${s}`, looksLikeRoomName(s));
for (const s of [
  'existing kitchen to be replaced',
  'existing vinyl',
  'TH-1a',
  'D101',
  'BOOKSHELF',
  'LOW CABINET+FIREPLACE',
  "12'-6\"",
  '245 SF',
  'SEE ELEVATIONS',
  'WALL TO REMAIN',
  'ROOM',
  'MECHANICAL DETAILS',
  'Rooms And Janitor Closets',
  'for all walls',
])
  check(`not a name: ${s}`, !looksLikeRoomName(s));
check('HOBBY ROOM → Hobby Room', niceRoomName('HOBBY ROOM') === 'Hobby Room');
check('ACC WC keeps WC', niceRoomName('ACC WC') === 'Acc WC', niceRoomName('ACC WC'));
check('a printed area is dropped', niceRoomName('OFFICE 245 SF') === 'Office', niceRoomName('OFFICE 245 SF'));

// a 100 × 80 pt room (1 pt per px) with a name, a note and a tag inside,
// and the next room's name just outside
const W = 300, H = 200;
const data = new Uint8Array(W * H);
for (let y = 50; y < 130; y++) for (let x = 50; x < 150; x++) data[y * W + x] = 1;
const mask = { data, width: W, height: H, pointsPerPixel: 1 };
const L = (str: string, x: number, y: number, w: number, h: number) => ({ str, x, y, w, h });
const lines = [
  L('MEETING', 80, 70, 36, 6),
  L('ROOM', 88, 78, 20, 6),
  L('existing carpet to be replaced', 60, 110, 60, 3),
  L('D12', 55, 60, 8, 4),
  L('KITCHEN', 170, 80, 30, 6),
];
check('picks the name inside, joins its two lines', roomNameInRoom(lines, mask, { x: 100, y: 90 }) === 'Meeting Room', String(roomNameInRoom(lines, mask, { x: 100, y: 90 })));
check('nothing when only notes are inside', roomNameInRoom(lines.slice(2), mask, { x: 100, y: 90 }) === null);

// interior walls painted on both sides count twice
const pb = ONTARIO_DEFAULTS;
const wall = (id: string, sides?: 2) => ({ id, kind: 'length' as const, purpose: 'wall' as const, label: id, points: [], totalMeters: 10, wallHeightM: 2.5, ...(sides ? { sides } : {}), createdAt: 1 });
const t1 = pageTotals([wall('a')], 2.5, true);
const t2 = pageTotals([wall('a', 2)], 2.5, true);
check('both sides doubles the wall area', Math.abs(t2.wallsGrossM2 - 2 * t1.wallsGrossM2) < 1e-9, `${t1.wallsGrossM2} → ${t2.wallsGrossM2}`);
const groups = computeGroups([{ pageNum: 1, items: [wall('a', 2), wall('b')], defaultHeightM: 2.5, deduct: true }], pb, 'room', () => 'P1', []);
const sum = groups.reduce((s, g) => s + (g.walls.qty), 0);
check('per-room quote agrees (both sides counted)', Math.abs(sum - 30 * 2.5 * 10.7639) < 0.5, sum.toFixed(1));

console.log(fails ? `\n${fails} FAIL` : '\nall pass');
process.exitCode = fails ? 1 : 0;
