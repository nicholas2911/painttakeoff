/* Corrections to the accuracy bench's cases, each one from the drawing itself
 * (never from what Quick Area gives). run.mjs takes the nearest printed scale and
 * every printed area for a room; these are the pages where that is wrong.
 *   ratio: the sheet's real scale   drop: not a room you can click in
 *   move:  click here instead (points), when the label sits in its own box */
const RULES = [
  { file: 'clute-city-hall', page: 1, drop: 'sample tag in the symbol legend' },
  { file: 'east-providence', page: 3, drop: 'project notes' },
  { file: 'east-providence', page: 4, labels: ['82 SF', '65 SF', '81 SF', '85 SF', '192 SF'], drop: 'label stands outside its room, on a leader' },
  { file: 'east-providence', page: 4, move: [0, 75] },
  { file: 'east-providence', page: 26, drop: 'note' },
  { file: 'east-providence', page: 74, drop: 'sprinkler notes' },
  // The 11860 mm dimension measures 672 pt = 1:50, as printed.
  { file: 'haringey', page: 1, ratio: 50 },
  { file: 'kirkwood', page: 13, drop: 'project notes' },
  { file: 'nebraska', page: 3, labels: ['2,300 SF', '4,900 SF', '9,500 sf', '100 SF', '300 SF'], drop: 'schedule row' },
  // Same building, same size on the sheet as page 3 (1/4" = 1'-0", printed on each).
  { file: 'nebraska', page: 33, ratio: 48 },
  { file: 'nebraska', page: 36, ratio: 48 },
  { file: 'nebraska', page: 41, drop: 'building sections, not a plan' },
  { file: 'nsw-meadowbank', page: 33, drop: 'whole wings on 1:1000 key plans' },
  { file: 'nz-mt-cook', page: 10, drop: 'roof drainage areas' },
  { file: 'pleanala-boherboy', page: 1, labels: ['GROUND FLOOR', 'OA 114'], drop: 'titles and totals' },
  // 52 of 79 printed dimensions fit 1:200 (the title block's), none 1:100.
  { file: 'pleanala-boherboy', page: 1, ratio: 200 },
  { file: 'pleanala-strutec', page: 1, drop: 'notes under the plan' },
  { file: 'rochester', page: 75, drop: 'building information table' },
  { file: 'rochester', page: 76, drop: 'labels stand outside their rooms, on leaders' },
  { file: 'rochester', page: 77, drop: 'labels stand outside their rooms, on leaders' },
];

/** The cases with the corrections made: { cases, dropped }. */
export function audited(all) {
  const cases = [];
  const dropped = [];
  for (const c0 of all) {
    const c = { ...c0 };
    let why = null;
    for (const r of RULES) {
      if (!c.file.startsWith(r.file) || c.page !== r.page || (r.labels && !r.labels.some((l) => c.label.startsWith(l)))) continue;
      if (r.drop) { why = r.drop; break; }
      if (r.ratio) [c.ratio, c.scaleSource] = [r.ratio, 'checked'];
      if (r.move) c.points = c.points.map((p) => ({ x: p.x + r.move[0], y: p.y + r.move[1] }));
    }
    if (why) dropped.push({ ...c, why });
    else cases.push(c);
  }
  return { cases, dropped };
}
