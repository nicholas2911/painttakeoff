import { allPages, applySwap, filesOf, inOrder, locate, nextFreePage, pagesOf, planSwap, toRuns, type PlanFile, type SheetInfo } from '../app/src/pdf/planFiles';
import { sheetNumberFrom } from '../app/src/pdf/sheetNumbers';

const fails: string[] = [];
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
  if (!ok) fails.push(name);
};
const S = (no: string | null, w = 100, h = 50): SheetInfo => ({ no, w, h });
const old = (nos: (string | null)[], first = 1) => nos.map((no, i) => ({ page: first + i, sheet: S(no) }));

// a project from before there could be several
const one = { id: 'x', name: 'Job', numPages: 3 };
eq('an older project has its one PDF', filesOf(one), [{ key: 'x', name: 'Job.pdf', runs: [[1, 1, 3]] }]);
eq('…and the next page is 4', nextFreePage(one), 4);

const a: PlanFile = { key: 'a', name: 'A', runs: [[1, 1, 3]] };
const b: PlanFile = { key: 'b', name: 'B', runs: [[4, 1, 2]] };
eq('pages run on through the PDFs', allPages([a, b]), [1, 2, 3, 4, 5]);
eq('page 5 is the second of B', [locate([a, b], 5)?.file.key, locate([a, b], 5)?.at], ['b', 2]);
eq('page 6 is nowhere', locate([a, b], 6), null);
eq('numbers are not used twice', nextFreePage({ ...one, files: [a], nextPage: 9 }), 9);
eq('runs join up', toRuns([[1, 1], [2, 2], [9, 3], [10, 4]]), [[1, 1, 2], [9, 3, 2]]);
eq('pages go in the PDF’s order', pagesOf({ key: 'n', name: '', runs: [[9, 1, 1], [1, 2, 2]] }), [9, 1, 2]);
eq('chosen pages follow it', inOrder([{ key: 'n', name: '', runs: [[9, 1, 1], [1, 2, 2]] }], [0, 1, 8]), [8, 0, 1]);

// a sheet put in the middle: by number, not by place
let p = planSwap(old(['A1', 'A2', 'A3']), [S('A1'), S('A1.5'), S('A2'), S('A3')]);
eq('a sheet put in the middle doesn’t shift the others', [p.takes, p.stay, p.byNumber], [[1, null, 2, 3], [], true]);
let s = applySwap([a, b], 'a', { key: 'a2', name: 'A rev 2' }, p, 6);
eq('…it gets a new number, shown in its place', [allPages(s.files), s.added, s.nextPage], [[1, 6, 2, 3, 4, 5], [6], 7]);

// an addendum: only the sheets that changed
p = planSwap(old(['A1', 'A2', 'A3', 'A4']), [S('A3')]);
eq('an addendum with one sheet replaces that one', [p.takes, p.stay], [[3], [1, 2, 4]]);
s = applySwap([{ key: 'a', name: 'A', runs: [[1, 1, 4]] }], 'a', { key: 'n', name: 'N' }, p, 5);
eq('…and the rest stay in the old PDF', [locate(s.files, 3)?.file.key, locate(s.files, 3)?.at, locate(s.files, 4)?.file.key, locate(s.files, 4)?.at], ['n', 1, 'a', 4]);
eq('nothing is lost or doubled', allPages(s.files).sort((x, y) => x - y), [1, 2, 3, 4]);

// scans: no numbers to go by
p = planSwap(old([null, null, null]), [S(null), S(null)]);
eq('scans line up in order', [p.takes, p.stay, p.byNumber], [[1, 2], [3], false]);
p = planSwap(old([null, 'A1', 'A2']), [S(null), S('A1'), S('A2')]);
eq('a cover with no number still finds its place', p.takes, [1, 2, 3]);
p = planSwap(old(['A1', 'A1', 'A2', 'A3']), [S('A1'), S('A1'), S('A2'), S('A3')]);
eq('a number used twice isn’t trusted', [p.takes[2], p.takes[3], p.byNumber], [3, 4, true]);
eq('another page size is pointed out', planSwap(old(['A1', 'A2']), [S('A1', 200, 100), S('A2')]).resized, [1]);
eq('one rounding of a point isn’t', planSwap(old(['A1']), [S('A1', 100.4, 50)]).resized, []);
eq('the wrong plan altogether: nothing matches, nothing goes', [planSwap(old(['A1', 'A2']), [S('E1'), S('E2')]).takes, planSwap(old(['A1', 'A2']), [S('E1'), S('E2')]).stay], [[null, null], [1, 2]]);

// reading the number
const T = (str: string, x: number, y: number, h: number) => ({ str, x, y, h });
eq('the big one in the corner', sheetNumberFrom([T('A1.11', 940, 970, 40), T('PT-4', 350, 430, 10), T('A9.52', 900, 900, 9)], 1000, 1000), 'A1.11');
eq('not a tag on the drawing', sheetNumberFrom([T('W-12', 400, 400, 40)], 1000, 1000), null);
eq('two alike: can’t tell', sheetNumberFrom([T('A1', 940, 970, 40), T('B2', 900, 930, 40)], 1000, 1000), null);
eq('nothing to read', sheetNumberFrom([], 1000, 1000), null);

console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
