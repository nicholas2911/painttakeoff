/**
 * The HVAC tool's state, pricing and windows for the open project. Same
 * shape as Plumbing's hook: counts linked to items, runs to a size or pipe.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ToolHost, ToolSession } from '../types';
import type { CountMeasurement, Measurement } from '../../measure/measureStore';
import type { InvoiceLine } from '../../invoice/invoiceModel';
import { formatLength } from '../../measure/units';
import { NEW_ITEM } from '../shared/CountPicker';
import { countedElsewhere } from '../shared/counts';
import { isDuct } from './choices';
import { estimate, takeoff } from './estimate';
import { loadHvacPriceBook, HVAC_DEFAULTS, saveHvacPriceBook, type HvacPriceBook } from './priceBook';
import {
  asItem, GROUP_COLORS, itemOf, loadJob, newItem, ownSize, pipeFor, runKindOf, saveJob, starterJob, tagsOf, withHvac, withoutTyped,
  type HvacJob, type TagPatch,
} from './job';
import { bySize, sizeKey, type Size } from './size';
import { HvacMenu, HvacRow, ItemPicker, JobBar } from './views/HvacBits';
import HvacJobModal from './views/HvacJobModal';
import HvacRatesModal from './views/HvacRatesModal';
import HvacEstimateView from './views/HvacEstimateView';

const FT_PER_M = 1 / 0.3048; // exact

export function useHvacTool(host: ToolHost): ToolSession {
  const { plan, currentProject, quotePages, pageMeasurements, defaultHeightM, deduct, units, business, saveDocPdf, editMeasurement } = host;
  const [book, setBook] = useState<HvacPriceBook>(() => loadHvacPriceBook());
  const [jobInfo, setJobState] = useState<HvacJob>(() => starterJob());
  const [estimateOpen, setEstimateOpen] = useState(false);
  /** This job's window, and the item whose name it opens on. */
  const [jobOpen, setJobOpen] = useState<{ focusId: string | null } | null>(null);
  const [ratesOpen, setRatesOpen] = useState(false);

  useEffect(() => {
    setJobState(currentProject ? loadJob(currentProject.id) : starterJob());
  }, [currentProject]);

  const setJob = useCallback(
    (j: HvacJob) => {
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
    (items: Measurement[]): string[] => barParts(estimate(takeoff([{ pageNum: 0, items, defaultHeightM, deduct }], pageJob, book), pageJob, book), units),
    [defaultHeightM, deduct, pageJob, book, units],
  );
  const pageBar = useMemo(() => barOf(pageMeasurements), [barOf, pageMeasurements]);

  /** Symbols of each item and runs of each pipe in the project. */
  const usage = useMemo(() => {
    const out: Record<string, number> = {};
    const add = (id: string | undefined, n: number) => id && (out[id] = (out[id] ?? 0) + n);
    for (const pg of quotePages)
      for (const m of pg.items) {
        const kind = runKindOf(m);
        if (m.kind === 'count') add(itemOf(m, jobInfo.items)?.id, m.points.length);
        else if (kind && !isDuct(kind)) add(pipeFor(kind, tagsOf(m).pipe, jobInfo)?.id, 1);
      }
    return out;
  }, [quotePages, jobInfo]);

  /** Every size typed on this job, to pick from for the next run. */
  const sizes = useMemo(() => {
    const out = new Map<string, Size>();
    for (const pg of quotePages) for (const m of pg.items) {
      const s = runKindOf(m) ? ownSize(m) : null;
      if (s) out.set(sizeKey(s), s);
    }
    return [...out.values()].sort(bySize);
  }, [quotePages]);

  const buildInvoiceLines = useCallback(
    (): InvoiceLine[] => job.scopes.map((s) => ({ description: s.name, qty: s.qty, amount: s.price })),
    [job],
  );

  const pickItem = useCallback(
    (m: CountMeasurement, id: string | null) => {
      let items = jobInfo.items;
      let pick = id;
      if (id === NEW_ITEM) {
        const made = newItem(items, /^Count \d+$/.test(m.label) ? '' : m.label);
        items = [...items, made];
        setJob({ ...jobInfo, items });
        setJobOpen({ focusId: made.id });
        pick = made.id;
      }
      editMeasurement(m.id, (x) => (x.kind === 'count' ? asItem(x, pick, items) : x));
    },
    [jobInfo, setJob, editMeasurement],
  );
  const tag = useCallback(
    (id: string, patch: TagPatch) => editMeasurement(id, (m) => (runKindOf(m) ? withHvac(m, patch) : m)),
    [editMeasurement],
  );

  const bits = (m: Measurement) => ({
    m,
    job: jobInfo,
    sizes,
    onItem: (id: string | null) => m.kind === 'count' && pickItem(m, id),
    onTag: (p: TagPatch) => tag(m.id, p),
  });
  const countPicker = (m: CountMeasurement): ReactNode => (
    <>
      <label className="qa-row">
        <span>Item</span>
        <ItemPicker className="qa-name" m={m} items={jobInfo.items} onPick={(id) => pickItem(m, id)} />
      </label>
      {!itemOf(m, jobInfo.items) && !countedElsewhere(m, 'hvac') && (
        <div className="count-help">Pick what this symbol is, so its price, hookup and labour are counted.</div>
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
        <HvacEstimateView
          business={business}
          projectName={currentProject?.name ?? plan?.name ?? 'project'}
          client={currentProject?.company ?? ''}
          job={jobInfo}
          takeoff={jobTakeoff}
          estimate={job}
          pageLabelOf={host.pageLabelOf}
          starterRates={JSON.stringify(book) === JSON.stringify(HVAC_DEFAULTS)}
          onOpenJob={() => setJobOpen({ focusId: null })}
          onOpenRates={openRates}
          onSavePdf={() => void saveDocPdf('hvac-estimate', 'Estimate')}
          onCreateInvoice={() => {
            setEstimateOpen(false);
            host.onCreateInvoice();
          }}
          onClose={closeEstimate}
        />
      )}
      {jobOpen && (
        <HvacJobModal job={jobInfo} usage={usage} focusId={jobOpen.focusId} onChange={setJob} onClose={() => setJobOpen(null)} />
      )}
      {ratesOpen && (
        <HvacRatesModal
          book={book}
          onChange={(b) => {
            setBook(b);
            saveHvacPriceBook(b);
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
    rowExtra: (m) => <HvacRow {...bits(m)} />,
    panelExtra: (
      <JobBar job={jobInfo} sizes={sizes} untagged={jobTakeoff.untagged.counts} unsized={jobTakeoff.unsized} onOpen={() => setJobOpen({ focusId: null })} />
    ),
    sectionNote: (section, rows) => {
      if (section !== 'duct' && section !== 'hvacpipe') return '';
      const parts = barOf(rows).join(', ');
      return `Showing ${section === 'duct' ? 'duct' : 'HVAC pipe'} only${parts ? ` — ${parts}` : ''}`;
    },
    menuExtra: (m, act) => <HvacMenu {...bits(m)} act={act} />,
    countPicker,
    countColor: (m) => {
      const x = itemOf(m, jobInfo.items);
      return x ? GROUP_COLORS[x.group] : undefined;
    },
    windows,
  };
}

function barParts(e: ReturnType<typeof estimate>, units: ToolHost['units']): string[] {
  const out: string[] = [];
  if (e.itemCount) out.push(`HVAC items ${e.itemCount.toLocaleString('en-CA')}`);
  if (e.ductFt >= 0.5) out.push(`duct ${formatLength(e.ductFt / FT_PER_M, units)}`);
  if (e.pipeFt >= 0.5) out.push(`pipe ${formatLength(e.pipeFt / FT_PER_M, units)}`);
  return out;
}
