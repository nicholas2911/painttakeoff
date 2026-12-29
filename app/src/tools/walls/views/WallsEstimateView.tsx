import { describeCeilingType, describeWallType, type Estimate, type Takeoff } from '../estimate';
import EstimateDoc from '../../shared/EstimateDoc';
import { whole } from '../../shared/lines';

/**
 * The Walls & Ceilings estimate: price by scope, the walls and ceilings by
 * type, the material list for the supplier and the labour hours. Your
 * own copy: the client's opens from here (ClientCopy).
 */
export default function WallsEstimateView(props: {
  projectName: string;
  client: string;
  takeoff: Takeoff;
  estimate: Estimate;
  onOpenTypes(): void;
  onOpenRates(): void;
  onCreateInvoice(): void;
  onClose(): void;
}) {
  const { takeoff: t, estimate: e } = props;
  const roomsOnly = t.walls.some((q) => q.rooms > 0 && q.runs === 0 && q.type.framing !== 'none');
  const roomsAndWalls = t.walls.some((q) => q.rooms > 0) && t.walls.some((q) => q.runs > 0);

  return (
    <EstimateDoc
      {...props}
      trade="Walls & Ceilings"
      toolId="walls"
      scopes={e.scopes}
      totals={e}
      warnings={
        <>
          {(t.unpricedWalls > 0 || t.unpricedCeilings > 0) && (
            <p className="we-note we-warn">
              {t.unpricedWalls > 0 && `${t.unpricedWalls} wall${t.unpricedWalls === 1 ? '' : 's'} left out: the project has no wall types. `}
              {t.unpricedCeilings > 0 && `${t.unpricedCeilings} ceiling${t.unpricedCeilings === 1 ? '' : 's'} left out: the project has no ceiling types. `}
              Add one with Wall types….
            </p>
          )}

          {roomsAndWalls && (
            <p className="we-note we-warn">
              This job has both Quick Area rooms and drawn walls. If a room’s own walls are also drawn, its board is
              counted twice: right-click the room and pick “Walls drawn separately”.
            </p>
          )}
        </>
      }
      emptyText="Nothing to price yet. Measure walls (Wall) and ceilings (Ceiling), or fill rooms with Quick Area — the same measurements Paint uses."
      jobLabel="Wall types…"
      onOpenJob={props.onOpenTypes}
    >
      <h3 className="prop-h">Walls and ceilings by type</h3>
      <table className="inv-table we-table" aria-label="By type">
        <thead>
          <tr>
            <th>Type</th>
            <th>Built as</th>
            <th className="inv-right">Wall length</th>
            <th className="inv-right">Finished area</th>
            <th className="inv-right">Board</th>
          </tr>
        </thead>
        <tbody>
          {t.walls.map((q) => (
            <tr key={q.type.id}>
              <td>
                <strong>{q.type.code}</strong> {q.type.name}
              </td>
              <td className="we-dim">{describeWallType(q.type)}</td>
              <td className="inv-right">{q.runFt > 0 ? `${whole(q.runFt)} ft` : '—'}</td>
              <td className="inv-right">{whole(q.faceSF)} sq ft</td>
              <td className="inv-right">{whole(q.boardSF)} sq ft</td>
            </tr>
          ))}
          {t.ceilings.map((c) => (
            <tr key={c.type.id}>
              <td>
                <strong>{c.type.code}</strong> {c.type.name}
              </td>
              <td className="we-dim">{describeCeilingType(c.type)}</td>
              <td className="inv-right">{whole(c.edgeFt)} ft edge</td>
              <td className="inv-right">{whole(c.areaSF)} sq ft</td>
              <td className="inv-right">{c.type.kind === 'board' ? `${whole(c.areaSF * c.type.layers)} sq ft` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {roomsOnly && (
        <p className="we-note">
          Rooms from Quick Area add board, finishing and insulation but no studs (two rooms share a wall, so it
          would count twice). To price the framing, draw the walls with Wall, then right-click the room and pick “Walls
          drawn separately”, so its board isn’t counted twice.
        </p>
      )}
    </EstimateDoc>
  );
}
