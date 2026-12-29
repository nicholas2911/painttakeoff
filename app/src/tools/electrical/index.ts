/** The Electrical tool: symbol counts become devices with their boxes,
 *  parts and labour; traced runs become wire, with the drops the plan
 *  doesn't show; home runs become breakers. */
import { ELECTRICAL_BOOK_KEY } from './priceBook';
import type { TradeTool } from '../types';
import { mineItemsPrefix } from '../shared/mine';
import { ELECTRICAL_CHOICES, ELECTRICAL_GROUPS } from './choices';
import { describeJob, ELECTRICAL_PREFIX, jobForTemplate, tagsOf } from './job';

export const electricalTool: TradeTool = {
  id: 'electrical',
  bookKey: ELECTRICAL_BOOK_KEY,
  name: 'Electrical',
  blurb: 'Outlets, switches, lights and panels from symbol counts, with circuits, home runs and breakers.',
  startHint: 'Count the outlets, switches and lights, then trace the wiring between them.',
  mainLabel: 'Estimate',
  mainTitle: 'See the Electrical estimate',
  settingsTitle: 'Electrical rates — boxes, slack, waste, production, markup',
  pricesCounts: false,
  ownCounts: true,
  measureChoices: ELECTRICAL_CHOICES,
  choiceGroups: ELECTRICAL_GROUPS,
  projectKeyPrefixes: [ELECTRICAL_PREFIX, mineItemsPrefix('electrical')],
  shortcuts: [{ keys: 'Q', what: 'Open the estimate' }],
  forTemplate: (prefix, value) => (prefix === ELECTRICAL_PREFIX ? jobForTemplate(value) : value),
  describeTemplate(data) {
    const line = data[ELECTRICAL_PREFIX] ? describeJob(data[ELECTRICAL_PREFIX]) : null;
    return line ? [line] : [];
  },
  templateBlurb: 'Start new jobs with this one’s devices, wire and breakers.',
  projectCardLine(pages) {
    const n = pages.reduce(
      (s, p) => s + p.items.reduce((a, m) => a + (m.kind === 'count' && (tagsOf(m).device ?? 'none') !== 'none' ? m.points.length : 0), 0),
      0,
    );
    return n > 0 ? `${n.toLocaleString('en-CA')} electrical device${n === 1 ? '' : 's'}` : null;
  },
};
