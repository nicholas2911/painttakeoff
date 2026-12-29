/**
 * The Paint tool's state, pricing and windows, as one hook. The core (App)
 * gives it the project, the measured pages and a few services; it gives
 * back what the core shows (totals, prices, buttons) and its windows.
 * Everything here was in App.tsx before Tool Box phase 1.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ToolHost, ToolSession } from '../types';
import type { Measurement } from '../../measure/measureStore';
import { newId } from '../../measure/measureStore';
import { taxRowsFor } from '../../invoice/business';
import type { InvoiceLine } from '../../invoice/invoiceModel';
import { totalsParts, type TotalsBarNumbers } from '../../components/TotalsBar';
import { localDay } from '../../dates';
import { loadPaintCodes, paintCodeOf, savePaintCodes, withPaintCode, type PaintCode } from './paintCodes';
import { PaintCodeMenu, PaintCodeRow, PaintCodesBar, takesPaintCode } from './views/PaintCodeBits';
import { orderItemsOf, paintOrder } from './materials';
import { costPlanOf } from './costPlan';
import { loadProposal, saveProposal, scopeLines, taxPhrase, unitPrices, type ProposalDraft } from './proposal';
import { loadWorkOrderNotes, saveWorkOrderNotes, workOrder } from './workOrder';
import { loadPriceBook, ONTARIO_DEFAULTS, PAINT_BOOK_KEY, savePriceBook, type PriceBook } from './priceBook';
import { useBook, usePrices } from '../shared/prices';
import { GROUPS } from './asks';
import { exportQuoteXlsx } from './excel';
import { addExterior, exteriorParts, exteriorQtyOf, hasExterior, NO_EXTERIOR } from './exterior';
import { loadQuoteExtras, priceOptions, saveQuoteExtras, type FinishOption, type QuoteExtras } from './options';
import {
  ADD_ON_SOURCES,
  addTotals,
  computeGroups,
  computeQuote,
  exteriorLines,
  loadAddOns,
  loadQuoteOverrides,
  NO_TOTALS,
  pageTotals,
  priceAddOns,
  saveAddOns,
  saveQuoteOverrides,
  type ManualAddOn,
  type QuoteGrouping,
} from './quote';
import PaintCodesModal from './views/PaintCodesModal';
import PriceBookModal from './views/PriceBookModal';
import ProposalView from './views/ProposalView';
import QuoteView from './views/QuoteView';
import WorkOrderView from './views/WorkOrderView';


export function usePaintTool(host: ToolHost): ToolSession {
  const {
    plan,
    currentProject,
    quotePages,
    pageMeasurements,
    defaultHeightM,
    deduct,
    units,
    pageLabelOf,
    business,
    onBusinessChange,
    showToast,
    saveDocPdf,
    editMeasurement,
  } = host;
  const rates = useBook({
    tool: 'paint', project: currentProject, key: PAINT_BOOK_KEY, load: loadPriceBook, save: savePriceBook, defaults: ONTARIO_DEFAULTS, groups: GROUPS,
  });
  const priceBook = rates.book;
  const [priceBookOpen, setPriceBookOpen] = useState(false);
  const [paintCodes, setPaintCodesState] = useState<PaintCode[]>([]);
  const [paintCodesOpen, setPaintCodesOpen] = useState(false);
  const [proposalOpen, setProposalOpen] = useState(false);
  const [proposal, setProposalState] = useState<ProposalDraft | null>(null);
  const [quoteOpen, setQuoteOpen] = useState(false);

  // ---------- per-quote overrides + manual add-ons ----------
  // Project-scoped, NOT the global Price Book: flipping paint grade / heavy
  // prep / high ceiling from the Quote view affects only this project. The
  // saved Price Book defaults for future projects are untouched.
  const [quoteOverrides, setQuoteOverridesState] = useState<Partial<PriceBook>>({});
  const [addOns, setAddOnsState] = useState<ManualAddOn[]>([]);
  useEffect(() => {
    if (currentProject) {
      setQuoteOverridesState(loadQuoteOverrides(currentProject.id));
      setAddOnsState(loadAddOns(currentProject.id));
      setPaintCodesState(loadPaintCodes(currentProject.id));
      setProposalState(loadProposal(currentProject.id));
      setQuoteExtrasState(loadQuoteExtras(currentProject.id));
    } else {
      setProposalState(null);
      setQuoteOverridesState({});
      setAddOnsState([]);
      setPaintCodesState([]);
    }
  }, [currentProject]);

  const setPaintCodes = useCallback(
    (codes: PaintCode[]) => {
      setPaintCodesState(codes);
      if (currentProject) savePaintCodes(currentProject.id, codes);
    },
    [currentProject],
  );
  /** How many measurements (in the project's pages) use each paint code. */
  const paintCodeUsage = useMemo(() => {
    const out: Record<string, number> = {};
    for (const pg of new Set(quotePages))
      for (const m of pg.items) {
        const code = paintCodeOf(m);
        if (code) out[code] = (out[code] ?? 0) + 1;
      }
    return out;
  }, [quotePages]);

  const effectivePriceBook = useMemo<PriceBook>(
    () => ({ ...priceBook, ...quoteOverrides }),
    [priceBook, quoteOverrides],
  );

  const setQuoteOverride = useCallback(
    (patch: Partial<PriceBook>) => {
      if (!currentProject) return;
      setQuoteOverridesState((prev) => {
        const next = { ...prev, ...patch };
        saveQuoteOverrides(currentProject.id, next);
        return next;
      });
    },
    [currentProject],
  );

  const resetQuoteOverrides = useCallback(() => {
    if (!currentProject) return;
    setQuoteOverridesState({});
    saveQuoteOverrides(currentProject.id, {});
  }, [currentProject]);

  const addAddOn = useCallback(
    (a: Omit<ManualAddOn, 'id'>) => {
      if (!currentProject) return;
      setAddOnsState((prev) => {
        const next = [...prev, { ...a, id: newId() }];
        saveAddOns(currentProject.id, next);
        return next;
      });
    },
    [currentProject],
  );

  const updateAddOn = useCallback(
    (id: string, patch: Partial<ManualAddOn>) => {
      if (!currentProject) return;
      setAddOnsState((prev) => {
        const next = prev.map((a) => (a.id === id ? { ...a, ...patch } : a));
        saveAddOns(currentProject.id, next);
        return next;
      });
    },
    [currentProject],
  );

  const removeAddOn = useCallback(
    (id: string) => {
      if (!currentProject) return;
      setAddOnsState((prev) => {
        const next = prev.filter((a) => a.id !== id);
        saveAddOns(currentProject.id, next);
        return next;
      });
    },
    [currentProject],
  );

  const addOnsPriced = useMemo(() => priceAddOns(addOns, effectivePriceBook), [addOns, effectivePriceBook]);

  const jobTotals = useMemo(
    () => quotePages.reduce((acc, pg) => addTotals(acc, pageTotals(pg.items, pg.defaultHeightM, pg.deduct)), NO_TOTALS),
    [quotePages],
  );
  const quote = useMemo(() => computeQuote(jobTotals, effectivePriceBook), [jobTotals, effectivePriceBook]);

  // Good / Better / Best: the same job priced per finish option.
  const [quoteExtras, setQuoteExtrasState] = useState<QuoteExtras>(() => loadQuoteExtras(''));
  const setQuoteExtras = useCallback(
    (x: QuoteExtras) => {
      setQuoteExtrasState(x);
      if (currentProject) saveQuoteExtras(currentProject.id, x);
    },
    [currentProject],
  );
  const optionRows = useMemo(
    () => (quoteExtras.optionsOn ? priceOptions(jobTotals, effectivePriceBook, addOns, quoteExtras.options) : []),
    [quoteExtras, jobTotals, effectivePriceBook, addOns],
  );

  const pageBarTotals = useMemo((): TotalsBarNumbers => {
    const t = pageTotals(pageMeasurements, defaultHeightM, deduct);
    return {
      wallSF: t.netWallM2 * 10.7639,
      ceilingSF: t.ceilingM2 * 10.7639,
      trimLF: t.trimM * 3.28084,
      doors: t.doorCount,
      windows: t.windowCount,
      outside: exteriorParts(t.exterior),
    };
  }, [pageMeasurements, defaultHeightM, deduct]);
  const jobBarTotals: TotalsBarNumbers = {
    wallSF: quote.netWallSF,
    ceilingSF: quote.ceilings.qty,
    trimLF: quote.trim.qty,
    doors: quote.items.doors,
    windows: quote.items.windows,
    outside: exteriorParts(quote.exterior),
  };
  const jobBar = totalsParts(jobBarTotals, units);

  // ---------- the user's own prices ----------
  const prices = usePrices({
    name: 'Paint', mainLabel: 'Quote', groups: GROUPS, basics: ['labourRate', 'margin'], book: rates,
    // A number typed for this quote only is theirs too.
    settled: (path) => (quoteOverrides as Record<string, unknown>)[path] !== undefined,
    run: (b) => {
      const pb = { ...b, ...quoteOverrides };
      return [
        computeQuote(jobTotals, pb),
        priceAddOns(addOns, pb),
        quoteExtras.optionsOn ? priceOptions(jobTotals, pb, addOns, quoteExtras.options) : [],
      ];
    },
    deps: [jobTotals, quoteOverrides, addOns, quoteExtras],
    measured: jobBar,
  });
  const ready = prices.needs.length === 0;
  // The quote's choices as they were when it last had a price: picking heavy
  // prep, say, can ask for one more, and they may rather take it back.
  const lastReady = useRef<{ project: string; overrides: Partial<PriceBook>; addOns: ManualAddOn[]; extras: QuoteExtras } | null>(null);
  useEffect(() => {
    if (ready && currentProject) lastReady.current = { project: currentProject.id, overrides: quoteOverrides, addOns, extras: quoteExtras };
  }, [ready, currentProject, quoteOverrides, addOns, quoteExtras]);
  const undoChoice = () => {
    const was = lastReady.current;
    if (!currentProject || !was) return;
    setQuoteOverridesState(was.overrides);
    saveQuoteOverrides(currentProject.id, was.overrides);
    setAddOnsState(was.addOns);
    saveAddOns(currentProject.id, was.addOns);
    setQuoteExtras(was.extras);
  };
  const canUndo = () => {
    const was = lastReady.current;
    return (
      !ready && !!was && was.project === currentProject?.id &&
      (was.overrides !== quoteOverrides || was.addOns !== addOns || was.extras !== quoteExtras)
    );
  };

  // Quote breakdown grouping: whole project (default) / per room / per page.
  const [quoteGrouping, setQuoteGrouping] = useState<QuoteGrouping>('project');
  const quoteGroups = useMemo(
    () => computeGroups(quotePages, effectivePriceBook, quoteGrouping, pageLabelOf, paintCodes),
    [quotePages, effectivePriceBook, quoteGrouping, pageLabelOf, paintCodes],
  );
  // The paint order always comes from the per-code breakdown, whatever
  // breakdown the quote is showing.
  const codeGroups = useMemo(
    () => computeGroups(quotePages, effectivePriceBook, 'code', pageLabelOf, paintCodes),
    [quotePages, effectivePriceBook, pageLabelOf, paintCodes],
  );
  const paintOrderLines = useMemo(
    () => paintOrder(codeGroups, paintCodes, effectivePriceBook),
    [codeGroups, paintCodes, effectivePriceBook],
  );

  // ---------- client proposal ----------
  const setProposal = useCallback(
    (d: ProposalDraft) => {
      setProposalState(d);
      if (currentProject) saveProposal(currentProject.id, d);
    },
    [currentProject],
  );
  const saveProposalPdf = useCallback(() => saveDocPdf('proposal', 'Proposal'), [saveDocPdf]);

  // ---------- crew work order ----------
  const [workOrderOpen, setWorkOrderOpen] = useState(false);
  const [workOrderNotes, setWorkOrderNotes] = useState('');
  const crewOrder = useMemo(
    () => (workOrderOpen ? workOrder(quotePages, effectivePriceBook, pageLabelOf, paintCodes) : null),
    [workOrderOpen, quotePages, effectivePriceBook, pageLabelOf, paintCodes],
  );

  /** Invoice lines from the current quote — everything in QUOTE PRICE,
   *  manual add-ons included. */
  const buildInvoiceLines = useCallback((): InvoiceLine[] => {
    if (!ready) return [];
    const round2 = (x: number) => Math.round(x * 100) / 100;
    const lines: InvoiceLine[] = [];
    if (quote.walls.qty > 0)
      lines.push({
        description: `Walls — prep & paint, ${effectivePriceBook.coats} coats`,
        qty: `${Math.round(quote.walls.qty).toLocaleString()} SF`,
        amount: round2(quote.walls.price),
      });
    if (quote.ceilings.qty > 0)
      lines.push({
        description: 'Ceilings — paint',
        qty: `${Math.round(quote.ceilings.qty).toLocaleString()} SF`,
        amount: round2(quote.ceilings.price),
      });
    if (quote.trim.qty > 0)
      lines.push({
        description: 'Trim / baseboard',
        qty: `${Math.round(quote.trim.qty).toLocaleString()} LF`,
        amount: round2(quote.trim.price),
      });
    if (quote.items.price > 0)
      lines.push({
        description: 'Doors & frames / window casings',
        qty: [quote.items.doors ? `${quote.items.doors} door${quote.items.doors === 1 ? '' : 's'}` : '', quote.items.windows ? `${quote.items.windows} window${quote.items.windows === 1 ? '' : 's'}` : ''].filter(Boolean).join(', '),
        amount: round2(quote.items.price),
      });
    if (quote.heavyPrepCost > 0)
      lines.push({
        description: 'Heavy prep',
        qty: '',
        amount: round2(quote.heavyPrepCost * (1 + effectivePriceBook.margin)),
      });
    for (const l of exteriorLines(quote.exterior, effectivePriceBook))
      lines.push({
        description: `${l.label} (outside)`,
        qty: `${Math.round(l.qty).toLocaleString()} ${l.unit}`,
        amount: round2(l.price),
      });
    if (quote.sundriesCost > 0)
      lines.push({
        description: 'Sundries (tape, plastic, caulk, filler)',
        qty: '',
        amount: round2(quote.sundriesCost * (1 + effectivePriceBook.margin)),
      });
    if (quote.overheadCost > 0)
      lines.push({
        description: 'Overhead',
        qty: '',
        amount: round2(quote.overheadCost * (1 + effectivePriceBook.margin)),
      });
    for (const a of addOnsPriced.items) {
      const unit = ADD_ON_SOURCES.find(([s]) => s === a.source)?.[2] ?? '';
      lines.push({
        description: a.label,
        qty: a.source === 'flat' ? '' : `${a.qty.toLocaleString()} ${unit}`,
        amount: round2(a.price),
      });
    }
    return lines;
  }, [ready, quote, effectivePriceBook, addOnsPriced]);

  const handleExportQuote = useCallback(() => {
    if (!plan) return;
    const base = plan.name.replace(/\.pdf$/i, '').replace(/[^a-z0-9-_ ]/gi, '').trim() || 'quote';
    const date = localDay(new Date());
    exportQuoteXlsx({
      fileName: `${base}-quote-${date}.xlsx`,
      pages: quotePages,
      quote,
      priceBook: effectivePriceBook,
      groups: quoteGroups,
      addOns: addOnsPriced.items,
      paintOrder: paintOrderLines,
      options: optionRows.map((r) => ({ ...r.option, price: r.price, current: r.current })),
    });
    showToast('Quote spreadsheet downloaded.');
  }, [plan, quotePages, quote, effectivePriceBook, quoteGroups, addOnsPriced, paintOrderLines, optionRows, showToast]);

  const openQuote = useCallback(() => setQuoteOpen(true), []);
  const closeQuote = useCallback(() => setQuoteOpen(false), []);
  const openPriceBook = useCallback(() => setPriceBookOpen(true), []);
  const openPaintCodes = useCallback(() => setPaintCodesOpen(true), []);
  const startInvoice = useCallback(() => {
    setQuoteOpen(false);
    host.onCreateInvoice();
  }, [host]);

  const setCode = useCallback(
    (id: string, codeId: string | null) =>
      editMeasurement(id, (m) => (takesPaintCode(m) ? withPaintCode(m, codeId) : m)),
    [editMeasurement],
  );
  const rowExtra = useCallback(
    (m: Measurement): ReactNode =>
      takesPaintCode(m) && paintCodes.length > 0 ? (
        <PaintCodeRow m={m} codes={paintCodes} onSet={(c) => setCode(m.id, c)} />
      ) : null,
    [paintCodes, setCode],
  );
  const panelExtra: ReactNode = <PaintCodesBar codes={paintCodes} onOpen={openPaintCodes} />;
  /** The list's "Outside" filter line: siding, fascia, soffit and deck totals. */
  const sectionNote = useCallback(
    (_section: string, rows: Measurement[], all: Measurement[]): string =>
      `Showing outside work only — ${
        exteriorParts(rows.reduce((q, m) => addExterior(q, exteriorQtyOf(m, all, defaultHeightM, deduct)), NO_EXTERIOR)).join(', ') ||
        'nothing yet'
      }`,
    [defaultHeightM, deduct],
  );
  const menuExtra = useCallback(
    (m: Measurement, act: (f: () => void) => () => void): ReactNode => (
      <PaintCodeMenu m={m} codes={paintCodes} onSet={(c) => setCode(m.id, c)} act={act} />
    ),
    [paintCodes, setCode],
  );

  const windows: ReactNode = prices.provide(
    <>
      {ready && proposalOpen && proposal && currentProject && (
        <ProposalView
          client={currentProject.company ?? ''}
          projectName={currentProject.name}
          scope={scopeLines(quote, effectivePriceBook, codeGroups, addOnsPriced.items)}
          // Only the ones made of the user's own prices.
          unitPrices={unitPrices(effectivePriceBook, hasExterior(quote.exterior)).filter((_, i) =>
            prices.known((b) => unitPrices({ ...(b as PriceBook), ...quoteOverrides }, hasExterior(quote.exterior))[i]),
          )}
          totalPrice={quote.totalPrice + addOnsPriced.price}
          options={optionRows.map((r) => ({ name: r.option.name, note: r.option.note, price: r.price, current: r.current }))}
          taxPhrase={taxPhrase(taxRowsFor(host.jobProvince, 'paint'))}
          province={host.jobProvince}
          onProvince={host.onJobProvince}
          draft={proposal}
          onChange={setProposal}
          onSavePdf={saveProposalPdf}
          onClose={() => setProposalOpen(false)}
        />
      )}
      {ready && workOrderOpen && crewOrder && currentProject && (
        <WorkOrderView
          client={currentProject.company ?? ''}
          projectName={currentProject.name}
          order={crewOrder}
          paint={paintOrderLines}
          codes={paintCodes}
          notes={workOrderNotes}
          onNotesChange={(v) => {
            setWorkOrderNotes(v);
            saveWorkOrderNotes(currentProject.id, v);
          }}
          onSavePdf={() => void saveDocPdf('work-order', 'Work order')}
          onClose={() => setWorkOrderOpen(false)}
        />
      )}
      {paintCodesOpen && (
        <PaintCodesModal
          codes={paintCodes}
          usage={paintCodeUsage}
          onChange={setPaintCodes}
          onClose={() => setPaintCodesOpen(false)}
        />
      )}
      {priceBookOpen && (
        <PriceBookModal
          book={priceBook}
          onChange={rates.setBook}
          onClear={rates.clear}
          business={business}
          onBusinessChange={onBusinessChange}
          onClose={() => setPriceBookOpen(false)}
        />
      )}
      {prices.gate(quoteOpen, closeQuote, () => (
        <QuoteView
          onCreateProposal={() => {
            setQuoteOpen(false);
            setProposalOpen(true);
          }}
          onCreateWorkOrder={
            currentProject
              ? () => {
                  setWorkOrderNotes(loadWorkOrderNotes(currentProject.id));
                  setQuoteOpen(false);
                  setWorkOrderOpen(true);
                }
              : undefined
          }
          paintOrder={paintOrderLines}
          projectName={currentProject?.name ?? plan?.name ?? 'project'}
          quote={quote}
          grouping={quoteGrouping}
          groups={quoteGroups}
          onGroupingChange={setQuoteGrouping}
          onExport={handleExportQuote}
          onCreateInvoice={startInvoice}
          onClose={() => setQuoteOpen(false)}
          priceBook={effectivePriceBook}
          overrides={quoteOverrides}
          onOverrideChange={setQuoteOverride}
          onResetOverrides={resetQuoteOverrides}
          addOns={addOnsPriced.items}
          onAddAddOn={addAddOn}
          onUpdateAddOn={updateAddOn}
          onRemoveAddOn={removeAddOn}
          extras={quoteExtras}
          optionRows={optionRows}
          onExtrasChange={setQuoteExtras}
          onUseOption={(o: FinishOption) => setQuoteOverride({ paintGrade: o.paintGrade, coats: o.coats })}
        />
      ), canUndo() && (
        <button className="tool" title="Take back what you just changed on the quote" onClick={undoChoice}>
          Undo that choice
        </button>
      ))}
    </>,
  );

  const keys = useMemo(() => ({ q: openQuote }), [openQuote]);

  return {
    openMain: openQuote,
    closeMain: closeQuote,
    openSettings: openPriceBook,
    keys,
    // Counted doors/windows are priced when the Price Book prices doors & frames.
    countsPriced: effectivePriceBook.doorsFrames,
    pageBar: totalsParts(pageBarTotals, units),
    jobBar,
    /** The quote price, add-ons included. */
    jobPrice: prices.only(quote.totalPrice + addOnsPriced.price),
    priceFor: (p) => prices.only(
        computeQuote(p.reduce((acc, pg) => addTotals(acc, pageTotals(pg.items, pg.defaultHeightM, pg.deduct)), NO_TOTALS), effectivePriceBook).totalPrice + addOnsPriced.price,
      ),
    prices,
    buildInvoiceLines,
    costPlan: () => (ready ? costPlanOf(quote, addOnsPriced, effectivePriceBook) : null),
    orderItems: () => (ready ? orderItemsOf(paintOrderLines) : []),
    rowExtra,
    panelExtra,
    sectionNote,
    menuExtra,
    windows,
  };
}
