/**
 * The Concrete & Masonry tool's state, pricing and windows for the open
 * project. Same shape as the other tools' hooks: traced things take a type
 * from the job's schedules, counts a pad or pier.
 */
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { ToolHost, ToolSession } from '../types';
import type { CountMeasurement, Measurement } from '../../measure/measureStore';
import type { InvoiceLine } from '../../invoice/invoiceModel';
import { formatArea } from '../../measure/units';
import { NEW_ITEM } from '../shared/CountPicker';
import { countedElsewhere } from '../shared/counts';
import { estimate, takeoff, volume, type Estimate } from './estimate';
import { CONCRETE_BOOK_KEY, CONCRETE_DEFAULTS, loadConcretePriceBook, saveConcretePriceBook } from './priceBook';
import { CONCRETE_PREFIX, asPad, choiceIn, loadJob, newPad, PAD_COLOR, padOf, saveJob, typeOf, withoutTyped, withType, type ConcreteJob } from './job';
import { ConcreteMenu, ConcreteRow, JobBar, PadPicker } from './views/ConcreteBits';
import { useBook, useJobItems, usePrices } from '../shared/prices';
import { planOf } from '../shared/jobCost';
import { orderFrom } from '../shared/orderList';
import { KIT, STANDARD } from './asks';
import ConcreteJobModal from './views/ConcreteJobModal';
import ConcreteRatesModal, { GROUPS } from './views/ConcreteRatesModal';
import ConcreteEstimateView from './views/ConcreteEstimateView';

const SF_PER_M2 = 1 / 0.09290304; // exact

export function useConcreteTool(host: ToolHost): ToolSession {
  const { plan, currentProject, quotePages, pageMeasurements, defaultHeightM, deduct, units, editMeasurement } = host;
  const rates = useBook({
    tool: 'concrete', project: currentProject, key: CONCRETE_BOOK_KEY, load: loadConcretePriceBook, save: saveConcretePriceBook, defaults: CONCRETE_DEFAULTS, groups: GROUPS, standard: STANDARD,
  });
  const book = rates.book;
  const items = useJobItems({ kit: KIT, project: currentProject, prefix: CONCRETE_PREFIX, load: loadJob, save: saveJob });
  const { job: jobInfo, setJob } = items;
  const [estimateOpen, setEstimateOpen] = useState(false);
  /** This job's window, and the pad whose name it opens on. */
  const [jobOpen, setJobOpen] = useState<{ focusId: string | null } | null>(null);
  const [ratesOpen, setRatesOpen] = useState(false);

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

  const jobBar = barParts(job, jobInfo, units);
  const prices = usePrices({
    name: 'Concrete & Masonry', mainLabel: 'Estimate', groups: GROUPS, standard: STANDARD, basics: ['labourRate', 'markup'], book: rates, items,
    run: (b, swap) => estimate(swap(jobTakeoff), swap(jobInfo), b),
    deps: [jobTakeoff, jobInfo], takeoff: jobTakeoff, measured: jobBar,
  });
  const ready = prices.needs.length === 0;
  const buildInvoiceLines = useCallback(
    (): InvoiceLine[] => (ready ? job.scopes.map((s) => ({ description: s.name, qty: s.qty, amount: s.price })) : []),
    [job, ready],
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

  const windows: ReactNode = prices.provide(
    <>
      {prices.gate(estimateOpen, closeEstimate, () => (
        <ConcreteEstimateView
          projectName={currentProject?.name ?? plan?.name ?? 'project'}
          client={currentProject?.company ?? ''}
          job={jobInfo}
          takeoff={jobTakeoff}
          estimate={job}
          pageLabelOf={host.pageLabelOf}
          onOpenJob={() => setJobOpen({ focusId: null })}
          onOpenRates={openRates}
          onCreateInvoice={() => {
            setEstimateOpen(false);
            host.onCreateInvoice();
          }}
          onClose={closeEstimate}
        />
      ), (
        <button className="tool" onClick={() => setJobOpen({ focusId: null })}>
          This job…
        </button>
      ))}
      {jobOpen && (
        <ConcreteJobModal job={jobInfo} usage={usage} focusId={jobOpen.focusId} onChange={setJob} onClose={() => setJobOpen(null)} />
      )}
      {ratesOpen && (
        <ConcreteRatesModal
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
    pageBar,
    jobBar,
    jobPrice: prices.only(job.price),
    priceFor: (p) => prices.only(estimate(takeoff(p, jobInfo, book), jobInfo, book).price),
    prices,
    buildInvoiceLines,
    costPlan: () => (ready ? planOf(job.scopes, job) : null),
    orderItems: () => (ready ? orderFrom(job.scopes.flatMap((s) => s.materials)) : []),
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
