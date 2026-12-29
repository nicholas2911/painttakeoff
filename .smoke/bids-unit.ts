/* Where bids stand: dates, statuses and the counts.  node bids-unit.mjs */
import { bidAmount, bidTotals, daysUntil, dueText, isOut, keepsPrices, readBid, sentBid, unsentBid, waitedDays, withStatus, type BidInfo } from '../app/src/bids';
let fails = 0;
const check = (n: string, ok: boolean, d = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); };
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const now = at(2027, 3, 10, 23);

check('days to go: today, tomorrow, past, over a month and a clock change', daysUntil('2027-03-10', now) === 0 && daysUntil('2027-03-11', now) === 1 && daysUntil('2027-03-08', now) === -2 && daysUntil('2027-04-10', now) === 31 && daysUntil('2027-03-15', at(2027, 3, 13, 1)) === 2);
check('in words', dueText('2027-03-10', now) === 'Due today' && dueText('2027-03-11', now) === 'Due tomorrow' && dueText('2027-03-09', now) === '1 day late' && dueText('2027-03-07', now) === '3 days late' && dueText('2027-03-13', now) === 'Due Saturday' && /Due Apr/.test(dueText('2027-04-02', now)) && /2028/.test(dueText('2028-01-05', now)), dueText('2027-04-02', now));

let b: BidInfo | undefined = { status: 'working', due: '2027-03-12', note: 'call' };
b = sentBid(b, 'walls', 1000, now);
b = sentBid(b, 'paint', 500.5, now);
check('two trades sent: the price is both', b.status === 'sent' && bidAmount(b) === 1500.5 && b.note === 'call' && isOut(b));
check('the contractor’s price is the whole of it', bidAmount(sentBid(b, 'gc', 9000, now)) === 9000);
check('typed over', bidAmount({ ...b, amount: 1400 }) === 1400 && bidAmount({ ...b, amount: 0 }) === 0);
const won = withStatus(b, 'won', at(2027, 3, 20));
check('won: the day, and still when it was sent', won.status === 'won' && won.answeredOn === at(2027, 3, 20) && won.sentOn === now && bidAmount(won) === 1500.5);
check('sent again after it was won stays won', sentBid(won, 'walls', 1100, now).status === 'won');
check('back to waiting: no answer day', withStatus(won, 'sent', now).answeredOn === undefined && withStatus(won, 'sent', now).sentOn === now);
const back = withStatus(won, 'working', now);
check('back to work: due and note stay, what it was sent at goes', back.due === '2027-03-12' && back.note === 'call' && !back.trades && !back.sentOn && !isOut(back));
check('not sent after all, trade by trade', unsentBid(b, 'walls').status === 'sent' && unsentBid(unsentBid(b, 'walls'), 'paint').status === 'working' && unsentBid(unsentBid(b, 'walls'), 'paint').note === 'call');
check('won without “Mark as sent”: sent today', withStatus(undefined, 'won', now).sentOn === now);
check('not a bid: prices aren’t held', !isOut(withStatus(b, 'off', now)) && sentBid({ status: 'off' }, 'walls', 5, now).status === 'sent');
check('same status picked: nothing moves', withStatus(won, 'won', now + 1e9).answeredOn === won.answeredOn);
check('waited in whole days', waitedDays({ status: 'sent', sentOn: at(2027, 2, 24) }, now) === 14 && waitedDays({ status: 'sent' }, now) === 0);

const t = bidTotals([undefined, { status: 'working', due: '2027-03-01' }, { status: 'working', due: '2027-03-17' }, { status: 'working', due: '2027-03-18' }, { status: 'sent', sentOn: at(2027, 1, 1), amount: 100 }, { status: 'sent', sentOn: now, trades: { walls: 50.25 } }, { status: 'won', answeredOn: at(2027, 1, 5), amount: 900 }, { status: 'won', answeredOn: at(2026, 12, 30), amount: 70000 }, { status: 'lost', answeredOn: at(2027, 2, 2) }, { status: 'off', amount: 5 }], now);
check('the counts', JSON.stringify(t) === JSON.stringify({ working: 4, soon: 1, late: 1, waiting: 2, waitingAmount: 150.25, toCall: 1, won: 1, wonAmount: 900, lost: 1 }), JSON.stringify(t));
check('sent last night is yesterday this morning', waitedDays({ status: 'sent', sentOn: at(2027, 3, 9, 22) }, at(2027, 3, 10, 7)) === 1);
{
  const all = withStatus(undefined, 'sent', now); // on the bids page: every trade
  const one = sentBid(all, 'electrical', 900, now);
  check('sent for the whole job, then one trade marked: the others keep their prices', keepsPrices(all, one, 'paint', true) && keepsPrices(all, one, 'electrical', true) && !keepsPrices(undefined, one, 'paint', false));
  const two = sentBid(one, 'paint', 100, now);
  check('…undoing one trade frees only that one', !keepsPrices(two, unsentBid(two, 'electrical'), 'electrical', true) && keepsPrices(two, unsentBid(two, 'electrical'), 'paint', true));
  check('back to working frees all', !keepsPrices(one, withStatus(one, 'working', now), 'paint', true));
  check('a damaged bid can’t stop the app', readBid({ status: 'sent', due: 5, trades: { a: 'x', b: 2 }, amount: 'lots' })?.trades?.b === 2 && readBid({ status: 'sent', due: 5 })?.due === undefined && readBid({ status: 'zz' }) === undefined && readBid('x') === undefined);
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
if (fails) process.exitCode = 1;
