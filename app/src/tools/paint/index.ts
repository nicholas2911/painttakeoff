/** The Paint tool: walls, trim, ceilings and outside work, priced from the
 *  painter's price book into a quote, proposal, work order and invoice. */
import { PAINT_BOOK_KEY } from './priceBook';
import type { TradeTool } from '../types';
import { formatArea } from '../../measure/units';
import { pageTotals } from './quote';
import { PAINT_CHOICES, PAINT_CHOICE_GROUPS } from './choices';
import { describePaintTemplate, PAINT_TEMPLATE_BLURB, TEMPLATE_PREFIXES } from './templates';
import { migratePaintCode } from './paintCodes';

export const paintTool: TradeTool = {
  id: 'paint',
  bookKey: PAINT_BOOK_KEY,
  name: 'Paint',
  blurb: 'Walls, trim, ceilings and outside work. Quotes, proposals and work orders.',
  startHint: 'Pick what to measure, or use Quick Area to fill a whole room.',
  mainLabel: 'Quote',
  mainTitle: 'See your quote',
  settingsTitle: 'Your rates — labour, paint, markup',
  pricesCounts: true,
  measureChoices: PAINT_CHOICES,
  choiceGroups: PAINT_CHOICE_GROUPS,
  projectKeyPrefixes: TEMPLATE_PREFIXES,
  shortcuts: [{ keys: 'Q', what: 'Open the quote' }],
  describeTemplate: describePaintTemplate,
  templateBlurb: PAINT_TEMPLATE_BLURB,
  projectCardLine(pages, defaultHeightM, units) {
    const netM2 = pages.reduce((s, p) => s + pageTotals(p.items, defaultHeightM, p.deduct).netWallM2, 0);
    return netM2 > 0 ? `${formatArea(netM2, units)} net walls` : null;
  },
  migrateMeasurement: migratePaintCode,
};
