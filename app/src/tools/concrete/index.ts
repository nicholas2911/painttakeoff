/** The Concrete & Masonry tool: footings, walls, slabs and pads by the
 *  drawings' own schedules, turned into concrete, forms and rebar; block and
 *  brick into units, mortar and core fill. */
import { CONCRETE_BOOK_KEY } from './priceBook';
import type { TradeTool } from '../types';
import { mineItemsPrefix } from '../shared/mine';
import { formatArea } from '../../measure/units';
import { CONCRETE_CHOICES, CONCRETE_GROUPS } from './choices';
import { choiceIn, CONCRETE_PREFIX, describeJob, jobForTemplate, typeIdOf } from './job';

export const concreteTool: TradeTool = {
  id: 'concrete',
  bookKey: CONCRETE_BOOK_KEY,
  name: 'Concrete & Masonry',
  shortName: 'Concrete',
  blurb: 'Footings, walls, slabs and pads into concrete, forms and rebar; block and brick into units and mortar.',
  startHint: 'Trace footings and walls, outline slabs, and count pads and piers.',
  mainLabel: 'Estimate',
  mainTitle: 'See the Concrete & Masonry estimate',
  settingsTitle: 'Concrete & Masonry rates — forms, steel, placing, finishing, mortar, markup',
  pricesCounts: false,
  ownCounts: true,
  measureChoices: CONCRETE_CHOICES,
  choiceGroups: CONCRETE_GROUPS,
  projectKeyPrefixes: [CONCRETE_PREFIX, mineItemsPrefix('concrete')],
  shortcuts: [{ keys: 'Q', what: 'Open the estimate' }],
  forTemplate: (prefix, value) => (prefix === CONCRETE_PREFIX ? jobForTemplate(value) : value),
  describeTemplate(data) {
    const line = data[CONCRETE_PREFIX] ? describeJob(data[CONCRETE_PREFIX]) : null;
    return line ? [line] : [];
  },
  templateBlurb: 'Start new jobs with this one’s footing, wall, slab and masonry types.',
  projectCardLine(pages, defaultHeightM, units) {
    let slab = 0;
    let walls = 0;
    for (const p of pages)
      for (const m of p.items) {
        const c = typeIdOf(m) === 'none' ? null : choiceIn(m);
        if (c === 'slab') slab += m.kind === 'ceiling' ? m.areaM2 : m.kind === 'area' ? m.floorAreaM2 : 0;
        else if (c && c !== 'footing') walls += m.kind === 'length' ? m.totalMeters * (m.wallHeightM ?? defaultHeightM) : m.kind === 'ceiling' ? m.areaM2 : 0;
      }
    const parts = [slab > 0 ? `${formatArea(slab, units)} of slab` : '', walls > 0 ? `${formatArea(walls, units)} of concrete and masonry walls` : ''].filter(Boolean);
    return parts.length ? parts.join(', ') : null;
  },
};
