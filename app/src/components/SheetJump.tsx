import { ModalShell } from './Modals';
import type { SheetLink } from '../pdf/sheetLinks';

/** After a click on a sheet number: the way back, or both at once. */
export function BackChip(props: { from: string; beside: boolean; /** Set when the user picked this sheet for that number. */ picked?: string; onPickAgain(): void; onBack(): void; onBeside(): void; onClose(): void }) {
  return (
    <div className="back-chip" role="status">
      <button className="tool" onClick={props.onBack}>
        ← Back to {props.from}
      </button>
      {props.beside && (
        <button className="tool" onClick={props.onBeside} title="Go back, and keep this sheet beside it">
          See both
        </button>
      )}
      {props.picked && (
        <button className="tool" onClick={props.onPickAgain}>
          Not {props.picked}?
        </button>
      )}
      <button className="back-x" onClick={props.onClose} aria-label="Close" title="Stay here">
        ×
      </button>
    </div>
  );
}

/** A number that was counted, not read: never go there without saying so. */
export function CountedSheet(props: { link: SheetLink; from: string; to: string; onYes(): void; onPick(): void; onClose(): void }) {
  const { link } = props;
  return (
    <ModalShell title={`Is this sheet ${link.no}?`} onCancel={props.onClose}>
      <p className="modal-text">
        The app can’t read the number on “{props.to}”. Counting from {link.counted!.no} on “{props.from}”, it should be {link.no}.
      </p>
      <div className="modal-actions">
        <button className="tool" onClick={props.onPick}>
          Pick the right sheet
        </button>
        <button className="tool go-button" autoFocus onClick={props.onYes}>
          Take me there
        </button>
      </div>
    </ModalShell>
  );
}
