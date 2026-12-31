import { usePaper } from '../invoice/paper';

/** The trades whose prices use a Quick Area room's floor or walls. */
const PRICES_ROOMS = new Set(['paint', 'walls', 'flooring', 'concrete', 'gc']);

/** Said on a price while Quick Area rooms in it haven't been checked: on
 *  screen only, it never prints. */
export default function RoomsToCheck(props: { toolId: string; className?: string }) {
  const { pages } = usePaper();
  if (!PRICES_ROOMS.has(props.toolId)) return null;
  // A page that repeats is there more than once: its rooms are the same ones.
  const n = new Set(pages.flatMap((pg) => pg.items.flatMap((m) => (m.kind === 'area' && m.check ? [m.id] : [])))).size;
  if (!n) return null;
  return (
    <p className={props.className ?? 'we-note we-warn'} data-testid="rooms-to-check">
      ⚠ {n} Quick Area room{n === 1 ? ' hasn’t' : 's haven’t'} been checked. A room that came out short makes this price too low.
      Check {n === 1 ? 'it' : 'each one'} against the plan, then press “It’s right” in the Measurements list.
    </p>
  );
}
