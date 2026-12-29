/** The Flooring & Tile tool: hard flooring, tile, carpet and sheet vinyl,
 *  base and transitions, priced from the rooms already measured plus any
 *  floors and tile walls drawn for it. Finish codes say what goes down;
 *  the estimate turns them into cartons, rolls, setting materials, base
 *  and labour. */
import { FLOORING_BOOK_KEY } from './priceBook';
import type { TradeTool } from '../types';
import { mineItemsPrefix } from '../shared/mine';
import { formatArea } from '../../measure/units';
import { FLOORING_CHOICES, FLOORING_GROUPS } from './choices';
import { describeFloorCodes, FLOOR_CODES_PREFIX } from './floorCodes';

export const flooringTool: TradeTool = {
  id: 'flooring',
  bookKey: FLOORING_BOOK_KEY,
  name: 'Flooring & Tile',
  shortName: 'Flooring',
  blurb: 'Uses the rooms you already measured: cartons, carpet off the roll, tile and setting materials, base and transitions.',
  startHint: 'Quick Area fills a room’s floor in one click. Or pick one of these and draw it.',
  mainLabel: 'Estimate',
  mainTitle: 'See the Flooring & Tile estimate',
  settingsTitle: 'Flooring & Tile rates — setting materials, base, production, markup',
  pricesCounts: false,
  measureChoices: FLOORING_CHOICES,
  choiceGroups: FLOORING_GROUPS,
  projectKeyPrefixes: [FLOOR_CODES_PREFIX, mineItemsPrefix('flooring')],
  shortcuts: [{ keys: 'Q', what: 'Open the estimate' }],
  describeTemplate(data) {
    const d = data[FLOOR_CODES_PREFIX];
    const line = d ? describeFloorCodes(d) : null;
    return line ? [line] : [];
  },
  templateBlurb: 'Start new jobs with this one’s floor finishes.',
  projectCardLine(pages, _defaultHeightM, units) {
    const m2 = pages.reduce(
      (s, p) =>
        s +
        p.items.reduce(
          (a, x) =>
            a +
            (x.kind === 'area' && x.tools?.flooring?.code !== 'none'
              ? x.floorAreaM2
              : x.kind === 'ceiling' && x.purpose === 'floor' && x.tools?.flooring?.code !== 'none'
                ? x.areaM2
                : 0),
          0,
        ),
      0,
    );
    return m2 > 0 ? `${formatArea(m2, units)} of floor` : null;
  },
};
