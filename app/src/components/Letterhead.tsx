import { useState } from 'react';
import { taxNumberLines } from '../invoice/business';
import { usePaper } from '../invoice/paper';
import BusinessModal from './BusinessModal';

/** Your logo, or a box to add one (the box never prints). */
export function LogoSlot() {
  const { business } = usePaper();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={business.logo ? 'inv-logo' : 'inv-logo-slot'}
        title={business.logo ? 'Change your logo or business info' : 'Goes on all your paperwork'}
        onClick={() => setOpen(true)}
      >
        {business.logo ? <img src={business.logo} alt="Your logo" /> : 'Add your logo'}
      </button>
      {open && <BusinessModal onClose={() => setOpen(false)} />}
    </>
  );
}

/** The top of a printed page: your logo and business, what it is, the date. */
export default function Letterhead(props: {
  title: string;
  /** Name and phone only (your own copy, the crew's). */
  short?: boolean;
  /** Its own date; today when left out. */
  date?: string;
}) {
  const { business: b } = usePaper();
  const [open, setOpen] = useState(false);
  const today = props.date || new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  return (
    <div className="inv-header">
      <LogoSlot />
      <div className="inv-from">
        {b.name ? (
          <div className="inv-company">{b.name}</div>
        ) : (
          <button type="button" className="inv-company inv-company-add" onClick={() => setOpen(true)}>
            Add your business name
          </button>
        )}
        {open && <BusinessModal onClose={() => setOpen(false)} />}
        {props.short ? (
          b.phone && <div className="inv-from-line">{b.phone}</div>
        ) : (
          <>
            {b.address && <div className="inv-from-line">{b.address}</div>}
            {(b.phone || b.email) && <div className="inv-from-line">{[b.phone, b.email].filter(Boolean).join(' · ')}</div>}
            {taxNumberLines(b).map((x) => (
              <div className="inv-from-line" key={x}>
                {x}
              </div>
            ))}
          </>
        )}
      </div>
      <div className="inv-meta">
        <div className="inv-title">{props.title}</div>
        <div className="inv-meta-row">
          <span>Date</span>
          <span>{today}</span>
        </div>
      </div>
    </div>
  );
}
