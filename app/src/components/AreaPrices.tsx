import { useMemo } from 'react';
import type { AreaPrices, PriceRow } from '../areas';
import { usePaper } from '../invoice/paper';
import { fmtMoney } from '../money';

const perSF = (r: PriceRow) => (r.sf ? `${fmtMoney(r.each / r.sf)} / sq ft` : '');

function Rows(props: { title: string; label: string; rows: readonly PriceRow[]; rest?: number }) {
  const { rows } = props;
  const many = rows.some((r) => r.times > 1);
  const sized = rows.some((r) => r.sf);
  return (
    <table className="inv-table we-table" aria-label={props.label}>
      <thead>
        <tr>
          <th>{props.title}</th>
          {many && <th className="inv-right">How many</th>}
          {many && <th className="inv-right">Each</th>}
          {sized && <th className="inv-right">Per sq ft</th>}
          <th className="inv-right">Price</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>{r.name}</td>
            {many && <td className="inv-right">{r.times}</td>}
            {many && <td className="inv-right">{fmtMoney(r.each)}</td>}
            {sized && <td className="inv-right">{perSF(r)}</td>}
            <td className="inv-right">{fmtMoney(r.total)}</td>
          </tr>
        ))}
        {!!props.rest && (
          <tr>
            <td colSpan={1 + (many ? 2 : 0) + (sized ? 1 : 0)}>Everything else: halls, lobby, outside</td>
            <td className="inv-right">{fmtMoney(props.rest)}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** The job's price floor by floor, and unit by unit when there are units. */
export function AreaPriceTables(props: { prices: AreaPrices }) {
  const { floors, units, rest } = props.prices;
  return (
    <>
      <Rows title="Floor" label="Price by floor" rows={floors} />
      {units.length > 0 && <Rows title="Unit" label="Price by unit" rows={units} rest={rest} />}
    </>
  );
}

/** On a client's document: ticked, it also shows the price by floor and
 *  unit. Offered only when there is more than one. */
export default function AreaPricesOnPaper(props: { toolId: string }) {
  const { areaPrices, areasOnPaper, onAreasOnPaper } = usePaper();
  const prices = useMemo(() => areaPrices(props.toolId), [areaPrices, props.toolId]);
  if (!prices || prices.floors.length + prices.units.length < 2) return null;
  const what = prices.units.length ? 'floor and unit' : 'floor';
  return (
    <>
      <label className="prop-toggle">
        <input type="checkbox" checked={areasOnPaper} onChange={(e) => onAreasOnPaper(e.target.checked)} /> Show the price by {what}
      </label>
      {areasOnPaper && (
        <>
          <h3 className="prop-h">Price by {what}, before tax</h3>
          <AreaPriceTables prices={prices} />
        </>
      )}
    </>
  );
}
