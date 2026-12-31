import { matchConvention, roomToCheck, sheetConvention, type QaValues } from '../app/src/components/QuickAreaCard';
let bad = 0;
const check = (n: string, ok: boolean) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n); };
// A room of 10 m² inside, 10.7 to the wall centres, 11.4 to the outside.
const room = (net: number, plan: number | null, more: Partial<NonNullable<QaValues['printed']>> = {}): QaValues => ({
  name: 'R', floorAreaM2: net, perimeterM: 12, wallHeightM: 2.4, bandsM2: { centre: 0.7, outside: 1.4 },
  filled: { floorAreaM2: net, perimeterM: 12 },
  printed: plan === null ? null : { m2: plan, text: '', rooms: 1, ...more },
});
const marked = (v: QaValues) => roomToCheck(v) !== null;
check('4% short: fine', !marked(room(9.6, 10)));
check('over by 6%: marked', marked(room(10.6, 10)));
check('19% short on every way to measure: marked', marked(room(8.1, 10.9)));
check('first room, 7% short inside but right to the wall centres: passes', !marked(room(9.3, 10)));
check('…same room on a sheet that measures inside faces: marked', marked(room(9.3, 10, { pageConvention: 'net', pageSure: true })));
check('…only a hint so far: passes', !marked(room(9.3, 10, { pageConvention: 'net', pageSure: false })));
check('no size printed: marked, with no plan area', JSON.stringify(roomToCheck(room(10, null))) === '{}');
const typed = { ...room(10, null), floorAreaM2: 12, perimeterM: 14 };
check('…both numbers typed in: not marked', !marked(typed));
check('…only the floor typed in: still marked', marked({ ...typed, perimeterM: 12 }));
check('one room isn’t enough to be sure', sheetConvention(['net']).key === 'net' && !sheetConvention(['net']).sure);
check('two are', sheetConvention(['net', 'net']).sure);
check('a mixed sheet isn’t sure', !sheetConvention(['net', 'net', 'centre']).sure);
check('nothing yet', sheetConvention([]).key === undefined && !sheetConvention([]).sure);
check('a tie goes to the newest', sheetConvention(['net', 'centre']).key === 'centre');
check('sure: no other way counts', matchConvention({ net: 9.3, centre: 10, outside: 10.7 }, 10, 9.3, 'net', true) === null);
process.exit(bad ? 1 : 0);
