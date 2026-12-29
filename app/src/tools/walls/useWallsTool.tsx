/**
 * The Walls & Ceilings tool's state, pricing and windows for the open
 * project. Same shape as Paint's hook: the core gives it the measured
 * pages; it gives back totals, its price, its list bits and its windows.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ToolHost, ToolSession } from '../types';
import type { Measurement } from '../../measure/measureStore';
import type { InvoiceLine } from '../../invoice/invoiceModel';
import { formatArea } from '../../measure/units';
import { estimate, takeoff } from './estimate';
import { WALLS_BOOK_KEY, WALLS_DEFAULTS, loadWallsPriceBook, saveWallsPriceBook } from './priceBook';
import {
  ceilingTypeIdOf,
  loadWallTypes,
  saveWallTypes,
  starterTypes,
  takesCeilingType,
  takesWallType,
  wallTypeIdOf,
  withCeilingType,
  withWallType,
  type WallTypes,
} from './wallTypes';
import { WallTypeMenu, WallTypeRow, WallTypesBar } from './views/WallTypeBits';
import WallTypesModal from './views/WallTypesModal';
import { useBook, usePrices } from '../shared/prices';
import { planOf } from '../shared/jobCost';
import { orderFrom } from '../shared/orderList';
import { GROUPS } from './asks';
import WallsPriceBookModal from './views/WallsPriceBookModal';
import WallsEstimateView from './views/WallsEstimateView';

const SF_PER_M2 = 10.7639;
const whole = (x: number) => Math.round(x).toLocaleString('en-CA');

export function useWallsTool(host: ToolHost): ToolSession {
  const { plan, currentProject, quotePages, pageMeasurements, defaultHeightM, deduct, units, editMeasurement } =
    host;
  const rates = useBook({
    tool: 'walls', project: currentProject, key: WALLS_BOOK_KEY, load: loadWallsPriceBook, save: saveWallsPriceBook, defaults: WALLS_DEFAULTS, groups: GROUPS,
  });
  const book = rates.book;
  const [types, setTypesState] = useState<WallTypes>(() => starterTypes());
  const [estimateOpen, setEstimateOpen] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);

  useEffect(() => {
    setTypesState(currentProject ? loadWallTypes(currentProject.id) : starterTypes());
  }, [currentProject]);

  const setTypes = useCallback(
    (t: WallTypes) => {
      setTypesState(t);
      if (currentProject) saveWallTypes(currentProject.id, t);
    },
    [currentProject],
  );

  const jobTakeoff = useMemo(() => takeoff(quotePages, types, book), [quotePages, types, book]);
  const job = useMemo(() => estimate(jobTakeoff, book), [jobTakeoff, book]);
  const pageTakeoff = useMemo(
    () => takeoff([{ pageNum: 0, items: pageMeasurements, defaultHeightM, deduct }], types, book),
    [pageMeasurements, defaultHeightM, deduct, types, book],
  );
  const page = useMemo(() => estimate(pageTakeoff, book), [pageTakeoff, book]);

  /** The totals bar: finished wall and ceiling area, sheets and studs. */
  const barParts = useCallback(
    (t: typeof jobTakeoff, e: typeof job): string[] => {
      const out: string[] = [];
      const walls = t.walls.reduce((s, q) => s + q.faceSF, 0);
      const ceilings = t.ceilings.reduce((s, c) => s + c.areaSF, 0);
      if (walls >= 0.5) out.push(`walls ${formatArea(walls / SF_PER_M2, units)}`);
      if (ceilings >= 0.5) out.push(`ceilings ${formatArea(ceilings / SF_PER_M2, units)}`);
      if (e.sheets > 0) out.push(`${whole(e.sheets)} sheet${e.sheets === 1 ? '' : 's'}`);
      if (e.studs > 0) out.push(`${whole(e.studs)} stud${e.studs === 1 ? '' : 's'}`);
      return out;
    },
    [units],
  );

  /** How many measurements in the project use each type id. */
  const usage = useMemo(() => {
    const out: Record<string, number> = {};
    for (const pg of quotePages)
      for (const m of pg.items) {
        for (const id of [wallTypeIdOf(m), ceilingTypeIdOf(m)]) if (id) out[id] = (out[id] ?? 0) + 1;
      }
    return out;
  }, [quotePages]);

  const jobBar = barParts(jobTakeoff, job);
  const prices = usePrices({
    name: 'Walls & Ceilings', mainLabel: 'Estimate', groups: GROUPS, basics: ['labourRate', 'markup'], book: rates,
    run: (b) => estimate(jobTakeoff, b),
    deps: [jobTakeoff], measured: jobBar,
  });
  const ready = prices.needs.length === 0;
  const buildInvoiceLines = useCallback(
    (): InvoiceLine[] => (ready ? job.scopes.map((s) => ({ description: s.name, qty: s.qty, amount: s.price })) : []),
    [job, ready],
  );

  const setWall = useCallback(
    (id: string, typeId: string | null) => editMeasurement(id, (m) => (takesWallType(m) ? withWallType(m, typeId) : m)),
    [editMeasurement],
  );
  const setCeiling = useCallback(
    (id: string, typeId: string | null) =>
      editMeasurement(id, (m) => (takesCeilingType(m) ? withCeilingType(m, typeId) : m)),
    [editMeasurement],
  );

  const rowExtra = useCallback(
    (m: Measurement): ReactNode =>
      takesWallType(m) || takesCeilingType(m) ? (
        <WallTypeRow m={m} types={types} onSetWall={(t) => setWall(m.id, t)} onSetCeiling={(t) => setCeiling(m.id, t)} />
      ) : null,
    [types, setWall, setCeiling],
  );
  const menuExtra = useCallback(
    (m: Measurement, act: (f: () => void) => () => void): ReactNode => (
      <WallTypeMenu
        m={m}
        types={types}
        onSetWall={(t) => setWall(m.id, t)}
        onSetCeiling={(t) => setCeiling(m.id, t)}
        act={act}
      />
    ),
    [types, setWall, setCeiling],
  );
  const panelExtra: ReactNode = <WallTypesBar types={types} onOpen={() => setTypesOpen(true)} />;
  const sectionNote = useCallback(() => '', []);

  const openEstimate = useCallback(() => setEstimateOpen(true), []);
  const closeEstimate = useCallback(() => setEstimateOpen(false), []);
  const openRates = useCallback(() => setRatesOpen(true), []);
  const keys = useMemo(() => ({ q: openEstimate }), [openEstimate]);

  const windows: ReactNode = prices.provide(
    <>
      {prices.gate(estimateOpen, closeEstimate, () => (
        <WallsEstimateView
          projectName={currentProject?.name ?? plan?.name ?? 'project'}
          client={currentProject?.company ?? ''}
          takeoff={jobTakeoff}
          estimate={job}
          onOpenTypes={() => setTypesOpen(true)}
          onOpenRates={openRates}
          onCreateInvoice={() => {
            setEstimateOpen(false);
            host.onCreateInvoice();
          }}
          onClose={closeEstimate}
        />
      ), (
        <button className="tool" onClick={() => setTypesOpen(true)}>
          Wall types…
        </button>
      ))}
      {typesOpen && (
        <WallTypesModal types={types} usage={usage} onChange={setTypes} onClose={() => setTypesOpen(false)} />
      )}
      {ratesOpen && (
        <WallsPriceBookModal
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
    pageBar: barParts(pageTakeoff, page),
    jobBar,
    jobPrice: prices.only(job.price),
    priceFor: (p) => prices.only(estimate(takeoff(p, types, book), book).price),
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
