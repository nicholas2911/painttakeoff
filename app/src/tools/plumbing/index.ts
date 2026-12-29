/** The Plumbing tool: symbol counts become fixtures with their parts, pipe
 *  hookups and labour; traced runs become pipe, with the ups and downs the
 *  plan doesn't show. */
import { PLUMBING_BOOK_KEY } from './priceBook';
import type { TradeTool } from '../types';
import { mineItemsPrefix } from '../shared/mine';
import { PLUMBING_CHOICES, PLUMBING_GROUPS } from './choices';
import { describeJob, jobForTemplate, PLUMBING_PREFIX, tagsOf } from './job';

export const plumbingTool: TradeTool = {
  id: 'plumbing',
  bookKey: PLUMBING_BOOK_KEY,
  name: 'Plumbing',
  blurb: 'Fixtures from symbol counts, with water, drain, vent and gas pipe by size.',
  startHint: 'Count the fixtures, then trace the pipe between them.',
  mainLabel: 'Estimate',
  mainTitle: 'See the Plumbing estimate',
  settingsTitle: 'Plumbing rates — hangers, waste, insulation, digging, markup',
  pricesCounts: false,
  ownCounts: true,
  measureChoices: PLUMBING_CHOICES,
  choiceGroups: PLUMBING_GROUPS,
  projectKeyPrefixes: [PLUMBING_PREFIX, mineItemsPrefix('plumbing')],
  shortcuts: [{ keys: 'Q', what: 'Open the estimate' }],
  forTemplate: (prefix, value) => (prefix === PLUMBING_PREFIX ? jobForTemplate(value) : value),
  describeTemplate(data) {
    const line = data[PLUMBING_PREFIX] ? describeJob(data[PLUMBING_PREFIX]) : null;
    return line ? [line] : [];
  },
  templateBlurb: 'Start new jobs with this one’s fixtures and pipe.',
  projectCardLine(pages) {
    const n = pages.reduce(
      (s, p) => s + p.items.reduce((a, m) => a + (m.kind === 'count' && (tagsOf(m).fixture ?? 'none') !== 'none' ? m.points.length : 0), 0),
      0,
    );
    return n > 0 ? `${n.toLocaleString('en-CA')} plumbing fixture${n === 1 ? '' : 's'}` : null;
  },
};
