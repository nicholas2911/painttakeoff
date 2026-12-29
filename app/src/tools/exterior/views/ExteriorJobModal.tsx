import type { ReactNode } from 'react';
import NumberBox from '../../../components/NumberBox';
import { PriceBox } from '../../shared/prices';
import { useEscape } from '../../../useEscape';
import {
  ICE_RULES,
  JOB_PARTS,
  newProduct,
  newReportRoof,
  ROOF_KINDS,
  SIDING_KINDS,
  type ExteriorJob,
  type ExteriorProduct,
  type IceRule,
  type ProductKind,
  type ProductUse,
  type RoofReport,
} from '../job';
import type { ExteriorPriceBook } from '../priceBook';

const two = (v: number) => String(Math.round(v * 100) / 100);

function Num(props: { label: string; value: number; onChange(v: number): void; accept?(x: number): boolean; title?: string; whole?: boolean }) {
  return (
    <label className="pb-field" title={props.title}>
      <span>{props.label}</span>
      <NumberBox
        value={props.value}
        format={two}
        accept={(x) => x >= 0 && (props.accept?.(x) ?? true)}
        onChange={(v) => props.onChange(props.whole ? Math.round(v) : v)}
      />
    </label>
  );
}

/** Worked out from the plan until ticked, then typed. */
function Auto(props: { label: string; value: number | null; auto: number; autoText: string; onChange(v: number | null): void; percent?: boolean }) {
  const k = props.percent ? 100 : 1;
  return (
    <div className="ex-auto">
      <label className="pb-check">
        <input type="checkbox" checked={props.value !== null} onChange={(e) => props.onChange(e.target.checked ? props.auto : null)} />
        <span>{props.label}</span>
      </label>
      {props.value === null ? (
        <span className="we-dim">{props.autoText}</span>
      ) : (
        <NumberBox
          aria-label={props.label}
          value={props.value * k}
          format={two}
          accept={(x) => x >= 0 && (!props.percent || x <= 100)}
          onChange={(v) => props.onChange(props.percent ? v / 100 : Math.round(v))}
        />
      )}
    </div>
  );
}

function Check(props: { checked: boolean; onChange(v: boolean): void; children: ReactNode; title?: string }) {
  return (
    <label className="pb-check" title={props.title}>
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      <span>{props.children}</span>
    </label>
  );
}

function Pick<T extends string | number>(props: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange(v: T): void }) {
  return (
    <label className="pb-field ex-pick">
      <span>{props.label}</span>
      <select
        value={String(props.value)}
        onChange={(e) => {
          const hit = props.options.find(([v]) => String(v) === e.target.value);
          if (hit) props.onChange(hit[0]);
        }}
      >
        {props.options.map(([v, text]) => (
          <option key={String(v)} value={String(v)}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * This job's siding and roofing products, and what the plan can't say by
 * itself: usual pitch, overhang, storeys, what comes off first, vents.
 */
export default function ExteriorJobModal(props: {
  job: ExteriorJob;
  /** How many measurements use each product id. */
  usage: Record<string, number>;
  planCorners: { outside: number; inside: number };
  book: ExteriorPriceBook;
  onChange(j: ExteriorJob): void;
  onClose(): void;
}) {
  const { job, usage, book } = props;
  useEscape(props.onClose);
  const set = (patch: Partial<ExteriorJob>) => props.onChange({ ...job, ...patch });
  const setProduct = (id: string, patch: Partial<ExteriorProduct>) =>
    set({ products: job.products.map((p) => (p.id === id ? { ...p, ...patch } : p)) });

  const table = (use: ProductUse) => {
    const kinds = Object.entries(use === 'siding' ? SIDING_KINDS : ROOF_KINDS) as [ProductKind, string][];
    return (
      <table className="pc-table wt-table fc-table ex-table" aria-label={use === 'siding' ? 'Siding products' : 'Roofing products'}>
        <thead>
          <tr>
            <th>Code</th>
            <th>Name</th>
            <th>Kind</th>
            <th>Price</th>
            <th title="Sq ft in a box or bundle; 1 = sold by the sq ft">Sold by</th>
            {use === 'siding' && <th title="Extra for cuts">Waste</th>}
            {use === 'siding' && <th title="House wrap goes on first">Wrap</th>}
            <th aria-label="Used by" />
            <th aria-label="Delete" />
          </tr>
        </thead>
        <tbody>
          {job.products
            .filter((p) => p.use === use)
            .map((p, i) => (
              <tr key={p.id}>
                <td>
                  <input
                    className="pc-code"
                    aria-label="Code"
                    value={p.code}
                    onChange={(e) => setProduct(p.id, { code: e.target.value })}
                    onBlur={() => {
                      if (!p.code.trim()) setProduct(p.id, { code: `${use === 'siding' ? 'SD' : 'RF'}-${i + 1}` });
                    }}
                  />
                </td>
                <td>
                  <input aria-label="Name" value={p.name} placeholder="Product name" onChange={(e) => setProduct(p.id, { name: e.target.value })} />
                </td>
                <td>
                  <select aria-label="Kind" value={p.kind} onChange={(e) => setProduct(p.id, { kind: e.target.value as ProductKind })}>
                    {kinds.map(([k, text]) => (
                      <option key={k} value={k}>
                        {text}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <div className="wt-inches">
                    <span>$</span>
                    <PriceBox path={`products/${p.id}/price`} aria-label="Price" value={p.price} format={two} accept={(x) => x >= 0} onChange={(price) => setProduct(p.id, { price })} />
                    <span>{use === 'siding' ? '/sq ft' : '/square'}</span>
                  </div>
                </td>
                <td>
                  <div className="wt-inches">
                    <NumberBox aria-label="Sold by" value={p.packSF} format={two} accept={(x) => x > 0} onChange={(packSF) => setProduct(p.id, { packSF })} />
                    <span>sq ft</span>
                  </div>
                </td>
                {use === 'siding' && (
                  <td>
                    <div className="wt-inches">
                      <NumberBox aria-label="Waste" value={p.waste * 100} format={two} accept={(x) => x >= 0 && x <= 100} onChange={(v) => setProduct(p.id, { waste: v / 100 })} />
                      <span>%</span>
                    </div>
                  </td>
                )}
                {use === 'siding' && (
                  <td className="fc-check">
                    <input type="checkbox" aria-label="House wrap" checked={p.wrap} onChange={(e) => setProduct(p.id, { wrap: e.target.checked })} />
                  </td>
                )}
                <td className="pc-usage">{usage[p.id] ? `${usage[p.id]} used` : ''}</td>
                <td>
                  <button
                    className="pc-delete"
                    aria-label={`Delete product ${p.code}`}
                    title={usage[p.id] ? 'What’s tagged with it goes back to the first product' : 'Delete'}
                    onClick={() => set({ products: job.products.filter((x) => x.id !== p.id) })}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    );
  };

  const { report } = job;
  const setReport = (patch: Partial<RoofReport>) => set({ report: { ...report, ...patch } });
  const setRoof = (id: string, patch: Partial<RoofReport['roofs'][number]>) => setReport({ roofs: report.roofs.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const roofing = job.products.filter((p) => p.use === 'roof');

  const corners = (n: number) => `${n} on the plan`;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal paintcodes-modal walltypes-modal ex-job-modal" role="dialog" aria-label="This exterior job">
        <div className="modal-title">
          This job <span className="pb-sub">siding, roofing and what the plan can’t say</span>
        </div>
        <div className="ex-parts">
          <span>This job includes</span>
          {JOB_PARTS.map(([id, name]) => (
            <Check key={id} checked={job.parts[id]} onChange={(v) => set({ parts: { ...job.parts, [id]: v } })}>
              {name}
            </Check>
          ))}
        </div>

        <div className="fc-sub">Siding — walls with no product picked in the list count as the first one</div>
        {table('siding')}
        <button className="tool" onClick={() => set({ products: [...job.products, newProduct(job.products, 'siding')] })}>
          + Add siding
        </button>
        <div className="fc-sub">Roofing — one square is 100 sq ft; three bundles of shingles cover a square</div>
        {table('roof')}
        <button className="tool" onClick={() => set({ products: [...job.products, newProduct(job.products, 'roof')] })}>
          + Add roofing
        </button>

        <div className="fc-sub">Roof from a report — no roof plan? Type the sizes off a roof measuring report. Don’t trace the same roof too</div>
        {report.roofs.length > 0 && (
          <>
            <table className="pc-table wt-table fc-table ex-report" aria-label="Roof from a report">
              <thead>
                <tr>
                  <th>Part</th>
                  <th>Roofing</th>
                  <th title="Inches of rise per 12. One line for each pitch in the report">Pitch</th>
                  <th title="The area in the report, on the slope. One square is 100 sq ft">Area</th>
                  <th aria-label="Delete" />
                </tr>
              </thead>
              <tbody>
                {report.roofs.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <input aria-label="Part" value={r.name} onChange={(e) => setRoof(r.id, { name: e.target.value })} />
                    </td>
                    <td>
                      <select aria-label="Roofing" value={roofing.some((p) => p.id === r.product) ? r.product : (roofing[0]?.id ?? '')} onChange={(e) => setRoof(r.id, { product: e.target.value })}>
                        {roofing.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.code} {p.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <div className="wt-inches">
                        <NumberBox aria-label="Report pitch" value={r.pitch} format={two} accept={(x) => x >= 0 && x <= 24} onChange={(pitch) => setRoof(r.id, { pitch })} />
                        <span>/12</span>
                      </div>
                    </td>
                    <td>
                      <div className="wt-inches">
                        <NumberBox aria-label="Report area" value={r.sf} format={two} accept={(x) => x >= 0} onChange={(sf) => setRoof(r.id, { sf })} />
                        <span>sq ft</span>
                      </div>
                    </td>
                    <td>
                      <button className="pc-delete" aria-label={`Delete ${r.name || 'roof part'}`} title="Delete" onClick={() => setReport({ roofs: report.roofs.filter((x) => x.id !== r.id) })}>
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="ex-report-edges" role="group" aria-label="Edges in the report">
              {([['eave', 'Eaves (ft)'], ['rake', 'Rakes (ft)'], ['ridge', 'Ridges (ft)'], ['hip', 'Hips (ft)'], ['valley', 'Valleys (ft)']] as const).map(([k, label]) => (
                <Num key={k} label={label} value={report[k]} onChange={(v) => setReport({ [k]: v })} />
              ))}
            </div>
          </>
        )}
        <button className="tool" disabled={!roofing.length} onClick={() => setReport({ roofs: [...report.roofs, newReportRoof(job)] })}>
          {report.roofs.length ? '+ Add another pitch' : '+ Type sizes from a report'}
        </button>

        <div className="pb-grid ex-grid">
          <div className="pb-group">
            <div className="pb-group-title">Roof</div>
            <Num
              label="Usual pitch (rise per 12)"
              title="For roof slopes with no pitch of their own. Read it from the triangle on the elevations."
              value={job.pitch}
              accept={(x) => x <= 24}
              onChange={(pitch) => set({ pitch })}
            />
            <Num label="Eave overhang (in.)" title="Also the soffit’s depth" value={job.overhangIn} accept={(x) => x <= 96} onChange={(overhangIn) => set({ overhangIn })} />
            <Num label="Wall thickness (in.)" value={job.wallIn} accept={(x) => x <= 36} onChange={(wallIn) => set({ wallIn })} />
            <Pick label="Ice-and-water at the eaves" value={job.iceRule} options={ICE_RULES} onChange={(iceRule: IceRule) => set({ iceRule })} />
            <Auto
              label="Set the roofing waste (%)"
              percent
              value={job.roofWaste}
              auto={book.roofWaste.simple}
              autoText={`${two(book.roofWaste.simple * 100)}%, or ${two(book.roofWaste.cutUp * 100)}% with hips or valleys`}
              onChange={(roofWaste) => set({ roofWaste })}
            />
            <Check checked={job.ridgeVent} onChange={(ridgeVent) => set({ ridgeVent })}>
              Vent along the ridges
            </Check>
          </div>
          <div className="pb-group">
            <div className="pb-group-title">On the roof (count them)</div>
            <Num label="Roof vents" whole value={job.vents} onChange={(vents) => set({ vents })} />
            <Num label="Pipe boots" whole value={job.boots} onChange={(boots) => set({ boots })} />
            <Num label="Step flashing at walls and chimneys (ft)" value={job.stepFlashFt} onChange={(stepFlashFt) => set({ stepFlashFt })} />
            <div className="pb-group-title ex-gap">Gutters</div>
            <Check checked={job.eaveGutters} title="Instead of tracing them again with Gutter" onChange={(eaveGutters) => set({ eaveGutters })}>
              Hang a gutter on every eave traced
            </Check>
            <Auto
              label="Set the number of downspouts"
              value={job.downspouts}
              auto={2}
              autoText={`one every ${two(book.gutterFtPerSpout)} ft of gutter`}
              onChange={(downspouts) => set({ downspouts })}
            />
          </div>
          <div className="pb-group">
            <div className="pb-group-title">House</div>
            <Pick
              label="Storeys"
              value={job.storeys}
              options={[[1, '1 storey'], [2, '2 storeys'], [3, '3 storeys']] as const}
              onChange={(storeys: 1 | 2 | 3) => set({ storeys })}
            />
            <Auto label="Set the outside corners" value={job.outsideCorners} auto={props.planCorners.outside} autoText={corners(props.planCorners.outside)} onChange={(outsideCorners) => set({ outsideCorners })} />
            <Auto label="Set the inside corners" value={job.insideCorners} auto={props.planCorners.inside} autoText={corners(props.planCorners.inside)} onChange={(insideCorners) => set({ insideCorners })} />
            <div className="pb-group-title ex-gap">Take off first</div>
            <Check checked={job.stripSiding} onChange={(stripSiding) => set({ stripSiding })}>
              Old siding
            </Check>
            <Pick
              label="Old roofing"
              value={job.tearOff}
              options={[[0, 'None'], [1, '1 layer'], [2, '2 layers']] as const}
              onChange={(tearOff: 0 | 1 | 2) => set({ tearOff })}
            />
          </div>
        </div>

        <div className="modal-actions">
          <button className="tool go-button" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
