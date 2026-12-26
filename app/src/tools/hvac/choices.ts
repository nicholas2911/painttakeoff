/**
 * What an HVAC contractor traces: duct by the air it carries, and pipe by
 * what runs in it. Equipment, diffusers and dampers are symbols, found with
 * Count; each count is linked to an item in the job's list.
 */
import type { ChoiceGroup, DrawShape, ThemeColor } from '../types';

export const HVAC_CHOICES = [
  {
    id: 'supplyduct',
    label: 'Supply duct',
    shape: 'trim',
    group: 'duct',
    color: { light: '#2563eb', dark: '#93c5fd' },
    hint: 'Click along the duct, double-click to finish. Start a new one where the size changes, then type its size (24x12, or 10 for round) in the list.',
  },
  {
    id: 'returnduct',
    label: 'Return duct',
    shape: 'trim',
    group: 'duct',
    color: { light: '#047857', dark: '#6ee7b7' },
    hint: 'Click along the return duct, double-click to finish. Start a new one where the size changes.',
  },
  {
    id: 'exhaustduct',
    label: 'Exhaust or fresh air',
    shape: 'trim',
    group: 'duct',
    color: { light: '#b45309', dark: '#fcd34d' },
    hint: 'Click along an exhaust or outdoor air duct, double-click to finish. Fans come with a short duct already (This job…): trace only the part past that.',
  },
  {
    id: 'flexduct',
    label: 'Flex duct',
    shape: 'trim',
    group: 'duct',
    color: { light: '#9333ea', dark: '#d8b4fe' },
    hint: 'Click along one flex run, double-click to finish. The short flex at each diffuser is added for you: for a longer one, trace only the part past that.',
  },
  {
    id: 'lineset',
    label: 'Refrigerant',
    shape: 'trim',
    group: 'hvacpipe',
    color: { light: '#0e7490', dark: '#67e8f9' },
    hint: 'Click from the outdoor unit to the indoor one, double-click to finish. A line set is traced once: its price covers both lines.',
  },
  {
    id: 'heatpipe',
    label: 'Heating or chilled water',
    shape: 'trim',
    group: 'hvacpipe',
    color: { light: '#be123c', dark: '#fda4af' },
    hint: 'Click along the pipe, double-click to finish. If supply and return run side by side, trace once and pick “Supply + return” in the list.',
  },
  {
    id: 'condensate',
    label: 'Condensate',
    shape: 'trim',
    group: 'hvacpipe',
    color: { light: '#4d7c0f', dark: '#bef264' },
    hint: 'Click from the unit to the drain, double-click to finish.',
  },
] as const satisfies readonly { id: string; label: string; shape: DrawShape; group: string; color: ThemeColor; hint: string }[];

export type HvacChoice = (typeof HVAC_CHOICES)[number]['id'];
/** Sheet metal duct: rectangular or round, with a gauge and a weight. */
export type MetalChoice = 'supplyduct' | 'returnduct' | 'exhaustduct';
export type DuctChoice = MetalChoice | 'flexduct';
export type PipeChoice = 'lineset' | 'heatpipe' | 'condensate';

export const METAL_CHOICES: readonly MetalChoice[] = ['supplyduct', 'returnduct', 'exhaustduct'];
export const DUCT_CHOICES: readonly DuctChoice[] = [...METAL_CHOICES, 'flexduct'];
export const PIPE_CHOICES: readonly PipeChoice[] = ['lineset', 'heatpipe', 'condensate'];
export const isDuct = (c: HvacChoice): c is DuctChoice => (DUCT_CHOICES as readonly string[]).includes(c);
export const choiceName = (id: HvacChoice): string => HVAC_CHOICES.find((c) => c.id === id)!.label;

export const HVAC_GROUPS: readonly ChoiceGroup[] = [
  { id: 'duct', label: 'Duct', title: 'Sheet metal and flex duct' },
  { id: 'hvacpipe', label: 'HVAC pipe', title: 'Refrigerant, heating, chilled water and condensate pipe' },
];
