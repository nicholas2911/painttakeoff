/**
 * The tutorial's words: one part per thing people do, each pointing at the
 * real buttons (data-tour marks in the toolbar) with a few questions people
 * ask at that point. Add to `faq` from what testers really ask.
 */
import type { ToolId, TradeTool } from '../tools/types';

export interface TourPart {
  id: string;
  title: string;
  text: string;
  /** data-tour names of the buttons to point at. */
  points: readonly string[];
  faq: readonly (readonly [question: string, answer: string])[];
}

/** What Count finds for each trade. */
const COUNTS: Partial<Record<ToolId, string>> = {
  electrical: 'Count outlets, switches and lights',
  plumbing: 'Count fixtures',
  hvac: 'Count diffusers and equipment',
  concrete: 'Count pads and piers',
};
/** What Measure draws for each trade. */
const MEASURES: Record<ToolId, string> = {
  paint: 'Measure walls, trim and ceilings',
  walls: 'Measure walls and ceilings',
  flooring: 'Measure floors and base',
  gc: 'Measure the work',
  exterior: 'Measure siding, roofs and gutters',
  electrical: 'Measure wire',
  plumbing: 'Measure pipe',
  concrete: 'Measure footings, walls and slabs',
  hvac: 'Measure duct and pipe',
};
/** The client's own document for each trade: what its button says. */
const FOR_CLIENT: Partial<Record<ToolId, string>> = { paint: 'Client proposal', gc: 'Client bid' };
const FOR_CREW: Partial<Record<ToolId, string>> = { paint: 'Work order' };
/** The last part of the basics. The ones after it are what else it can do. */
export const LAST_BASIC = 'prices';
const TWO_SIDES: readonly ToolId[] = ['paint', 'walls', 'gc'];

/** The parts, worded for the trade on screen. */
export function tourParts(trade: TradeTool, manyTrades: boolean): TourPart[] {
  const main = trade.mainLabel;
  const parts: TourPart[] = [
    {
      id: 'plans',
      title: 'Your plans',
      text: 'Every job starts with a PDF. Click Plans to add another PDF, swap in a newer version, or take one out.',
      points: ['plans'],
      faq: [
        ['The architect sent new drawings. Do I start over?', 'No. Open Plans and swap in the new version. The app shows you what changed on each sheet, and which of your measurements are there.'],
        ['Can other people see my plans?', 'No. Plans, measurements and prices stay on your computer.'],
      ],
    },
    {
      id: 'scale',
      title: 'Set the scale',
      text: 'Do this first, or every size will be wrong. If the app finds the scale on the sheet, click Use. If not, pick it from the list, or click Set Scale and then both ends of a wall whose length is written on the plan.',
      points: ['scale', 'scale-list', 'scale-read'],
      faq: [
        ['How do I know it’s right?', 'Measure something with its size written on it. The two should match.'],
        ['One sheet has two scales. What do I do?', 'Set the main one. Then pick “Box a drawing at another scale…” in the list, draw a box around the other drawing and give it its own scale.'],
      ],
    },
    {
      id: 'measure',
      title: MEASURES[trade.id],
      text: `Click where the line starts, click at each corner, then double-click to finish. For ${trade.name} you can draw: ${trade.measureChoices.map((c) => c.label.toLowerCase()).join(', ')}.`,
      points: ['measure'],
      faq: [
        ['I clicked the wrong spot.', 'Press Ctrl + Z to take back the last point, or Esc to cancel the line.'],
        TWO_SIDES.includes(trade.id)
          ? ['The wall gets finished on both sides.', 'Tick Both sides before you draw it, and it counts twice.']
          : ['How do I move the plan while I’m drawing?', 'Hold the left mouse button and drag. The wheel zooms.'],
      ],
    },
    {
      id: 'quickarea',
      title: 'Quick Area',
      text: 'Click inside a room. The app fills it in and gives you its floor and wall area. Check the numbers, then keep the room.',
      points: ['quickarea'],
      faq: [
        ['It filled two rooms at once.', 'There’s probably an open doorway between them. Cancel it and use Measure instead.'],
        ['Is it exact?', 'It’s a rough size, and it can come out short where furniture or cupboards touch the walls. Check it against the plan before you price it.'],
        ['What does “to check” mean?', 'The room is more than 5% off the size printed on the plan, or the plan prints no size for it. It stays marked, on your price too, until you press It’s right.'],
      ],
    },
    {
      id: 'openings',
      title: 'Doors and windows',
      text: 'Click Openings, then click a door or window. Say what it is, and it comes off the wall area.',
      points: ['openings'],
      faq: [['Do I have to do this?', 'No, but if you skip it your walls will measure bigger than they really are.']],
    },
    {
      id: 'count',
      title: COUNTS[trade.id] ?? 'Count symbols',
      text: 'Click Count and draw a box around one symbol. The app finds the same symbol on the page and numbers each one.',
      points: ['count'],
      faq: [
        ['It missed a few.', 'Look at the near matches it offers and add the right ones.'],
        ['It counted something wrong.', 'Click that marker to fix the count.'],
        ['It says the same floor is there twice.', 'Some sheets draw one floor two times, for two kinds of work. Click Only this drawing so nothing is priced double.'],
        ['Can it check my other sheets?', 'Yes. After counting, ask it to look on the other sheets too.'],
      ],
    },
  ];
  if (manyTrades)
    parts.push({
      id: 'trades',
      title: 'Switch trades',
      text: 'Each tab prices the same plan for a different trade. Rooms you already measured are there, so you don’t draw them again.',
      points: ['trades'],
      faq: [['I only do one trade.', 'On the Home screen, click Choose your tools and hide the rest.']],
    });
  parts.push({
    id: 'prices',
    title: `Your prices and your ${main.toLowerCase()}`,
    text: `Click $ to put in what you charge and what you pay. Then click ${main} to see the price. If a number is missing, it asks you for it first. From there you can make an invoice. That’s all you need for a first price: the parts after this one show what else it can do.`,
    points: ['prices', 'main'],
    faq: [
      ['Why don’t I see a price?', 'Something is missing. The app lists which of your prices it still needs.'],
      ['Do I fill this in for every job?', 'No. Your rates are saved for the next job.'],
      ['What if I make a mistake?', 'Click Edit, then Undo. Your work saves by itself as you go.'],
    ],
  });
  const paper = FOR_CLIENT[trade.id] ?? 'Client copy';
  parts.push(
    {
      id: 'send',
      title: 'Send it to your client',
      text: `Open your ${main.toLowerCase()} and click ${paper}. Your client sees the work and the price, not your costs or markup. Save it as a PDF, then click Mark as sent.`,
      points: ['main'],
      faq: [
        ['What does Mark as sent do?', 'It keeps the prices that bid was made with. If you change your prices later, the bid stays the same.'],
        ['Can I send the plan too?', 'Yes. Click Edit, then Save marked-up plan. It’s a PDF of the plan with your measurements coloured in, and no prices.'],
        ['What do I give my crew?', `Click ${FOR_CREW[trade.id] ?? 'Crew sheet'} beside it. It says what to do and what to bring, with no prices.`],
      ],
    },
    {
      id: 'repeat',
      title: 'Floors and apartments that repeat',
      text: 'Measure one floor, or one apartment, then say how many there are. Click Edit, then Floors and units. You also get the price of each.',
      points: ['edit'],
      faq: [
        ['There are three kinds of apartment.', 'Add a unit for each kind, draw a box around one of them on the plan, and type how many are on a floor.'],
        ['Does it work for every trade?', 'Yes. Set it once, and every trade you price on this job uses it.'],
      ],
    },
    {
      id: 'words',
      title: 'Find words and leave notes',
      text: 'Press Ctrl + F and type a word, like a room name or “fire rated”, to find it on every sheet. To write on the plan or highlight part of it, click Edit, then Notes and highlights.',
      points: ['edit'],
      faq: [
        ['It says there are no words to search.', 'That sheet is a scan, which is a picture of a page. You’ll have to look it over yourself.'],
        ['Will my client see my notes?', 'Only if you tick them when you save the marked-up plan.'],
      ],
    },
    {
      id: 'beside',
      title: 'Two sheets at once',
      text: 'Press B to see the same sheet beside yours with nothing drawn on it. Both move together, so you can spot what you missed. Pick another sheet from its list to see a detail beside the plan. Got two monitors? Click Own window and drag it over.',
      points: ['edit'],
      faq: [
        ['Can I measure on the second one?', 'No, it’s for looking. You measure in the main window, and the second one stays clean.'],
        ['The list of measurements covers my plan.', 'Click Own window at the top of the list, or press Shift + P, and put it on your other monitor.'],
        ['What are the blue underlines?', 'Sheet numbers. In Move Around, click one to go to that sheet. A button takes you back.'],
        ['It asks “Is this sheet A3?”', 'The number on that sheet can’t be read, so the app counted from the sheets around it. Say yes, or pick the right one and it remembers.'],
        ['I don’t see any underlines.', 'That sheet is a scan, or it doesn’t mention another sheet in your plans.'],
      ],
    },
  );
  // Their rates are their own: a supplier sells none of them.
  if (trade.id !== 'gc')
    parts.push({
      id: 'supplier',
      title: 'Your suppliers’ prices',
      text: 'Click $, then Supplier prices. Add the places you buy from and type what they charge, or load their price list if it’s an Excel or CSV file. You see their costs side by side, and click Use to make one your price.',
      points: ['prices'],
      faq: [
        ['They sent me a PDF.', 'Ask them for Excel or CSV, or type the costs in. The app can’t read prices from a PDF.'],
        ['They sell by the box or roll.', 'Click ⋯ beside the cost and type how much is in one. The app works out the price of each.'],
        ['Does saving a cost change my prices?', 'No. Your price only changes when you click Use.'],
      ],
    });
  parts.push({
    id: 'bids',
    title: 'Keep track of your bids',
    text: 'Click Home, then Your bids. It shows what’s due, what you’re waiting to hear about, and what you won or lost.',
    points: ['home'],
    faq: [
      ['Do I have to fill it in?', 'Mark as sent puts a job there by itself. You only say if you won or lost, and add a due date if you want one.'],
      ['Who can see it?', 'Only you. It stays on your computer.'],
    ],
  });
  const toMain = `Open your ${main.toLowerCase()} and click More`;
  parts.push({
    id: 'after',
    title: 'After you win the job',
    text: `${toMain}. ${trade.id === 'gc' ? '' : 'Order list is what to buy, for your supplier. '}Change orders are for extra work the client asks for. Real cost is where you type what the job really cost, to see how close your price was.`,
    points: ['main'],
    faq: [
      ['Is a change order added to my price?', 'Only once you mark it approved. Then it goes on the invoice too.'],
      ['Can I keep it for my books?', 'Yes. Save the real cost as a PDF or an Excel file. Your bids has one Excel file with every finished job.'],
      ['I have another job just like this one.', 'On the Home screen, right-click the job, then Copy this job. It keeps your measurements and uses your prices of today.'],
    ],
  });
  return parts;
}

// ---------- where they are in it ----------

const KEY = 'pt:v1:tour';
interface Saved {
  /** The part they stopped at. */
  at?: string;
  /** Parts they've seen. */
  seen?: string[];
  /** Asked once whether they want it. */
  offered?: boolean;
}
export function loadTour(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Saved | null;
    return s && typeof s === 'object' ? s : {};
  } catch {
    return {};
  }
}
/** Where it opens: where they stopped, or for someone who has done the basics
 *  before, the first part they haven't seen. */
export function openAt(parts: readonly TourPart[]): string {
  const { at, seen = [] } = loadTour();
  const first = parts[0].id;
  if (at && at !== first) return at;
  return (seen.includes(LAST_BASIC) && parts.find((p) => !seen.includes(p.id))?.id) || first;
}
export function saveTour(patch: Saved): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadTour(), ...patch }));
  } catch {
    /* it starts over next time */
  }
}
