/**
 * What a general contractor measures for their own crew, besides the
 * walls, floors and rooms every trade shares: walls coming out, areas to
 * strip, and cabinets. Everything else is a trade's or a sub's price.
 */
import type { ChoiceGroup, DrawShape, ThemeColor } from '../types';
import { CORE_CEILING, CORE_FLOOR, CORE_WALL } from '../coreChoices';

const OWN: ThemeColor = { light: '#6b7a00', dark: '#c6d63a' };

export const GC_CHOICES = [
  CORE_WALL,
  CORE_CEILING,
  CORE_FLOOR,
  {
    id: 'demowall',
    label: 'Wall to remove',
    shape: 'wall',
    group: 'gc',
    color: OWN,
    hint: 'Click along the wall that comes out, double-click to finish. No other tool prices it, so it is never painted or boarded.',
  },
  {
    id: 'strip',
    label: 'Area to strip',
    shape: 'ceiling',
    group: 'gc',
    color: OWN,
    hint: 'Click the corners of the floor or ceiling to tear out, double-click to close it — or Alt+drag a quick box.',
  },
  {
    id: 'cabinets',
    label: 'Cabinets',
    shape: 'trim',
    group: 'gc',
    color: OWN,
    hint: 'Click along the cabinet run, double-click to finish. Priced per foot: trace uppers and lowers separately.',
  },
] as const satisfies readonly { id: string; label: string; shape: DrawShape; group: string; color: ThemeColor; hint?: string }[];

export type GcChoice = (typeof GC_CHOICES)[number]['id'];

export const GC_GROUPS: readonly ChoiceGroup[] = [
  { id: 'inside' },
  { id: 'floors', label: 'Flooring', title: 'Floor areas, shared with Flooring & Tile' },
  { id: 'gc', label: 'Own work', title: 'Work your own crew does, priced by General Contractor' },
];
