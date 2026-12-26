/**
 * The General Contractor tool's state, pricing and windows for the open
 * project. It runs after the other tools and gets their live prices
 * (ToolHost.trades), so the bid follows every wall, floor and rate change.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ToolHost, ToolSession } from '../types';
import type { InvoiceLine } from '../../invoice/invoiceModel';
import { formatArea, formatLength } from '../../measure/units';
import { loadBid, saveBid, starterBid, type Bid } from './bid';
import { priceBid, quantities, type Quantities } from './price';
import { GC_DEFAULTS, loadGcPriceBook, saveGcPriceBook, type GcPriceBook } from './priceBook';
import BidSheet from './views/BidSheet';
import ClientBid from './views/ClientBid';
import GcRatesModal from './views/GcRatesModal';

const M2_PER_SF = 0.09290304; // exact
const M_PER_FT = 0.3048; // exact

export function useGcTool(host: ToolHost): ToolSession {
  const { plan, currentProject, quotePages, pageMeasurements, defaultHeightM, units, business, trades, saveDocPdf } = host;
  // The tools in use are fixed for the app's life.
  const toolIds = useMemo(() => trades.map((t) => t.id), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [book, setBook] = useState<GcPriceBook>(() => loadGcPriceBook());
  const [bid, setBidState] = useState<Bid>(() => starterBid(toolIds));
  const [sheetOpen, setSheetOpen] = useState(false);
  const [clientOpen, setClientOpen] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);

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
  const trade = trades.filter((t) => t.price > 0).length;
  // A job with only trade work (tile walls, trim) still has a bid to show.
  if (!jobBar.length && trade > 0) jobBar.push(`${trade} trade${trade === 1 ? '' : 's'}`);

  /** One line per phase: the bid as the client saw it. */
  const buildInvoiceLines = (): InvoiceLine[] =>
    priced.phases.map((p) => ({ description: p.name, qty: '', amount: p.price }));

  const openBid = useCallback(() => setSheetOpen(true), []);
  const closeBid = useCallback(() => {
    setSheetOpen(false);
    setClientOpen(false);
  }, []);
  const openRates = useCallback(() => setRatesOpen(true), []);
  const keys = useMemo(() => ({ q: openBid }), [openBid]);

  const windows: ReactNode = (
    <>
      {sheetOpen && (
        <BidSheet
          bid={bid}
          book={book}
          quantities={jobQty}
          trades={trades}
          priced={priced}
          starterRates={JSON.stringify(book) === JSON.stringify(GC_DEFAULTS)}
          onChange={setBid}
          onOpenRates={openRates}
          onOpenClientBid={() => setClientOpen(true)}
          onCreateInvoice={host.onCreateInvoice}
          onClose={closeBid}
        />
      )}
      {clientOpen && (
        <ClientBid
          business={business}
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
          onChange={(b) => {
            setBook(b);
            saveGcPriceBook(b);
          }}
          onClose={() => setRatesOpen(false)}
        />
      )}
    </>
  );

  return {
    openMain: openBid,
    closeMain: closeBid,
    openSettings: openRates,
    keys,
    countsPriced: true,
    pageBar: barParts(pageQty),
    jobBar,
    jobPrice: priced.price,
    buildInvoiceLines,
    taxExempt: bid.taxExempt,
    rowExtra: () => null,
    panelExtra: null,
    sectionNote: () => '',
    menuExtra: () => null,
    windows,
  };
}
