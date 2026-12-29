import { timesOf, timesText } from '../../areas';
import { showPercent } from '../../measure/units';
import * as XLSX from 'xlsx';
import type { PaintOrderLine } from './materials';
import { openingFacesM2, wallSides, type Measurement, type OpeningMeasurement } from '../../measure/measureStore';
import { marginFromMarkup, type PriceBook } from './priceBook';
import type { AddOnPriced, Quote, QuoteGroup } from './quote';
import { ADD_ON_SOURCES, exteriorLines, pageTotals } from './quote';

const SQFT_PER_M2 = 10.7639;

type Cell = string | number | XLSX.CellObject;
/** Money as a real number cell (rounded to the cent, $ format) so it can be
 *  summed and checked in Excel — not a "$1,234.56" text string. */
const money = (x: number): XLSX.CellObject => ({ t: 'n', v: Math.round(x * 100) / 100, z: '$#,##0.00' });
const FT_PER_M = 3.28084;

interface PageInput {
  pageNum: number;
  part?: string;
  items: Measurement[];
  defaultHeightM: number;
  deduct: boolean;
}

function measurementRows(pages: PageInput[]): Cell[][] {
  const rows: Cell[][] = [
    ['Paint quote — measurements'],
    [],
    ['Page', 'Label', 'Kind', 'Length LF', 'Height ft', 'Gross SF', 'Deductions SF', 'Net SF', 'Ceiling SF', 'Trim LF'],
  ];
  for (const [page, n] of timesOf(pages)) {
    if (page.part) rows.push([page.pageNum, page.part]);
    for (const m of page.items) {
      if (m.kind === 'length' && m.purpose && m.purpose !== 'wall' && m.purpose !== 'trim') {
        // Outside: siding is length × height; fascia and soffit per length.
        const siding = m.purpose === 'siding';
        const heightM = m.wallHeightM ?? page.defaultHeightM;
        const gross = siding ? m.totalMeters * heightM * SQFT_PER_M2 : 0;
        const deductM2 = siding && page.deduct
          ? page.items
              .filter((o): o is OpeningMeasurement => o.kind === 'opening' && o.assignedTo === m.id)
              .reduce((s, o) => s + o.sfM2, 0)
          : 0;
        rows.push([
          page.pageNum,
          m.label,
          `${m.purpose} (outside)`,
          +(m.totalMeters * FT_PER_M).toFixed(1),
          siding ? +(heightM * FT_PER_M).toFixed(1) : '',
          siding ? +gross.toFixed(1) : '',
          siding ? +(deductM2 * SQFT_PER_M2).toFixed(1) : '',
          siding ? +Math.max(0, gross - deductM2 * SQFT_PER_M2).toFixed(1) : '',
          '',
          '',
        ]);
      } else if (m.kind === 'length') {
        const purpose = m.purpose ?? 'wall';
        const heightM = m.wallHeightM ?? page.defaultHeightM;
        const gross = m.totalMeters * heightM * SQFT_PER_M2 * wallSides(m);
        const openings = page.items
          .filter((o): o is OpeningMeasurement => o.kind === 'opening' && o.assignedTo === m.id)
          .reduce((s, o) => s + openingFacesM2(o, page.items), 0);
        const deductM2 = page.deduct ? openings : 0;
        rows.push([
          page.pageNum,
          m.label,
          purpose === 'wall' && wallSides(m) === 2 ? 'wall (both sides)' : purpose,
          purpose === 'wall' || purpose === 'trim' ? +(m.totalMeters * FT_PER_M).toFixed(1) : '',
          purpose === 'wall' ? +(heightM * FT_PER_M).toFixed(1) : '',
          purpose === 'wall' ? +gross.toFixed(1) : '',
          purpose === 'wall' ? +(deductM2 * SQFT_PER_M2).toFixed(1) : '',
          purpose === 'wall' ? +Math.max(0, gross - deductM2 * SQFT_PER_M2).toFixed(1) : '',
          '',
          purpose === 'trim' ? +(m.totalMeters * FT_PER_M).toFixed(1) : '',
        ]);
      } else if (m.kind === 'ceiling') {
        if (m.purpose === 'deck')
          rows.push([page.pageNum, m.label, 'deck (outside)', '', '', +(m.areaM2 * SQFT_PER_M2).toFixed(1), '', +(m.areaM2 * SQFT_PER_M2).toFixed(1), '', '']);
        else rows.push([page.pageNum, m.label, 'ceiling', '', '', '', '', '', +(m.areaM2 * SQFT_PER_M2).toFixed(1), '']);
      } else if (m.kind === 'area') {
        const gross = m.perimeterM * m.wallHeightM * SQFT_PER_M2;
        const openings = page.items
          .filter((o): o is OpeningMeasurement => o.kind === 'opening' && o.assignedTo === m.id)
          .reduce((s, o) => s + o.sfM2, 0);
        const deductM2 = page.deduct ? openings : 0;
        rows.push([
          page.pageNum,
          m.label,
          'room (quick area)',
          '',
          +(m.wallHeightM * FT_PER_M).toFixed(1),
          +gross.toFixed(1),
          +(deductM2 * SQFT_PER_M2).toFixed(1),
          +Math.max(0, gross - deductM2 * SQFT_PER_M2).toFixed(1),
          '',
          '',
        ]);
      } else if (m.kind === 'count') {
        rows.push([
          page.pageNum,
          `${m.label} × ${m.points.length}`,
          m.countAs === 'none' ? 'count' : `count (as ${m.countAs}s)`,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
        ]);
      } else if (m.kind === 'opening') {
        rows.push([
          page.pageNum,
          m.label,
          `opening (${m.openType})`,
          '',
          '',
          '',
          +(m.sfM2 * SQFT_PER_M2).toFixed(1),
          '',
          '',
          '',
        ]);
      }
    }
    const t = pageTotals(page.items, page.defaultHeightM, page.deduct);
    const total = (times: number): Cell[] => [
      page.pageNum,
      `PAGE ${page.pageNum}${page.part ? ` ${page.part}` : ''} TOTAL${timesText(times)}`,
      '',
      '',
      '',
      +(t.wallsGrossM2 * SQFT_PER_M2 * times).toFixed(1),
      +((page.deduct ? t.openingsM2 : 0) * SQFT_PER_M2 * times).toFixed(1),
      +(t.netWallM2 * SQFT_PER_M2 * times).toFixed(1),
      +(t.ceilingM2 * SQFT_PER_M2 * times).toFixed(1),
      +(t.trimM * FT_PER_M * times).toFixed(1),
    ];
    rows.push(total(1));
    if (n > 1) rows.push(total(n));
    rows.push([]);
  }
  return rows;
}

function quoteRows(quote: Quote, pb: PriceBook, addOns: AddOnPriced[]): Cell[][] {
  const cat = (name: string, unit: string, c: Quote['walls']) => [
    [name, +c.qty.toFixed(1), unit, `${c.hours.toFixed(2)} hr`, `${c.gallons.toFixed(2)} gal`, money(c.cost), money(c.price)],
  ];
  const addOnsCost = addOns.reduce((s, a) => s + a.cost, 0);
  const addOnsPrice = addOns.reduce((s, a) => s + a.price, 0);
  return [
    ['Paint quote'],
    [],
    ['Line item', 'Qty', 'Unit', 'Labour hours', 'Gallons', 'Cost', 'Price'],
    ...(pb.wallPricingMode === 'simple'
      ? [['Walls (net, simple $/SF)', +quote.walls.qty.toFixed(1), 'SF', '', '', money(quote.walls.cost), money(quote.walls.price)]]
      : cat('Walls (net)', 'SF', quote.walls)),
    ...cat('Ceilings', 'SF', quote.ceilings),
    ...cat('Trim', 'LF', quote.trim),
    ...(quote.items.cost > 0
      ? [['Doors & frames', quote.items.doors, 'doors', '', '', money(quote.items.cost), money(quote.items.price)]]
      : []),
    ...(quote.items.cost > 0 && quote.items.windows > 0
      ? [['  incl. window casings', quote.items.windows, 'windows', '', '', '', '']]
      : []),
    ...(quote.heavyPrepCost > 0
      ? [['Heavy prep adder', '', '', '', '', money(quote.heavyPrepCost), money(quote.heavyPrepCost * (1 + pb.margin))]]
      : []),
    ...exteriorLines(quote.exterior, pb).map((l) => [`${l.label} (outside)`, +l.qty.toFixed(1), l.unit, '', '', money(l.cost), money(l.price)]),
    ...(quote.sundriesCost > 0
      ? [[`Sundries (${showPercent(pb.sundriesPct)} of paint)`, '', '', '', '', money(quote.sundriesCost), money(quote.sundriesCost * (1 + pb.margin))]]
      : []),
    ...(quote.overheadCost > 0
      ? [[`Overhead (${showPercent(pb.overheadPct)} of cost)`, '', '', '', '', money(quote.overheadCost), money(quote.overheadCost * (1 + pb.margin))]]
      : []),
    [],
    ['MEASURED TOTAL', '', '', `${quote.totalHours.toFixed(2)} hr`, `${quote.totalGallons.toFixed(2)} gal`, money(quote.totalCost), money(quote.totalPrice)],
    ...(addOns.length
      ? [
          [],
          ['Add-ons (manual)'],
          ...addOns.map((a) => [
            a.label,
            a.qty,
            ADD_ON_SOURCES.find(([s]) => s === a.source)?.[2] ?? '',
            '',
            '',
            money(a.cost),
            money(a.price),
          ]),
          ['ADD-ONS TOTAL', '', '', '', '', money(addOnsCost), money(addOnsPrice)],
          [],
          ['GRAND TOTAL', '', '', '', '', money(quote.totalCost + addOnsCost), money(quote.totalPrice + addOnsPrice)],
        ]
      : []),
    [],
    ['Cross-metrics'],
    ['Price per SF wall', quote.cross.pricePerWallSF !== null ? money(quote.cross.pricePerWallSF) : '—'],
    ['Price per SF wall, per coat', quote.cross.pricePerWallSFPerCoat !== null ? money(quote.cross.pricePerWallSFPerCoat) : '—'],
    ['Price per SF floor', quote.cross.pricePerFloorSF !== null ? money(quote.cross.pricePerFloorSF) : '—', quote.cross.floorAssumption],
    ['Labour share', quote.cross.labourShare !== null ? `${(quote.cross.labourShare * 100).toFixed(0)}%` : '—'],
    ['Gallons total', `${quote.cross.gallons.toFixed(2)} gal`],
    ...(quote.warnings.length ? [[], ['WARNINGS'], ...quote.warnings.map((w) => [w])] : []),
    [],
    ['Price book snapshot (incl. any per-quote overrides)'],
    ['Wall pricing mode', pb.wallPricingMode === 'simple' ? `simple ($${pb.simpleWallRate}/SF all-in)` : 'detailed'],
    ['Labour rate', `$${pb.labourRate}/hr`],
    ['Wall method', `${pb.wallMethod} (${pb.production[pb.wallMethod]} SF/hr)`],
    ['Coats', pb.coats],
    ['Second-coat factor', pb.secondCoatFactor],
    ['Prep share', pb.prepShare],
    ['Coverage', `${pb.coverageChoice} (${pb.coverage[pb.coverageChoice]} SF/gal)`],
    ['Paint grade', `${pb.paintGrade} ($${pb.paintPrice[pb.paintGrade]}/gal)`],
    ['Waste', pb.wallMethod === 'spray' ? pb.wasteSprayed : pb.wasteRolled],
    ['Trim rate', `$${pb.trimRate}/LF`],
    ['Markup on cost', pb.margin],
    ['Doors & frames priced', pb.doorsFrames ? 'yes' : 'no'],
    ['Door ($ each, both sides)', pb.doorRate],
    ['Door frame ($ each)', pb.frameRate],
    ['Window casing ($ each)', pb.windowRate],
    ['Profit margin', +marginFromMarkup(pb.margin).toFixed(4)],
    ['Heavy prep', pb.heavyPrep ? `$${pb.heavyPrepAdder}/SF` : 'off'],
    ['High ceiling', pb.highCeiling ? `+${pb.highCeilingAdder * 100}% labour` : 'off'],
  ];
}

/** Breakdown sheet: one block per group (room/page/whole project) with a
 *  subtotal per group and a grand total that matches the Quote sheet. */
function breakdownRows(groups: QuoteGroup[], quote: Quote, pb: PriceBook, addOns: AddOnPriced[]): Cell[][] {
  const rows: Cell[][] = [
    ['Paint quote — breakdown'],
    [],
    ['Group', 'Where', 'Item', 'Qty', 'Unit', 'Labour hours', 'Gallons', 'Cost', 'Price'],
  ];
  const catRow = (g: QuoteGroup, item: string, unit: string, c: QuoteGroup['walls']) => [
    g.title,
    g.detail ?? '',
    item,
    +c.qty.toFixed(1),
    unit,
    +c.hours.toFixed(2),
    +c.gallons.toFixed(2),
    money(c.cost),
    money(c.price),
  ];
  for (const g of groups) {
    if (g.walls.qty !== 0) rows.push(catRow(g, 'Walls (net)', 'SF', g.walls));
    if (g.ceilings.qty !== 0) rows.push(catRow(g, 'Ceilings', 'SF', g.ceilings));
    if (g.trim.qty !== 0) rows.push(catRow(g, 'Trim', 'LF', g.trim));
    if (g.items.cost !== 0)
      rows.push([
        g.title,
        g.detail ?? '',
        'Doors & frames',
        `${g.items.doors} doors, ${g.items.windows} windows`,
        '',
        '',
        '',
        money(g.items.cost),
        money(g.items.price),
      ]);
    if (g.heavyPrepCost !== 0)
      rows.push([
        g.title,
        g.detail ?? '',
        'Heavy prep adder',
        '',
        '',
        '',
        '',
        money(g.heavyPrepCost),
        money(g.heavyPrepCost * (1 + pb.margin)),
      ]);
    for (const l of exteriorLines(g.exterior, pb))
      rows.push([g.title, g.detail ?? '', l.label, +l.qty.toFixed(1), l.unit, '', '', money(l.cost), money(l.price)]);
    for (const [label, c] of [
      ['Sundries', g.sundriesCost],
      ['Overhead', g.overheadCost],
    ] as const)
      if (c !== 0) rows.push([g.title, g.detail ?? '', label, '', '', '', '', money(c), money(c * (1 + pb.margin))]);
    rows.push([`${g.title} — subtotal`, '', '', '', '', '', '', money(g.totalCost), money(g.totalPrice)]);
    rows.push([]);
  }
  // Same grand total as the Quote sheet and the on-screen QUOTE PRICE:
  // measured groups plus the manual add-ons.
  const addOnsCost = addOns.reduce((t, x) => t + x.cost, 0);
  const addOnsPrice = addOns.reduce((t, x) => t + x.price, 0);
  if (addOns.length) {
    rows.push(['MEASURED TOTAL', '', '', '', '', `${quote.totalHours.toFixed(2)} hr`, `${quote.totalGallons.toFixed(2)} gal`, money(quote.totalCost), money(quote.totalPrice)]);
    rows.push([]);
    for (const x of addOns)
      rows.push(['Add-ons (manual)', '', x.label, x.qty, ADD_ON_SOURCES.find(([src]) => src === x.source)?.[2] ?? '', '', '', money(x.cost), money(x.price)]);
    rows.push([]);
  }
  rows.push(['GRAND TOTAL', '', '', '', '', `${quote.totalHours.toFixed(2)} hr`, `${quote.totalGallons.toFixed(2)} gal`, money(quote.totalCost + addOnsCost), money(quote.totalPrice + addOnsPrice)]);
  return rows;
}

/** Builds the workbook and triggers a browser download. */
export function exportQuoteXlsx(opts: {
  fileName: string;
  pages: PageInput[];
  quote: Quote;
  priceBook: PriceBook;
  groups: QuoteGroup[];
  addOns?: AddOnPriced[];
  paintOrder?: PaintOrderLine[];
  /** Good / Better / Best, when the quote offers them. */
  options?: { name: string; paintGrade: string; coats: number; note: string; price: number; current: boolean }[];
}): void {
  const addOns = opts.addOns ?? [];
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet(measurementRows(opts.pages));
  ws1['!cols'] = [{ wch: 6 }, { wch: 22 }, { wch: 16 }, ...Array(7).fill({ wch: 12 })];
  XLSX.utils.book_append_sheet(wb, ws1, 'Measurements');
  const ws2 = XLSX.utils.aoa_to_sheet([
    ...quoteRows(opts.quote, opts.priceBook, addOns),
    ...(opts.options?.length
      ? [
          [],
          ['Options (same job)', 'Paint', 'Coats', '', '', '', 'Price'],
          ...opts.options.map((o) => [`${o.name}${o.current ? ' (in use)' : ''}`, o.paintGrade, o.coats, o.note, '', '', money(o.price)]),
        ]
      : []),
  ]);
  ws2['!cols'] = [{ wch: 24 }, { wch: 12 }, { wch: 8 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Quote');
  const ws3 = XLSX.utils.aoa_to_sheet(breakdownRows(opts.groups, opts.quote, opts.priceBook, addOns));
  ws3['!cols'] = [{ wch: 26 }, { wch: 26 }, { wch: 16 }, { wch: 10 }, { wch: 6 }, { wch: 13 }, { wch: 9 }, { wch: 12 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, ws3, 'Breakdown');
  if (opts.paintOrder?.length) {
    const ws4 = XLSX.utils.aoa_to_sheet([
      ['Paint order'],
      [],
      ['Code', 'Product', 'Colour', 'Sheen', 'For', 'Gallons', '5-gal pails', '1-gal cans'],
      ...opts.paintOrder.map((l) => [l.label, l.product, l.colour, l.sheen, l.surfaces, +l.gallons.toFixed(1), l.pails, l.cans]),
    ]);
    ws4['!cols'] = [{ wch: 24 }, { wch: 24 }, { wch: 22 }, { wch: 11 }, { wch: 16 }, { wch: 9 }, { wch: 11 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, ws4, 'Paint order');
  }
  XLSX.writeFile(wb, opts.fileName);
}
