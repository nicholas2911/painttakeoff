import type { PriceBook } from './priceBook';
import type { AddOnPriced, Quote, QuoteGroup } from './quote';
import { computeQuote, NO_TOTALS } from './quote';
import { exteriorParts, hasExterior } from './exterior';
import type { TaxRow } from '../../invoice/invoiceModel';

/**
 * The client proposal: a scope letter built from the quote — what's
 * included (from the measurements), what isn't, optional alternates, unit
 * prices for changes, and terms. The scope is generated fresh from the
 * quote each time; the user's own words (intro, extra lines, exclusions,
 * alternates, terms) are saved per project.
 */

export interface ProposalAlternate {
  id: string;
  text: string;
  /** + adds to the price, − deducts. */
  amount: number;
}

export interface ProposalDraft {
  intro: string;
  extraInclusions: string[];
  exclusions: string[];
  alternates: ProposalAlternate[];
  terms: string;
  showUnitPrices: boolean;
}

export const DEFAULT_EXCLUSIONS = [
  'Repairs beyond normal prep (we fill nail holes and minor cracks, sand and caulk)',
  'Moving furniture and contents unless arranged',
  'Surfaces not listed above',
  'Prefinished or factory-finished doors, frames and windows',
  'Delays or return trips caused by others',
];

export const DEFAULT_PROPOSAL: ProposalDraft = {
  intro:
    'Thank you for the opportunity to quote. We propose to supply all labour and materials to complete the painting described below.',
  extraInclusions: [],
  exclusions: DEFAULT_EXCLUSIONS,
  alternates: [],
  terms:
    'This proposal is valid for 30 days. A 30% deposit books your start date; the balance is due on completion. Colour changes after work begins may change the price.',
  showUnitPrices: true,
};

const PREFIX = 'pt:v1:proposal:';

export function loadProposal(projectId: string): ProposalDraft {
  try {
    const raw = localStorage.getItem(PREFIX + projectId);
    if (raw) {
      const p = JSON.parse(raw) as Partial<ProposalDraft>;
      return {
        intro: typeof p.intro === 'string' ? p.intro : DEFAULT_PROPOSAL.intro,
        extraInclusions: Array.isArray(p.extraInclusions) ? p.extraInclusions.filter((s) => typeof s === 'string') : [],
        exclusions: Array.isArray(p.exclusions) ? p.exclusions.filter((s) => typeof s === 'string') : DEFAULT_EXCLUSIONS,
        alternates: Array.isArray(p.alternates)
          ? p.alternates.filter((a) => a && typeof a.text === 'string' && Number.isFinite(a.amount))
          : [],
        terms: typeof p.terms === 'string' ? p.terms : DEFAULT_PROPOSAL.terms,
        showUnitPrices: p.showUnitPrices !== false,
      };
    }
  } catch {
    /* fall through */
  }
  return { ...DEFAULT_PROPOSAL, exclusions: [...DEFAULT_EXCLUSIONS] };
}

export function saveProposal(projectId: string, d: ProposalDraft): void {
  try {
    localStorage.setItem(PREFIX + projectId, JSON.stringify(d));
  } catch {
    /* non-fatal */
  }
}

const n0 = (x: number) => Math.round(x).toLocaleString('en-CA');

/** What's included, in plain words, from the quote. With paint codes in
 *  use, one line per code; otherwise one per surface. */
export function scopeLines(q: Quote, pb: PriceBook, codeGroups: QuoteGroup[], addOns: AddOnPriced[]): string[] {
  const lines: string[] = [];
  const coats = Math.max(1, Math.round(pb.coats));
  const surf = (g: { walls: { qty: number }; ceilings: { qty: number }; trim: { qty: number } }) =>
    [
      g.walls.qty > 0 ? `walls ${n0(g.walls.qty)} SF` : '',
      g.ceilings.qty > 0 ? `ceilings ${n0(g.ceilings.qty)} SF` : '',
      g.trim.qty > 0 ? `trim ${n0(g.trim.qty)} LF` : '',
    ]
      .filter(Boolean)
      .join(', ');
  const coded = codeGroups.filter((g) => g.id !== 'code-none');
  if (coded.length) {
    for (const g of codeGroups) {
      const what = surf(g);
      if (!what) continue;
      lines.push(g.id === 'code-none' ? `Other surfaces: ${what}` : `${g.title}: ${what}`);
    }
  } else {
    if (q.walls.qty > 0) lines.push(`Walls: ${n0(q.walls.qty)} SF (net of doors and windows)`);
    if (q.ceilings.qty > 0) lines.push(`Ceilings: ${n0(q.ceilings.qty)} SF`);
    if (q.trim.qty > 0) lines.push(`Trim and baseboard: ${n0(q.trim.qty)} LF`);
  }
  if (hasExterior(q.exterior)) {
    const parts = exteriorParts(q.exterior);
    lines.push(`Outside: ${parts.join(', ')}`);
  }
  if (q.items.cost > 0) {
    const parts = [
      q.items.doors ? `${q.items.doors} door${q.items.doors === 1 ? '' : 's'} (both sides) and frame${q.items.doors === 1 ? '' : 's'}` : '',
      q.items.windows ? `${q.items.windows} window casing${q.items.windows === 1 ? '' : 's'}` : '',
    ].filter(Boolean);
    lines.push(`Doors and frames: ${parts.join(', ')}`);
  }
  if (q.walls.qty > 0 || q.ceilings.qty > 0)
    lines.push(
      `${coats} coat${coats === 1 ? '' : 's'} of ${pb.paintGrade === 'contractor' ? 'contractor-grade' : pb.paintGrade === 'mid' ? 'mid-grade' : 'premium'} paint over normal prep: fill nail holes, sand, caulk, cover floors and furniture, clean up daily`,
    );
  if (pb.heavyPrep && q.heavyPrepCost > 0) lines.push('Heavy prep on walls: extra patching and sanding');
  if (pb.highCeiling && (pb.wallPricingMode === 'detailed' || q.ceilings.qty > 0)) lines.push('Ladders or lift for high ceilings');
  for (const a of addOns) lines.push(a.label);
  return lines;
}

export interface UnitPrice {
  label: string;
  price: number;
  unit: string;
}

const ZERO_TOTALS = NO_TOTALS;

/** Prices for changes and extras, at this quote's rates (sundries, overhead
 *  and markup included, so an extra costs what it would in the quote).
 *  Outside rates are listed when the job has outside work. */
export function unitPrices(pb: PriceBook, outside = false): UnitPrice[] {
  const per100 = (key: 'netWallM2' | 'ceilingM2') => {
    const q = computeQuote({ ...ZERO_TOTALS, [key]: 100 / 10.7639 }, { ...pb, heavyPrep: false });
    return q.totalPrice / 100;
  };
  const m = (1 + pb.margin) * (1 + Math.max(0, pb.overheadPct ?? 0));
  const out: UnitPrice[] = [
    { label: 'Additional walls', price: per100('netWallM2'), unit: 'per SF' },
    { label: 'Additional ceilings', price: per100('ceilingM2'), unit: 'per SF' },
    { label: 'Additional trim / baseboard', price: pb.trimRate * m, unit: 'per LF' },
    { label: 'Door (both sides) and frame', price: (pb.doorRate + pb.frameRate) * m, unit: 'each' },
    { label: 'Window casing', price: pb.windowRate * m, unit: 'each' },
    ...(outside
      ? [
          { label: 'Additional siding', price: (pb.sidingRate ?? 0) * m, unit: 'per SF' },
          { label: 'Additional fascia', price: (pb.fasciaRate ?? 0) * m, unit: 'per LF' },
          { label: 'Additional soffit', price: (pb.soffitRate ?? 0) * m, unit: 'per LF' },
          { label: 'Additional deck', price: (pb.deckRate ?? 0) * m, unit: 'per SF' },
        ]
      : []),
    { label: 'Extra work by the hour', price: pb.labourRate * m, unit: 'per hour' },
  ];
  return out.filter((u) => u.price > 0);
}

/** "plus HST (13%)" / "plus GST (5%) and QST (9.975%)" */
export function taxPhrase(rows: TaxRow[]): string {
  const on = rows.filter((r) => r.on && r.rate > 0);
  if (!on.length) return '';
  const pct = (r: number) => `${+(r * 100).toFixed(3)}%`;
  const parts = on.map((r) => `${r.label} (${pct(r.rate)})`);
  return `plus ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]}`;
}
