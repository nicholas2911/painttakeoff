/**
 * What an electrician traces: the wiring. Devices, lights and panels are
 * symbols, found with Count; each count is tagged with a device in the
 * list. Drops down the walls aren't on the plan: the tool adds them.
 */
import type { ChoiceGroup, DrawShape, ThemeColor } from '../types';

export const ELECTRICAL_CHOICES = [
  {
    id: 'circuit',
    label: 'Circuit',
    shape: 'trim',
    group: 'wiring',
    color: { light: '#c2410c', dark: '#fb923c' },
    hint: 'Click from device to device along one circuit, double-click to finish. The drops down to each device are added for you.',
  },
  {
    id: 'homerun',
    label: 'Home run',
    shape: 'trim',
    group: 'wiring',
    color: { light: '#b91c1c', dark: '#f87171' },
    hint: 'Click from the first device on the circuit back to the panel, double-click to finish. Each home run gets its breaker, and the drop to the panel is added.',
  },
  {
    id: 'feeder',
    label: 'Feeder',
    shape: 'trim',
    group: 'wiring',
    color: { light: '#7e22ce', dark: '#c084fc' },
    hint: 'Click from one panel to the other (or to the equipment it feeds), double-click to finish. The drop at both ends is added.',
  },
  {
    id: 'lowvolt',
    label: 'Low voltage',
    shape: 'trim',
    group: 'wiring',
    color: { light: '#0369a1', dark: '#38bdf8' },
    hint: 'Click from the data rack or alarm panel to the outlet, double-click to finish. Or set an average length per outlet in This job… and skip tracing.',
  },
] as const satisfies readonly { id: string; label: string; shape: DrawShape; group: string; color: ThemeColor; hint: string }[];

export type ElectricalChoice = (typeof ELECTRICAL_CHOICES)[number]['id'];

export const ELECTRICAL_GROUPS: readonly ChoiceGroup[] = [
  { id: 'wiring', label: 'Wiring', title: 'Circuits, home runs, feeders and low-voltage cable' },
];
