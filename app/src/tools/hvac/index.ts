/** The HVAC tool: symbol counts become equipment, diffusers and dampers with
 *  their hookups and labour; traced duct becomes sheet metal by the pound,
 *  and refrigerant, heating and condensate pipe is priced by the foot. */
import { HVAC_BOOK_KEY } from './priceBook';
import type { TradeTool } from '../types';
import { mineItemsPrefix } from '../shared/mine';
import { HVAC_CHOICES, HVAC_GROUPS } from './choices';
import { describeJob, HVAC_PREFIX, jobForTemplate, tagsOf } from './job';

export const hvacTool: TradeTool = {
  id: 'hvac',
  bookKey: HVAC_BOOK_KEY,
  name: 'HVAC',
  blurb: 'Equipment and diffusers from symbol counts, duct by size and weight, flex and pipe.',
  startHint: 'Count the diffusers and equipment, then trace the duct and pipe.',
  mainLabel: 'Estimate',
  mainTitle: 'See the HVAC estimate',
  settingsTitle: 'HVAC rates — duct by the pound, gauges, insulation, hangers, markup',
  pricesCounts: false,
  ownCounts: true,
  measureChoices: HVAC_CHOICES,
  choiceGroups: HVAC_GROUPS,
  projectKeyPrefixes: [HVAC_PREFIX, mineItemsPrefix('hvac')],
  shortcuts: [{ keys: 'Q', what: 'Open the estimate' }],
  forTemplate: (prefix, value) => (prefix === HVAC_PREFIX ? jobForTemplate(value) : value),
  describeTemplate(data) {
    const line = data[HVAC_PREFIX] ? describeJob(data[HVAC_PREFIX]) : null;
    return line ? [line] : [];
  },
  templateBlurb: 'Start new jobs with this one’s equipment, usual duct sizes and pipe.',
  projectCardLine(pages) {
    const n = pages.reduce(
      (s, p) => s + p.items.reduce((a, m) => a + (m.kind === 'count' && (tagsOf(m).item ?? 'none') !== 'none' ? m.points.length : 0), 0),
      0,
    );
    return n > 0 ? `${n.toLocaleString('en-CA')} HVAC item${n === 1 ? '' : 's'}` : null;
  },
};
