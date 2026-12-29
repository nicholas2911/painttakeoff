import { useState } from 'react';
import { localDay } from '../dates';
import { taxRowsFor } from '../invoice/business';
import { ratePct, taxOn } from '../invoice/invoiceModel';
import { usePaper } from '../invoice/paper';
import { fmtMoney } from '../money';
import {
  agreedBefore, approvedTotal, CHANGE_STATUSES, changePrice, changesPrefix, isSettled, loadChanges, statusName, unpriced, waitingTotal, withChangeStatus,
  type Change, type ChangeLine, type Changes, type ChangeStatus,
} from '../tools/shared/changeOrders';
import { round2 } from '../tools/shared/lines';
import { useEscape } from '../useEscape';
import JobProvince from './JobProvince';
import Letterhead from './Letterhead';
import { longDay, PaperNumber, PaperText, PrintAs, saveRow, uid, Who } from './paperBits';
import { EditableBlock, SignBlock } from './proposalParts';

/** "+$500.00", "−$200.00" */
export const signed = (x: number) => (x > 0 ? `+${fmtMoney(x)}` : fmtMoney(x));
const day = (t: number) => new Date(t).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' });

interface Props {
  trade: string;
  toolId: string;
  projectName: string;
  client: string;
  /** The job's price: as it was sent, or as it is now. */
  price: number;
  taxExempt: boolean;
  backLabel: string;
  onBack(): void;
}

/** Work added or taken off after the bid: the list, and each one's page for
 *  the client to sign. */
export default function ChangeOrders(props: Props) {
  const { projectId, showToast } = usePaper();
  // The price at the start is kept from the first change on.
  const [saved, setSaved] = useState(() => loadChanges(props.toolId, projectId));
  const all: Changes = saved ?? { base: props.price, next: 1, list: [] };
  const [openId, setOpenId] = useState<string | null>(null);
  const save = (next: Changes) => {
    setSaved(next);
    saveRow(changesPrefix(props.toolId) + projectId, next, showToast);
  };
  const open = all.list.find((c) => c.id === openId);
  useEscape(() => (open ? setOpenId(null) : props.onBack()));
  const edit = (id: string, change: (c: Change) => Change) => save({ ...all, list: all.list.map((c) => (c.id === id ? change(c) : c)) });

  if (open) return <ChangePage {...props} all={all} change={open} onChange={(f) => edit(open.id, f)} onBack={() => setOpenId(null)} />;

  const add = () => {
    const c: Change = { id: uid(), no: all.next, date: localDay(new Date()), status: 'draft', why: '', lines: [{ id: uid(), text: '', qty: '', price: null }] };
    save({ ...all, next: all.next + 1, list: [...all.list, c] });
    setOpenId(c.id);
  };
  const waiting = waitingTotal(all);
  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal" role="dialog" aria-label={`${props.trade} change orders`}>
        <div className="invoice-doc proposal-doc walls-estimate">
          <Letterhead title="CHANGES" short />
          <Who rows={[['Project', props.projectName], ['For', props.client], ['Work', props.trade]]} />
          <p className="we-note">When the client asks for more (or less) after you’ve agreed on a price, write it here. Each change gets its own page to sign, so nobody argues about it at the end.</p>
          {all.list.length > 0 && (
            <table className="inv-table we-table" aria-label="Change orders">
              <thead>
                <tr>
                  <th>No.</th>
                  <th>What</th>
                  <th>Where it stands</th>
                  <th className="inv-right">Price</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {all.list.map((c) => (
                  <tr key={c.id}>
                    <td>{c.no}</td>
                    <td>
                      <button className="unit-switch change-open" onClick={() => setOpenId(c.id)}>
                        {c.lines.map((l) => l.text.trim()).filter(Boolean).join(', ') || 'Nothing written yet'}
                      </button>
                    </td>
                    <td>
                      {statusName(c.status)}
                      {isSettled(c) && c.answeredOn && <div className="we-dim">{day(c.answeredOn)}</div>}
                    </td>
                    <td className="inv-right">
                      {signed(changePrice(c))}
                      {unpriced(c) > 0 && <div className="we-dim">not all priced</div>}
                    </td>
                    <td className="inv-right">
                      {c.status === 'draft' && (
                        <button className="inv-row-del" title="Remove" aria-label={`Remove change order ${c.no}`} onClick={() => save({ ...all, list: all.list.filter((x) => x.id !== c.id) })}>
                          ✕
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <button className="tool inv-add-line" onClick={add}>
            + New change order
          </button>
          <table className="inv-table we-table" aria-label="The price with its changes">
            <tbody>
              <tr>
                <td>Price agreed at the start, before tax</td>
                <td className="inv-right">
                  <PaperNumber money label="Price agreed at the start" value={all.base} onChange={(v) => save({ ...all, base: v ?? props.price })} />
                </td>
              </tr>
              <tr>
                <td>Approved changes</td>
                <td className="inv-right" data-testid="changes-approved">{signed(approvedTotal(all))}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="we-total">
                <td>Price now, before tax</td>
                <td className="inv-right" data-testid="changes-now">{fmtMoney(round2(all.base + approvedTotal(all)))}</td>
              </tr>
            </tfoot>
          </table>
          {waiting !== 0 && <p className="we-note">Waiting for an answer: {signed(waiting)}. Not in the price until it’s approved.</p>}
          <p className="we-note">Approved changes go on the invoice and into Real cost by themselves.</p>
        </div>
        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onBack}>
            {props.backLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function ChangePage(props: Props & { all: Changes; change: Change; onChange(f: (c: Change) => Change): void }) {
  const { province, onProvince, saveDocPdf } = usePaper();
  const { change: c, all } = props;
  const locked = isSettled(c);
  const set = (patch: Partial<Change>) => props.onChange((x) => ({ ...x, ...patch }));
  const setLine = (id: string, patch: Partial<ChangeLine>) => set({ lines: c.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const this_ = changePrice(c);
  const before = agreedBefore(all, c);
  const now = round2(all.base + before + this_);
  const taxes = props.taxExempt ? [] : taxRowsFor(province, props.toolId).filter((r) => r.on).map((r) => ({ label: `${r.label} (${ratePct(r.rate)})`, amount: taxOn(now, r.rate) }));
  const total = round2(now + taxes.reduce((s, t) => s + t.amount, 0));
  const blank = c.lines.filter((l) => !l.text.trim()).length;
  const noPrice = unpriced(c);
  const ready = c.lines.length > 0 && !blank && !noPrice;

  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal" role="dialog" aria-label={`Change order ${c.no}`}>
        <div className="invoice-doc proposal-doc walls-estimate">
          <Letterhead title="CHANGE ORDER" date={longDay(c.date)} />
          <Who rows={[['Change order', `No. ${c.no}`], ['For', props.client], ['Project', props.projectName], ['Work', props.trade]]} />

          <div className="change-mine no-print">
            <strong>Only you see this part.</strong>
            <label>
              Where it stands{' '}
              <select aria-label="Where it stands" value={c.status} onChange={(e) => props.onChange((x) => withChangeStatus(x, e.target.value as ChangeStatus, Date.now()))}>
                {CHANGE_STATUSES.map(([id, label]) => (
                  <option key={id} value={id} disabled={!ready && id !== 'draft' && id !== c.status}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label title="Used in Real cost, to compare the whole job. Leave it empty if you don’t know.">
              What it should cost you <PaperNumber money label="What it should cost you" placeholder="if you know" value={c.cost ?? null} onChange={(v) => props.onChange(({ cost: _was, ...x }) => (v === null ? x : { ...x, cost: v }))} />
            </label>
            {locked ? (
              <span>
                {statusName(c.status)} on {day(c.answeredOn ?? Date.now())}, so it stays as it was. Set it back to “Working on it” to change it.
              </span>
            ) : (
              !ready && <span>Write what each line is and its price, then you can send it.</span>
            )}
          </div>

          <h3 className={c.why ? 'prop-h' : 'prop-h crew-no-notes'}>What changed, and why</h3>
          {locked ? (
            <p>{c.why}</p>
          ) : (
            <EditableBlock className="wo-notes" label="What changed, and why" placeholder="Click to write it: “Owner asked for a second bathroom sink on March 3.”" value={c.why} onChange={(why) => set({ why })} />
          )}

          <table className="inv-table we-table change-table" aria-label="The change">
            <thead>
              <tr>
                <th>The work</th>
                <th>Quantity</th>
                <th className="inv-right">Price</th>
                {!locked && <th className="no-print" />}
              </tr>
            </thead>
            <tbody>
              {c.lines.map((l, i) => (
                <tr key={l.id}>
                  {locked ? (
                    <>
                      <td>{l.text}</td>
                      <td>{l.qty}</td>
                      <td className="inv-right">{signed((l.price ?? 0) * (l.off ? -1 : 1))}</td>
                    </>
                  ) : (
                    <>
                      <td>
                        <PaperText wide label={`Work ${i + 1}`} placeholder="e.g. Add 4 pot lights in the kitchen" value={l.text} onChange={(text) => setLine(l.id, { text })} />
                      </td>
                      <td>
                        <PaperText label={`Quantity ${i + 1}`} value={l.qty} onChange={(qty) => setLine(l.id, { qty })} />
                      </td>
                      <td className="inv-right">
                        <PrintAs text={signed((l.price ?? 0) * (l.off ? -1 : 1))}>
                          <span className="change-price">
                            <select aria-label={`Add or take off ${i + 1}`} value={l.off ? 'off' : 'add'} onChange={(e) => setLine(l.id, { off: e.target.value === 'off' ? true : undefined })}>
                              <option value="add">Add</option>
                              <option value="off">Take off</option>
                            </select>
                            <PaperNumber money label={`Price ${i + 1}`} value={l.price} onChange={(price) => setLine(l.id, { price })} />
                          </span>
                        </PrintAs>
                      </td>
                      <td className="inv-right no-print">
                        {c.lines.length > 1 && (
                          <button className="inv-row-del" title="Remove" aria-label={`Remove line ${i + 1}`} onClick={() => set({ lines: c.lines.filter((x) => x.id !== l.id) })}>
                            ✕
                          </button>
                        )}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!locked && (
            <button className="prop-add" onClick={() => set({ lines: [...c.lines, { id: uid(), text: '', qty: '', price: null }] })}>
              + Add a line
            </button>
          )}
          <p className={c.days ? '' : 'no-print'}>
            {locked ? (
              c.days ? `Adds ${c.days} ${c.days === 1 ? 'day' : 'days'} to the job.` : null
            ) : (
              <PrintAs text={`Adds ${c.days} ${c.days === 1 ? 'day' : 'days'} to the job.`}>
                Adds <PaperNumber label="Days it adds" value={c.days ?? null} placeholder="0" onChange={(v) => props.onChange(({ days: _was, ...x }) => (v ? { ...x, days: v } : x))} /> days to the job
              </PrintAs>
            )}
          </p>
          {!props.taxExempt && !locked && <JobProvince value={province} onChange={onProvince} />}

          <table className="inv-table we-table" aria-label="The new price">
            <tbody>
              <tr>
                <td>Price agreed at the start</td>
                <td className="inv-right">{fmtMoney(all.base)}</td>
              </tr>
              {before !== 0 && (
                <tr>
                  <td>Changes approved before this one</td>
                  <td className="inv-right">{signed(before)}</td>
                </tr>
              )}
              <tr>
                <td>
                  <strong>This change</strong>
                </td>
                <td className="inv-right" data-testid="change-this">
                  <strong>{signed(this_)}</strong>
                </td>
              </tr>
              <tr className="we-sub">
                <td>New price before tax</td>
                <td className="inv-right" data-testid="change-new">{fmtMoney(now)}</td>
              </tr>
              {taxes.map((t) => (
                <tr className="we-sub" key={t.label}>
                  <td>{t.label}</td>
                  <td className="inv-right">{fmtMoney(t.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="we-total">
                <td>{taxes.length ? 'New total' : 'New total (no sales tax)'}</td>
                <td className="inv-right" data-testid="change-total">{fmtMoney(total)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="we-note">Please sign to approve this change. The rest of the job stays as agreed.</p>
          <SignBlock who="Approved by (client)" />
        </div>
        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onBack}>
            All changes
          </button>
          {c.status === 'draft' && (
            <button className="tool" disabled={!ready} onClick={() => props.onChange((x) => withChangeStatus(x, 'sent', Date.now()))}>
              Mark as sent
            </button>
          )}
          {c.status === 'sent' && (
            <button className="tool" disabled={!ready} title="They said yes: it goes in the price, on the invoice and into Real cost" onClick={() => props.onChange((x) => withChangeStatus(x, 'yes', Date.now()))}>
              They approved it
            </button>
          )}
          <button className="tool go-button" disabled={!ready} onClick={() => void saveDocPdf(`${props.toolId}-change-order-${c.no}`, `Change order ${c.no}`)}>
            Save as PDF
          </button>
        </div>
      </div>
    </div>
  );
}
