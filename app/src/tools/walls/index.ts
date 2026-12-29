/** The Walls & Ceilings tool: drywall, framing, insulation and acoustic
 *  ceilings, priced from the walls, rooms and ceilings already measured.
 *  Wall types say how each wall is built; the estimate turns them into
 *  sheets, studs, mud and tape, batts, tile and grid, and labour. */
import { WALLS_BOOK_KEY } from './priceBook';
import type { TradeTool } from '../types';
import { formatLength } from '../../measure/units';
import { CORE_CEILING, CORE_WALL } from '../coreChoices';
import { describeWallTypes, WALL_TYPES_PREFIX } from './wallTypes';

export const wallsTool: TradeTool = {
  id: 'walls',
  bookKey: WALLS_BOOK_KEY,
  name: 'Walls & Ceilings',
  shortName: 'Walls',
  blurb: 'Uses the walls you already measured: studs, board, mud and tape, insulation and ceiling grid.',
  startHint: 'Uses the same walls, ceilings and rooms as Paint, so measure them only once.',
  mainLabel: 'Estimate',
  mainTitle: 'See the Walls & Ceilings estimate',
  settingsTitle: 'Walls & Ceilings rates — materials, production, markup',
  pricesCounts: false,
  measureChoices: [CORE_WALL, CORE_CEILING],
  choiceGroups: [{ id: 'inside' }],
  projectKeyPrefixes: [WALL_TYPES_PREFIX],
  shortcuts: [{ keys: 'Q', what: 'Open the estimate' }],
  describeTemplate(data) {
    const d = data[WALL_TYPES_PREFIX];
    const line = d ? describeWallTypes(d) : null;
    return line ? [line] : [];
  },
  templateBlurb: 'Start new jobs with this one’s wall and ceiling types.',
  projectCardLine(pages, _defaultHeightM, units) {
    const m = pages.reduce(
      (s, p) => s + p.items.reduce((a, x) => a + (x.kind === 'length' && (x.purpose ?? 'wall') === 'wall' ? x.totalMeters : 0), 0),
      0,
    );
    return m > 0 ? `${formatLength(m, units)} of wall` : null;
  },
};
