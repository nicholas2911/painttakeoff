/**
 * The Electrical tool's state, pricing and windows for the open project.
 * Same shape as the other tools' hooks. It also gives the core's Count
 * card its device picker and each count its system's colour.
 */
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { ToolHost, ToolSession } from '../types';
import type { CountMeasurement, Measurement } from '../../measure/measureStore';
import type { InvoiceLine } from '../../invoice/invoiceModel';
import { formatLength } from '../../measure/units';
import { estimate, takeoff } from './estimate';
import { ELECTRICAL_BOOK_KEY, ELECTRICAL_DEFAULTS, loadElectricalPriceBook, saveElectricalPriceBook } from './priceBook';
import { ELECTRICAL_PREFIX, asDevice, deviceOf, loadJob, newDevice, saveJob, SYSTEM_COLORS, withElectrical, withoutTyped, wireOf, wireUseOf, type TagPatch } from './job';
import { NEW_ITEM } from '../shared/CountPicker';
import { countedElsewhere } from '../shared/counts';
import { DevicePicker, ElectricalMenu, ElectricalRow, JobBar } from './views/ElectricalBits';
import { useBook, useJobItems, usePrices } from '../shared/prices';
import { planOf } from '../shared/jobCost';
import { orderFrom } from '../shared/orderList';
import { KIT, STANDARD } from './asks';
import ElectricalJobModal from './views/ElectricalJobModal';
import ElectricalRatesModal, { GROUPS } from './views/ElectricalRatesModal';
import ElectricalEstimateView from './views/ElectricalEstimateView';

const FT_PER_M = 1 / 0.3048; // exact

export function useElectricalTool(host: ToolHost): ToolSession {
  const { plan, currentProject, quotePages, pageMeasurements, defaultHeightM, deduct, units, editMeasurement } = host;
  const rates = useBook({
    tool: 'electrical', project: currentProject, key: ELECTRICAL_BOOK_KEY, load: loadElectricalPriceBook, save: saveElectricalPriceBook, defaults: ELECTRICAL_DEFAULTS, groups: GROUPS, standard: STANDARD,
  });
  const book = rates.book;
  const items = useJobItems({ kit: KIT, project: currentProject, prefix: ELECTRICAL_PREFIX, load: loadJob, save: saveJob });
  const { job: jobInfo, setJob } = items;
  const [estimateOpen, setEstimateOpen] = useState(false);
  /** This job's window, and the device whose name it opens on. */
  const [jobOpen, setJobOpen] = useState<{ focusId: string | null } | null>(null);
  const [ratesOpen, setRatesOpen] = useState(false);

  const jobTakeoff = useMemo(() => takeoff(quotePages, jobInfo, book, defaultHeightM), [quotePages, jobInfo, book, defaultHeightM]);
  const job = useMemo(() => estimate(jobTakeoff, jobInfo, book), [jobTakeoff, jobInfo, book]);
  /** What's typed belongs to the job, not to the page on screen. */
  const pageJob = useMemo(() => withoutTyped(jobInfo), [jobInfo]);
  const barOf = useCallback(
    (items: Measurement[]): string[] => {
      const t = takeoff([{ pageNum: 0, items, defaultHeightM, deduct }], pageJob, book);
      return barParts(estimate(t, pageJob, book), units);
    },
    [defaultHeightM, deduct, pageJob, book, units],
  );
  const pageBar = useMemo(() => barOf(pageMeasurements), [barOf, pageMeasurements]);

  /** Symbols of each device and runs of each wire in the project. */
  const usage = useMemo(() => {
    const out: Record<string, number> = {};
    const add = (id: string | undefined, n: number) => id && (out[id] = (out[id] ?? 0) + n);
    for (const pg of quotePages)
      for (const m of pg.items) {
        if (m.kind === 'count') add(deviceOf(m, jobInfo.devices)?.id, m.points.length);
        else if (wireUseOf(m)) add(wireOf(m, jobInfo.wires)?.id, 1);
      }
    return out;
  }, [quotePages, jobInfo]);

  const jobBar = barParts(job, units);
  const prices = usePrices({
    name: 'Electrical', mainLabel: 'Estimate', groups: GROUPS, standard: STANDARD, basics: ['labourRate', 'markup'], book: rates, items,
    run: (b, swap) => estimate(swap(jobTakeoff), swap(jobInfo), b),
    deps: [jobTakeoff, jobInfo], takeoff: jobTakeoff, measured: jobBar,
  });
  const ready = prices.needs.length === 0;
  const buildInvoiceLines = useCallback(
    (): InvoiceLine[] => (ready ? job.scopes.map((s) => ({ description: s.name, qty: s.qty, amount: s.price })) : []),
    [job, ready],
  );

  const pickDevice = useCallback(
    (m: CountMeasurement, id: string | null) => {
      let devices = jobInfo.devices;
      let pick = id;
      if (id === NEW_ITEM) {
        const d = newDevice(devices, /^Count \d+$/.test(m.label) ? '' : m.label);
        devices = [...devices, d];
        setJob({ ...jobInfo, devices });
        setJobOpen({ focusId: d.id });
        pick = d.id;
      }
      editMeasurement(m.id, (x) => (x.kind === 'count' ? asDevice(x, pick, devices) : x));
    },
    [jobInfo, setJob, editMeasurement],
  );
  const tag = useCallback(
    (id: string, patch: TagPatch) => editMeasurement(id, (m) => (wireUseOf(m) ? withElectrical(m, patch) : m)),
    [editMeasurement],
  );

  const bits = (m: Measurement) => ({
    m,
    job: jobInfo,
    onDevice: (id: string | null) => m.kind === 'count' && pickDevice(m, id),
    onTag: (p: TagPatch) => tag(m.id, p),
  });
  const countPicker = (m: CountMeasurement): ReactNode => (
    <>
      <label className="qa-row">
        <span>Device</span>
        <DevicePicker className="qa-name" m={m} devices={jobInfo.devices} onPick={(id) => pickDevice(m, id)} />
      </label>
      {!deviceOf(m, jobInfo.devices) && !countedElsewhere(m, 'electrical') && <div className="count-help">Pick what this symbol is, so its box, parts and labour are priced.</div>}
    </>
  );

  const openEstimate = useCallback(() => setEstimateOpen(true), []);
  const closeEstimate = useCallback(() => setEstimateOpen(false), []);
  const openRates = useCallback(() => setRatesOpen(true), []);
  const keys = useMemo(() => ({ q: openEstimate }), [openEstimate]);

  const windows: ReactNode = prices.provide(
    <>
      {prices.gate(estimateOpen, closeEstimate, () => (
        <ElectricalEstimateView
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
        <ElectricalJobModal job={jobInfo} usage={usage} focusId={jobOpen.focusId} onChange={setJob} onClose={() => setJobOpen(null)} />
      )}
      {ratesOpen && (
        <ElectricalRatesModal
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
    priceFor: (p) => prices.only(estimate(takeoff(p, jobInfo, book, defaultHeightM), jobInfo, book).price),
    prices,
    buildInvoiceLines,
    costPlan: () => (ready ? planOf(job.scopes, job) : null),
    orderItems: () => (ready ? orderFrom(job.scopes.flatMap((s) => s.materials)) : []),
    rowExtra: (m) => <ElectricalRow {...bits(m)} />,
    panelExtra: <JobBar job={jobInfo} untagged={jobTakeoff.untagged.counts} onOpen={() => setJobOpen({ focusId: null })} />,
    sectionNote: (section, rows) => {
      if (section !== 'wiring') return '';
      const parts = barOf(rows).join(', ');
      return `Showing wiring only${parts ? ` — ${parts}` : ''}`;
    },
    menuExtra: (m, act) => <ElectricalMenu {...bits(m)} act={act} />,
    countPicker,
    countColor: (m) => {
      const d = deviceOf(m, jobInfo.devices);
      return d ? SYSTEM_COLORS[d.system] : undefined;
    },
    windows,
  };
}

function barParts(e: ReturnType<typeof estimate>, units: ToolHost['units']): string[] {
  const out: string[] = [];
  if (e.deviceCount) out.push(`devices ${e.deviceCount.toLocaleString('en-CA')}`);
  if (e.wireFt >= 0.5) out.push(`wire ${formatLength(e.wireFt / FT_PER_M, units)}`);
  return out;
}
