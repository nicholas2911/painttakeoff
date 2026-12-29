import { useState } from 'react';
import { BookNotes, PriceBox, PriceNote } from '../../shared/prices';
import { useEscape } from '../../../useEscape';
import { bookAsks } from '../../shared/mine';
import { GROUPS } from '../asks';
import { SHEET_SF, type SheetSize, type WallsPriceBook } from '../priceBook';
import { BOARD_NAMES, STUD_NAMES, type BoardId, type FinishLevel, type StudSize } from '../wallTypes';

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

const LEVELS: FinishLevel[] = [1, 2, 3, 4, 5];
// Wood first. (Object.keys would put '358' and '600' first: number-like keys sort ahead.)
const STUD_ORDER: StudSize[] = ['2x4', '2x6', '358', '600'];

/** The Walls & Ceilings rates. Every number is a starting value to change. */
export default function WallsPriceBookModal(props: {
  book: WallsPriceBook;
  onChange(b: WallsPriceBook): void;
  /** Every price back to empty. */
  onClear(): void;
  onClose(): void;
}) {
  const b = props.book;
  const set = (patch: Partial<WallsPriceBook>) => props.onChange({ ...b, ...patch });
  const setBoard = (id: BoardId, patch: Partial<WallsPriceBook['boards'][BoardId]>) =>
    set({ boards: { ...b.boards, [id]: { ...b.boards[id], ...patch } } });
  useEscape(props.onClose);
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal pricebook-modal walls-pricebook">
        <div className="modal-title">
          Walls &amp; Ceilings rates <span className="pb-sub">saved on this computer, for every job</span>
        </div>
        <PriceNote paths={ASKS} />
        <BookNotes />

        <div className="pb-grid">
          <div className="pb-group">
            <div className="pb-group-title">Labour and markup</div>
            <Num label="Labour rate ($/hr)" path="labourRate" value={b.labourRate} onChange={(labourRate) => set({ labourRate })} />
            <Pct label="Markup on cost (%)" path="markup" value={b.markup} onChange={(markup) => set({ markup })} />
            <Pct label="Board waste (%)" path="boardWaste" value={b.boardWaste} onChange={(boardWaste) => set({ boardWaste })} />
            <Pct label="Framing waste (%)" path="framingWaste" value={b.framingWaste} onChange={(framingWaste) => set({ framingWaste })} />
            <Pct label="Grid and tile waste (%)" path="gridWaste" value={b.gridWaste} onChange={(gridWaste) => set({ gridWaste })} />
            <Num
              label="Leave in openings under (sq ft)"
              title="Small openings stay in the board count: their cut-outs are waste. 0 takes every opening off."
              path="minDeductSF" value={b.minDeductSF}
              onChange={(minDeductSF) => set({ minDeductSF })}
            />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Board ($ per sheet)</div>
            {(Object.keys(BOARD_NAMES) as BoardId[]).map((id) => (
              <div key={id} className="pb-board-row">
                <Num label={BOARD_NAMES[id]} path={`boards.${id}.price`} value={b.boards[id].price} onChange={(price) => setBoard(id, { price })} />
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
            <Num label="Screws per sq ft, wood" path="screwsPerSFWood" value={b.screwsPerSFWood} onChange={(screwsPerSFWood) => set({ screwsPerSFWood })} />
            <Num label="Screws per sq ft, steel" path="screwsPerSFSteel" value={b.screwsPerSFSteel} onChange={(screwsPerSFSteel) => set({ screwsPerSFSteel })} />
            <Num label="Screws per box" path="screwBox" value={b.screwBox} positive onChange={(screwBox) => set({ screwBox })} />
            <Num label="Box of screws ($)" path="screwBoxPrice" value={b.screwBoxPrice} onChange={(screwBoxPrice) => set({ screwBoxPrice })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Studs, plates and track ($ per foot)</div>
            {STUD_ORDER.map((s) => (
              <Num
                key={s}
                label={STUD_NAMES[s]}
                path={`studPerFt.${s}`} value={b.studPerFt[s]}
                onChange={(v) => set({ studPerFt: { ...b.studPerFt, [s]: v } })}
              />
            ))}
            <div className="pb-group-title">Insulation ($ per sq ft)</div>
            <Num label="Thermal batts" path="thermalPerSF" value={b.thermalPerSF} onChange={(thermalPerSF) => set({ thermalPerSF })} />
            <Num label="Sound batts" path="soundPerSF" value={b.soundPerSF} onChange={(soundPerSF) => set({ soundPerSF })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Taping and finishing</div>
            <Num label="Tape (ft per 1,000 sq ft)" path="tapePer1000" value={b.tapePer1000} onChange={(tapePer1000) => set({ tapePer1000 })} />
            <Num label="Tape roll (ft)" path="tapeRollFt" value={b.tapeRollFt} positive onChange={(tapeRollFt) => set({ tapeRollFt })} />
            <Num label="Tape roll ($)" path="tapeRollPrice" value={b.tapeRollPrice} onChange={(tapeRollPrice) => set({ tapeRollPrice })} />
            {LEVELS.map((l) => (
              <Num
                key={l}
                label={`Mud, Level ${l} (gal per 1,000 sq ft)`}
                path={`mudPer1000.${l}`} value={b.mudPer1000[l]}
                onChange={(v) => set({ mudPer1000: { ...b.mudPer1000, [l]: v } })}
              />
            ))}
            <Num label="Mud pail (gal)" path="mudPailGal" value={b.mudPailGal} positive onChange={(mudPailGal) => set({ mudPailGal })} />
            <Num label="Mud pail ($)" path="mudPailPrice" value={b.mudPailPrice} onChange={(mudPailPrice) => set({ mudPailPrice })} />
            <Num label="Corner bead (ft per 1,000 sq ft)" path="beadPer1000" value={b.beadPer1000} onChange={(beadPer1000) => set({ beadPer1000 })} />
            <Num label="Corner bead stick (ft)" path="beadStickFt" value={b.beadStickFt} positive onChange={(beadStickFt) => set({ beadStickFt })} />
            <Num label="Corner bead stick ($)" path="beadStickPrice" value={b.beadStickPrice} onChange={(beadStickPrice) => set({ beadStickPrice })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Acoustic ceilings ($)</div>
            <Num label="2×2 tiles per carton" path="tilesPerCarton.2x2" value={b.tilesPerCarton['2x2']} positive onChange={(v) => set({ tilesPerCarton: { ...b.tilesPerCarton, '2x2': v } })} />
            <Num label="2×2 carton" path="cartonPrice.2x2" value={b.cartonPrice['2x2']} onChange={(v) => set({ cartonPrice: { ...b.cartonPrice, '2x2': v } })} />
            <Num label="2×4 tiles per carton" path="tilesPerCarton.2x4" value={b.tilesPerCarton['2x4']} positive onChange={(v) => set({ tilesPerCarton: { ...b.tilesPerCarton, '2x4': v } })} />
            <Num label="2×4 carton" path="cartonPrice.2x4" value={b.cartonPrice['2x4']} onChange={(v) => set({ cartonPrice: { ...b.cartonPrice, '2x4': v } })} />
            <Num label="Main runner, 12 ft" path="mainPrice" value={b.mainPrice} onChange={(mainPrice) => set({ mainPrice })} />
            <Num label="Cross tee, 4 ft" path="tee4Price" value={b.tee4Price} onChange={(tee4Price) => set({ tee4Price })} />
            <Num label="Cross tee, 2 ft" path="tee2Price" value={b.tee2Price} onChange={(tee2Price) => set({ tee2Price })} />
            <Num label="Wall angle, 10 ft" path="anglePrice" value={b.anglePrice} onChange={(anglePrice) => set({ anglePrice })} />
            <Num label="Hanger wire and anchor" path="hangerPrice" value={b.hangerPrice} onChange={(hangerPrice) => set({ hangerPrice })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Production (per worker-hour)</div>
            <Num label="Frame wood walls (ft)" path="frameWoodFtHr" value={b.frameWoodFtHr} positive onChange={(frameWoodFtHr) => set({ frameWoodFtHr })} />
            <Num label="Frame steel walls (ft)" path="frameSteelFtHr" value={b.frameSteelFtHr} positive onChange={(frameSteelFtHr) => set({ frameSteelFtHr })} />
            <Num label="Hang walls (4×12 boards)" path="hangWallPerHr" value={b.hangWallPerHr} positive onChange={(hangWallPerHr) => set({ hangWallPerHr })} />
            <Num label="Hang ceilings (4×12 boards)" path="hangCeilingPerHr" value={b.hangCeilingPerHr} positive onChange={(hangCeilingPerHr) => set({ hangCeilingPerHr })} />
            {LEVELS.map((l) => (
              <Num
                key={l}
                label={`Finish Level ${l} (sq ft)`}
                path={`finishSFHr.${l}`} value={b.finishSFHr[l]}
                positive
                onChange={(v) => set({ finishSFHr: { ...b.finishSFHr, [l]: v } })}
              />
            ))}
            <Num label="Insulate (sq ft)" path="insulateSFHr" value={b.insulateSFHr} positive onChange={(insulateSFHr) => set({ insulateSFHr })} />
            <Num label="Grid and tile (sq ft)" path="gridSFHr" value={b.gridSFHr} positive onChange={(gridSFHr) => set({ gridSFHr })} />
            <div className="pb-group-title">High walls</div>
            <Num label="A high wall is over (ft)" path="high.fromFt" value={b.high.fromFt} positive onChange={(fromFt) => set({ high: { ...b.high, fromFt } })} />
            <Pct label="…takes this much longer (%)" path="high.extra" value={b.high.extra} onChange={(extra) => set({ high: { ...b.high, extra } })} title="For the whole wall: framing, board, finishing and insulation" />
            <Num label="A very high wall is over (ft)" path="high.topFt" value={b.high.topFt} positive onChange={(topFt) => set({ high: { ...b.high, topFt } })} />
            <Pct label="…takes this much longer (%)" path="high.topExtra" value={b.high.topExtra} onChange={(topExtra) => set({ high: { ...b.high, topExtra } })} title="Instead of the first one, not on top of it" />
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
