/**
 * The Concrete & Masonry tool's state, pricing and windows for the open
 * project. Same shape as the other tools' hooks: traced things take a type
 * from the job's schedules, counts a pad or pier.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ToolHost, ToolSession } from '../types';
import type { CountMeasurement, Measurement } from '../../measure/measureStore';
import type { InvoiceLine } from '../../invoice/invoiceModel';
import { formatArea } from '../../measure/units';
import { NEW_ITEM } from '../shared/CountPicker';
import { countedElsewhere } from '../shared/counts';
import { estimate, takeoff, volume, type Estimate } from './estimate';
import { CONCRETE_DEFAULTS, loadConcretePriceBook, saveConcretePriceBook, type ConcretePriceBook } from './priceBook';
import { asPad, choiceIn, loadJob, newPad, PAD_COLOR, padOf, saveJob, starterJob, typeOf, withoutTyped, withType, type ConcreteJob } from './job';
import { ConcreteMenu, ConcreteRow, JobBar, PadPicker } from './views/ConcreteBits';
import ConcreteJobModal from './views/ConcreteJobModal';
import ConcreteRatesModal from './views/ConcreteRatesModal';
import ConcreteEstimateView from './views/ConcreteEstimateView';

const SF_PER_M2 = 1 / 0.09290304; // exact

export function useConcreteTool(host: ToolHost): ToolSession {
  const { plan, currentProject, quotePages, pageMeasurements, defaultHeightM, deduct, units, business, saveDocPdf, editMeasurement } = host;
  const [book, setBook] = useState<ConcretePriceBook>(() => loadConcretePriceBook());
  const [jobInfo, setJobState] = useState<ConcreteJob>(() => starterJob());
  const [estimateOpen, setEstimateOpen] = useState(false);
  /** This job's window, and the pad whose name it opens on. */
  const [jobOpen, setJobOpen] = useState<{ focusId: string | null } | null>(null);
  const [ratesOpen, setRatesOpen] = useState(false);

  useEffect(() => {
    setJobState(currentProject ? loadJob(currentProject.id) : starterJob());
  }, [currentProject]);

  const setJob = useCallback(
    (j: ConcreteJob) => {
      setJobState(j);
      if (currentProject) saveJob(currentProject.id, j);
    },
    [currentProject],
  );

  const jobTakeoff = useMemo(() => takeoff(quotePages, jobInfo, book), [quotePages, jobInfo, book]);
  const job = useMemo(() => estimate(jobTakeoff, jobInfo, book), [jobTakeoff, jobInfo, book]);
  /** What's typed belongs to the job, not to the page on screen. */
  const pageJob = useMemo(() => withoutTyped(jobInfo), [jobInfo]);
  const barOf = useCallback(
    (items: Measurement[]): string[] =>
      barParts(estimate(takeoff([{ pageNum: 0, items, defaultHeightM, deduct }], pageJob, book), pageJob, book), pageJob, units),
    [defaultHeightM, deduct, pageJob, book, units],
  );
  const pageBar = useMemo(() => barOf(pageMeasurements), [barOf, pageMeasurements]);

  /** Measurements of each type, and symbols of each pad, in the project. */
  const usage = useMemo(() => {
    const out: Record<string, number> = {};
    const add = (id: string | undefined, n: number) => id && (out[id] = (out[id] ?? 0) + n);
    for (const pg of quotePages)
      for (const m of pg.items) {
        const c = choiceIn(m);
        if (m.kind === 'count') add(padOf(m, jobInfo.pads)?.id, m.points.length);
        else if (c) add(typeOf(m, c, jobInfo)?.id, 1);
      }
    return out;
  }, [quotePages, jobInfo]);

  const buildInvoiceLines = useCallback(
    (): InvoiceLine[] => job.scopes.map((s) => ({ description: s.name, qty: s.qty, amount: s.price })),
    [job],
  );

  const pickPad = useCallback(
    (m: CountMeasurement, id: string | null) => {
      let pads = jobInfo.pads;
      let pick = id;
      if (id === NEW_ITEM) {
        const p = newPad(pads, /^Count \d+$/.test(m.label) ? '' : m.label);
        pads = [...pads, p];
        setJob({ ...jobInfo, pads });
        setJobOpen({ focusId: p.id });
        pick = p.id;
      }
      editMeasurement(m.id, (x) => (x.kind === 'count' ? asPad(x, pick, pads) : x));
    },
    [jobInfo, setJob, editMeasurement],
  );

  const bits = (m: Measurement) => ({
    m,
    job: jobInfo,
    onPad: (id: string | null) => m.kind === 'count' && pickPad(m, id),
    onType: (id: string | null) => editMeasurement(m.id, (x) => (x.kind === 'area' || choiceIn(x) ? withType(x, id) : x)),
  });
  const countPicker = (m: CountMeasurement): ReactNode => (
    <>
      <label className="qa-row">
        <span>Pad or pier</span>
        <PadPicker className="qa-name" m={m} pads={jobInfo.pads} onPick={(id) => pickPad(m, id)} />
      </label>
      {!padOf(m, jobInfo.pads) && !countedElsewhere(m, 'concrete') && (
        <div className="count-help">Pick what this symbol is, so its concrete, forms and rebar are priced.</div>
      )}
    </>
  );

  const openEstimate = useCallback(() => setEstimateOpen(true), []);
  const closeEstimate = useCallback(() => setEstimateOpen(false), []);
  const openRates = useCallback(() => setRatesOpen(true), []);
  const keys = useMemo(() => ({ q: openEstimate }), [openEstimate]);

  const windows: ReactNode = (
    <>
      {estimateOpen && (
        <ConcreteEstimateView
          business={business}
          projectName={currentProject?.name ?? plan?.name ?? 'project'}
          client={currentProject?.company ?? ''}
          job={jobInfo}
          takeoff={jobTakeoff}
          estimate={job}
          pageLabelOf={host.pageLabelOf}
          starterRates={JSON.stringify(book) === JSON.stringify(CONCRETE_DEFAULTS)}
          onOpenJob={() => setJobOpen({ focusId: null })}
          onOpenRates={openRates}
          onSavePdf={() => void saveDocPdf('concrete-estimate', 'Estimate')}
          onCreateInvoice={() => {
            setEstimateOpen(false);
            host.onCreateInvoice();
          }}
          onClose={closeEstimate}
        />
      )}
      {jobOpen && (
        <ConcreteJobModal job={jobInfo} usage={usage} focusId={jobOpen.focusId} onChange={setJob} onClose={() => setJobOpen(null)} />
      )}
      {ratesOpen && (
        <ConcreteRatesModal
          book={book}
          onChange={(b) => {
            setBook(b);
            saveConcretePriceBook(b);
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
    pageBar,
    jobBar: barParts(job, jobInfo, units),
    jobPrice: job.price,
    buildInvoiceLines,
    rowExtra: (m) => <ConcreteRow {...bits(m)} />,
    panelExtra: <JobBar job={jobInfo} untagged={jobTakeoff.untagged.counts} onOpen={() => setJobOpen({ focusId: null })} />,
    sectionNote: (section, rows, all) => {
      if (section !== 'concrete' && section !== 'masonry') return '';
      // The rows in view, with every opening so walls show net.
      const parts = barOf([...rows, ...all.filter((m) => m.kind === 'opening')]).join(', ');
      return `Showing ${section} only${parts ? ` — ${parts}` : ''}`;
    },
    menuExtra: (m, act) => <ConcreteMenu {...bits(m)} act={act} />,
    countPicker,
    countColor: (m) => (padOf(m, jobInfo.pads) ? PAD_COLOR : undefined),
    windows,
  };
}

function barParts(e: Estimate, job: ConcreteJob, units: ToolHost['units']): string[] {
  const out: string[] = [];
  if (e.concreteM3 >= 0.005) out.push(`concrete ${volume(e.concreteM3, job)}`);
  if (e.masonrySF >= 0.5) out.push(`masonry ${formatArea(e.masonrySF / SF_PER_M2, units)}`);
  return out;
}
