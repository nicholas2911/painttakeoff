/** The Paint tool: walls, trim, ceilings and outside work, priced from the
 *  painter's price book into a quote, proposal, work order and invoice. */
import type { TradeTool } from '../types';
import { PAINT_CHOICES, PAINT_CHOICE_GROUPS } from './choices';
import { describePaintTemplate, PAINT_TEMPLATE_BLURB, TEMPLATE_PREFIXES } from './templates';
import { migratePaintCode } from './paintCodes';

export const paintTool: TradeTool = {
  id: 'paint',
  name: 'Paint',
  measureChoices: PAINT_CHOICES,
  choiceGroups: PAINT_CHOICE_GROUPS,
  projectKeyPrefixes: TEMPLATE_PREFIXES,
  shortcuts: [{ keys: 'Q', what: 'Open the quote' }],
  describeTemplate: describePaintTemplate,
  templateBlurb: PAINT_TEMPLATE_BLURB,
  migrateMeasurement: migratePaintCode,
};
