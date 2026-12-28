/** What Paint asks the user for. Coverage and waste are plain facts that
 *  come filled in; sundries and overhead are extras that start at none. */
import type { RateGroup } from '../shared/rates';

export const GROUPS: readonly RateGroup[] = [
  ['Labour and markup', [
    ['labourRate', 'Hourly rate ($/hr)'],
    ['margin', 'Markup on cost (%)', 'pct'],
    ['simpleWallRate', 'Walls, everything included ($ per sq ft)'],
  ]],
  ['How fast you paint', [
    ['production.cutRoll', 'Walls in an hour, cut and roll, one coat (sq ft)', 'by'],
    ['production.rollOnly', 'Ceilings and roll-only walls in an hour, one coat (sq ft)', 'by'],
    ['production.spray', 'Sprayed walls in an hour, one coat (sq ft)', 'by'],
    ['production.textured', 'Textured walls in an hour, one coat (sq ft)', 'by'],
    ['secondCoatFactor', 'Time for the next coat, compared to the first (%)', 'pct'],
    ['prepShare', 'Prep time, share of the hours (%)', 'pct'],
    ['highCeilingAdder', 'Extra time for high ceilings (%)', 'pct'],
  ]],
  ['What paint costs you', [
    ['paintPrice.contractor', 'Contractor paint ($ per gallon)'],
    ['paintPrice.mid', 'Mid-grade paint ($ per gallon)'],
    ['paintPrice.premium', 'Premium paint ($ per gallon)'],
  ]],
  ['What you charge before markup ($)', [
    ['trimRate', 'Trim and baseboard, per ft'],
    ['doorRate', 'Door, both sides, each'],
    ['frameRate', 'Door frame, each'],
    ['windowRate', 'Window casing, each'],
    ['heavyPrepAdder', 'Heavy prep, per sq ft of wall'],
    ['sidingRate', 'Siding, per sq ft'],
    ['fasciaRate', 'Fascia, per ft'],
    ['soffitRate', 'Soffit, per ft'],
    ['deckRate', 'Deck or porch floor, per sq ft'],
  ]],
];
