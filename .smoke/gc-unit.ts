/* General Contractor bid maths (tools/gc).
 *   node gc-unit.mjs
 * Expected numbers are worked by hand from the starting rates. */
import { askRows, defaultAsk, tidyAsk } from '../app/src/tools/gc/ask';
import {
  bidForTemplate, describeBid, GC_BID_PREFIX, newAllowance, newOwnLine, newSub, parseBid, starterBid, type Bid, type SubLine,
} from '../app/src/tools/gc/bid';
import { carriedQuote, levelled, priceBid, quantities, round2 } from '../app/src/tools/gc/price';
import { GC_DEFAULTS } from '../app/src/tools/gc/priceBook';
import { gcTool } from '../app/src/tools/gc';
import { paintTool } from '../app/src/tools/paint';
import { wallsTool } from '../app/src/tools/walls';
import { flooringTool } from '../app/src/tools/flooring';
import { choiceDef, setToolsInUse, TOOLS } from '../app/src/tools/registry';
import { listSections, sectionOf, toolKnows } from '../app/src/measure/choices';

let fails = 0;
const check = (name: string, ok: boolean, d = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d ? `  (${d})` : ''}`);
};
const near = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;
const M = 0.3048;
const M2 = 0.09290304;
const book = structuredClone(GC_DEFAULTS);

let n = 0;
const run = (purpose: string | undefined, ft: number, hFt?: number, sides?: 2) => ({
  id: `l${++n}`, kind: 'length', purpose, label: 'run', points: [], totalMeters: ft * M,
  ...(hFt ? { wallHeightM: hFt * M } : {}), ...(sides ? { sides } : {}), createdAt: 1,
});
const shape = (purpose: string | undefined, sf: number) => ({
  id: `c${++n}`, kind: 'ceiling', ...(purpose ? { purpose } : {}), label: 'shape', points: [], areaM2: sf * M2, perimeterM: 1, createdAt: 1,
});
const room = (sf: number, perimFt: number) => ({
  id: `r${++n}`, kind: 'area', label: 'Room', floorAreaM2: sf * M2, perimeterM: perimFt * M, wallHeightM: 8 * M,
  wallAreaM2: perimFt * 8 * M2, cutouts: [], createdAt: 1,
});
const opening = (openType: string) => ({ id: `o${++n}`, kind: 'opening', label: 'D', openType, point: { x: 0, y: 0 }, sfM2: 1, assignedTo: null, createdAt: 1 });
const count = (countAs: string, k: number) => ({ id: `k${++n}`, kind: 'count', label: 'n', countAs, points: Array(k).fill({ x: 0, y: 0 }), createdAt: 1 });
const pages = (items: unknown[]) => [{ items, defaultHeightM: 8 * M }] as never;

// ---------- quantities from the plan ----------
const items = [
  room(180, 54), run('wall', 20, 8, 2), run('demowall', 10), run('cabinets', 12), shape('strip', 100), shape('floor', 50), shape(undefined, 40),
  opening('door'), opening('door'), opening('slider'), opening('window'), count('door', 3), count('none', 9),
];
const q = quantities(pages(items));
check('floor area: rooms plus drawn floors', near(q.floor, 230), String(q.floor));
check('wall area: room walls plus both sides of a run', near(q.walls, 54 * 8 + 20 * 8 * 2), String(q.walls));
check('wall length counts a run once', near(q.wallft, 20));
check('walls to remove use the page height when they have none', near(q.demowall, 80), String(q.demowall));
check('strip, cabinets, drawn ceilings, around rooms', near(q.strip, 100) && near(q.cabinets, 12) && near(q.ceiling, 40) && near(q.around, 54));
check('doors: placed, sliders and counted ones; a plain tally is not a door', q.doors === 6 && q.windows === 1, `${q.doors} ${q.windows}`);
check('a wall to remove is not also a wall', near(quantities(pages([run('demowall', 10, 8)])).walls, 0));

// ---------- a new bid ----------
const trades = [
  { id: 'paint' as const, name: 'Paint', price: 1000 },
  { id: 'walls' as const, name: 'Walls & Ceilings', price: 2000 },
];
const start = starterBid(['paint', 'walls']);
const subNames = start.lines.filter((l) => l.kind === 'sub').map((l) => l.name);
check('a sub for each usual trade we have no tool for', subNames.join() === 'Plumbing,Electrical,Heating & cooling,Flooring & tile', subNames.join());
check('…all tools on: no drywall or flooring sub', !starterBid(['paint', 'walls', 'flooring']).lines.some((l) => l.kind === 'sub' && /drywall|Flooring/.test(l.name)));

const p = priceBid(start, q, trades, book);
// general 6000 + 240 + 500 + 80.50 + 115; demo 600 + 320 + 300; doors 1500, windows 400; cabinets 960
check('own work and site costs', near(p.markedCost, 11015.5), String(p.markedCost));
check('cost adds the trades', near(p.cost, 14015.5), String(p.cost));
check('contingency 5% of cost', near(p.contingency, 550.78), String(p.contingency));
check('overhead 10% on cost + contingency', near(p.overhead, 1156.63), String(p.overhead));
check('profit 10% on all of that', near(p.profit, 1272.29), String(p.profit));
check('the bid: trades in at their own price', near(p.price, 16995.2), String(p.price));
check('margin = overhead and profit over price', near(p.margin, (1156.63 + 1272.29) / 16995.2));
check('trades carry no second markup', p.lines.find((l) => l.id === 'trade:paint')?.price === 1000 && p.lines.find((l) => l.id === 'trade:walls')?.price === 2000);
check('line prices add up to the bid', near(round2(p.lines.reduce((s, l) => s + l.price, 0)), p.price));
check('phase prices add up to the bid', near(round2(p.phases.reduce((s, x) => s + x.price, 0)), p.price));
check('phases in building order', p.phases.map((x) => x.id).join() === 'general,demo,openings,drywall,cabinets,painting', p.phases.map((x) => x.id).join());
check('subs without a price are named, not hidden', p.noPrice.join() === subNames.join());
check('quantities worded for the bid', p.lines.find((l) => l.name === 'Remove walls')?.qty === '80 sq ft' && p.lines.find((l) => l.name === 'Site supervision')?.qty === '4 wk');

// ---------- trade switches ----------
const with_ = (patch: Partial<Bid>): Bid => ({ ...start, ...patch });
const marked = priceBid(with_({ trades: { paint: { on: true, markup: true } } }), q, trades, book);
check('ticking a trade’s markup adds ours on top', marked.markedCost === 12015.5 && marked.price > p.price + 200);
const off = priceBid(with_({ trades: { walls: { on: false, markup: false } } }), q, trades, book);
check('unticking a trade takes its price out', near(off.price, p.price - 2000), String(off.price));
const nothing = priceBid({ ...start, lines: [] }, q, [], book);
check('an empty bid is $0, no divide by zero', nothing.price === 0 && nothing.margin === 0 && nothing.phases.length === 0);
const tradesOnly = priceBid({ ...start, lines: [] }, q, trades, book);
check('trades only: no markup at all', tradesOnly.price === 3000 && tradesOnly.profit === 0);

// ---------- markup or margin ----------
const mg = priceBid(with_({ profit: 0.2, profitAs: 'margin', trades: { paint: { on: false, markup: false }, walls: { on: false, markup: false } } }), q, trades, book);
check('a 20% margin is 20% of the price', near(mg.profit, 3180.73) && near(mg.profit / mg.price, 0.2, 1e-5), `${mg.profit} of ${mg.price}`);
const mk = priceBid({ ...start, contingency: 0, overhead: 0, profit: 0.25, lines: [{ ...newOwnLine(), rate: 1000 }] }, q, [], book);
check('a 25% markup is a 20% margin', mk.price === 1250 && near(mk.margin, 0.2));
check('a bid keeps its own markup when the usual one changes', priceBid({ ...start, contingency: 0, overhead: 0, profit: 0 }, q, trades, book).price === 14015.5);

// ---------- sub quotes ----------
const sub: SubLine = {
  ...newSub(), name: 'Electrical', phase: 'electrical', budget: 9500,
  quotes: [
    { id: 'a', bidder: 'A', amount: 9000, missing: 'permit', plug: 1500 },
    { id: 'b', bidder: 'B', amount: 10000, missing: '', plug: 0 },
    { id: 'c', bidder: 'C', amount: 0, missing: '', plug: 200 },
  ],
};
check('the cheapest quote on paper isn’t the lowest once levelled', carriedQuote(sub)?.id === 'b' && levelled(sub.quotes[0]) === 10500);
check('a quote with no amount is never carried', carriedQuote({ ...sub, quotes: [sub.quotes[2]] }) === null);
check('a picked quote is carried, with our figure added', carriedQuote({ ...sub, chosen: 'a' })?.id === 'a');
const costOf = (l: SubLine) => priceBid({ ...start, lines: [l] }, q, [], book).cost;
check('…in the bid: lowest, picked, then the budget with no quotes', costOf(sub) === 10000 && costOf({ ...sub, chosen: 'a' }) === 10500 && costOf({ ...sub, quotes: [] }) === 9500);
check('a picked quote whose amount is cleared falls back to the lowest', carriedQuote({ ...sub, chosen: 'c' })?.id === 'b');

const twice = priceBid({ ...start, lines: [{ ...sub, name: 'Drywall', tradeOf: 'walls' }] }, q, trades, book);
check('a sub and our own tool on the same work: warns', twice.twice.join() === 'Drywall');
check('…not once our tool is unticked', priceBid({ ...start, lines: [{ ...sub, tradeOf: 'walls' }], trades: { walls: { on: false, markup: false } } }, q, trades, book).twice.length === 0);

// ---------- allowances and options ----------
const opt = priceBid(
  { ...start, lines: [{ ...newAllowance(), name: 'Lights', amount: 2000 }, { ...newOwnLine(), id: 'deck', name: 'Deck', rate: 1000, option: true }] },
  q, [], book,
);
check('an option is priced beside the bid', opt.cost === 2000 && opt.options.length === 1);
check('…with the same markup (1,000 → 1,270.50)', opt.options[0].price === 1270.5, String(opt.options[0].price));
check('an unpriced option sub isn’t a warning', priceBid({ ...start, lines: [{ ...newSub(), option: true }] }, q, [], book).noPrice.length === 0);

// ---------- to the cent, on awkward numbers ----------
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let bad = 0;
for (let i = 0; i < 2000; i++) {
  const lines = Array.from({ length: 1 + Math.floor(rnd() * 12) }, () => ({
    ...newOwnLine(), rate: Math.round(rnd() * 1e6) / 100, qty: Math.round(rnd() * 300) / 10, markup: rnd() > 0.3,
  }));
  const b = priceBid({ ...start, lines, contingency: rnd() / 5, overhead: rnd() / 4, profit: rnd() / 3, profitAs: rnd() > 0.5 ? 'margin' : 'markup' }, q, [{ id: 'paint', name: 'Paint', price: rnd() * 9000 }], book);
  const sum = round2(b.phases.reduce((s, x) => s + x.price, 0));
  const steps = round2(b.cost + b.contingency + b.overhead + b.profit);
  if (Math.abs(sum - b.price) > 1e-6 || Math.abs(steps - b.price) > 1e-6) bad++;
}
check('2,000 random bids: phases and steps add up to the cent', bad === 0, String(bad));

// ---------- saving and templates ----------
const full: Bid = { ...start, weeks: 6, weeksSet: true, profitAs: 'margin', profit: 0.15, lines: [...start.lines, { ...sub, chosen: 'a' }, { ...newAllowance(), name: 'Lights', amount: 2000 }] };
const sorted = (x: unknown): string =>
  JSON.stringify(x, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
check('a bid survives saving', sorted(parseBid(JSON.stringify(full))) === sorted(full));
check('junk is not a bid', parseBid('nope') === null && parseBid('{}') === null && parseBid('null') === null);
const odd = parseBid(JSON.stringify({ lines: [null, { kind: 'x' }, { kind: 'own', qty: -5, phase: 'zz', rate: 'a', rateKey: 'nope' }] }));
check('bad fields are tidied', odd?.lines.length === 1 && odd.lines[0].phase === 'other' && odd.lines[0].kind === 'own' && odd.lines[0].qty === 0 && odd.lines[0].rate === 0);
const tpl = parseBid(gcTool.forTemplate!(GC_BID_PREFIX, JSON.stringify(full)))!;
const tplSub = tpl.lines.find((l) => l.name === 'Electrical' && l.kind === 'sub' && l.id === sub.id) as SubLine;
check('a template drops sub quotes and budgets', tplSub.quotes.length === 0 && tplSub.budget === 0 && tplSub.chosen === null);
check('…and keeps the lines, markup and allowances', tpl.lines.length === full.lines.length && tpl.profit === 0.15 && tpl.weeks === 6 && bidForTemplate('nope') === 'nope');
check('…described in words', describeBid(JSON.stringify(full)) === '12 bid lines, 5 sub trades', String(describeBid(JSON.stringify(full))));

// ---------- at the tool boundary ----------
check('General Contractor is the fourth tool and rolls up', TOOLS[3] === gcTool && gcTool.rollsUp === true && TOOLS.filter((t) => t.rollsUp).length === 1);
const demo = run('demowall', 10, 8) as never;
const strip = shape('strip', 10) as never;
const cab = run('cabinets', 10) as never;
check('only General Contractor prices tear-out and cabinets', [demo, strip, cab].every((m) => toolKnows(gcTool, m) && ![paintTool, wallsTool, flooringTool].some((t) => toolKnows(t, m))));
check('one Floor, shared with Flooring', choiceDef('floor')?.group === 'floors' && toolKnows(gcTool, shape('floor', 1) as never) && toolKnows(flooringTool, shape('floor', 1) as never));
setToolsInUse(TOOLS);
check('its work has its own list section', sectionOf(demo)?.label === 'Own work' && listSections().filter((s) => s.id === 'floors').length === 1);
check('card line: what comes out', gcTool.projectCardLine!([{ items: [demo, strip], deduct: true }] as never, 8 * M, 'imperial') === '90 sq ft to tear out', String(gcTool.projectCardLine!([{ items: [demo, strip], deduct: true }] as never, 8 * M, 'imperial')));

// ---------- asking a sub for a quote ----------
{
  const q = { floor: 1200.4, walls: 0, wallft: 0, ceiling: 900, around: 140, doors: 6, windows: 0, demowall: 0, strip: 0, cabinets: 0 };
  const sub = { ...newSub(), name: 'Tile', phase: 'flooring', budget: 5000, ask: { ...defaultAsk(), to: 'Best Floors', due: 'Friday', message: 'Hi' } } as SubLine;
  const on = (l: SubLine) => askRows(l, q).filter((r) => r.on).map((r) => `${r.id} ${r.qty}`).join();
  check('a request shows what fits the work, and only what the plan has', on(sub) === 'floor 1200,around 140', on(sub));
  check('…or what was ticked', on({ ...sub, ask: { ...sub.ask!, show: ['doors'] } }) === 'doors 6');
  const bid = { ...starterBid([]), lines: [sub] } as Bid;
  const back = (parseBid(JSON.stringify(bid))!.lines[0] as SubLine).ask!;
  check('a request survives saving; junk doesn’t', back.to === 'Best Floors' && back.message === 'Hi' && back.include.length === 4 && tidyAsk('x') === undefined && tidyAsk({ include: [1], show: ['zz'] })!.include.length === 0 && tidyAsk({ show: ['zz'] })!.show!.length === 0);
  const t = (parseBid(gcTool.forTemplate!(GC_BID_PREFIX, JSON.stringify(bid)))!.lines[0] as SubLine).ask!;
  check('a template keeps the wording, not the company or the day', t.to === '' && t.due === '' && t.message === 'Hi');
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
if (fails) process.exitCode = 1;
