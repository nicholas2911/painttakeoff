import { useState } from 'react';
import NumberBox from '../../../components/NumberBox';
import { useEscape } from '../../../useEscape';
import { FLOORING_DEFAULTS, type FlooringPriceBook } from '../priceBook';
import { BASE_NAMES, PATTERN_NAMES, TILE_SIZE_NAMES, type BaseKind, type Pattern, type TileSize } from '../floorCodes';

function Num(props: { label: string; value: number; onChange(v: number): void; positive?: boolean; title?: string }) {
  return (
    <label className="pb-field" title={props.title}>
      <span>{props.label}</span>
      <NumberBox
        value={props.value}
        format={(v) => String(Math.round(v * 100) / 100)}
        // Rates the estimate divides by must be > 0.
        accept={(x) => (props.positive ? x > 0 : x >= 0)}
        onChange={props.onChange}
      />
    </label>
  );
}

function Pct(props: { label: string; value: number; onChange(v: number): void; title?: string }) {
  return (
    <label className="pb-field" title={props.title}>
      <span>{props.label}</span>
      <NumberBox
        value={props.value * 100}
        format={(v) => String(Math.round(v * 100) / 100)}
        accept={(x) => x >= 0 && x <= 300}
        onChange={(v) => props.onChange(v / 100)}
      />
    </label>
  );
}

const PATTERNS: Pattern[] = ['straight', 'diagonal', 'herringbone'];
const SIZES: TileSize[] = ['small', 'medium', 'large'];
const BASES: Exclude<BaseKind, 'none'>[] = ['cove', 'wood', 'tile'];

/** The Flooring & Tile rates. Every number is a starting value to change. */
export default function FlooringPriceBookModal(props: {
  book: FlooringPriceBook;
  onChange(b: FlooringPriceBook): void;
  onClose(): void;
}) {
  const b = props.book;
  const set = (patch: Partial<FlooringPriceBook>) => props.onChange({ ...b, ...patch });
  const setBase = (k: Exclude<BaseKind, 'none'>, patch: Partial<FlooringPriceBook['base']['cove']>) =>
    set({ base: { ...b.base, [k]: { ...b.base[k], ...patch } } });
  useEscape(props.onClose);
  const [confirmReset, setConfirmReset] = useState(false);
  const isStarter = JSON.stringify(b) === JSON.stringify(FLOORING_DEFAULTS);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal pricebook-modal walls-pricebook flooring-pricebook">
        <div className="modal-title">
          Flooring &amp; Tile rates <span className="pb-sub">saved on this computer, for every job</span>
        </div>
        {isStarter && (
          <div className="pb-starter">
            These are <strong>starting values</strong>, not facts: rough Ontario prices and common rules of thumb. Change
            them to your own costs and crew rates before you send an estimate. Each product's own price is on its floor
            finish.
          </div>
        )}

        <div className="pb-grid">
          <div className="pb-group">
            <div className="pb-group-title">Labour and markup</div>
            <Num label="Labour rate ($/hr)" value={b.labourRate} onChange={(labourRate) => set({ labourRate })} />
            <Pct label="Markup on cost (%)" value={b.markup} onChange={(markup) => set({ markup })} />
            {PATTERNS.map((p) => (
              <Pct
                key={p}
                label={`Waste, ${PATTERN_NAMES[p].toLowerCase()} (%)`}
                title="Extra boxed flooring and tile for cuts"
                value={b.waste[p]}
                onChange={(v) => set({ waste: { ...b.waste, [p]: v } })}
              />
            ))}
            <Num
              label="Roll trim per strip (in.)"
              title="Added to each carpet or sheet vinyl strip for trimming"
              value={b.rollTrimIn}
              onChange={(rollTrimIn) => set({ rollTrimIn })}
            />
            <Pct label="Pad waste (%)" value={b.padWaste} onChange={(padWaste) => set({ padWaste })} />
            <Pct label="Underlay waste (%)" title="Foam, backer board and membrane" value={b.underlayWaste} onChange={(underlayWaste) => set({ underlayWaste })} />
            <Pct label="Base waste (%)" value={b.baseWaste} onChange={(baseWaste) => set({ baseWaste })} />
            <Num label="Door width (in.)" title="Taken off the base for each door placed in a room" value={b.doorWidthIn} onChange={(doorWidthIn) => set({ doorWidthIn })} />
            <Num label="Slider width (in.)" value={b.sliderWidthIn} onChange={(sliderWidthIn) => set({ sliderWidthIn })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Tile setting ($)</div>
            <Num label="Thinset, 50 lb bag" value={b.mortarBagPrice} onChange={(mortarBagPrice) => set({ mortarBagPrice })} />
            {SIZES.map((s) => (
              <Num
                key={s}
                label={`Thinset sq ft per bag, ${TILE_SIZE_NAMES[s].toLowerCase()}`}
                positive
                value={b.mortarSFPerBag[s]}
                onChange={(v) => set({ mortarSFPerBag: { ...b.mortarSFPerBag, [s]: v } })}
              />
            ))}
            <Num label="Grout, 25 lb bag" value={b.groutBagPrice} onChange={(groutBagPrice) => set({ groutBagPrice })} />
            {SIZES.map((s) => (
              <Num
                key={s}
                label={`Grout sq ft per bag, ${TILE_SIZE_NAMES[s].toLowerCase()}`}
                positive
                value={b.groutSFPerBag[s]}
                onChange={(v) => set({ groutSFPerBag: { ...b.groutSFPerBag, [s]: v } })}
              />
            ))}
            <Num label="Backer board sheet (sq ft)" positive value={b.backerSheetSF} onChange={(backerSheetSF) => set({ backerSheetSF })} />
            <Num label="Backer board sheet" value={b.backerSheetPrice} onChange={(backerSheetPrice) => set({ backerSheetPrice })} />
            <Num label="Membrane, per sq ft" value={b.membranePerSF} onChange={(membranePerSF) => set({ membranePerSF })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Underlay, carpet and vinyl ($)</div>
            <Num label="Foam underlay roll (sq ft)" positive value={b.foamRollSF} onChange={(foamRollSF) => set({ foamRollSF })} />
            <Num label="Foam underlay roll" value={b.foamRollPrice} onChange={(foamRollPrice) => set({ foamRollPrice })} />
            <Num label="Carpet pad, per sq yd" value={b.padPerSY} onChange={(padPerSY) => set({ padPerSY })} />
            <Num label="Tack strip piece (ft)" positive value={b.tackStripFt} onChange={(tackStripFt) => set({ tackStripFt })} />
            <Num label="Tack strip piece" value={b.tackStripPrice} onChange={(tackStripPrice) => set({ tackStripPrice })} />
            <Num label="Seam tape, per ft" value={b.seamTapePerFt} onChange={(seamTapePerFt) => set({ seamTapePerFt })} />
            <Num label="Sheet vinyl adhesive, per sq yd" value={b.sheetAdhesivePerSY} onChange={(sheetAdhesivePerSY) => set({ sheetAdhesivePerSY })} />
            <Num label="Patch and leveller bag" value={b.patchBagPrice} onChange={(patchBagPrice) => set({ patchBagPrice })} />
            <Num label="Patch, sq ft per bag" positive value={b.patchSFPerBag} onChange={(patchSFPerBag) => set({ patchSFPerBag })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Base and transitions ($)</div>
            {BASES.map((k) => [
              <Num key={`${k}-ft`} label={`${BASE_NAMES[k]}, per ft`} value={b.base[k].perFt} onChange={(perFt) => setBase(k, { perFt })} />,
              <Num
                key={`${k}-stock`}
                label={`${BASE_NAMES[k]}, ${k === 'cove' ? 'roll' : k === 'wood' ? 'length' : 'piece'} (ft)`}
                positive
                value={b.base[k].stockFt}
                onChange={(stockFt) => setBase(k, { stockFt })}
              />,
            ])}
            <Num label="Transition strip, each" value={b.transitionPrice} onChange={(transitionPrice) => set({ transitionPrice })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Production (per worker-hour)</div>
            <Num label="Boxed flooring (sq ft)" positive value={b.plankSFHr} onChange={(plankSFHr) => set({ plankSFHr })} />
            <Num label="Floor tile (sq ft)" positive value={b.tileFloorSFHr} onChange={(tileFloorSFHr) => set({ tileFloorSFHr })} />
            <Num label="Wall tile (sq ft)" positive value={b.tileWallSFHr} onChange={(tileWallSFHr) => set({ tileWallSFHr })} />
            <Num label="Carpet and pad (sq yd)" positive value={b.carpetSYHr} onChange={(carpetSYHr) => set({ carpetSYHr })} />
            <Num label="Sheet vinyl (sq yd)" positive value={b.sheetSYHr} onChange={(sheetSYHr) => set({ sheetSYHr })} />
            <Num label="Backer board (sq ft)" positive value={b.backerSFHr} onChange={(backerSFHr) => set({ backerSFHr })} />
            <Num label="Membrane (sq ft)" positive value={b.membraneSFHr} onChange={(membraneSFHr) => set({ membraneSFHr })} />
            <Num label="Patch and level (sq ft)" positive value={b.prepSFHr} onChange={(prepSFHr) => set({ prepSFHr })} />
            {BASES.map((k) => (
              <Num
                key={k}
                label={`${BASE_NAMES[k]} (ft)`}
                positive
                value={b.baseFtHr[k]}
                onChange={(v) => set({ baseFtHr: { ...b.baseFtHr, [k]: v } })}
              />
            ))}
            <Num label="Transitions (each)" positive value={b.transitionsPerHr} onChange={(transitionsPerHr) => set({ transitionsPerHr })} />
          </div>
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
              props.onChange(structuredClone(FLOORING_DEFAULTS));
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
