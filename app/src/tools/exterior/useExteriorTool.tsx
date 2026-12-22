/**
 * The Exterior tool's state, pricing and windows for the open project.
 * Same shape as the other tools' hooks: the core gives it the measured
 * pages (only what it prices); it gives back totals, its price, its list
 * bits and its windows.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ToolHost, ToolSession } from '../types';
import type { Measurement } from '../../measure/measureStore';
import type { InvoiceLine } from '../../invoice/invoiceModel';
import { formatArea, formatLength } from '../../measure/units';
import { cornersOf } from './geometry';
import { estimate, takeoff } from './estimate';
import { EXTERIOR_DEFAULTS, loadExteriorPriceBook, saveExteriorPriceBook, type ExteriorPriceBook } from './priceBook';
import { loadJob, productIdOf, productUseOf, saveJob, starterJob, takesPitch, withExterior, type ExteriorJob } from './job';
import { ExteriorMenu, ExteriorRow, JobBar } from './views/ExteriorBits';
import ExteriorJobModal from './views/ExteriorJobModal';
import ExteriorRatesModal from './views/ExteriorRatesModal';
import ExteriorEstimateView from './views/ExteriorEstimateView';

const SF_PER_M2 = 1 / 0.09290304; // exact
const FT_PER_M = 1 / 0.3048; // exact

export function useExteriorTool(host: ToolHost): ToolSession {
  const { plan, currentProject, quotePages, pageMeasurements, defaultHeightM, deduct, units, business, saveDocPdf, editMeasurement } = host;
  const [book, setBook] = useState<ExteriorPriceBook>(() => loadExteriorPriceBook());
  const [jobInfo, setJobState] = useState<ExteriorJob>(() => starterJob());
  const [estimateOpen, setEstimateOpen] = useState(false);
  const [jobOpen, setJobOpen] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);

  useEffect(() => {
    setJobState(currentProject ? loadJob(currentProject.id) : starterJob());
  }, [currentProject]);

  const setJob = useCallback(
    (j: ExteriorJob) => {
      setJobState(j);
      if (currentProject) saveJob(currentProject.id, j);
    },
    [currentProject],
  );

  const jobTakeoff = useMemo(() => takeoff(quotePages, jobInfo, book), [quotePages, jobInfo, book]);
  const job = useMemo(() => estimate(jobTakeoff, jobInfo, book), [jobTakeoff, jobInfo, book]);
  const pageTakeoff = useMemo(
    () => takeoff([{ pageNum: 0, items: pageMeasurements, defaultHeightM, deduct }], jobInfo, book),
    [pageMeasurements, defaultHeightM, deduct, jobInfo, book],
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

  const buildInvoiceLines = useCallback(
    (): InvoiceLine[] => job.scopes.map((s) => ({ description: s.name, qty: s.qty, amount: s.price })),
    [job],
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
      const t = takeoff([{ pageNum: 0, items, defaultHeightM, deduct }], jobInfo, book);
      const parts = barParts(estimate(t, jobInfo, book)).join(', ');
      return section === 'outside' || section === 'roof' ? `Showing ${section === 'roof' ? 'the roof' : 'outside work'} only${parts ? ` — ${parts}` : ''}` : '';
    },
    [defaultHeightM, deduct, jobInfo, book, barParts],
  );

  const openEstimate = useCallback(() => setEstimateOpen(true), []);
  const closeEstimate = useCallback(() => setEstimateOpen(false), []);
  const openRates = useCallback(() => setRatesOpen(true), []);
  const keys = useMemo(() => ({ q: openEstimate }), [openEstimate]);

  const windows: ReactNode = (
    <>
      {estimateOpen && (
        <ExteriorEstimateView
          business={business}
          projectName={currentProject?.name ?? plan?.name ?? 'project'}
          client={currentProject?.company ?? ''}
          job={jobInfo}
          takeoff={jobTakeoff}
          estimate={job}
          pageLabelOf={host.pageLabelOf}
          starterRates={JSON.stringify(book) === JSON.stringify(EXTERIOR_DEFAULTS)}
          onOpenJob={() => setJobOpen(true)}
          onOpenRates={openRates}
          onSavePdf={() => void saveDocPdf('exterior-estimate', 'Estimate')}
          onCreateInvoice={() => {
            setEstimateOpen(false);
            host.onCreateInvoice();
          }}
          onClose={closeEstimate}
        />
      )}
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
          onChange={(b) => {
            setBook(b);
            saveExteriorPriceBook(b);
          }}
          onClose={() => setRatesOpen(false)}
        />
      )}
    </>
  );

  return {
    openMain: openEstimate,
    closeMain: closeEstimate,
    openSettings: openRates,
    keys,
    countsPriced: false,
    pageBar: barParts(page),
    jobBar: barParts(job),
    jobPrice: job.price,
    buildInvoiceLines,
    rowExtra,
    panelExtra,
    sectionNote,
    menuExtra,
    windows,
  };
}
