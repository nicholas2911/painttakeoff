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
        ['The architect sent new drawings. Do I start over?', 'No. Open Plans and swap in the new version. Then check your measurements against anything that changed.'],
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
        ['Is it exact?', 'It’s a rough size. Check it against the plan before you price it.'],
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
    text: `Click $ to put in what you charge and what you pay. Then click ${main} to see the price. If a number is missing, it asks you for it first. From there you can make an invoice.`,
    points: ['prices', 'main'],
    faq: [
      ['Why don’t I see a price?', 'Something is missing. The app lists which of your prices it still needs.'],
      ['Do I fill this in for every job?', 'No. Your rates are saved for the next job.'],
      ['What if I make a mistake?', 'Click Edit, then Undo. Your work saves by itself as you go.'],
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
export function saveTour(patch: Saved): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadTour(), ...patch }));
  } catch {
    /* it starts over next time */
  }
}
