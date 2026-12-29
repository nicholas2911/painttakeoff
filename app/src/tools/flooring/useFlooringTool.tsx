/**
 * The Flooring & Tile tool's state, pricing and windows for the open
 * project. Same shape as the other tools' hooks: the core gives it the
 * measured pages (only what it prices); it gives back totals, its price,
 * its list bits and its windows.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ToolHost, ToolSession } from '../types';
import type { Measurement } from '../../measure/measureStore';
import type { InvoiceLine } from '../../invoice/invoiceModel';
import { formatArea, formatLength } from '../../measure/units';
import { estimate, takeoff } from './estimate';
import { loadStairs, saveStairs, type Stair } from './stairs';
import { FLOORING_BOOK_KEY, FLOORING_DEFAULTS, loadFlooringPriceBook, saveFlooringPriceBook } from './priceBook';
import {
  FLOOR_CODES_PREFIX,
  floorCodeIdOf,
  loadFloorCodes,
  saveFloorCodes,
  takesFloorCode,
  withFloorCode,
  type FloorCode,
} from './floorCodes';
import { FloorCodeMenu, FloorCodeRow, FloorCodesBar } from './views/FloorCodeBits';
import FloorCodesModal from './views/FloorCodesModal';
import { useBook, useJobItems, usePrices } from '../shared/prices';
import { planOf } from '../shared/jobCost';
import { orderFrom } from '../shared/orderList';
import { GROUPS, KIT, type FloorJob } from './asks';
import FlooringPriceBookModal from './views/FlooringPriceBookModal';
import FlooringEstimateView from './views/FlooringEstimateView';

const SF_PER_M2 = 1 / 0.09290304; // exact
const FT_PER_M = 1 / 0.3048; // exact

const loadJob = (id: string): FloorJob => ({ codes: loadFloorCodes(id) });
const saveJob = (id: string, j: FloorJob) => saveFloorCodes(id, j.codes);

export function useFlooringTool(host: ToolHost): ToolSession {
  const { plan, currentProject, quotePages, pageMeasurements, defaultHeightM, deduct, units, editMeasurement } =
    host;
  const rates = useBook({
    tool: 'flooring', project: currentProject, key: FLOORING_BOOK_KEY, load: loadFlooringPriceBook, save: saveFlooringPriceBook, defaults: FLOORING_DEFAULTS, groups: GROUPS,
  });
  const book = rates.book;
  const items = useJobItems({ kit: KIT, project: currentProject, prefix: FLOOR_CODES_PREFIX, load: loadJob, save: saveJob });
  const codes = items.job.codes;
  const setCodes = (c: FloorCode[]) => items.setJob({ codes: c });
  const [stairs, setStairsState] = useState<Stair[]>([]);
  const projectId = currentProject?.id;
  useEffect(() => setStairsState(projectId ? loadStairs(projectId) : []), [projectId]);
  const setStairs = (s: Stair[]) => {
    setStairsState(s);
    if (projectId) saveStairs(projectId, s);
  };
  const [estimateOpen, setEstimateOpen] = useState(false);
  const [codesOpen, setCodesOpen] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);

  const jobTakeoff = useMemo(() => takeoff(quotePages, codes, book, stairs), [quotePages, codes, book, stairs]);
  const job = useMemo(() => estimate(jobTakeoff, book), [jobTakeoff, book]);
  const pageTakeoff = useMemo(
    () => takeoff([{ pageNum: 0, items: pageMeasurements, defaultHeightM, deduct }], codes, book),
    [pageMeasurements, defaultHeightM, deduct, codes, book],
  );
  const page = useMemo(() => estimate(pageTakeoff, book), [pageTakeoff, book]);

  /** The totals bar: floor area, tiled walls and base. */
  const barParts = useCallback(
    (e: typeof job): string[] => {
      const out: string[] = [];
      if (e.floorSF >= 0.5) out.push(`floors ${formatArea(e.floorSF / SF_PER_M2, units)}`);
      if (e.wallSF >= 0.5) out.push(`tile walls ${formatArea(e.wallSF / SF_PER_M2, units)}`);
      if (e.baseFt >= 0.5) out.push(`base ${formatLength(e.baseFt / FT_PER_M, units)}`);
      return out;
    },
    [units],
  );

  /** How many measurements in the project use each code id. */
  const usage = useMemo(() => {
    const out: Record<string, number> = {};
    for (const pg of quotePages)
      for (const m of pg.items) {
        const id = floorCodeIdOf(m);
        if (id) out[id] = (out[id] ?? 0) + 1;
      }
    return out;
  }, [quotePages]);

  const steps = jobTakeoff.stairs.reduce((s, x) => s + x.steps, 0);
  const jobBar = [...barParts(job), ...(steps ? [`${steps.toLocaleString('en-CA')} stair step${steps === 1 ? '' : 's'}`] : [])];
  const prices = usePrices({
    name: 'Flooring & Tile', mainLabel: 'Estimate', groups: GROUPS, basics: ['labourRate', 'markup'], book: rates, items,
    run: (b, swap) => estimate(swap(jobTakeoff), b),
    deps: [jobTakeoff], takeoff: jobTakeoff, measured: jobBar,
  });
  const ready = prices.needs.length === 0;
  const buildInvoiceLines = useCallback(
    (): InvoiceLine[] => (ready ? job.scopes.map((s) => ({ description: s.name, qty: s.qty, amount: s.price })) : []),
    [job, ready],
  );

  const setCode = useCallback(
    (id: string, codeId: string | null) => editMeasurement(id, (m) => (takesFloorCode(m) ? withFloorCode(m, codeId) : m)),
    [editMeasurement],
  );

  const rowExtra = useCallback(
    (m: Measurement): ReactNode =>
      takesFloorCode(m) ? <FloorCodeRow m={m} codes={codes} onSet={(c) => setCode(m.id, c)} /> : null,
    [codes, setCode],
  );
  const menuExtra = useCallback(
    (m: Measurement, act: (f: () => void) => () => void): ReactNode => (
      <FloorCodeMenu m={m} codes={codes} onSet={(c) => setCode(m.id, c)} act={act} />
    ),
    [codes, setCode],
  );
  const panelExtra: ReactNode = <FloorCodesBar codes={codes} onOpen={() => setCodesOpen(true)} />;
  const sectionNote = useCallback(() => '', []);

  const openEstimate = useCallback(() => setEstimateOpen(true), []);
  const closeEstimate = useCallback(() => setEstimateOpen(false), []);
  const openRates = useCallback(() => setRatesOpen(true), []);
  const keys = useMemo(() => ({ q: openEstimate }), [openEstimate]);

  const windows: ReactNode = prices.provide(
    <>
      {prices.gate(estimateOpen, closeEstimate, () => (
        <FlooringEstimateView
          projectName={currentProject?.name ?? plan?.name ?? 'project'}
          client={currentProject?.company ?? ''}
          takeoff={jobTakeoff}
          estimate={job}
          pageLabelOf={host.pageLabelOf}
          onOpenCodes={() => setCodesOpen(true)}
          onOpenRates={openRates}
          onCreateInvoice={() => {
            setEstimateOpen(false);
            host.onCreateInvoice();
          }}
          onClose={closeEstimate}
        />
      ), (
        <button className="tool" onClick={() => setCodesOpen(true)}>
          Floor finishes…
        </button>
      ))}
      {codesOpen && <FloorCodesModal codes={codes} usage={usage} stairs={stairs} onStairs={setStairs} onChange={setCodes} onClose={() => setCodesOpen(false)} />}
      {ratesOpen && (
        <FlooringPriceBookModal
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
    priceFor: (p) => prices.only(estimate(takeoff(p, codes, book, stairs), book).price),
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
