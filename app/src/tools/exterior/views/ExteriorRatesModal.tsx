import { useState } from 'react';
import NumberBox from '../../../components/NumberBox';
import { useEscape } from '../../../useEscape';
import { EXTERIOR_DEFAULTS, type ExteriorPriceBook } from '../priceBook';

/** A rate in the book: its path ("sidingTrim.vinyl.around") and label.
 *  'pct' shows a share as a percent, 'by' must be over 0 (the estimate
 *  divides by it). */
type Row = readonly [path: string, label: string, kind?: 'pct' | 'by'];

const GROUPS: readonly (readonly [string, readonly Row[]])[] = [
  ['Labour and markup', [
    ['labourRate', 'Labour rate ($/hr)'],
    ['markup', 'Markup on cost (%)', 'pct'],
    ['storey.two', '2 storeys: labour × ', 'by'],
    ['storey.three', '3 storeys: labour × ', 'by'],
    ['steep.to9', 'Roof 7 to 9/12: labour × ', 'by'],
    ['steep.to12', 'Roof 10 to 12/12: labour × ', 'by'],
    ['steep.over12', 'Roof over 12/12: labour × ', 'by'],
    ['roofWaste.simple', 'Roofing waste, plain gable (%)', 'pct'],
    ['roofWaste.cutUp', 'Roofing waste, hips or valleys (%)', 'pct'],
    ['membraneWaste', 'Wrap and underlayment overlap (%)', 'pct'],
    ['trimWaste', 'Trim and flashing waste (%)', 'pct'],
    ['stockFt', 'Trim and flashing length (ft)', 'by'],
  ]],
  ['Siding ($ per length)', [
    ['sidingTrim.vinyl.starter', 'Panels: starter strip'],
    ['sidingTrim.vinyl.around', 'Panels: J-channel'],
    ['sidingTrim.vinyl.outside', 'Panels: outside corner'],
    ['sidingTrim.vinyl.inside', 'Panels: inside corner'],
    ['sidingTrim.board.starter', 'Boards: starter strip'],
    ['sidingTrim.board.around', 'Boards: trim at openings'],
    ['sidingTrim.board.outside', 'Boards: outside corner'],
    ['sidingTrim.board.inside', 'Boards: inside corner'],
    ['sidingTrim.stone.starter', 'Stone: starter strip'],
    ['sidingTrim.stone.around', 'Stone: edge trim'],
    ['sidingTrim.stone.outside', 'Stone: corners'],
    ['sidingTrim.stone.inside', 'Stone: inside corner'],
    ['stoneBasePerSF', 'Lath and mortar, per sq ft'],
    ['wrapRollSF', 'House wrap roll (sq ft)', 'by'],
    ['wrapRollPrice', 'House wrap roll'],
    ['sidingFixPerSq', 'Nails and caulking, per 100 sq ft'],
    ['sidingDumpPerSq', 'Dump fees, per 100 sq ft'],
  ]],
  ['Soffit, fascia and gutters ($)', [
    ['soffitPerSF', 'Soffit panels, per sq ft'],
    ['soffitWaste', 'Soffit waste (%)', 'pct'],
    ['soffitChannel', 'Soffit channel, per length'],
    ['fascia', 'Fascia cover, per length'],
    ['gutterPerFt', 'Gutter, per ft'],
    ['gutterWaste', 'Gutter waste (%)', 'pct'],
    ['gutterFtPerSpout', 'Gutter per downspout (ft)', 'by'],
    ['hangerEvery', 'Hanger every (ft)', 'by'],
    ['hanger', 'Hanger'],
    ['corner', 'Gutter corner'],
    ['endCap', 'End cap'],
    ['outlet', 'Downspout outlet'],
    ['spoutPipe', 'Downspout, per length'],
    ['storeyFt', 'Downspout per storey (ft)', 'by'],
    ['elbow', 'Elbow'],
    ['elbowsPerSpout', 'Elbows per downspout'],
  ]],
  ['Roofing ($)', [
    ['starterBundlePrice', 'Starter shingles, bundle'],
    ['starterBundleFt', 'Starter bundle covers (ft)', 'by'],
    ['capBundlePrice', 'Ridge cap, bundle'],
    ['capBundleFt', 'Ridge cap bundle covers (ft)', 'by'],
    ['dripEdge', 'Drip edge, per length'],
    ['valleyMetal', 'Valley metal, per length'],
    ['metalEdge', 'Metal roof edge trim, per length'],
    ['metalRidge', 'Metal roof ridge cap, per length'],
    ['iceRollPrice', 'Ice-and-water, roll'],
    ['iceRollSF', 'Ice-and-water roll (sq ft)', 'by'],
    ['underlayRollPrice', 'Underlayment, roll'],
    ['underlayRollSF', 'Underlayment roll (sq ft)', 'by'],
    ['ridgeVentPrice', 'Ridge vent, piece'],
    ['ridgeVentFt', 'Ridge vent piece (ft)', 'by'],
    ['vent', 'Roof vent'],
    ['boot', 'Pipe boot'],
    ['stepFlashPerFt', 'Step flashing, per ft'],
    ['roofFixPerSq.shingle', 'Roofing nails, per square'],
    ['roofFixPerSq.metal', 'Metal roofing screws, per square'],
    ['roofDumpPerSq', 'Dump fees, per square per layer'],
  ]],
  ['Production (per worker-hour)', [
    ['sidingSFHr.vinyl', 'Siding panels (sq ft)', 'by'],
    ['sidingSFHr.board', 'Siding boards (sq ft)', 'by'],
    ['sidingSFHr.stone', 'Stone (sq ft)', 'by'],
    ['wrapSFHr', 'House wrap (sq ft)', 'by'],
    ['sidingTrimFtHr', 'Siding trim and corners (ft)', 'by'],
    ['stripSFHr', 'Strip old siding (sq ft)', 'by'],
    ['soffitFtHr', 'Soffit (ft)', 'by'],
    ['fasciaFtHr', 'Fascia (ft)', 'by'],
    ['gutterFtHr', 'Gutters (ft)', 'by'],
    ['spoutsPerHr', 'Downspouts (each)', 'by'],
    ['roofSFHr.shingle', 'Shingles, up to 6/12 (sq ft)', 'by'],
    ['roofSFHr.metal', 'Metal roofing, up to 6/12 (sq ft)', 'by'],
    ['membraneSFHr', 'Underlayment (sq ft)', 'by'],
    ['roofTrimFtHr', 'Roof edges and flashing (ft)', 'by'],
    ['roofPartsPerHr', 'Vents and boots (each)', 'by'],
    ['tearOffSFHr', 'Tear off, one layer (sq ft)', 'by'],
  ]],
];

export const RATE_PATHS: readonly string[] = GROUPS.flatMap(([, rows]) => rows.map(([path]) => path));

type Tree = { [k: string]: number | Tree };

export function rateAt(book: ExteriorPriceBook, path: string): number {
  return path.split('.').reduce<number | Tree>((t, k) => (t as Tree)[k], book as unknown as Tree) as number;
}

export function withRate(book: ExteriorPriceBook, path: string, v: number): ExteriorPriceBook {
  const next = structuredClone(book);
  const keys = path.split('.');
  const last = keys.pop()!;
  (keys.reduce<number | Tree>((t, k) => (t as Tree)[k], next as unknown as Tree) as Tree)[last] = v;
  return next;
}

/** The Exterior rates. Every number is a starting value to change. */
export default function ExteriorRatesModal(props: { book: ExteriorPriceBook; onChange(b: ExteriorPriceBook): void; onClose(): void }) {
  const { book } = props;
  useEscape(props.onClose);
  const [confirmReset, setConfirmReset] = useState(false);
  const isStarter = JSON.stringify(book) === JSON.stringify(EXTERIOR_DEFAULTS);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal pricebook-modal walls-pricebook ex-rates" role="dialog" aria-label="Exterior rates">
        <div className="modal-title">
          Exterior rates <span className="pb-sub">saved on this computer, for every job</span>
        </div>
        {isStarter && (
          <div className="pb-starter">
            These are <strong>starting values</strong>, not facts: rough Ontario prices and common rules of thumb. Change
            them to your own costs and crew rates before you send an estimate. Siding and roofing products are priced in
            This job.
          </div>
        )}
        <div className="pb-grid">
          {GROUPS.map(([title, rows]) => (
            <div className="pb-group" key={title}>
              <div className="pb-group-title">{title}</div>
              {rows.map(([path, label, kind]) => {
                const k = kind === 'pct' ? 100 : 1;
                return (
                  <label className="pb-field" key={path}>
                    <span>{label}</span>
                    <NumberBox
                      value={rateAt(book, path) * k}
                      format={(v) => String(Math.round(v * 100) / 100)}
                      accept={(x) => (kind === 'by' ? x > 0 : kind === 'pct' ? x <= 300 : x >= 0)}
                      onChange={(v) => props.onChange(withRate(book, path, v / k))}
                    />
                  </label>
                );
              })}
            </div>
          ))}
        </div>
        <div className="modal-actions">
          <button
            className={`tool ${confirmReset ? 'danger-button' : ''}`}
            onClick={() => {
              // Two clicks: this wipes every rate you've set.
              if (!confirmReset) {
                setConfirmReset(true);
                return;
              }
              setConfirmReset(false);
              props.onChange(structuredClone(EXTERIOR_DEFAULTS));
            }}
            onBlur={() => setConfirmReset(false)}
          >
            {confirmReset ? 'Replace all your rates? Click again' : 'Reset to starting values'}
          </button>
          <button className="tool go-button" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
