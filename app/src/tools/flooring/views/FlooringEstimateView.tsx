import { rowsOnce, timesText } from '../../../areas';
import { describeFloorCode, type Estimate, type Takeoff } from '../estimate';
import RollPictures from './RollPicture';
import EstimateDoc from '../../shared/EstimateDoc';
import { whole } from '../../shared/lines';

const PLACE = { room: 'Room', floor: 'Floor', wall: 'Tile wall' } as const;

/**
 * The Flooring & Tile estimate: price by scope, the room finish schedule
 * (each area with its finish, size, base and roll layout), the finishes,
 * the material list for the supplier and the labour hours. Your own copy:
 * the client's opens from here (ClientCopy).
 */
export default function FlooringEstimateView(props: {
  projectName: string;
  client: string;
  takeoff: Takeoff;
  estimate: Estimate;
  pageLabelOf(n: number): string;
  onOpenCodes(): void;
  onOpenRates(): void;
  onCreateInvoice(): void;
  onClose(): void;
}) {
  const { takeoff: t, estimate: e } = props;
  const odd = t.areas.filter((a) => a.roll && a.odd).map((a) => a.label);
  const anyRoll = t.areas.some((a) => a.roll);
  const unpricedPrices = t.codes.filter((q) => q.code.price <= 0).map((q) => q.code.code);

  return (
    <EstimateDoc
      {...props}
      trade="Flooring & Tile"
      toolId="flooring"
      scopes={e.scopes}
      totals={e}
      warnings={
        <>
          {unpricedPrices.length > 0 && (
            <p className="we-note we-warn">
              {unpricedPrices.join(', ')} {unpricedPrices.length === 1 ? 'has' : 'have'} no product price yet: set it in
              Floor finishes….
            </p>
          )}
          {t.unpriced > 0 && (
            <p className="we-note we-warn">
              {t.unpriced} area{t.unpriced === 1 ? '' : 's'} left out: no finish fits (add a floor finish or wall tile in
              Floor finishes…).
            </p>
          )}

          {odd.length > 0 && (
            <p className="we-note we-warn">
              {odd.join(', ')}: not a plain rectangle, so the roll may be short. Draw it as two or more rectangles, the way
              the strips will be laid.
            </p>
          )}
        </>
      }
      emptyText="Nothing to price yet. Fill rooms with Quick Area (the same rooms Paint uses), or draw floors and tile walls with Floor and Tile wall."
      labourNote={
        t.transitions > 0
          ? `Transitions: one per door or slider on the pages with flooring (${t.transitions}). Set the price to 0 in Rates if a job doesn’t need them.`
          : undefined
      }
      jobLabel="Floor finishes…"
      onOpenJob={props.onOpenCodes}
    >
      <h3 className="prop-h">Finish schedule</h3>
      <table className="inv-table we-table" aria-label="Finish schedule">
        <thead>
          <tr>
            <th>Area</th>
            <th>Page</th>
            <th>Finish</th>
            <th className="inv-right">Size</th>
            <th className="inv-right">Base</th>
            <th>Layout</th>
          </tr>
        </thead>
        <tbody>
          {rowsOnce(t.areas).map(({ row: a, n }) => (
            <tr key={a.id}>
              <td>
                {a.label} <span className="we-dim">{PLACE[a.place].toLowerCase()}</span>
                {timesText(n)}
              </td>
              <td>{props.pageLabelOf(a.pageNum)}</td>
              <td>
                <strong>{a.code.code}</strong>
              </td>
              <td className="inv-right">{whole(a.areaSF)} sq ft</td>
              <td className="inv-right">{a.code.base !== 'none' && a.edgeFt > 0 ? `${whole(a.edgeFt)} ft` : '—'}</td>
              <td className="we-dim">
                {a.roll
                  ? `${a.roll.strips} strip${a.roll.strips === 1 ? '' : 's'} × ${a.roll.stripFt} ft${a.roll.seams ? `, ${a.roll.seams} seam${a.roll.seams === 1 ? '' : 's'}` : ''}`
                  : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {anyRoll && (
        <p className="we-note">
          Carpet and sheet vinyl are laid in strips off the roll, the way that uses less, with a trim allowance on
          each strip. Odd-shaped rooms are treated as the rectangle with the same area and perimeter: check the
          layout on site.
        </p>
      )}

      <RollPictures areas={t.areas} pageLabelOf={props.pageLabelOf} />

      {t.stairs.length > 0 && (
        <>
          <h3 className="prop-h">Stairs</h3>
          <table className="inv-table we-table" aria-label="Stairs">
            <thead>
              <tr>
                <th>Stairs</th>
                <th>Finish</th>
                <th className="inv-right">Steps</th>
                <th>Each step</th>
                <th>Off the roll</th>
              </tr>
            </thead>
            <tbody>
              {t.stairs.map(({ stair: s, code, steps, linearFt }) => (
                <tr key={s.id}>
                  <td>
                    {s.name || 'Stairs'}
                    {s.qty > 1 && <span className="we-dim"> × {s.qty} flights</span>}
                  </td>
                  <td>
                    <strong>{code.code}</strong>
                  </td>
                  <td className="inv-right">{whole(steps)}</td>
                  <td className="we-dim">
                    {s.widthFt} ft wide, {s.runIn} in. deep, {s.riseIn} in. high
                  </td>
                  <td className="we-dim">{linearFt > 0 ? `${whole(linearFt)} ft of the ${code.rollFt} ft roll` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h3 className="prop-h">Finishes</h3>
      <table className="inv-table we-table" aria-label="Finishes">
        <thead>
          <tr>
            <th>Finish</th>
            <th>Built as</th>
            <th className="inv-right">Areas</th>
            <th className="inv-right">Area</th>
          </tr>
        </thead>
        <tbody>
          {t.codes.map((q) => (
            <tr key={q.code.id}>
              <td>
                <strong>{q.code.code}</strong> {q.code.name}
              </td>
              <td className="we-dim">{describeFloorCode(q.code)}</td>
              <td className="inv-right">{q.count}</td>
              <td className="inv-right">{whole(q.floorSF + q.wallSF + q.stairSF)} sq ft</td>
            </tr>
          ))}
        </tbody>
      </table>
    </EstimateDoc>
  );
}
