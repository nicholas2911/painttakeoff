/**
 * The Plumbing tool's state, pricing and windows for the open project.
 * Same shape as Electrical's hook: counts linked to fixtures, runs to pipe.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ToolHost, ToolSession } from '../types';
import type { CountMeasurement, Measurement } from '../../measure/measureStore';
import type { InvoiceLine } from '../../invoice/invoiceModel';
import { formatLength } from '../../measure/units';
import { NEW_ITEM } from '../shared/CountPicker';
import { countedElsewhere } from '../shared/counts';
import { estimate, takeoff } from './estimate';
import { loadPlumbingPriceBook, PLUMBING_DEFAULTS, savePlumbingPriceBook, type PlumbingPriceBook } from './priceBook';
import {
  asFixture, fixtureOf, GROUP_COLORS, loadJob, newFixture, pipeFor, runKindOf, saveJob, starterJob, tagsOf, withoutTyped, withPlumbing,
  type PlumbingJob, type TagPatch,
} from './job';
import { FixturePicker, JobBar, PlumbingMenu, PlumbingRow } from './views/PlumbingBits';
import PlumbingJobModal from './views/PlumbingJobModal';
import PlumbingRatesModal from './views/PlumbingRatesModal';
import PlumbingEstimateView from './views/PlumbingEstimateView';

const FT_PER_M = 1 / 0.3048; // exact

export function usePlumbingTool(host: ToolHost): ToolSession {
  const { plan, currentProject, quotePages, pageMeasurements, defaultHeightM, deduct, units, business, saveDocPdf, editMeasurement } = host;
  const [book, setBook] = useState<PlumbingPriceBook>(() => loadPlumbingPriceBook());
  const [jobInfo, setJobState] = useState<PlumbingJob>(() => starterJob());
  const [estimateOpen, setEstimateOpen] = useState(false);
  /** This job's window, and the fixture whose name it opens on. */
  const [jobOpen, setJobOpen] = useState<{ focusId: string | null } | null>(null);
  const [ratesOpen, setRatesOpen] = useState(false);

  useEffect(() => {
    setJobState(currentProject ? loadJob(currentProject.id) : starterJob());
  }, [currentProject]);

  const setJob = useCallback(
    (j: PlumbingJob) => {
      setJobState(j);
      if (currentProject) saveJob(currentProject.id, j);
    },
    [currentProject],
  );

  const jobTakeoff = useMemo(() => takeoff(quotePages, jobInfo, defaultHeightM), [quotePages, jobInfo, defaultHeightM]);
  const job = useMemo(() => estimate(jobTakeoff, jobInfo, book), [jobTakeoff, jobInfo, book]);
  /** What's typed belongs to the job, not to the page on screen. */
  const pageJob = useMemo(() => withoutTyped(jobInfo), [jobInfo]);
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

  const buildInvoiceLines = useCallback(
    (): InvoiceLine[] => job.scopes.map((s) => ({ description: s.name, qty: s.qty, amount: s.price })),
    [job],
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

  const windows: ReactNode = (
    <>
      {estimateOpen && (
        <PlumbingEstimateView
          business={business}
          projectName={currentProject?.name ?? plan?.name ?? 'project'}
          client={currentProject?.company ?? ''}
          job={jobInfo}
          takeoff={jobTakeoff}
          estimate={job}
          pageLabelOf={host.pageLabelOf}
          starterRates={JSON.stringify(book) === JSON.stringify(PLUMBING_DEFAULTS)}
          onOpenJob={() => setJobOpen({ focusId: null })}
          onOpenRates={openRates}
          onSavePdf={() => void saveDocPdf('plumbing-estimate', 'Estimate')}
          onCreateInvoice={() => {
            setEstimateOpen(false);
            host.onCreateInvoice();
          }}
          onClose={closeEstimate}
        />
      )}
      {jobOpen && (
        <PlumbingJobModal job={jobInfo} usage={usage} focusId={jobOpen.focusId} onChange={setJob} onClose={() => setJobOpen(null)} />
      )}
      {ratesOpen && (
        <PlumbingRatesModal
          book={book}
          onChange={(b) => {
            setBook(b);
            savePlumbingPriceBook(b);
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
    jobBar: barParts(job, units),
    jobPrice: job.price,
    buildInvoiceLines,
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
