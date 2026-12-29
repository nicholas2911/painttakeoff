/** Real cost as a workbook, for the books: one job, or all of them. */
import { money, type Cell, type Sheet } from './excel';
import { OTHER, planRate, type CostResult, type RealCost } from './jobCost';

const num = (x: number) => +x.toFixed(2);
const share = (x: number): Cell => ({ t: 'n', v: Math.round(x * 1000) / 1000, z: '0.0%' });
export const MINE = 'My copy: what the job really cost me. Not for the client.';

export function realCostSheets(o: { trade: string; projectName: string; client: string; r: RealCost; c: CostResult }): Sheet[] {
  const { r, c } = o;
  const done = !c.missing.length;
  const names = new Map(c.rows.map((x) => [x.id, x.id === OTHER ? 'Not in the price' : x.name]));
  const labour = r.plan.lines.filter((l) => l.hours !== undefined);
  return [
    {
      name: 'Real cost',
      widths: [40, 16, 16, 16, 14],
      rows: [
        [`${o.trade} real cost: ${o.projectName}`],
        ...(o.client ? [[`For: ${o.client}`]] : []),
        [MINE],
        [],
        ['Cost, before tax', 'Priced', 'Real', 'Difference', 'Off by'],
        ...c.rows.map((x): Cell[] => [
          x.name, money(x.planned), x.real === null ? '' : money(x.real), x.real === null ? '' : money(x.real - x.planned),
          x.real === null || x.planned <= 0 ? '' : share((x.real - x.planned) / x.planned),
        ]),
        [],
        [done ? 'What it cost' : 'Cost so far', money(c.planned), money(c.real), done ? money(c.real - c.planned) : '', done && c.planned > 0 ? share((c.real - c.planned) / c.planned) : ''],
        ['What I charged', money(c.price), money(c.charged), money(c.charged - c.price)],
        ['Left for overhead and profit', money(c.plannedLeft), done ? money(c.left) : '', done ? money(c.left - c.plannedLeft) : ''],
        ['…as a share of the price', c.price > 0 ? share(c.plannedLeft / c.price) : '', done && c.charged > 0 ? share(c.left / c.charged) : ''],
        ...(done ? [] : [[], [`Still to fill in: ${c.missing.join(', ')}`]]),
        ...(r.notes ? [[], ['Notes'], [r.notes]] : []),
      ],
    },
    ...(labour.length
      ? [
          {
            name: 'Hours',
            widths: [34, 14, 14, 14, 18],
            rows: [
              ['Work', 'Priced hours', 'Real hours', 'Difference', 'Cost per hour, priced'],
              ...labour.flatMap((l): Cell[][] => {
                const row = (name: string, planned: number, real: number | undefined | null): Cell[] => [name, num(planned), real === undefined || real === null ? '' : num(real), real === undefined || real === null ? '' : num(real - planned), money(planRate(l))];
                const parts = r.split ? (l.parts ?? []).map((p) => row(p.name, p.hours, r.hours[`${l.id}/${p.id}`])) : [];
                return [...parts, row(parts.length ? 'Total' : l.name, l.hours!, c.rows.find((x) => x.id === l.id)?.hours)];
              }),
            ],
          },
        ]
      : []),
    ...(r.bills.length
      ? [
          {
            name: 'Bills',
            widths: [12, 26, 36, 30, 14, 12, 14],
            rows: [
              ['Date', 'Paid to', 'For', 'Goes with', 'Before tax', 'Tax', 'Total'],
              ...r.bills.map((b): Cell[] => [b.date, b.who, b.what, names.get(b.line) ?? 'Not in the price', b.amount === null ? '' : money(b.amount), b.tax === null ? '' : money(b.tax), b.amount === null ? '' : money(b.amount + (b.tax ?? 0))]),
              [],
              ['Total', '', '', '', money(r.bills.reduce((s, b) => s + (b.amount ?? 0), 0)), money(r.bills.reduce((s, b) => s + (b.tax ?? 0), 0)), money(r.bills.reduce((s, b) => s + (b.amount === null ? 0 : b.amount + (b.tax ?? 0)), 0))],
            ],
          },
        ]
      : []),
  ];
}

/** One finished job in one trade. */
export interface FinishedJob {
  projectId: string;
  toolId: string;
  project: string;
  client: string;
  trade: string;
  c: CostResult;
  plannedHours: number;
  hours: number | null;
}

export function finishedSheets(jobs: readonly FinishedJob[]): Sheet[] {
  const done = jobs.filter((j) => !j.c.missing.length);
  const sum = (f: (j: FinishedJob) => number) => done.reduce((s, j) => s + f(j), 0);
  return [
    {
      name: 'Finished jobs',
      widths: [34, 26, 20, 14, 14, 14, 12, 14, 16, 12, 12, 12],
      rows: [
        ['What my jobs really cost. For my own books.'],
        [],
        ['Job', 'Client', 'Trade', 'Charged', 'Priced cost', 'Real cost', 'Off by', 'Left over', 'Left, share of price', 'Priced hours', 'Real hours', ''],
        ...jobs.map((j): Cell[] => {
          const ok = !j.c.missing.length;
          return [
            j.project, j.client, j.trade, money(j.c.charged), money(j.c.planned), money(j.c.real),
            ok && j.c.planned > 0 ? share((j.c.real - j.c.planned) / j.c.planned) : '', ok ? money(j.c.left) : '', ok && j.c.charged > 0 ? share(j.c.left / j.c.charged) : '',
            j.plannedHours ? num(j.plannedHours) : '', j.hours === null ? '' : num(j.hours), ok ? '' : 'Not all typed in yet',
          ];
        }),
        [],
        ['Total of the ones all typed in', '', '', money(sum((j) => j.c.charged)), money(sum((j) => j.c.planned)), money(sum((j) => j.c.real)), '', money(sum((j) => j.c.left))],
      ],
    },
  ];
}
