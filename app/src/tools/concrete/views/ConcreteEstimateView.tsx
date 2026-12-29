import EstimateDoc, { Warn } from '../../shared/EstimateDoc';
import { whole } from '../../shared/lines';
import { BAR_FT, concreteWarnings, mixOf, volume, type Estimate, type Takeoff } from '../estimate';
import { cutLength } from '../cuts';
import type { ConcreteJob } from '../job';

const inch = (x: number) => String(Math.round(x * 100) / 100);

/**
 * The Concrete & Masonry estimate: price by scope, each type's quantities,
 * the concrete to order by pour and mix, the rebar by size, block and
 * brick, then the supplier's list and the hours.
 */
export default function ConcreteEstimateView(props: {
  projectName: string;
  client: string;
  job: ConcreteJob;
  takeoff: Takeoff;
  estimate: Estimate;
  pageLabelOf(n: number): string;
  onOpenJob(): void;
  onOpenRates(): void;
  onCreateInvoice(): void;
  onClose(): void;
}) {
  const { takeoff: t, estimate: e, job } = props;
  const ft = (x: number) => `${whole(x)} ft`;
  const sf = (x: number) => `${whole(x)} sq ft`;
  const where = (r: Takeoff['pads'][number]) =>
    [...r.pages.map((p) => `${props.pageLabelOf(p.pageNum)}: ${p.count}`), ...(r.typed ? [`added: ${r.typed}`] : [])].join(', ');
  const poured = [
    ...t.footings.map((r) => ({
      r, size: `${inch(r.type.widthIn)} × ${inch(r.type.depthIn)} in.`,
      qty: `${ft(r.ft)}${r.underFt > 0 ? ` (${whole(r.underFt)} under walls)` : ''}`,
    })),
    ...t.pads.map((r) => ({
      r, size: `${r.type.shape === 'round' ? `${inch(r.type.lengthIn)} round` : `${inch(r.type.lengthIn)} × ${inch(r.type.widthIn)}`} × ${inch(r.type.heightIn)} in.`,
      qty: `${whole(r.count)} (${where(r)})`,
    })),
    ...t.walls.map((r) => ({ r, size: `${inch(r.type.thickIn)} in.`, qty: `${ft(r.ft)}, ${sf(r.netSF)}` })),
    ...t.slabs.map((r) => ({ r, size: `${inch(r.type.thickIn)} in.`, qty: sf(r.netSF) })),
  ];
  const hasWork = poured.length > 0 || t.units.length > 0;

  return (
    <EstimateDoc
      {...props}
      trade="Concrete & Masonry"
      toolId="concrete"
      scopes={e.scopes}
      totals={e}
      warnings={
        <>
          {concreteWarnings(t, job).map((w) => (
            <Warn key={w}>{w}</Warn>
          ))}
          {e.steel.filter((s) => s.cut > s.order).map((s) => (
            <Warn key={s.size}>
              Rebar {s.size}: cutting the list takes about {whole(s.cut)} bars, and this price orders {whole(s.order)}. Raise the rebar waste in Rates if you need more.
            </Warn>
          ))}
          {hasWork && job.other > 0 && (
            <Warn>Digging, backfill and hauling aren’t in this price unless they’re in Other costs. Tell the client which.</Warn>
          )}
        </>
      }
      notes={[
        ...(hasWork && job.other <= 0 ? ['Digging, backfill and hauling aren’t in this price.'] : []),
        ...(!job.lintels && t.units.some((r) => r.openings > 0) ? ['Steel lintels are supplied and set by others.'] : []),
      ]}
      emptyText="Nothing to price yet. Pick Footing, Concrete wall, Slab or a masonry choice and trace it with Measure; count pads and piers with Count."
      labourNote={job.condition === 'normal' ? undefined : 'Rates per hour are already slowed for this job’s working conditions.'}
    >
      {poured.length > 0 && (
        <>
          <h3 className="prop-h">Concrete</h3>
          <table className="inv-table we-table" aria-label="Concrete">
            <thead>
              <tr>
                <th>Type</th>
                <th>Size</th>
                <th>Quantity</th>
                <th>Mix</th>
                <th className="inv-right">Forms</th>
                <th className="inv-right">In place</th>
              </tr>
            </thead>
            <tbody>
              {poured.map(({ r, size, qty }) => (
                <tr key={r.type.id}>
                  <td>
                    <strong>{r.type.code}</strong> {r.type.name}
                  </td>
                  <td>{size}</td>
                  <td>{qty}</td>
                  <td>{mixOf(r.type.mix, job)?.code ?? '—'}</td>
                  <td className="inv-right">{r.formSF >= 0.5 ? sf(r.formSF) : '—'}</td>
                  <td className="inv-right">{volume(r.m3, job)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="we-sub">
                <td colSpan={5}>All concrete, before waste</td>
                <td className="inv-right">{volume(e.concreteM3, job)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="we-note">Sizes and steel are the ones typed for this job. Check them against the structural drawings.</p>
        </>
      )}

      {e.orders.length > 0 && (
        <>
          <h3 className="prop-h">Concrete to order</h3>
          <table className="inv-table we-table" aria-label="Concrete to order">
            <thead>
              <tr>
                <th>For</th>
                <th>Mix</th>
                <th className="inv-right">In place</th>
                <th className="inv-right">Order, with waste</th>
              </tr>
            </thead>
            <tbody>
              {e.orders.map((o) => (
                <tr key={`${o.scope}-${o.mix.id}`}>
                  <td>{o.scope}</td>
                  <td>
                    <strong>{o.mix.code}</strong> {o.mix.name}
                  </td>
                  <td className="inv-right">{volume(o.m3, job)}</td>
                  <td className="inv-right">{volume(o.orderM3, job)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {e.steel.length > 0 && (
        <>
          <h3 className="prop-h">Rebar</h3>
          <table className="inv-table we-table" aria-label="Rebar">
            <thead>
              <tr>
                <th>Size</th>
                <th className="inv-right">Length, overlaps included</th>
                <th className="inv-right">Weight</th>
                <th className="inv-right">{BAR_FT} ft bars ordered</th>
                <th className="inv-right">Bars to cut the list</th>
              </tr>
            </thead>
            <tbody>
              {e.steel.map((s) => (
                <tr key={s.size}>
                  <td>{s.size}</td>
                  <td className="inv-right">{ft(s.ft)}</td>
                  <td className="inv-right">{whole(s.kg)} kg</td>
                  <td className="inv-right">{whole(s.order)}</td>
                  <td className="inv-right">{whole(s.cut)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3 className="prop-h">Rebar cut list</h3>
          <table className="inv-table we-table" aria-label="Rebar cut list">
            <thead>
              <tr>
                <th>Size</th>
                <th>Where</th>
                <th className="inv-right">Length</th>
                <th className="inv-right">Pieces</th>
              </tr>
            </thead>
            <tbody>
              {e.cuts.map((c) => (
                <tr key={`${c.size}|${c.where}|${c.inches}`}>
                  <td>{c.size}</td>
                  <td>{c.where}</td>
                  <td className="inv-right">{c.inches ? cutLength(c.inches) : `${BAR_FT}′, cut to fit`}</td>
                  <td className="inv-right">{whole(c.n)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="we-note">Straight pieces, before bending, with overlaps where a run is longer than one bar. Check spacing, hooks and bends against the structural drawings.</p>
        </>
      )}

      {t.units.length > 0 && (
        <>
          <h3 className="prop-h">Masonry</h3>
          <table className="inv-table we-table" aria-label="Masonry">
            <thead>
              <tr>
                <th>Type</th>
                <th className="inv-right">Wall</th>
                <th className="inv-right">Doors & windows</th>
                <th className="inv-right">Net</th>
                <th className="inv-right">Units, before waste</th>
                <th className="inv-right">Core fill</th>
              </tr>
            </thead>
            <tbody>
              {t.units.map((r) => (
                <tr key={r.type.id}>
                  <td>
                    <strong>{r.type.code}</strong> {r.type.name}
                  </td>
                  <td className="inv-right">{sf(r.grossSF)}</td>
                  <td className="inv-right">{r.grossSF - r.netSF >= 0.5 ? `−${sf(r.grossSF - r.netSF)}` : '—'}</td>
                  <td className="inv-right">{sf(r.netSF)}</td>
                  <td className="inv-right">{whole(r.units)}</td>
                  <td className="inv-right">{r.groutM3 > 0 ? volume(r.groutM3, job) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </EstimateDoc>
  );
}
