/** The General Contractor tool: one bid from the trade tools' prices,
 *  subcontractor quotes, own work and site costs, with contingency,
 *  overhead and profit on top. */
import { GC_BOOK_KEY } from './priceBook';
import type { TradeTool } from '../types';
import { formatArea } from '../../measure/units';
import { bidForTemplate, describeBid, GC_BID_PREFIX } from './bid';
import { GC_CHOICES, GC_GROUPS } from './choices';

export const gcTool: TradeTool = {
  id: 'gc',
  bookKey: GC_BOOK_KEY,
  name: 'General Contractor',
  shortName: 'GC',
  blurb: 'One bid from your trade tools, sub quotes, own work and site costs, with overhead and profit on top.',
  startHint: 'The bid adds up your other trades. Measure here only what you tear out or build yourself.',
  mainLabel: 'Bid',
  mainTitle: 'See the bid',
  settingsTitle: 'General Contractor rates — markup, site costs, own work',
  pricesCounts: true,
  rollsUp: true,
  measureChoices: GC_CHOICES,
  choiceGroups: GC_GROUPS,
  projectKeyPrefixes: [GC_BID_PREFIX],
  shortcuts: [{ keys: 'Q', what: 'Open the bid' }],
  forTemplate: (_prefix, value) => bidForTemplate(value),
  describeTemplate(data) {
    const line = data[GC_BID_PREFIX] ? describeBid(data[GC_BID_PREFIX]) : null;
    return line ? [line] : [];
  },
  templateBlurb: 'Start new jobs with this one’s bid lines, markup and wording (sub quotes stay with this job).',
  projectCardLine(pages, defaultHeightM, units) {
    const m2 = pages.reduce(
      (s, p) =>
        s +
        p.items.reduce(
          (a, x) =>
            a +
            (x.kind === 'length' && x.purpose === 'demowall'
              ? x.totalMeters * (x.wallHeightM ?? defaultHeightM)
              : x.kind === 'ceiling' && x.purpose === 'strip'
                ? x.areaM2
                : 0),
          0,
        ),
      0,
    );
    return m2 > 0 ? `${formatArea(m2, units)} to tear out` : null;
  },
};
