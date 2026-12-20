/**
 * What a painter measures: inside walls, trim and ceilings, and outside
 * siding, fascia, soffit and decks. Colours are the plan's colour language
 * (walls blue, ceilings violet, trim amber, outside work brown).
 */
import type { ChoiceGroup, DrawShape, ThemeColor } from '../types';

const OUTSIDE: ThemeColor = { light: '#8a5a2b', dark: '#d29a5c' };

export const PAINT_CHOICES = [
  { id: 'wall', label: 'Wall', shape: 'wall', group: 'inside', color: { light: '#1a66cc', dark: '#5b9bff' } },
  { id: 'trim', label: 'Trim', shape: 'trim', group: 'inside', color: { light: '#e18a00', dark: '#f0b04a' } },
  { id: 'ceiling', label: 'Ceiling', shape: 'ceiling', group: 'inside', color: { light: '#8e44ad', dark: '#b284dc' } },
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
