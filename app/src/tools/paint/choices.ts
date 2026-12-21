/**
 * What a painter measures: inside walls, trim and ceilings, and outside
 * siding, fascia, soffit and decks. Colours are the plan's colour language
 * (walls blue, ceilings violet, trim amber, outside work brown).
 */
import type { ChoiceGroup, DrawShape, ThemeColor } from '../types';
import { CORE_CEILING, CORE_WALL } from '../coreChoices';

const OUTSIDE: ThemeColor = { light: '#8a5a2b', dark: '#d29a5c' };

export const PAINT_CHOICES = [
  CORE_WALL,
  { id: 'trim', label: 'Trim', shape: 'trim', group: 'inside', color: { light: '#e18a00', dark: '#f0b04a' } },
  CORE_CEILING,
  { id: 'siding', label: 'Siding', shape: 'wall', group: 'outside', color: OUTSIDE },
  { id: 'fascia', label: 'Fascia', shape: 'trim', group: 'outside', color: OUTSIDE },
  { id: 'soffit', label: 'Soffit', shape: 'trim', group: 'outside', color: OUTSIDE },
  { id: 'deck', label: 'Deck', shape: 'ceiling', group: 'outside', color: OUTSIDE },
] as const satisfies readonly { id: string; label: string; shape: DrawShape; group: string; color: ThemeColor }[];

export type PaintChoice = (typeof PAINT_CHOICES)[number]['id'];

export const PAINT_CHOICE_GROUPS: readonly ChoiceGroup[] = [
  { id: 'inside' },
  { id: 'outside', label: 'Outside', title: 'Outside work, priced at its own Price Book rates' },
];
