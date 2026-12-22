/**
 * What a painter measures: inside walls, trim and ceilings, and outside
 * siding, fascia, soffit and decks. Colours are the plan's colour language
 * (walls blue, ceilings violet, trim amber, outside work brown).
 */
import type { ChoiceGroup, DrawShape, ThemeColor } from '../types';
import { CORE_CEILING, CORE_FASCIA, CORE_SIDING, CORE_SOFFIT, CORE_WALL } from '../coreChoices';

export const PAINT_CHOICES = [
  CORE_WALL,
  { id: 'trim', label: 'Trim', shape: 'trim', group: 'inside', color: { light: '#e18a00', dark: '#f0b04a' } },
  CORE_CEILING,
  CORE_SIDING,
  CORE_FASCIA,
  CORE_SOFFIT,
  { id: 'deck', label: 'Deck', shape: 'ceiling', group: 'outside', color: CORE_SIDING.color },
] as const satisfies readonly { id: string; label: string; shape: DrawShape; group: string; color: ThemeColor }[];

export type PaintChoice = (typeof PAINT_CHOICES)[number]['id'];

export const PAINT_CHOICE_GROUPS: readonly ChoiceGroup[] = [
  { id: 'inside' },
  { id: 'outside', label: 'Outside', title: 'Outside work, priced at its own Price Book rates' },
];
