/**
 * The Exterior tool's state, pricing and windows for the open project.
 * Same shape as the other tools' hooks: the core gives it the measured
 * pages (only what it prices); it gives back totals, its price, its list
 * bits and its windows.
 */
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { ToolHost, ToolSession } from '../types';
import type { Measurement } from '../../measure/measureStore';
import type { InvoiceLine } from '../../invoice/invoiceModel';
import { formatArea, formatLength } from '../../measure/units';
import { cornersOf } from './geometry';
import { estimate, takeoff } from './estimate';
import { EXTERIOR_BOOK_KEY, EXTERIOR_DEFAULTS, loadExteriorPriceBook, saveExteriorPriceBook } from './priceBook';
import { EXTERIOR_PREFIX, loadJob, productIdOf, productUseOf, saveJob, takesPitch, withExterior, withoutReport } from './job';
import { ExteriorMenu, ExteriorRow, JobBar } from './views/ExteriorBits';
import { useBook, useJobItems, usePrices } from '../shared/prices';
import { planOf } from '../shared/jobCost';
import { orderFrom } from '../shared/orderList';
import { KIT, STANDARD } from './asks';
import ExteriorJobModal from './views/ExteriorJobModal';
import ExteriorRatesModal, { GROUPS } from './views/ExteriorRatesModal';
import ExteriorEstimateView from './views/ExteriorEstimateView';

const SF_PER_M2 = 1 / 0.09290304; // exact
const FT_PER_M = 1 / 0.3048; // exact

export function useExteriorTool(host: ToolHost): ToolSession {
  const { plan, currentProject, quotePages, pageMeasurements, defaultHeightM, deduct, units, editMeasurement } = host;
  const rates = useBook({
    tool: 'exterior', project: currentProject, key: EXTERIOR_BOOK_KEY, load: loadExteriorPriceBook, save: saveExteriorPriceBook, defaults: EXTERIOR_DEFAULTS, groups: GROUPS, standard: STANDARD,
  });
  const book = rates.book;
  const items = useJobItems({ kit: KIT, project: currentProject, prefix: EXTERIOR_PREFIX, load: loadJob, save: saveJob });
  const { job: jobInfo, setJob } = items;
  const [estimateOpen, setEstimateOpen] = useState(false);
  const [jobOpen, setJobOpen] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);

  const tracedOnly = useMemo(() => withoutReport(jobInfo), [jobInfo]);
  const jobTakeoff = useMemo(() => takeoff(quotePages, jobInfo, book), [quotePages, jobInfo, book]);
  const job = useMemo(() => estimate(jobTakeoff, jobInfo, book), [jobTakeoff, jobInfo, book]);
  const pageTakeoff = useMemo(
    () => takeoff([{ pageNum: 0, items: pageMeasurements, defaultHeightM, deduct }], tracedOnly, book),
    [pageMeasurements, defaultHeightM, deduct, tracedOnly, book],
  );
  const page = useMemo(() => estimate(pageTakeoff, jobInfo, book), [pageTakeoff, jobInfo, book]);

  const barParts = useCallback(
    (e: typeof job): string[] => {
      const out: string[] = [];
      const area = (name: string, sf: number) => sf >= 0.5 && out.push(`${name} ${formatArea(sf / SF_PER_M2, units)}`);
      const run = (name: string, ft: number) => ft >= 0.5 && out.push(`${name} ${formatLength(ft / FT_PER_M, units)}`);
      area('siding', e.sidingSF);
      run('soffit', e.soffitFt);
      run('fascia', e.fasciaFt);
      run('gutters', e.gutterFt);
      area('roof', e.roofSF);
      return out;
    },
    [units],
  );

  /** How many measurements in the project use each product id. */
  const usage = useMemo(() => {
    const out: Record<string, number> = {};
    for (const pg of quotePages)
      for (const m of pg.items) {
        const id = productUseOf(m) ? productIdOf(m) : undefined;
        if (id) out[id] = (out[id] ?? 0) + 1;
      }
    return out;
  }, [quotePages]);

  /** Corners the plan shows, beside the boxes that replace them. */
  const planCorners = useMemo(() => {
    const out = { outside: 0, inside: 0 };
    for (const pg of quotePages)
      for (const m of pg.items) {
        if (m.kind !== 'length' || m.purpose !== 'siding' || productIdOf(m) === 'none') continue;
        const c = cornersOf(m.points, m.totalMeters * FT_PER_M);
        out.outside += c.outside;
        out.inside += c.inside;
      }
    return out;
  }, [quotePages]);

  const jobBar = barParts(job);
  const prices = usePrices({
    name: 'Exterior', mainLabel: 'Estimate', groups: GROUPS, standard: STANDARD, basics: ['labourRate', 'markup'], book: rates, items,
    // Steep roofs are slowed in the takeoff itself, so those rates redo it.
    run: (b, swap) => {
      const j = swap(jobInfo);
      const same = JSON.stringify(b.steep) === JSON.stringify(book.steep);
      return estimate(same ? swap(jobTakeoff) : takeoff(quotePages, j, b), j, b);
    },
    deps: [jobTakeoff, jobInfo], takeoff: jobTakeoff, measured: jobBar,
  });
  const ready = prices.needs.length === 0;
  const buildInvoiceLines = useCallback(
    (): InvoiceLine[] => (ready ? job.scopes.map((s) => ({ description: s.name, qty: s.qty, amount: s.price })) : []),
    [job, ready],
  );

  const tag = useCallback(
    (id: string, patch: { product?: string | null; pitch?: number | null }) =>
      editMeasurement(id, (m) => (productUseOf(m) || takesPitch(m) ? withExterior(m, patch) : m)),
    [editMeasurement],
  );

  const roofSizes = useMemo(() => new Map(pageTakeoff.roofs.map((r) => [r.id, r.roofSF])), [pageTakeoff]);
  const rowExtra = useCallback(
    (m: Measurement): ReactNode => {
      const sf = roofSizes.get(m.id);
      return (
        <ExteriorRow
          m={m}
          job={jobInfo}
          sloped={sf ? `${formatArea(sf / SF_PER_M2, units)} on the slope` : ''}
          onTag={(p) => tag(m.id, p)}
        />
      );
    },
    [jobInfo, roofSizes, units, tag],
  );
  const menuExtra = useCallback(
    (m: Measurement, act: (f: () => void) => () => void): ReactNode => (
      <ExteriorMenu m={m} job={jobInfo} onTag={(p) => tag(m.id, p)} act={act} />
    ),
    [jobInfo, tag],
  );
  const panelExtra: ReactNode = <JobBar job={jobInfo} onOpen={() => setJobOpen(true)} />;
  const sectionNote = useCallback(
    (section: string, rows: Measurement[], all: Measurement[]): string => {
      // The rows in view, with every opening so siding shows net.
      const items = [...rows, ...all.filter((m) => m.kind === 'opening')];
      const t = takeoff([{ pageNum: 0, items, defaultHeightM, deduct }], tracedOnly, book);
      const parts = barParts(estimate(t, jobInfo, book)).join(', ');
      return section === 'outside' || section === 'roof' ? `Showing ${section === 'roof' ? 'the roof' : 'outside work'} only${parts ? ` — ${parts}` : ''}` : '';
    },
    [defaultHeightM, deduct, jobInfo, tracedOnly, book, barParts],
  );

  const openEstimate = useCallback(() => setEstimateOpen(true), []);
  const closeEstimate = useCallback(() => setEstimateOpen(false), []);
  const openRates = useCallback(() => setRatesOpen(true), []);
  const keys = useMemo(() => ({ q: openEstimate }), [openEstimate]);

  const windows: ReactNode = prices.provide(
    <>
      {prices.gate(estimateOpen, closeEstimate, () => (
        <ExteriorEstimateView
          projectName={currentProject?.name ?? plan?.name ?? 'project'}
          client={currentProject?.company ?? ''}
          job={jobInfo}
          takeoff={jobTakeoff}
          estimate={job}
          pageLabelOf={host.pageLabelOf}
          onOpenJob={() => setJobOpen(true)}
          onOpenRates={openRates}
          onCreateInvoice={() => {
            setEstimateOpen(false);
            host.onCreateInvoice();
          }}
          onClose={closeEstimate}
        />
      ), (
        <button className="tool" onClick={() => setJobOpen(true)}>
          This job…
        </button>
      ))}
      {jobOpen && (
        <ExteriorJobModal
          job={jobInfo}
          usage={usage}
          planCorners={planCorners}
          book={book}
          onChange={setJob}
          onClose={() => setJobOpen(false)}
        />
      )}
      {ratesOpen && (
        <ExteriorRatesModal
          book={book}
          onChange={rates.setBook}
          onClear={rates.clear}
          onClose={() => setRatesOpen(false)}
        />
      )}
    </>,
  );

  return {
    openMain: openEstimate,
    closeMain: closeEstimate,
    openSettings: openRates,
    keys,
    countsPriced: false,
    pageBar: barParts(page),
    jobBar,
    jobPrice: prices.only(job.price),
    priceFor: (p) => prices.only(estimate(takeoff(p, jobInfo, book), jobInfo, book).price),
    prices,
    buildInvoiceLines,
    costPlan: () => (ready ? planOf(job.scopes, job) : null),
    orderItems: () => (ready ? orderFrom(job.scopes.flatMap((s) => s.materials)) : []),
    rowExtra,
    panelExtra,
    sectionNote,
    menuExtra,
    windows,
  };
}
