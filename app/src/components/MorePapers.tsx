import { useEffect, useRef, useState } from 'react';
import { usePaper, type PaperKind } from '../invoice/paper';

/** What comes after the price, on every trade's own copy: the list for the
 *  supplier, changes to the job, and what it really cost. */
export default function MorePapers(props: { toolId: string; disabled: boolean; /** Has materials of its own to order. */ order?: boolean }) {
  const { projectId, openPaper } = usePaper();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // Esc closes the menu, not the window under it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setOpen(false);
    };
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onDown);
    };
  }, [open]);
  const item = (kind: PaperKind, label: string, title: string) => (
    <button type="button" title={title} onClick={() => openPaper(kind, props.toolId)}>
      {label}
    </button>
  );
  return (
    <div className="fit-wrap more-papers" ref={ref}>
      <button className="tool" disabled={props.disabled || !projectId} aria-expanded={open} title="Order list, change orders and what the job really cost" onClick={() => setOpen((v) => !v)}>
        More ▾
      </button>
      {open && (
        <div className="fit-menu">
          {props.order && item('order', 'Order list…', 'Everything to buy, with no prices, to send to your supplier')}
          {item('changes', 'Change orders…', 'Extra work after the bid, with its own price and a place to sign')}
          {item('real', 'Real cost…', 'After the job: what it really cost, next to what you priced')}
        </div>
      )}
    </div>
  );
}
