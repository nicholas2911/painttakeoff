/** The Exterior tool: siding, soffit and fascia, gutters and pitched
 *  roofing. It prices the siding, soffit and fascia Paint already uses,
 *  plus gables, roof slopes by pitch, roof edges and gutters. */
import { EXTERIOR_BOOK_KEY } from './priceBook';
import type { TradeTool } from '../types';
import { mineItemsPrefix } from '../shared/mine';
import { formatArea } from '../../measure/units';
import { EXTERIOR_GROUPS, EXTERIOR_TOOL_CHOICES } from './choices';
import { describeJob, EXTERIOR_PREFIX, jobForTemplate, productIdOf } from './job';

export const exteriorTool: TradeTool = {
  id: 'exterior',
  bookKey: EXTERIOR_BOOK_KEY,
  name: 'Exterior',
  blurb: 'Siding with its trims and corners, soffit and fascia, gutters, and roofing by pitch.',
  startHint: 'Pick what to measure, then trace it on an elevation or the roof plan.',
  mainLabel: 'Estimate',
  mainTitle: 'See the Exterior estimate',
  settingsTitle: 'Exterior rates — trims, membranes, gutters, production, markup',
  pricesCounts: false,
  measureChoices: EXTERIOR_TOOL_CHOICES,
  choiceGroups: EXTERIOR_GROUPS,
  projectKeyPrefixes: [EXTERIOR_PREFIX, mineItemsPrefix('exterior')],
  shortcuts: [{ keys: 'Q', what: 'Open the estimate' }],
  forTemplate: (prefix, value) => (prefix === EXTERIOR_PREFIX ? jobForTemplate(value) : value),
  describeTemplate(data) {
    const line = data[EXTERIOR_PREFIX] ? describeJob(data[EXTERIOR_PREFIX]) : null;
    return line ? [line] : [];
  },
  templateBlurb: 'Start new jobs with this one’s siding and roofing products, pitch and overhang.',
  projectCardLine(pages, _defaultHeightM, units) {
    // Its size on the plan: the card doesn't know the job's usual pitch.
    const m2 = pages.reduce(
      (s, p) => s + p.items.reduce((a, m) => a + (m.kind === 'ceiling' && m.purpose === 'roof' && productIdOf(m) !== 'none' ? m.areaM2 : 0), 0),
      0,
    );
    return m2 > 0 ? `${formatArea(m2, units)} of roof on the plan` : null;
  },
};
