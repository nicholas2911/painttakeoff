/**
 * What a flooring installer draws besides Quick Area rooms: floor areas
 * (closed shapes) and tiled walls (runs with a height: showers, tub
 * surrounds, backsplashes). Rooms from Quick Area count as floors too.
 */
import type { ChoiceGroup, DrawShape, ThemeColor } from '../types';

export const FLOORING_CHOICES = [
  {
    id: 'floor',
    label: 'Floor',
    shape: 'ceiling',
    group: 'floors',
    color: { light: '#00838f', dark: '#4dd0e1' },
    hint: 'Click the corners of the floor area, double-click to close it — or Alt+drag a quick box. Rooms filled with Quick Area count as floors too.',
  },
  {
    id: 'tilewall',
    label: 'Tile wall',
    shape: 'wall',
    group: 'floors',
    color: { light: '#c2185b', dark: '#f06292' },
    hint: 'Click along the tiled wall (shower, tub surround, backsplash), double-click to finish. Its area is length × height: set each one’s height in the list.',
  },
] as const satisfies readonly { id: string; label: string; shape: DrawShape; group: string; color: ThemeColor; hint: string }[];

export type FlooringChoice = (typeof FLOORING_CHOICES)[number]['id'];

export const FLOORING_GROUPS: readonly ChoiceGroup[] = [
  { id: 'floors', label: 'Flooring', title: 'Floors and tiled walls, priced by Flooring & Tile' },
];
