import { useState } from 'react';
import NumberBox from '../../../components/NumberBox';
import { useEscape } from '../../../useEscape';
import { SHEET_SF, WALLS_DEFAULTS, type SheetSize, type WallsPriceBook } from '../priceBook';
import { BOARD_NAMES, STUD_NAMES, type BoardId, type FinishLevel, type StudSize } from '../wallTypes';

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

const LEVELS: FinishLevel[] = [1, 2, 3, 4, 5];
// Wood first. (Object.keys would put '358' and '600' first: number-like keys sort ahead.)
const STUD_ORDER: StudSize[] = ['2x4', '2x6', '358', '600'];

/** The Walls & Ceilings rates. Every number is a starting value to change. */
export default function WallsPriceBookModal(props: {
  book: WallsPriceBook;
  onChange(b: WallsPriceBook): void;
  onClose(): void;
}) {
  const b = props.book;
  const set = (patch: Partial<WallsPriceBook>) => props.onChange({ ...b, ...patch });
  const setBoard = (id: BoardId, patch: Partial<WallsPriceBook['boards'][BoardId]>) =>
    set({ boards: { ...b.boards, [id]: { ...b.boards[id], ...patch } } });
  useEscape(props.onClose);
  const [confirmReset, setConfirmReset] = useState(false);
  const isStarter = JSON.stringify(b) === JSON.stringify(WALLS_DEFAULTS);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal pricebook-modal walls-pricebook">
        <div className="modal-title">
          Walls &amp; Ceilings rates <span className="pb-sub">saved on this computer, for every job</span>
        </div>
        {isStarter && (
          <div className="pb-starter">
            These are <strong>starting values</strong>, not facts: rough Ontario prices and common rules of thumb. Change
            them to your own costs and crew rates before you send an estimate.
          </div>
        )}

        <div className="pb-grid">
          <div className="pb-group">
            <div className="pb-group-title">Labour and markup</div>
            <Num label="Labour rate ($/hr)" value={b.labourRate} onChange={(labourRate) => set({ labourRate })} />
            <Pct label="Markup on cost (%)" value={b.markup} onChange={(markup) => set({ markup })} />
            <Pct label="Board waste (%)" value={b.boardWaste} onChange={(boardWaste) => set({ boardWaste })} />
            <Pct label="Framing waste (%)" value={b.framingWaste} onChange={(framingWaste) => set({ framingWaste })} />
            <Pct label="Grid and tile waste (%)" value={b.gridWaste} onChange={(gridWaste) => set({ gridWaste })} />
            <Num
              label="Leave in openings under (sq ft)"
              title="Small openings stay in the board count: their cut-outs are waste. 0 takes every opening off."
              value={b.minDeductSF}
              onChange={(minDeductSF) => set({ minDeductSF })}
            />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Board ($ per sheet)</div>
            {(Object.keys(BOARD_NAMES) as BoardId[]).map((id) => (
              <div key={id} className="pb-board-row">
                <Num label={BOARD_NAMES[id]} value={b.boards[id].price} onChange={(price) => setBoard(id, { price })} />
                <select
                  aria-label={`${BOARD_NAMES[id]} sheet size`}
                  value={b.boards[id].sheet}
                  onChange={(e) => setBoard(id, { sheet: e.target.value as SheetSize })}
                >
                  {(Object.keys(SHEET_SF) as SheetSize[]).map((s) => (
                    <option key={s} value={s}>
                      {s.replace('x', '×')}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <Num label="Screws per sq ft, wood" value={b.screwsPerSFWood} onChange={(screwsPerSFWood) => set({ screwsPerSFWood })} />
            <Num label="Screws per sq ft, steel" value={b.screwsPerSFSteel} onChange={(screwsPerSFSteel) => set({ screwsPerSFSteel })} />
            <Num label="Screws per box" value={b.screwBox} positive onChange={(screwBox) => set({ screwBox })} />
            <Num label="Box of screws ($)" value={b.screwBoxPrice} onChange={(screwBoxPrice) => set({ screwBoxPrice })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Studs, plates and track ($ per foot)</div>
            {STUD_ORDER.map((s) => (
              <Num
                key={s}
                label={STUD_NAMES[s]}
                value={b.studPerFt[s]}
                onChange={(v) => set({ studPerFt: { ...b.studPerFt, [s]: v } })}
              />
            ))}
            <div className="pb-group-title">Insulation ($ per sq ft)</div>
            <Num label="Thermal batts" value={b.thermalPerSF} onChange={(thermalPerSF) => set({ thermalPerSF })} />
            <Num label="Sound batts" value={b.soundPerSF} onChange={(soundPerSF) => set({ soundPerSF })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Taping and finishing</div>
            <Num label="Tape (ft per 1,000 sq ft)" value={b.tapePer1000} onChange={(tapePer1000) => set({ tapePer1000 })} />
            <Num label="Tape roll (ft)" value={b.tapeRollFt} positive onChange={(tapeRollFt) => set({ tapeRollFt })} />
            <Num label="Tape roll ($)" value={b.tapeRollPrice} onChange={(tapeRollPrice) => set({ tapeRollPrice })} />
            {LEVELS.map((l) => (
              <Num
                key={l}
                label={`Mud, Level ${l} (gal per 1,000 sq ft)`}
                value={b.mudPer1000[l]}
                onChange={(v) => set({ mudPer1000: { ...b.mudPer1000, [l]: v } })}
              />
            ))}
            <Num label="Mud pail (gal)" value={b.mudPailGal} positive onChange={(mudPailGal) => set({ mudPailGal })} />
            <Num label="Mud pail ($)" value={b.mudPailPrice} onChange={(mudPailPrice) => set({ mudPailPrice })} />
            <Num label="Corner bead (ft per 1,000 sq ft)" value={b.beadPer1000} onChange={(beadPer1000) => set({ beadPer1000 })} />
            <Num label="Corner bead stick (ft)" value={b.beadStickFt} positive onChange={(beadStickFt) => set({ beadStickFt })} />
            <Num label="Corner bead stick ($)" value={b.beadStickPrice} onChange={(beadStickPrice) => set({ beadStickPrice })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Acoustic ceilings ($)</div>
            <Num label="2×2 tiles per carton" value={b.tilesPerCarton['2x2']} positive onChange={(v) => set({ tilesPerCarton: { ...b.tilesPerCarton, '2x2': v } })} />
            <Num label="2×2 carton" value={b.cartonPrice['2x2']} onChange={(v) => set({ cartonPrice: { ...b.cartonPrice, '2x2': v } })} />
            <Num label="2×4 tiles per carton" value={b.tilesPerCarton['2x4']} positive onChange={(v) => set({ tilesPerCarton: { ...b.tilesPerCarton, '2x4': v } })} />
            <Num label="2×4 carton" value={b.cartonPrice['2x4']} onChange={(v) => set({ cartonPrice: { ...b.cartonPrice, '2x4': v } })} />
            <Num label="Main runner, 12 ft" value={b.mainPrice} onChange={(mainPrice) => set({ mainPrice })} />
            <Num label="Cross tee, 4 ft" value={b.tee4Price} onChange={(tee4Price) => set({ tee4Price })} />
            <Num label="Cross tee, 2 ft" value={b.tee2Price} onChange={(tee2Price) => set({ tee2Price })} />
            <Num label="Wall angle, 10 ft" value={b.anglePrice} onChange={(anglePrice) => set({ anglePrice })} />
            <Num label="Hanger wire and anchor" value={b.hangerPrice} onChange={(hangerPrice) => set({ hangerPrice })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Production (per worker-hour)</div>
            <Num label="Frame wood walls (ft)" value={b.frameWoodFtHr} positive onChange={(frameWoodFtHr) => set({ frameWoodFtHr })} />
            <Num label="Frame steel walls (ft)" value={b.frameSteelFtHr} positive onChange={(frameSteelFtHr) => set({ frameSteelFtHr })} />
            <Num label="Hang walls (4×12 boards)" value={b.hangWallPerHr} positive onChange={(hangWallPerHr) => set({ hangWallPerHr })} />
            <Num label="Hang ceilings (4×12 boards)" value={b.hangCeilingPerHr} positive onChange={(hangCeilingPerHr) => set({ hangCeilingPerHr })} />
            {LEVELS.map((l) => (
              <Num
                key={l}
                label={`Finish Level ${l} (sq ft)`}
                value={b.finishSFHr[l]}
                positive
                onChange={(v) => set({ finishSFHr: { ...b.finishSFHr, [l]: v } })}
              />
            ))}
            <Num label="Insulate (sq ft)" value={b.insulateSFHr} positive onChange={(insulateSFHr) => set({ insulateSFHr })} />
            <Num label="Grid and tile (sq ft)" value={b.gridSFHr} positive onChange={(gridSFHr) => set({ gridSFHr })} />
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
              props.onChange(structuredClone(WALLS_DEFAULTS));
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
