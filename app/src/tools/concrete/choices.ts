/**
 * What a concrete or masonry contractor traces: footings and walls as
 * runs, slabs as shapes, block and brick as runs or as faces on an
 * elevation. Pads and piers are symbols, found with Count. Each one takes a
 * type from the job (F-1, W-1…) that says how thick, how deep and what
 * steel, the way the schedule on the drawings does.
 */
import type { ChoiceGroup, DrawShape, ThemeColor } from '../types';

export const CONCRETE_CHOICES = [
  {
    id: 'footing',
    label: 'Footing',
    shape: 'trim',
    group: 'concrete',
    color: { light: '#57534e', dark: '#a8a29e' },
    hint: 'Click along the strip footing or grade beam, double-click to finish. Its width, depth and steel come from its type in the list. Pads and piers: use Count.',
  },
  {
    id: 'concwall',
    label: 'Concrete wall',
    shape: 'wall',
    group: 'concrete',
    color: { light: '#0f766e', dark: '#2dd4bf' },
    hint: 'Click along the foundation wall, double-click to finish. Set its height in the list; its thickness and steel come from its type.',
  },
  {
    id: 'slab',
    label: 'Slab',
    shape: 'ceiling',
    group: 'concrete',
    color: { light: '#4338ca', dark: '#a5b4fc' },
    hint: 'Click the corners of the slab, double-click to close it — or Alt+drag a quick box. Hold Ctrl so a click just inside a traced wall doesn’t jump onto it. Trace a thickened edge as a Footing too.',
  },
  {
    id: 'masonwall',
    label: 'Block or brick wall',
    shape: 'wall',
    group: 'masonry',
    color: { light: '#b91c1c', dark: '#fca5a5' },
    hint: 'Click along the wall on the floor plan, double-click to finish. Set its height in the list; doors and windows placed on it come off, and get a lintel.',
  },
  {
    id: 'masonface',
    label: 'Masonry face',
    shape: 'ceiling',
    group: 'masonry',
    color: { light: '#c2410c', dark: '#fdba74' },
    openings: true,
    hint: 'On an elevation, click the corners of the brick or block, double-click to close it. Don’t trace the same wall both ways.',
  },
] as const satisfies readonly { id: string; label: string; shape: DrawShape; group: string; color: ThemeColor; openings?: boolean; hint: string }[];

export type ConcreteChoice = (typeof CONCRETE_CHOICES)[number]['id'];

export const CONCRETE_GROUPS: readonly ChoiceGroup[] = [
  { id: 'concrete', label: 'Concrete', title: 'Footings, concrete walls and slabs' },
  { id: 'masonry', label: 'Masonry', title: 'Block, brick and stone' },
];
