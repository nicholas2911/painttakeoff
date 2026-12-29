/** The bid as an Excel workbook: every line with its cost and price, the
 *  markup, and the sub quotes side by side. Your own copy. */
import type { Cell, Sheet } from '../shared/excel';
import { money, MY_COPY } from '../shared/excel';
import { phaseName, type Bid, type SubLine } from './bid';
import { carriedQuote, levelled, type BidPrice, type PricedLine } from './price';

const KIND: Record<PricedLine['kind'], string> = { trade: 'Your trade', sub: 'Subcontractor', own: 'Own work', allowance: 'Allowance' };

export function bidSheets(projectName: string, bid: Bid, p: BidPrice): Sheet[] {
  const row = (l: PricedLine): Cell[] => [phaseName(l.phase), l.name, KIND[l.kind], l.qty, money(l.cost), money(l.price)];
  const subs = bid.lines.filter((l): l is SubLine => l.kind === 'sub' && l.quotes.length > 0);
  const sheets: Sheet[] = [
    {
      name: 'Bid',
      widths: [20, 36, 16, 16, 14, 14],
      rows: [
        [`Bid: ${projectName}`],
        [MY_COPY],
        [],
        ['Phase', 'Line', 'Kind', 'Quantity', 'Cost', 'Price'],
        ...p.lines.map(row),
        [],
        ['Contingency', '', '', '', money(p.contingency), ''],
        ['Overhead', '', '', '', money(p.overhead), ''],
        ['Profit', '', '', '', money(p.profit), ''],
        ['Bid before tax', '', '', '', money(p.cost), money(p.price)],
        ...(p.options.length ? [[], ['Options (not in the bid)'], ...p.options.map(row)] : []),
      ],
    },
  ];
  if (subs.length)
    sheets.push({
      name: 'Sub quotes',
      widths: [28, 28, 14, 34, 14, 14, 10],
      rows: [
        ['Work', 'Bidder', 'Quote', 'Left out', 'We add', 'To compare', 'Carried'],
        ...subs.flatMap((l) => {
          const carried = carriedQuote(l)?.id;
          return l.quotes.map((q): Cell[] => [l.name, q.bidder, money(q.amount), q.missing, money(q.plug), money(levelled(q)), q.id === carried ? 'yes' : '']);
        }),
      ],
    });
  return sheets;
}
