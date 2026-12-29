/**
 * What the user writes on a trade's client copy when it's a full proposal,
 * and the notes on its crew sheet. Saved per project and trade. (Paint and
 * General Contractor have their own.)
 */
import type { ProposalAlternate } from '../../components/proposalParts';

export interface TradeProposal {
  /** The full proposal, not just the priced list. */
  full: boolean;
  showPrices: boolean;
  tax: boolean;
  intro: string;
  extra: string[];
  exclusions: string[];
  options: ProposalAlternate[];
  terms: string;
}

const NOT_INCLUDED: Record<string, string[]> = {
  walls: ['Painting and priming', 'Structural framing, beams and posts', 'Electrical, plumbing and heating work', 'Moving furniture and contents'],
  flooring: ['Subfloor repairs beyond normal prep', 'Removing old flooring, unless listed above', 'Moving furniture and appliances', 'Trimming or rehanging doors'],
  exterior: ['Replacing rotten wood found once work starts', 'Removing asbestos or lead paint', 'Painting and staining', 'Moving wires, vents and satellite dishes'],
  electrical: ['Cutting, patching and painting', 'Fees charged by the power company', 'Repairs to existing wiring found once work starts', 'Data, security and fire alarm work, unless listed above'],
  plumbing: ['Cutting, patching and painting', 'City and utility connection fees', 'Repairs to existing pipe found once work starts', 'Electrical hookups'],
  concrete: ['Engineering, surveys and soil tests', 'Rock, water or poor soil found while digging', 'Winter heat and protection, unless listed above', 'Fixing the yard, driveway or landscaping'],
  hvac: ['Cutting, patching and painting', 'Power wiring to the equipment', 'Gas piping, unless listed above', 'Repairs to existing ducts and equipment'],
};

export const defaultProposal = (tool: string, trade: string): TradeProposal => ({
  full: false,
  showPrices: true,
  tax: true,
  intro: `Thank you for the opportunity to quote. We propose to supply the labour and materials for the ${trade === 'HVAC' ? trade : trade.toLowerCase()} work listed below.`,
  extra: [],
  exclusions: [...(NOT_INCLUDED[tool] ?? []), 'Work not listed above'],
  options: [],
  terms: 'This proposal is valid for 30 days. A 30% deposit books your start date; the balance is due on completion. Changes after work begins may change the price.',
});

export const proposalPrefix = (tool: string) => `pt:v1:tradeproposal:${tool}:`;
export const crewNotesPrefix = (tool: string) => `pt:v1:crewnotes:${tool}:`;

const words = (x: unknown, or: string[]) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : or);

export function readProposal(raw: string | null, tool: string, trade: string): TradeProposal {
  const d = defaultProposal(tool, trade);
  try {
    const p = raw ? (JSON.parse(raw) as Partial<TradeProposal>) : null;
    if (!p || typeof p !== 'object') return d;
    return {
      full: p.full === true,
      showPrices: p.showPrices !== false,
      tax: p.tax !== false,
      intro: typeof p.intro === 'string' ? p.intro : d.intro,
      extra: words(p.extra, d.extra),
      exclusions: words(p.exclusions, d.exclusions),
      options: Array.isArray(p.options) ? p.options.filter((o) => o && typeof o.id === 'string' && typeof o.text === 'string' && Number.isFinite(o.amount)) : [],
      terms: typeof p.terms === 'string' ? p.terms : d.terms,
    };
  } catch {
    return d;
  }
}

/** A template keeps the wording, not this job's options and extra lines. */
export function proposalForTemplate(raw: string): string {
  try {
    return JSON.stringify({ ...(JSON.parse(raw) as TradeProposal), options: [], extra: [] });
  } catch {
    return raw;
  }
}

export function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* the status bar says when storage is full */
  }
}
