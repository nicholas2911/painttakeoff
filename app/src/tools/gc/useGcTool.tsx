/**
 * The General Contractor tool's state, pricing and windows for the open
 * project. It runs after the other tools and gets their live prices
 * (ToolHost.trades), so the bid follows every wall, floor and rate change.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ToolHost, ToolSession } from '../types';
import type { InvoiceLine } from '../../invoice/invoiceModel';
import { formatArea, formatLength } from '../../measure/units';
import { loadBid, saveBid, starterBid, type Bid, type SubLine } from './bid';
import { priceBid, quantities, waitingTrades, type Quantities } from './price';
import { GC_BOOK_KEY, GC_DEFAULTS, loadGcPriceBook, saveGcPriceBook } from './priceBook';
import type { Ask } from '../shared/mine';
import { useBook, usePrices, type ItemState } from '../shared/prices';
import { GROUPS } from './asks';
import { usePaper } from '../../invoice/paper';
import CrewSheet from '../shared/CrewSheet';
import { measurementsSheet, saveWorkbook } from '../shared/excel';
import { bidSheets } from './excel';
import { ownQty, ownUnit } from './price';
import AskSheet from './views/AskSheet';
import BidSheet from './views/BidSheet';
import ClientBid from './views/ClientBid';
import GcRatesModal from './views/GcRatesModal';

const M2_PER_SF = 0.09290304; // exact
const M_PER_FT = 0.3048; // exact

/** The job's length, asked for like a price: some lines are by the week. */
interface Length {
  length: { id: string; name: string; weeks: number }[];
}
const WEEKS = 'length/job/weeks';
const lengthOf = (weeks: number): Length => ({ length: [{ id: 'job', name: 'Job length', weeks }] });
const USUAL_WEEKS = 4;

export function useGcTool(host: ToolHost): ToolSession {
  const { plan, currentProject, quotePages, pageMeasurements, defaultHeightM, units, trades, saveDocPdf } = host;
  // The tools in use are fixed for the app's life.
  const toolIds = useMemo(() => trades.map((t) => t.id), []); // eslint-disable-line react-hooks/exhaustive-deps
  const { fileName } = usePaper();
  const rates = useBook({
    tool: 'gc', project: currentProject, key: GC_BOOK_KEY, load: loadGcPriceBook, save: saveGcPriceBook, defaults: GC_DEFAULTS, groups: GROUPS,
  });
  const book = rates.book;
  const [bid, setBidState] = useState<Bid>(() => starterBid(toolIds));
  const [sheetOpen, setSheetOpen] = useState(false);
  const [clientOpen, setClientOpen] = useState(false);
  const [crewOpen, setCrewOpen] = useState(false);
  const [askSub, setAskSub] = useState<string | null>(null);
  const [ratesOpen, setRatesOpen] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    setBidState(currentProject ? loadBid(currentProject.id, toolIds) : starterBid(toolIds));
  }, [currentProject, toolIds]);

  const setBid = useCallback(
    (b: Bid) => {
      setBidState(b);
      if (currentProject) saveBid(currentProject.id, b);
    },
    [currentProject],
  );

  const jobQty = useMemo(() => quantities(quotePages), [quotePages]);
  const pageQty = useMemo(
    () => quantities([{ items: pageMeasurements, defaultHeightM, deduct: host.deduct }]),
    [pageMeasurements, defaultHeightM, host.deduct],
  );
  // Not memoised on `trades`: it is a new list every render, with the
  // prices as they are now.
  const priced = priceBid(bid, jobQty, trades, book);

  /** The totals bar: what a contractor counts. */
  const barParts = (q: Quantities): string[] => {
    const out: string[] = [];
    const area = (sf: number) => formatArea(sf * M2_PER_SF, units);
    if (q.floor >= 0.5) out.push(`floors ${area(q.floor)}`);
    if (q.walls >= 0.5) out.push(`walls ${area(q.walls)}`);
    if (q.demowall >= 0.5) out.push(`walls to remove ${area(q.demowall)}`);
    if (q.strip >= 0.5) out.push(`to strip ${area(q.strip)}`);
    if (q.cabinets >= 0.5) out.push(`cabinets ${formatLength(q.cabinets * M_PER_FT, units)}`);
    if (q.doors > 0) out.push(`${q.doors} door${q.doors === 1 ? '' : 's'}`);
    if (q.windows > 0) out.push(`${q.windows} window${q.windows === 1 ? '' : 's'}`);
    if (!out.length && q.ceiling >= 0.5) out.push(`ceilings ${area(q.ceiling)}`);
    return out;
  };
  const jobBar = barParts(jobQty);
  const trade = trades.filter((t) => t.price === null || t.price > 0).length;
  // A job with only trade work (tile walls, trim) still has a bid to show.
  if (!jobBar.length && trade > 0) jobBar.push(`${trade} trade${trade === 1 ? '' : 's'}`);

  // ---------- the user's own numbers ----------
  const setWeeks = (weeks: number, weeksSet = true) => setBid({ ...bid, weeks, weeksSet });
  const items: ItemState<Length> = {
    job: lengthOf(bid.weeks),
    setJob: () => {},
    kit: {
      tool: 'gc',
      starter: () => lengthOf(USUAL_WEEKS),
      specs: [{ list: 'length', title: 'This job', blank: () => lengthOf(USUAL_WEEKS).length[0], fields: [['weeks', 'Weeks']] }],
    },
    mine: new Set(bid.weeksSet ? [WEEKS] : []),
    set: (_, v) => setWeeks(v),
    add: () => setWeeks(bid.weeks),
    drop: () => setWeeks(USUAL_WEEKS, false),
  };
  const waiting = waitingTrades(bid, trades);
  const tradeKey = trades.map((t) => `${t.id}:${t.price}`).join();
  const own = usePrices({
    name: 'General Contractor', mainLabel: 'Bid', groups: GROUPS, basics: ['profit', 'overhead', 'contingency'], book: rates, items,
    // This bid's own markup is theirs.
    settled: (path) => (path === 'profit' || path === 'overhead' || path === 'contingency') && bid[path] !== null,
    // A trade still waiting for prices stands in as some cost, so what goes
    // on top of it is asked for too.
    run: (b, swap) => {
      const p = priceBid(
        { ...bid, weeks: swap(lengthOf(bid.weeks)).length[0].weeks }, jobQty, trades.map((t) => ({ ...t, price: t.price ?? 1000 })), b,
      );
      return [p.price, p.cost, p.options.map((o) => o.price)];
    },
    deps: [bid, jobQty, tradeKey],
    measured: jobBar,
  });
  const prices = {
    ...own,
    needs: [...own.needs, ...waiting.map((t): Ask => ({ path: `trade/${t.id}/price`, label: `your ${t.name} prices`, group: 'Your trades' }))],
  };
  const ready = prices.needs.length === 0;

  /** One line per phase: the bid as the client saw it. */
  const buildInvoiceLines = (): InvoiceLine[] =>
    ready ? priced.phases.map((p) => ({ description: p.name, qty: '', amount: p.price })) : [];

  const openBid = useCallback(() => setSheetOpen(true), []);
  const closeBid = useCallback(() => {
    setSheetOpen(false);
    setClientOpen(false);
    setCrewOpen(false);
    setAskSub(null);
  }, []);
  const openRates = useCallback(() => setRatesOpen(true), []);
  const keys = useMemo(() => ({ q: openBid }), [openBid]);

  const projectName = currentProject?.name ?? plan?.name ?? 'project';
  /** Our own work on site, for the crew (site costs aren't theirs). */
  const crewTasks = bid.lines.flatMap((l) => {
    if (l.kind !== 'own' || l.option || l.phase === 'general') return [];
    const qty = ownQty(l, jobQty, bid.weeks);
    return qty > 0 ? [{ task: l.name.trim() || 'Own work', qty, unit: ownUnit(l), hours: 0 }] : [];
  });
  const asked = bid.lines.find((l): l is SubLine => l.kind === 'sub' && l.id === askSub);
  const excel = () => {
    saveWorkbook(fileName('gc-bid', 'xlsx'), [...bidSheets(projectName, bid, priced), measurementsSheet(quotePages, host.pageLabelOf)]);
    host.showToast('Excel file ready. Choose where to save it.');
  };

  const windows: ReactNode = prices.provide(
    <>
      {sheetOpen && (
        <BidSheet
          bid={bid}
          book={book}
          quantities={jobQty}
          trades={trades}
          priced={priced}
          needs={prices.needs}
          asks={own.needs.length}
          mine={rates.mine}
          onAsk={() => setAsking(true)}
          onOpenTrade={(t) => {
            closeBid();
            t.open();
          }}
          onChange={setBid}
          onOpenRates={openRates}
          onOpenClientBid={() => setClientOpen(true)}
          onExcel={excel}
          onAskSub={setAskSub}
          onOpenCrew={crewTasks.length ? () => setCrewOpen(true) : undefined}
          onCreateInvoice={host.onCreateInvoice}
          onClose={closeBid}
        />
      )}
      {asking && own.questions(() => setAsking(false), () => setAsking(false))}
      {crewOpen && (
        <CrewSheet
          trade="General Contractor"
          toolId="gc"
          projectName={projectName}
          client={currentProject?.company ?? ''}
          tasks={crewTasks}
          items={[]}
          backLabel="Back to the bid"
          onBack={() => setCrewOpen(false)}
        />
      )}
      {asked && (
        <AskSheet
          line={asked}
          projectName={projectName}
          quantities={jobQty}
          onChange={(ask) => setBid({ ...bid, lines: bid.lines.map((l) => (l.id === asked.id ? { ...asked, ask } : l)) })}
          onBack={() => setAskSub(null)}
        />
      )}
      {ready && clientOpen && (
        <ClientBid
          province={host.jobProvince}
          onProvince={host.onJobProvince}
          projectName={currentProject?.name ?? plan?.name ?? 'project'}
          client={currentProject?.company ?? ''}
          bid={bid}
          priced={priced}
          trades={trades}
          onChange={setBid}
          onSavePdf={() => void saveDocPdf('bid', 'Bid')}
          onClose={() => setClientOpen(false)}
        />
      )}
      {ratesOpen && (
        <GcRatesModal
          book={book}
          onChange={rates.setBook}
          onClear={rates.clear}
          onClose={() => setRatesOpen(false)}
        />
      )}
    </>,
  );

  return {
    openMain: openBid,
    closeMain: closeBid,
    openSettings: openRates,
    keys,
    countsPriced: true,
    pageBar: barParts(pageQty),
    jobBar,
    jobPrice: ready ? priced.price : null,
    priceFor: (p) => (ready ? priceBid(bid, quantities(p), trades.map((t) => ({ ...t, price: t.price === null ? null : t.priceFor(p) })), book).price : null),
    prices,
    buildInvoiceLines,
    // Contingency, overhead and profit are what's left over.
    costPlan: () => (ready && priced.lines.length ? { price: priced.price, lines: priced.lines.map((l) => ({ id: l.id, name: l.name, cost: l.cost })) } : null),
    // Each trade orders its own.
    orderItems: () => [],
    taxExempt: bid.taxExempt,
    rowExtra: () => null,
    panelExtra: null,
    sectionNote: () => '',
    menuExtra: () => null,
    windows,
  };
}
