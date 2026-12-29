/** What Walls & Ceilings asks the user for: the rest of its rates are plain
 *  facts (sheet sizes, yields, waste) that come filled in. */
import type { RateGroup } from '../shared/rates';
import { BOARD_NAMES, STUD_NAMES, type BoardId, type StudSize } from './wallTypes';

const BOARDS: BoardId[] = ['regular', 'typeX', 'moisture', 'ceiling'];
const STUDS: StudSize[] = ['2x4', '2x6', '358', '600'];
const LEVELS = [1, 2, 3, 4, 5] as const;

export const GROUPS: readonly RateGroup[] = [
  ['Labour and markup', [
    ['labourRate', 'Labour rate ($/hr)'],
    ['markup', 'Markup on cost (%)', 'pct'],
  ]],
  ['Board and studs ($)', [
    ...BOARDS.map((b) => [`boards.${b}.price`, `${BOARD_NAMES[b]}, per sheet`] as const),
    ...STUDS.map((s) => [`studPerFt.${s}`, `${STUD_NAMES[s]}, per ft`] as const),
    ['screwBoxPrice', 'Box of screws'],
    ['thermalPerSF', 'Thermal batts, per sq ft'],
    ['soundPerSF', 'Sound batts, per sq ft'],
  ]],
  ['Taping ($)', [
    ['tapeRollPrice', 'Tape roll'],
    ['mudPailPrice', 'Mud pail'],
    ['beadStickPrice', 'Corner bead stick'],
  ]],
  ['Acoustic ceilings ($)', [
    ['cartonPrice.2x2', '2×2 tiles, carton'],
    ['cartonPrice.2x4', '2×4 tiles, carton'],
    ['mainPrice', 'Main runner, 12 ft'],
    ['tee4Price', 'Cross tee, 4 ft'],
    ['tee2Price', 'Cross tee, 2 ft'],
    ['anglePrice', 'Wall angle, 10 ft'],
    ['hangerPrice', 'Hanger wire and anchor'],
  ]],
  ['What one worker does in an hour', [
    ['frameWoodFtHr', 'Frame wood walls (ft)', 'by'],
    ['frameSteelFtHr', 'Frame steel walls (ft)', 'by'],
    ['hangWallPerHr', 'Hang walls (4×12 boards)', 'by'],
    ['hangCeilingPerHr', 'Hang ceilings (4×12 boards)', 'by'],
    ...LEVELS.map((l) => [`finishSFHr.${l}`, `Finish Level ${l} (sq ft)`, 'by'] as const),
    ['insulateSFHr', 'Insulate (sq ft)', 'by'],
    ['gridSFHr', 'Grid and tile (sq ft)', 'by'],
  ]],
  ['High walls: extra time', [
    ['high.extra', 'Walls over 10 ft high (% more time)', 'pct'],
    ['high.topExtra', 'Walls over 14 ft high (% more time)', 'pct'],
  ]],
];
