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
