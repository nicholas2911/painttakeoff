/**
 * The measure choices every interior trade shares. A wall is a wall to the
 * painter and the drywaller alike, so it is measured once and each tool
 * prices it its own way. Tools list these in their own choices; the
 * registry keeps one definition per id.
 */
import type { DrawShape, ThemeColor } from './types';

export const CORE_WALL = {
  id: 'wall',
  label: 'Wall',
  shape: 'wall',
  group: 'inside',
  color: { light: '#1a66cc', dark: '#5b9bff' },
} as const satisfies { id: string; label: string; shape: DrawShape; group: string; color: ThemeColor };

export const CORE_CEILING = {
  id: 'ceiling',
  label: 'Ceiling',
  shape: 'ceiling',
  group: 'inside',
  color: { light: '#8e44ad', dark: '#b284dc' },
} as const satisfies { id: string; label: string; shape: DrawShape; group: string; color: ThemeColor };

/** A floor drawn as a shape: Flooring & Tile's finish, and the General
 *  Contractor's floor area. (Quick Area rooms count as floors too.) */
export const CORE_FLOOR = {
  id: 'floor',
  label: 'Floor',
  shape: 'ceiling',
  group: 'floors',
  color: { light: '#00838f', dark: '#4dd0e1' },
  hint: 'Click the corners of the floor area, double-click to close it — or Alt+drag a quick box. Rooms filled with Quick Area count as floors too.',
} as const satisfies { id: string; label: string; shape: DrawShape; group: string; color: ThemeColor; hint: string };
