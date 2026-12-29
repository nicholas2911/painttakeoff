/**
 * The Plumbing tool's state, pricing and windows for the open project.
 * Same shape as Electrical's hook: counts linked to fixtures, runs to pipe.
 */
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { ToolHost, ToolSession } from '../types';
import type { CountMeasurement, Measurement } from '../../measure/measureStore';
import type { InvoiceLine } from '../../invoice/invoiceModel';
import { formatLength } from '../../measure/units';
import { NEW_ITEM } from '../shared/CountPicker';
import { countedElsewhere } from '../shared/counts';
import { estimate, takeoff } from './estimate';
import { PLUMBING_BOOK_KEY, loadPlumbingPriceBook, PLUMBING_DEFAULTS, savePlumbingPriceBook } from './priceBook';
import { PLUMBING_PREFIX, asFixture, fixtureOf, GROUP_COLORS, loadJob, newFixture, pipeFor, runKindOf, saveJob, tagsOf, countedOnly, withoutTyped, withPlumbing, type TagPatch } from './job';
import { FixturePicker, JobBar, PlumbingMenu, PlumbingRow } from './views/PlumbingBits';
import { useBook, useJobItems, usePrices } from '../shared/prices';
import { planOf } from '../shared/jobCost';
import { orderFrom } from '../shared/orderList';
import { KIT, STANDARD } from './asks';
import PlumbingJobModal from './views/PlumbingJobModal';
import PlumbingRatesModal, { GROUPS } from './views/PlumbingRatesModal';
import PlumbingEstimateView from './views/PlumbingEstimateView';

const FT_PER_M = 1 / 0.3048; // exact

export function usePlumbingTool(host: ToolHost): ToolSession {
  const { plan, currentProject, quotePages, pageMeasurements, defaultHeightM, deduct, units, editMeasurement } = host;
  const rates = useBook({
    tool: 'plumbing', project: currentProject, key: PLUMBING_BOOK_KEY, load: loadPlumbingPriceBook, save: savePlumbingPriceBook, defaults: PLUMBING_DEFAULTS, groups: GROUPS, standard: STANDARD,
  });
  const book = rates.book;
  const items = useJobItems({ kit: KIT, project: currentProject, prefix: PLUMBING_PREFIX, load: loadJob, save: saveJob });
  const { job: jobInfo, setJob } = items;
  const [estimateOpen, setEstimateOpen] = useState(false);
  /** This job's window, and the fixture whose name it opens on. */
  const [jobOpen, setJobOpen] = useState<{ focusId: string | null } | null>(null);
  const [ratesOpen, setRatesOpen] = useState(false);

  const jobTakeoff = useMemo(() => takeoff(quotePages, jobInfo, defaultHeightM), [quotePages, jobInfo, defaultHeightM]);
  const job = useMemo(() => estimate(jobTakeoff, jobInfo, book), [jobTakeoff, jobInfo, book]);
  /** What's typed belongs to the job, not to the page on screen. */
  const pageJob = useMemo(() => withoutTyped(jobInfo), [jobInfo]);
  const countedJob = useMemo(() => countedOnly(jobInfo), [jobInfo]);
  const barOf = useCallback(
    (items: Measurement[]): string[] => barParts(estimate(takeoff([{ pageNum: 0, items, defaultHeightM, deduct }], pageJob), pageJob, book), units),
    [defaultHeightM, deduct, pageJob, book, units],
  );
  const pageBar = useMemo(() => barOf(pageMeasurements), [barOf, pageMeasurements]);

  /** Symbols of each fixture and runs of each pipe in the project. */
  const usage = useMemo(() => {
    const out: Record<string, number> = {};
    const add = (id: string | undefined, n: number) => id && (out[id] = (out[id] ?? 0) + n);
    for (const pg of quotePages)
      for (const m of pg.items) {
        const kind = runKindOf(m);
        if (m.kind === 'count') add(fixtureOf(m, jobInfo.fixtures)?.id, m.points.length);
        else if (kind) add(pipeFor(kind, tagsOf(m).pipe, jobInfo)?.id, 1);
      }
    return out;
  }, [quotePages, jobInfo]);

  const jobBar = barParts(job, units);
  const prices = usePrices({
    name: 'Plumbing', mainLabel: 'Estimate', groups: GROUPS, standard: STANDARD, basics: ['labourRate', 'markup'], book: rates, items,
    run: (b, swap) => estimate(swap(jobTakeoff), swap(jobInfo), b),
    deps: [jobTakeoff, jobInfo], takeoff: jobTakeoff, measured: jobBar,
  });
  const ready = prices.needs.length === 0;
  const buildInvoiceLines = useCallback(
    (): InvoiceLine[] => (ready ? job.scopes.map((s) => ({ description: s.name, qty: s.qty, amount: s.price })) : []),
    [job, ready],
  );

  const pickFixture = useCallback(
    (m: CountMeasurement, id: string | null) => {
      let fixtures = jobInfo.fixtures;
      let pick = id;
      if (id === NEW_ITEM) {
        const f = newFixture(fixtures, /^Count \d+$/.test(m.label) ? '' : m.label);
        fixtures = [...fixtures, f];
        setJob({ ...jobInfo, fixtures });
        setJobOpen({ focusId: f.id });
        pick = f.id;
      }
      editMeasurement(m.id, (x) => (x.kind === 'count' ? asFixture(x, pick, fixtures) : x));
    },
    [jobInfo, setJob, editMeasurement],
  );
  const tag = useCallback(
    (id: string, patch: TagPatch) => editMeasurement(id, (m) => (runKindOf(m) ? withPlumbing(m, patch) : m)),
    [editMeasurement],
  );

  const bits = (m: Measurement) => ({
    m,
    job: jobInfo,
    onFixture: (id: string | null) => m.kind === 'count' && pickFixture(m, id),
    onTag: (p: TagPatch) => tag(m.id, p),
  });
  const countPicker = (m: CountMeasurement): ReactNode => (
    <>
      <label className="qa-row">
        <span>Fixture</span>
        <FixturePicker className="qa-name" m={m} fixtures={jobInfo.fixtures} onPick={(id) => pickFixture(m, id)} />
      </label>
      {!fixtureOf(m, jobInfo.fixtures) && !countedElsewhere(m, 'plumbing') && (
        <div className="count-help">Pick what this symbol is, so its parts, pipe and labour are priced.</div>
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
        <PlumbingEstimateView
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
        <PlumbingJobModal job={jobInfo} takeoff={jobTakeoff} usage={usage} focusId={jobOpen.focusId} onChange={setJob} onClose={() => setJobOpen(null)} />
      )}
      {ratesOpen && (
        <PlumbingRatesModal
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
    priceFor: (p) => prices.only(estimate(takeoff(p, countedJob, defaultHeightM), countedJob, book).price),
    prices,
    buildInvoiceLines,
    costPlan: () => (ready ? planOf(job.scopes, job) : null),
    orderItems: () => (ready ? orderFrom(job.scopes.flatMap((s) => s.materials)) : []),
    rowExtra: (m) => <PlumbingRow {...bits(m)} />,
    panelExtra: <JobBar job={jobInfo} untagged={jobTakeoff.untagged.counts} onOpen={() => setJobOpen({ focusId: null })} />,
    sectionNote: (section, rows) => {
      if (section !== 'piping') return '';
      const parts = barOf(rows).join(', ');
      return `Showing pipe only${parts ? ` — ${parts}` : ''}`;
    },
    menuExtra: (m, act) => <PlumbingMenu {...bits(m)} act={act} />,
    countPicker,
    countColor: (m) => {
      const f = fixtureOf(m, jobInfo.fixtures);
      return f ? GROUP_COLORS[f.group] : undefined;
    },
    windows,
  };
}

function barParts(e: ReturnType<typeof estimate>, units: ToolHost['units']): string[] {
  const out: string[] = [];
  if (e.fixtureCount) out.push(`fixtures ${e.fixtureCount.toLocaleString('en-CA')}`);
  if (e.pipeFt >= 0.5) out.push(`pipe ${formatLength(e.pipeFt / FT_PER_M, units)}`);
  return out;
}
