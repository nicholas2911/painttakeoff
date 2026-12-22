/**
 * What a plumber traces: pipe, by what it carries. Fixtures are symbols,
 * found with Count; each count is linked to a fixture in the list. The pipe
 * up and down to each fixture isn't on the plan: the tool adds it.
 */
import type { ChoiceGroup, DrawShape, ThemeColor } from '../types';

export const PLUMBING_CHOICES = [
  {
    id: 'coldwater',
    label: 'Cold water',
    shape: 'trim',
    group: 'piping',
    color: { light: '#1d4ed8', dark: '#60a5fa' },
    hint: 'Click along the cold water pipe, double-click to finish. If hot runs beside it, trace once and pick “Cold + hot” in the list. The pipe up or down to each fixture is added for you.',
  },
  {
    id: 'hotwater',
    label: 'Hot water',
    shape: 'trim',
    group: 'piping',
    color: { light: '#dc2626', dark: '#f87171' },
    hint: 'Click along a hot water pipe that runs on its own (or a return line), double-click to finish.',
  },
  {
    id: 'drain',
    label: 'Drain',
    shape: 'trim',
    group: 'piping',
    color: { light: '#4d7c0f', dark: '#a3e635' },
    hint: 'Click along the drain, double-click to finish. Start a new one where the size changes. Stacks between floors go in This job…',
  },
  {
    id: 'vent',
    label: 'Vent',
    shape: 'trim',
    group: 'piping',
    color: { light: '#0f766e', dark: '#2dd4bf' },
    hint: 'Click along the vent, double-click to finish. The pipe up from each fixture is added for you.',
  },
  {
    id: 'underslab',
    label: 'Under slab',
    shape: 'trim',
    group: 'piping',
    color: { light: '#78350f', dark: '#d6a77a' },
    hint: 'Click along a drain buried under the slab, double-click to finish. Digging and bedding are priced with it.',
  },
  {
    id: 'gaspipe',
    label: 'Gas',
    shape: 'trim',
    group: 'piping',
    color: { light: '#a16207', dark: '#facc15' },
    hint: 'Click from the meter to the appliance, double-click to finish.',
  },
] as const satisfies readonly { id: string; label: string; shape: DrawShape; group: string; color: ThemeColor; hint: string }[];

export type PlumbingChoice = (typeof PLUMBING_CHOICES)[number]['id'];

export const PLUMBING_GROUPS: readonly ChoiceGroup[] = [
  { id: 'piping', label: 'Pipe', title: 'Water, drain, vent and gas pipe' },
];
