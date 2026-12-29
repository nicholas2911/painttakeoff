/** What a Paint job is priced to cost, to put the real cost next to. */
import { round2 } from '../shared/lines';
import type { CostPlan, PlanLine } from '../shared/jobCost';
import type { PriceBook } from './priceBook';
import type { Quote } from './quote';

/** Overhead isn't a line: it's part of what the job leaves over, like the
 *  profit, so both sides count the same things. */
export function costPlanOf(q: Quote, addOns: { cost: number; price: number }, pb: PriceBook): CostPlan | null {
  const price = round2(q.totalPrice + addOns.price);
  if (price <= 0) return null;
  const simple = pb.wallPricingMode === 'simple' && q.walls.qty > 0;
  const lines: PlanLine[] = [];
  const add = (id: string, name: string, cost: number, rest: Partial<PlanLine> = {}) => cost > 0 && lines.push({ id, name, cost: round2(cost), ...rest });
  add('materials', 'Paint and sundries', q.totalMaterialCost + q.sundriesCost);
  const parts = [
    { id: 'walls', name: 'Walls', hours: q.walls.hours },
    { id: 'ceilings', name: 'Ceilings', hours: q.ceilings.hours },
  ].filter((p) => p.hours > 0);
  add('labour', 'Labour', q.walls.labourCost + q.ceilings.labourCost, { hours: q.totalHours, parts });
  if (simple) add('simple', 'Walls, at your Simple rate', q.walls.cost);
  const allIn = [
    [q.trim.cost, 'trim'], [q.items.cost, 'doors and windows'], [q.heavyPrepCost, 'heavy prep'], [q.exterior.cost, 'outside work'], [addOns.cost, 'added lines'],
  ].flatMap(([cost, name]) => ((cost as number) > 0 ? [name as string] : []));
  const text = allIn.join(', ');
  add('allin', text.charAt(0).toUpperCase() + text.slice(1), q.trim.cost + q.items.cost + q.heavyPrepCost + q.exterior.cost + addOns.cost);
  const notes = [
    simple ? 'Your Simple wall rate has your profit in it, so the priced cost looks high and what it leaves over looks low.' : '',
    allIn.length ? `The price for ${text} is one number, with no split between paint and time. If your hours and receipts already have that work in them, put 0 on that line and compare the totals.` : '',
  ].filter(Boolean);
  return { price, lines, ...(notes.length ? { note: notes.join(' ') } : {}) };
}
