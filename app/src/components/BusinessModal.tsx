import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PROV_TAX, PROVINCES, type BusinessProfile, type Province } from '../invoice/business';
import { readLogo } from '../invoice/logo';
import { usePaper } from '../invoice/paper';
import { useEscape } from '../useEscape';

function Text(props: { label: string; value: string; placeholder?: string; onChange(v: string): void }) {
  return (
    <label className="pb-field pb-text">
      <span>{props.label}</span>
      <input type="text" value={props.value} placeholder={props.placeholder} onChange={(e) => props.onChange(e.target.value)} />
    </label>
  );
}

function LogoField(props: { value: string; onChange(v: string): void }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      props.onChange(await readLogo(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t read that picture. Try another one.');
    }
  };
  return (
    <div className="biz-logo">
      <div className="biz-logo-box">{props.value ? <img src={props.value} alt="Your logo" /> : <span>No logo yet</span>}</div>
      <div>
        <div className="biz-logo-actions">
          <button type="button" className="tool" onClick={() => input.current?.click()}>
            {props.value ? 'Change logo…' : 'Add your logo…'}
          </button>
          {props.value && (
            <button type="button" className="tool" onClick={() => props.onChange('')}>
              Remove logo
            </button>
          )}
        </div>
        <p className="pb-sub">A PNG or JPG. It stays on this computer.</p>
        {error && (
          <p className="biz-logo-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <input
        ref={input}
        type="file"
        aria-label="Logo picture"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        hidden
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}

/** Who your paperwork is from. */
export function BusinessFields(props: { business: BusinessProfile; onChange(b: BusinessProfile): void }) {
  const biz = props.business;
  // The picture is read after a moment: it goes onto what's typed by then.
  const latest = useRef(props);
  latest.current = props;
  const set = (patch: Partial<BusinessProfile>) => latest.current.onChange({ ...latest.current.business, ...patch });
  return (
    <>
      <LogoField value={biz.logo} onChange={(logo) => set({ logo })} />
      <div className="pb-business-grid">
        <Text label="Business name" value={biz.name} placeholder="Smith Contracting Ltd." onChange={(v) => set({ name: v })} />
        <Text label="GST/HST number" value={biz.taxNumber} placeholder="123456789 RT0001" onChange={(v) => set({ taxNumber: v })} />
        <Text label="Address" value={biz.address} placeholder="12 Main St, Toronto ON M1M 1M1" onChange={(v) => set({ address: v })} />
        <label className="pb-field pb-text">
          <span>Province</span>
          <select value={biz.province} onChange={(e) => set({ province: e.target.value as Province })}>
            {PROVINCES.map(([p, name]) => (
              <option key={p} value={p}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <Text label="Phone" value={biz.phone} placeholder="416-555-0100" onChange={(v) => set({ phone: v })} />
        {PROV_TAX[biz.province] && (
          <Text label={`${PROV_TAX[biz.province]} number`} value={biz.provTaxNumber} onChange={(v) => set({ provTaxNumber: v })} />
        )}
        <Text label="Email" value={biz.email} placeholder="you@yourbusiness.ca" onChange={(v) => set({ email: v })} />
      </div>
    </>
  );
}

/** Your business, opened from the top of any paperwork. */
export default function BusinessModal(props: { onClose(): void }) {
  const { business, onBusinessChange } = usePaper();
  useEscape(props.onClose);
  // Beside the paperwork, not inside it, so it never prints with it.
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal biz-modal" role="dialog" aria-label="Your business">
        <div className="modal-title">
          Your business <span className="pb-sub">saved on this computer</span>
        </div>
        <p className="pb-sub">Goes at the top of your invoices, proposals and estimates, for every trade. Other invoices you’ve already made keep the name and address they have.</p>
        <BusinessFields business={business} onChange={onBusinessChange} />
        <div className="modal-actions">
          <button className="tool go-button" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>,
    document.querySelector('.app') ?? document.body,
  );
}
