import { useState } from 'react';
import { usePaper } from '../invoice/paper';
import { useEscape } from '../useEscape';
import { amount } from '../tools/shared/lines';
import { saveWorkbook } from '../tools/shared/excel';
import { itemKey, ordered, orderPrefix, readOrder, type OrderItem, type OrderSheet } from '../tools/shared/orderList';
import Letterhead from './Letterhead';
import { EditableBlock } from './proposalParts';
import { longDay, PaperDate, PaperNumber, PaperText, saveRow, uid, Who } from './paperBits';

/** What to send a supplier: everything the job needs and not one price, so
 *  they can quote it or deliver it. */
export default function OrderList(props: { trade: string; toolId: string; projectName: string; items: readonly OrderItem[]; note?: string; backLabel: string; onBack(): void }) {
  const { projectId, saveDocPdf, fileName, showToast } = usePaper();
  const key = orderPrefix(props.toolId) + projectId;
  const [o, setO] = useState(() => readOrder(localStorage.getItem(key)));
  const set = (patch: Partial<OrderSheet>) => {
    const next = { ...o, ...patch };
    setO(next);
    saveRow(key, next, showToast);
  };
  useEscape(props.onBack);
  const going = ordered(props.items, o);
  const setExtra = (id: string, patch: Partial<OrderSheet['extra'][number]>) => set({ extra: o.extra.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const roomCells = o.room && (
    <>
      <td className="order-blank" />
      <td className="order-blank" />
    </>
  );

  const excel = () => {
    const top: [string, string][] = [['For', o.supplier], ['Deliver to', o.deliverTo], ['Needed by', longDay(o.neededBy)], ['Notes', o.notes]];
    saveWorkbook(fileName(`${props.toolId}-order-list`, 'xlsx'), [
      {
        name: 'Order list',
        widths: [56, 12, 14, 14, 14],
        rows: [
          [`${props.trade} order list: ${props.projectName}`],
          ...top.filter(([, v]) => v),
          [],
          ['Item', 'Quantity', 'Unit', ...(o.room ? ['Price each', 'Total'] : [])],
          ...going.map((i) => [i.item, +i.qty.toFixed(2), i.unit]),
        ],
      },
    ]);
    showToast('Excel file ready. Choose where to save it.');
  };
  const copy = () => {
    const lines = [
      `Order list: ${props.projectName}`,
      ...(o.deliverTo ? [`Deliver to: ${o.deliverTo}`] : []),
      ...(o.neededBy ? [`Needed by: ${longDay(o.neededBy)}`] : []),
      '',
      ...going.map((i) => `${amount(i.qty)} ${i.unit}  ${i.item}`),
      ...(o.notes ? ['', o.notes] : []),
    ];
    navigator.clipboard.writeText(lines.join('\n')).then(
      () => showToast('List copied. Paste it in an email or a text.'),
      () => showToast('Couldn’t copy the list. Try the PDF.'),
    );
  };

  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal" role="dialog" aria-label={`${props.trade} order list`}>
        <div className="invoice-doc proposal-doc walls-estimate">
          <Letterhead title="ORDER LIST" />
          <Who
            rows={[
              ['For', <PaperText key="s" label="Supplier" placeholder="Your supplier" value={o.supplier} onChange={(supplier) => set({ supplier })} />],
              ['Job', props.projectName],
              ['Deliver to', <PaperText key="d" label="Deliver to" placeholder="Address, or “pick up”" value={o.deliverTo} onChange={(deliverTo) => set({ deliverTo })} />],
              ['Needed by', <PaperDate key="n" label="Needed by" value={o.neededBy} none="To be confirmed" onChange={(neededBy) => set({ neededBy })} />],
            ]}
          />
          <p className="we-note no-print">
            No prices on this page. Untick what you already have, and change an amount to order more. If your supplier’s prices are different from yours, put theirs in your prices and the job works itself out again.
          </p>

          <table className="inv-table we-table order-table" aria-label="Order list">
            <thead>
              <tr>
                <th className="no-print" aria-label="Order it" />
                <th>Item</th>
                <th className="inv-right">Quantity</th>
                <th>Unit</th>
                {o.room && <th className="inv-right">Price each</th>}
                {o.room && <th className="inv-right">Total</th>}
              </tr>
            </thead>
            <tbody>
              {props.items.map((i) => {
                const k = itemKey(i);
                const off = o.off.includes(k);
                const changed = o.qty[k] !== undefined && Math.abs(o.qty[k] - i.qty) > 0.005;
                return (
                  <tr key={k} className={off ? 'order-off no-print' : ''}>
                    <td className="no-print">
                      <input type="checkbox" aria-label={`Order ${i.item}`} checked={!off} onChange={(e) => set({ off: e.target.checked ? o.off.filter((x) => x !== k) : [...o.off, k] })} />
                    </td>
                    <td>{i.item}</td>
                    <td className="inv-right">
                      <PaperNumber
                        label={`How many: ${i.item}`}
                        value={o.qty[k] ?? i.qty}
                        onChange={(v) => {
                          const { [k]: _was, ...rest } = o.qty;
                          set({ qty: v === null || Math.abs(v - i.qty) < 0.005 ? rest : { ...rest, [k]: v } });
                        }}
                      />
                      {changed && <div className="we-dim no-print">the job needs {amount(i.qty)}</div>}
                    </td>
                    <td>{i.unit}</td>
                    {roomCells}
                  </tr>
                );
              })}
              {o.extra.map((x) => (
                <tr key={x.id} className={x.item.trim() && x.qty > 0 ? '' : 'no-print'}>
                  <td className="no-print">
                    <button className="inv-row-del" title="Remove" aria-label={`Remove ${x.item || 'this line'}`} onClick={() => set({ extra: o.extra.filter((y) => y.id !== x.id) })}>
                      ✕
                    </button>
                  </td>
                  <td>
                    <PaperText wide label="Another item" placeholder="What else you need" value={x.item} onChange={(item) => setExtra(x.id, { item })} />
                  </td>
                  <td className="inv-right">
                    <PaperNumber label="How many of it" value={x.qty || null} onChange={(v) => setExtra(x.id, { qty: v ?? 0 })} />
                  </td>
                  <td>
                    <PaperText label="Its unit" placeholder="pcs" value={x.unit} onChange={(unit) => setExtra(x.id, { unit })} />
                  </td>
                  {roomCells}
                </tr>
              ))}
            </tbody>
          </table>
          <button className="prop-add" onClick={() => set({ extra: [...o.extra, { id: uid(), item: '', qty: 0, unit: '' }] })}>
            + Add an item
          </button>
          <label className="prop-toggle">
            <input type="checkbox" checked={o.room} onChange={(e) => set({ room: e.target.checked })} /> Leave room for the supplier to write their prices
          </label>
          {props.note && <p className="we-note no-print">{props.note}</p>}
          <h3 className={o.notes ? 'prop-h' : 'prop-h crew-no-notes'}>Notes</h3>
          <EditableBlock className="wo-notes" label="Notes for the supplier" placeholder="Click to add notes: gate code, where to drop it, who to call…" value={o.notes} onChange={(notes) => set({ notes })} />
        </div>
        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onBack}>
            {props.backLabel}
          </button>
          <button className="tool" disabled={!going.length} title="As text, for an email or a text message" onClick={copy}>
            Copy the list
          </button>
          <button className="tool" disabled={!going.length} onClick={excel}>
            Excel
          </button>
          <button className="tool go-button" disabled={!going.length} onClick={() => void saveDocPdf(`${props.toolId}-order-list`, 'Order list')}>
            Save as PDF
          </button>
        </div>
      </div>
    </div>
  );
}
