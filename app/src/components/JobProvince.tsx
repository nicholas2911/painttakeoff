import { PROVINCES, type Province } from '../invoice/business';

/** Where the job is: it sets the tax. On screen only, never printed. */
export default function JobProvince(props: { value: Province; onChange(p: Province): void }) {
  return (
    <label className="prop-toggle" title="Sales tax goes by where the building is, not where your business is">
      The job is in{' '}
      <select aria-label="The job is in" value={props.value} onChange={(e) => props.onChange(e.target.value as Province)}>
        {PROVINCES.map(([p, name]) => (
          <option key={p} value={p}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
