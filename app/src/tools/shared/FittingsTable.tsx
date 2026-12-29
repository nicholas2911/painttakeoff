import { Fragment } from 'react';
import NumberBox from '../../components/NumberBox';
import { PriceBox } from './prices';
import { two, Unit } from './JobFields';
import { FITS, type Fits, type FitPrices } from './fittings';

const pm = (v: number) => (v > 0 ? `+${v}` : String(v));

/** How many fittings each pipe on the job takes: counted from the plan, a
 *  box for more or fewer, and the price of one. */
export default function FittingsTable<P extends FitPrices & { id: string; code: string; name: string }>(props: {
  rows: readonly { pipe: P; fits: Fits }[];
  onChange(id: string, patch: Partial<FitPrices>): void;
}) {
  if (!props.rows.length) return <p className="pl-help">Trace pipe or count fixtures, and each pipe’s fittings show here.</p>;
  return (
    <div className="job-scroll">
      <table className="pc-table wt-table fc-table job-table fit-table" aria-label="Fittings">
        <thead>
          <tr>
            <th>Pipe</th>
            {FITS.map(([k, many, one]) => (
              <Fragment key={k}>
                <th title="Counted from the plan">{many}</th>
                <th title={`More ${many.toLowerCase()} than the plan shows, or fewer (−2)`}>+ or −</th>
                <th title={`Price of one ${one}`}>Each</th>
              </Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.rows.map(({ pipe, fits }) => (
            <tr key={pipe.id}>
              <td className="pl-hook-name">
                <strong>{pipe.code}</strong> {pipe.name}
              </td>
              {FITS.map(([k, many, one]) => (
                <Fragment key={k}>
                  <td className="fit-n" aria-label={`${many} on the plan`}>
                    {fits[k]}
                  </td>
                  <td>
                    <NumberBox
                      aria-label={`More ${many.toLowerCase()}, ${pipe.code}`}
                      value={pipe.more[k]}
                      format={pm}
                      accept={(x) => Number.isInteger(x) && Math.abs(x) <= 10000}
                      onChange={(v) => props.onChange(pipe.id, { more: { ...pipe.more, [k]: v } })}
                    />
                  </td>
                  <td>
                    <Unit before="$">
                      <PriceBox
                        path={`pipes/${pipe.id}/${k}`}
                        aria-label={`Price of one ${one}, ${pipe.code}`}
                        value={pipe[k]}
                        format={two}
                        accept={(x) => x >= 0}
                        onChange={(v) => props.onChange(pipe.id, { [k]: v } as Partial<FitPrices>)}
                      />
                    </Unit>
                  </td>
                </Fragment>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
