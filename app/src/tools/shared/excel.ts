/**
 * A trade's estimate as an Excel workbook: the price by scope, the material
 * list, the labour and every measurement behind them. Your own copy, with
 * costs. (Paint has its own, built around its quote.)
 */
import { timesOf } from '../../areas';
import * as XLSX from 'xlsx';
import { choiceName, choiceOf, shapeOf } from '../../measure/choices';
import type { Measurement } from '../../measure/measureStore';
import type { ToolPage } from '../types';
import type { MaterialLine, Scope, Totals } from './lines';

const FT_PER_M = 1 / 0.3048;
const SF_PER_M2 = 1 / 0.09290304;

export type Cell = string | number | XLSX.CellObject;
/** Money as a number Excel can add up. */
export const money = (x: number): XLSX.CellObject => ({ t: 'n', v: Math.round(x * 100 + 1e-7) / 100, z: '$#,##0.00' });
const num = (x: number, d = 2) => +x.toFixed(d);
export const MY_COPY = 'My copy: shows my costs and markup. Not for the client.';

export interface Sheet {
  name: string;
  widths: number[];
  rows: Cell[][];
}

/** Words typed by the user are never run as a formula, and Excel allows no
 *  longer cell. */
const clean = (c: Cell): Cell => (typeof c === 'string' ? { t: 's', v: c.slice(0, 32000) } : c);

export function saveWorkbook(fileName: string, sheets: readonly Sheet[]): void {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows.map((r) => r.map(clean)));
    ws['!cols'] = s.widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, fileName);
}

const KIND: Record<'area' | 'opening' | 'count', string> = { area: 'Room', opening: 'Opening', count: 'Count' };

function measurementRow(m: Measurement, page: string, pg: ToolPage): Cell[] {
  const c = choiceOf(m);
  const what = c ? choiceName(c) : KIND[m.kind as keyof typeof KIND];
  const row = (len: Cell, height: Cell, sf: Cell, count: Cell) => [page, m.label, what, len, height, sf, count];
  if (m.kind === 'length') return row(num(m.totalMeters * FT_PER_M, 1), c && shapeOf(c) === 'wall' ? num((m.wallHeightM ?? pg.defaultHeightM) * FT_PER_M, 1) : '', '', '');
  if (m.kind === 'ceiling') return row(num(m.perimeterM * FT_PER_M, 1), '', num(m.areaM2 * SF_PER_M2, 1), '');
  if (m.kind === 'area') return row(num(m.perimeterM * FT_PER_M, 1), m.wallHeightM ? num(m.wallHeightM * FT_PER_M, 1) : '', num(m.floorAreaM2 * SF_PER_M2, 1), '');
  if (m.kind === 'opening') return row('', '', num(m.sfM2 * SF_PER_M2, 1), 1);
  return row('', '', '', m.points.length);
}

const partLabel = (pg: ToolPage, labelOf: (n: number) => string) => labelOf(pg.pageNum) + (pg.part ? ` · ${pg.part}` : '');

export function measurementsSheet(pages: readonly ToolPage[], labelOf: (n: number) => string): Sheet {
  const once = timesOf(pages);
  const many = once.some(([, n]) => n > 1);
  return {
    name: 'Measurements',
    widths: [26, 26, 20, 16, 12, 12, 8, 18],
    rows: [
      ['Page', 'Name', 'Measured as', 'Length or edge (ft)', 'Height (ft)', 'Area (sq ft)', 'Count', ...(many ? ['Times in the building'] : [])],
      ...once.flatMap(([pg, n]) => pg.items.map((m) => [...measurementRow(m, partLabel(pg, labelOf), pg), ...(many ? [n] : [])])),
    ],
  };
}

export function estimateSheets(o: {
  trade: string;
  projectName: string;
  scopes: readonly Scope[];
  totals: Totals;
  materials: readonly MaterialLine[];
  pages: readonly ToolPage[];
  labelOf(n: number): string;
}): Sheet[] {
  const t = o.totals;
  return [
    {
      name: 'Estimate',
      widths: [30, 34, 14, 14, 10, 14, 14],
      rows: [
        [`${o.trade} estimate: ${o.projectName}`],
        [MY_COPY],
        [],
        ['Scope', 'Quantity', 'Materials', 'Labour', 'Hours', 'Cost', 'Price'],
        ...o.scopes.map((s): Cell[] => [s.name, s.qty, money(s.materialCost), money(s.labourCost), num(s.labourHours), money(s.cost), money(s.price)]),
        [],
        ['Total before tax', '', money(t.materialCost), money(t.labourCost), num(t.labourHours), money(t.cost), money(t.price)],
        ['Markup', '', '', '', '', '', money(t.markupAmount)],
      ],
    },
    {
      name: 'Materials',
      widths: [48, 12, 12, 14, 14],
      rows: [
        ['Item', 'Quantity', 'Unit', 'Each', 'Cost'],
        ...o.materials.map((m): Cell[] => [m.item, num(m.qty), m.unit, { t: 'n', v: m.unitCost, z: '$#,##0.00##' }, money(m.cost)]),
        [],
        ['Total', '', '', '', money(t.materialCost)],
      ],
    },
    {
      name: 'Labour',
      widths: [26, 44, 12, 12, 12, 10, 14],
      rows: [
        ['Scope', 'Task', 'Quantity', 'Unit', 'Per hour', 'Hours', 'Cost'],
        ...o.scopes.flatMap((s) => s.labour.map((l): Cell[] => [s.name, l.task, num(l.qty), l.unit, num(l.rate), num(l.hours), money(l.cost)])),
        [],
        ['Total', '', '', '', '', num(t.labourHours), money(t.labourCost)],
      ],
    },
    measurementsSheet(o.pages, o.labelOf),
  ];
}
