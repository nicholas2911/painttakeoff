import { useState } from 'react';
import { BookNotes, PriceBox, PriceNote } from '../../shared/prices';
import { useEscape } from '../../../useEscape';
import { bookAsks } from '../../shared/mine';
import { GROUPS } from '../asks';
import { type FlooringPriceBook } from '../priceBook';
import { BASE_NAMES, PATTERN_NAMES, TILE_SIZE_NAMES, type BaseKind, type Pattern, type TileSize } from '../floorCodes';

const ASKS = bookAsks(GROUPS).map((a) => a.path);

function Num(props: { label: string; path: string; value: number; onChange(v: number): void; positive?: boolean; title?: string }) {
  return (
    <label className="pb-field" title={props.title}>
      <span>{props.label}</span>
      <PriceBox
        path={props.path}
        use
        value={props.value}
        format={(v) => String(Math.round(v * 100) / 100)}
        // Rates the estimate divides by must be > 0.
        accept={(x) => (props.positive ? x > 0 : x >= 0)}
        onChange={props.onChange}
      />
    </label>
  );
}

function Pct(props: { label: string; path: string; value: number; onChange(v: number): void; title?: string }) {
  return (
    <label className="pb-field" title={props.title}>
      <span>{props.label}</span>
      <PriceBox
        path={props.path}
        use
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
  /** Every price back to empty. */
  onClear(): void;
  onClose(): void;
}) {
  const b = props.book;
  const set = (patch: Partial<FlooringPriceBook>) => props.onChange({ ...b, ...patch });
  const setBase = (k: Exclude<BaseKind, 'none'>, patch: Partial<FlooringPriceBook['base']['cove']>) =>
    set({ base: { ...b.base, [k]: { ...b.base[k], ...patch } } });
  useEscape(props.onClose);
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal pricebook-modal walls-pricebook flooring-pricebook">
        <div className="modal-title">
          Flooring &amp; Tile rates <span className="pb-sub">saved on this computer, for every job</span>
        </div>
        <PriceNote paths={ASKS}>Each product’s own price is on its floor finish.</PriceNote>
        <BookNotes />

        <div className="pb-grid">
          <div className="pb-group">
            <div className="pb-group-title">Labour and markup</div>
            <Num label="Labour rate ($/hr)" path="labourRate" value={b.labourRate} onChange={(labourRate) => set({ labourRate })} />
            <Pct label="Markup on cost (%)" path="markup" value={b.markup} onChange={(markup) => set({ markup })} />
            {PATTERNS.map((p) => (
              <Pct
                key={p}
                label={`Waste, ${PATTERN_NAMES[p].toLowerCase()} (%)`}
                title="Extra boxed flooring and tile for cuts"
                path={`waste.${p}`} value={b.waste[p]}
                onChange={(v) => set({ waste: { ...b.waste, [p]: v } })}
              />
            ))}
            <Num
              label="Roll trim per strip (in.)"
              title="Added to each carpet or sheet vinyl strip for trimming"
              path="rollTrimIn" value={b.rollTrimIn}
              onChange={(rollTrimIn) => set({ rollTrimIn })}
            />
            <Pct label="Pad waste (%)" path="padWaste" value={b.padWaste} onChange={(padWaste) => set({ padWaste })} />
            <Pct label="Underlay waste (%)" title="Foam, backer board and membrane" path="underlayWaste" value={b.underlayWaste} onChange={(underlayWaste) => set({ underlayWaste })} />
            <Pct label="Base waste (%)" path="baseWaste" value={b.baseWaste} onChange={(baseWaste) => set({ baseWaste })} />
            <Num label="Door width (in.)" title="Taken off the base for each door placed in a room" path="doorWidthIn" value={b.doorWidthIn} onChange={(doorWidthIn) => set({ doorWidthIn })} />
            <Num label="Slider width (in.)" path="sliderWidthIn" value={b.sliderWidthIn} onChange={(sliderWidthIn) => set({ sliderWidthIn })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Tile setting ($)</div>
            <Num label="Thinset, 50 lb bag" path="mortarBagPrice" value={b.mortarBagPrice} onChange={(mortarBagPrice) => set({ mortarBagPrice })} />
            {SIZES.map((s) => (
              <Num
                key={s}
                label={`Thinset sq ft per bag, ${TILE_SIZE_NAMES[s].toLowerCase()}`}
                positive
                path={`mortarSFPerBag.${s}`} value={b.mortarSFPerBag[s]}
                onChange={(v) => set({ mortarSFPerBag: { ...b.mortarSFPerBag, [s]: v } })}
              />
            ))}
            <Num label="Grout, 25 lb bag" path="groutBagPrice" value={b.groutBagPrice} onChange={(groutBagPrice) => set({ groutBagPrice })} />
            {SIZES.map((s) => (
              <Num
                key={s}
                label={`Grout sq ft per bag, ${TILE_SIZE_NAMES[s].toLowerCase()}`}
                positive
                path={`groutSFPerBag.${s}`} value={b.groutSFPerBag[s]}
                onChange={(v) => set({ groutSFPerBag: { ...b.groutSFPerBag, [s]: v } })}
              />
            ))}
            <Num label="Backer board sheet (sq ft)" positive path="backerSheetSF" value={b.backerSheetSF} onChange={(backerSheetSF) => set({ backerSheetSF })} />
            <Num label="Backer board sheet" path="backerSheetPrice" value={b.backerSheetPrice} onChange={(backerSheetPrice) => set({ backerSheetPrice })} />
            <Num label="Membrane, per sq ft" path="membranePerSF" value={b.membranePerSF} onChange={(membranePerSF) => set({ membranePerSF })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Underlay, carpet and vinyl ($)</div>
            <Num label="Foam underlay roll (sq ft)" positive path="foamRollSF" value={b.foamRollSF} onChange={(foamRollSF) => set({ foamRollSF })} />
            <Num label="Foam underlay roll" path="foamRollPrice" value={b.foamRollPrice} onChange={(foamRollPrice) => set({ foamRollPrice })} />
            <Num label="Carpet pad, per sq yd" path="padPerSY" value={b.padPerSY} onChange={(padPerSY) => set({ padPerSY })} />
            <Num label="Tack strip piece (ft)" positive path="tackStripFt" value={b.tackStripFt} onChange={(tackStripFt) => set({ tackStripFt })} />
            <Num label="Tack strip piece" path="tackStripPrice" value={b.tackStripPrice} onChange={(tackStripPrice) => set({ tackStripPrice })} />
            <Num label="Seam tape, per ft" path="seamTapePerFt" value={b.seamTapePerFt} onChange={(seamTapePerFt) => set({ seamTapePerFt })} />
            <Num label="Sheet vinyl adhesive, per sq yd" path="sheetAdhesivePerSY" value={b.sheetAdhesivePerSY} onChange={(sheetAdhesivePerSY) => set({ sheetAdhesivePerSY })} />
            <Num label="Patch and leveller bag" path="patchBagPrice" value={b.patchBagPrice} onChange={(patchBagPrice) => set({ patchBagPrice })} />
            <Num label="Patch, sq ft per bag" positive path="patchSFPerBag" value={b.patchSFPerBag} onChange={(patchSFPerBag) => set({ patchSFPerBag })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Base and transitions ($)</div>
            {BASES.map((k) => [
              <Num key={`${k}-ft`} label={`${BASE_NAMES[k]}, per ft`} path={`base.${k}.perFt`} value={b.base[k].perFt} onChange={(perFt) => setBase(k, { perFt })} />,
              <Num
                key={`${k}-stock`}
                label={`${BASE_NAMES[k]}, ${k === 'cove' ? 'roll' : k === 'wood' ? 'length' : 'piece'} (ft)`}
                positive
                path={`base.${k}.stockFt`} value={b.base[k].stockFt}
                onChange={(stockFt) => setBase(k, { stockFt })}
              />,
            ])}
            <Num label="Transition strip, each" path="transitionPrice" value={b.transitionPrice} onChange={(transitionPrice) => set({ transitionPrice })} />
            <Num label="Stair edge, per ft" title="Plank and tile stairs: the nosing along the front of each step" path="stairs.nosePerFt" value={b.stairs.nosePerFt} onChange={(nosePerFt) => set({ stairs: { ...b.stairs, nosePerFt } })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Production (per worker-hour)</div>
            <Num label="Boxed flooring (sq ft)" positive path="plankSFHr" value={b.plankSFHr} onChange={(plankSFHr) => set({ plankSFHr })} />
            <Num label="Floor tile (sq ft)" positive path="tileFloorSFHr" value={b.tileFloorSFHr} onChange={(tileFloorSFHr) => set({ tileFloorSFHr })} />
            <Num label="Wall tile (sq ft)" positive path="tileWallSFHr" value={b.tileWallSFHr} onChange={(tileWallSFHr) => set({ tileWallSFHr })} />
            <Num label="Carpet and pad (sq yd)" positive path="carpetSYHr" value={b.carpetSYHr} onChange={(carpetSYHr) => set({ carpetSYHr })} />
            <Num label="Sheet vinyl (sq yd)" positive path="sheetSYHr" value={b.sheetSYHr} onChange={(sheetSYHr) => set({ sheetSYHr })} />
            <Num label="Backer board (sq ft)" positive path="backerSFHr" value={b.backerSFHr} onChange={(backerSFHr) => set({ backerSFHr })} />
            <Num label="Membrane (sq ft)" positive path="membraneSFHr" value={b.membraneSFHr} onChange={(membraneSFHr) => set({ membraneSFHr })} />
            <Num label="Patch and level (sq ft)" positive path="prepSFHr" value={b.prepSFHr} onChange={(prepSFHr) => set({ prepSFHr })} />
            {BASES.map((k) => (
              <Num
                key={k}
                label={`${BASE_NAMES[k]} (ft)`}
                positive
                path={`baseFtHr.${k}`} value={b.baseFtHr[k]}
                onChange={(v) => set({ baseFtHr: { ...b.baseFtHr, [k]: v } })}
              />
            ))}
            <Num label="Transitions (each)" positive path="transitionsPerHr" value={b.transitionsPerHr} onChange={(transitionsPerHr) => set({ transitionsPerHr })} />
            <Num label="Stair steps, carpet or sheet vinyl" positive path="stairs.softPerHr" value={b.stairs.softPerHr} onChange={(softPerHr) => set({ stairs: { ...b.stairs, softPerHr } })} />
            <Num label="Stair steps, plank or tile" positive path="stairs.hardPerHr" value={b.stairs.hardPerHr} onChange={(hardPerHr) => set({ stairs: { ...b.stairs, hardPerHr } })} />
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
              props.onClear();
            }}
            onBlur={() => setConfirmReset(false)}
          >
            {confirmReset ? 'Clear all your prices? Click again' : 'Clear all my prices'}
          </button>
          <button className="tool go-button" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
