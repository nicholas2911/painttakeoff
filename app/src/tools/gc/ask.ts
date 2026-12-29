/** A sheet that asks a sub for a quote: the work, our quantities from the
 *  plan, and lines to answer on. Never our budget or another sub's price. */
import { SOURCES, type PhaseId, type SourceId, type SubLine } from './bid';
import type { Quantities } from './price';

export interface SubAsk {
  to: string;
  /** As typed: "Friday, January 15". */
  due: string;
  message: string;
  include: string[];
  /** Quantities to show; null = the usual ones for this work. */
  show: MeasuredId[] | null;
}
export type MeasuredId = Exclude<SourceId, 'typed' | 'weeks'>;

export const defaultAsk = (): SubAsk => ({
  to: '',
  due: '',
  message: 'Please send us your price for the work below. The drawings go with this sheet.',
  include: [
    'Labour, materials and equipment for your work',
    'Permits and inspections for your work',
    'Cleaning up after yourselves',
    'A list of anything you have left out',
  ],
  show: null,
});

const USUAL: Partial<Record<PhaseId, MeasuredId[]>> = {
  demo: ['demowall', 'strip'],
  openings: ['doors', 'windows'],
  drywall: ['walls', 'wallft', 'ceiling', 'floor', 'doors', 'windows'],
  flooring: ['floor', 'around', 'strip'],
  cabinets: ['cabinets', 'around', 'doors'],
  painting: ['walls', 'ceiling', 'around', 'doors', 'windows'],
};
export const usualShow = (phase: PhaseId): MeasuredId[] => USUAL[phase] ?? ['floor'];

/** What the plan has, and whether it's on this sheet. */
export function askRows(l: SubLine, q: Quantities): { id: MeasuredId; name: string; qty: number; unit: string; on: boolean }[] {
  const show = l.ask?.show ?? usualShow(l.phase);
  return SOURCES.flatMap(([id, name, unit]) =>
    id === 'typed' || id === 'weeks' || Math.round(q[id]) <= 0 ? [] : [{ id, name, qty: Math.round(q[id]), unit: unit === 'each' ? '' : unit, on: show.includes(id) }],
  );
}

const str = (x: unknown, d = '') => (typeof x === 'string' ? x : d);
export function tidyAsk(raw: unknown): SubAsk | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<SubAsk>;
  const d = defaultAsk();
  return {
    to: str(r.to),
    due: str(r.due),
    message: str(r.message, d.message),
    include: Array.isArray(r.include) ? r.include.filter((x): x is string => typeof x === 'string') : d.include,
    show: Array.isArray(r.show) ? r.show.filter((x) => SOURCES.some(([id]) => id === x)) : null,
  };
}
