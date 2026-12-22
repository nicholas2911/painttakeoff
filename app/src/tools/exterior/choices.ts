/**
 * What an exterior contractor measures: the siding, soffit and fascia Paint
 * already uses, wall faces traced on an elevation (gables), roof planes
 * with a pitch, roof edges by what they are, and gutters. Roof edges are
 * traced on the roof plan; the tool works out the true length of the
 * sloped ones.
 */
import type { ChoiceGroup, DrawShape, ThemeColor } from '../types';
import { CORE_FASCIA, CORE_SIDING, CORE_SOFFIT } from '../coreChoices';

const edge = 'Trace it on the roof plan, double-click to finish.';

export const EXTERIOR_TOOL_CHOICES = [
  CORE_SIDING,
  {
    id: 'sidingarea',
    label: 'Siding area',
    shape: 'ceiling',
    group: 'outside',
    color: CORE_SIDING.color,
    openings: true,
    hint: 'On an elevation, click the corners of a gable or wall face, double-click to close it. Use it for what Siding (length × height) can’t: don’t trace the same wall both ways.',
  },
  CORE_SOFFIT,
  CORE_FASCIA,
  {
    id: 'gutter',
    label: 'Gutter',
    shape: 'trim',
    group: 'outside',
    color: { light: '#00695c', dark: '#4db6ac' },
    hint: 'Click along the gutter (eavestrough), a point at each corner, double-click to finish. Downspouts, corners and end caps are worked out from it.',
  },
  {
    id: 'roof',
    label: 'Roof',
    shape: 'ceiling',
    group: 'roof',
    color: { light: '#546e7a', dark: '#90a4ae' },
    hint: 'On the roof plan, click the corners of one roof slope, double-click to close it. Set its pitch in the list: the slope makes the roof bigger than it looks on the plan.',
  },
  { id: 'eave', label: 'Eave', shape: 'trim', group: 'roof', color: { light: '#2e7d32', dark: '#81c784' }, hint: `The level bottom edge of a slope. ${edge}` },
  { id: 'rake', label: 'Rake', shape: 'trim', group: 'roof', color: { light: '#6a1b9a', dark: '#ce93d8' }, hint: `The sloped edge at a gable end. ${edge} Its true length is worked out from the pitch.` },
  { id: 'ridge', label: 'Ridge', shape: 'trim', group: 'roof', color: { light: '#c62828', dark: '#ef9a9a' }, hint: `The level top line where two slopes meet. ${edge}` },
  { id: 'hip', label: 'Hip', shape: 'trim', group: 'roof', color: { light: '#ad1457', dark: '#f48fb1' }, hint: `The sloped outside corner between two slopes. ${edge} Its true length is worked out from the pitch.` },
  { id: 'valley', label: 'Valley', shape: 'trim', group: 'roof', color: { light: '#1565c0', dark: '#64b5f6' }, hint: `The sloped inside corner between two slopes. ${edge} Its true length is worked out from the pitch.` },
] as const satisfies readonly {
  id: string;
  label: string;
  shape: DrawShape;
  group: string;
  color: ThemeColor;
  openings?: boolean;
  hint?: string;
}[];

export type ExteriorChoice = (typeof EXTERIOR_TOOL_CHOICES)[number]['id'];

export const EXTERIOR_GROUPS: readonly ChoiceGroup[] = [
  { id: 'outside', label: 'Outside', title: 'Siding, soffit, fascia and gutters' },
  { id: 'roof', label: 'Roof', title: 'Roof slopes and their edges, traced on the roof plan' },
];
