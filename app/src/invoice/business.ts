/**
 * Your business: who the quote / invoice / proposal is FROM. Saved on this
 * computer like the Price Book. The project's own "company" field is the
 * client (who it's billed TO).
 */
import type { TaxRow } from './invoiceModel';

export type Province = 'ON' | 'QC' | 'NS' | 'NB' | 'NL' | 'PE' | 'MB' | 'SK' | 'AB' | 'BC' | 'YT' | 'NT' | 'NU';

export interface BusinessProfile {
  name: string;
  /** Street, city, postal code — free text, one or more lines. */
  address: string;
  phone: string;
  email: string;
  /** GST/HST registration number, e.g. 123456789 RT0001. Printed on
   *  invoices when set (CRA requires it on invoices from registrants). */
  taxNumber: string;
  /** The province's own number (QST, PST or RST), where there is one. */
  provTaxNumber: string;
  province: Province;
  /** Your logo as a data: address, or empty. */
  logo: string;
}

/** Provinces with their own sales tax, and what they call it. */
export const PROV_TAX: Partial<Record<Province, string>> = { QC: 'QST', SK: 'PST', BC: 'PST', MB: 'RST' };

/** The tax numbers as printed. */
export function taxNumberLines(b: Pick<BusinessProfile, 'taxNumber' | 'provTaxNumber' | 'province'>): string[] {
  const own = PROV_TAX[b.province];
  return [
    ...(b.taxNumber ? [`GST/HST no. ${b.taxNumber}`] : []),
    ...(own && b.provTaxNumber ? [`${own} no. ${b.provTaxNumber}`] : []),
  ];
}

/** The top of an invoice, as it's made from your business. */
export function invoiceHeader(b: BusinessProfile) {
  return {
    fromCompany: b.name,
    fromDetails: [b.address, [b.phone, b.email].filter(Boolean).join(' · ')].filter(Boolean).join('\n'),
    taxNumber: b.taxNumber,
    provTaxNumber: taxNumberLines({ ...b, taxNumber: '' })[0],
  };
}

export const PROVINCES: [Province, string][] = [
  ['ON', 'Ontario'],
  ['QC', 'Quebec'],
  ['NS', 'Nova Scotia'],
  ['NB', 'New Brunswick'],
  ['NL', 'Newfoundland and Labrador'],
  ['PE', 'Prince Edward Island'],
  ['MB', 'Manitoba'],
  ['SK', 'Saskatchewan'],
  ['AB', 'Alberta'],
  ['BC', 'British Columbia'],
  ['YT', 'Yukon'],
  ['NT', 'Northwest Territories'],
  ['NU', 'Nunavut'],
];

/** Trades whose work Manitoba taxes as goods, not as part of the building
 *  (its Bulletins 005 and 031: mechanical and electrical systems), so the
 *  7% is charged to the customer. */
const MECHANICAL = ['electrical', 'plumbing', 'hvac'];

/**
 * Starting tax rows by the province the JOB is in: work on a building is
 * taxed where the building is, not where the contractor is (CRA memorandum
 * 3-3-6-1). Rates as of 2026: HST ON 13%, NS 14% since Apr 2025, NB/NL/PE
 * 15%; GST 5% elsewhere. Provincial sales taxes are included where the
 * contractor charges them (QC QST, SK PST, and MB RST for mechanical and
 * electrical trades) and added switched OFF where the contractor pays them
 * on materials instead (BC PST, MB RST) — every row stays editable on the
 * invoice.
 */
export function taxRowsFor(province: Province, tool = ''): TaxRow[] {
  switch (province) {
    case 'ON':
      return [{ label: 'HST', rate: 0.13, on: true }];
    case 'NS':
      return [{ label: 'HST', rate: 0.14, on: true }];
    case 'NB':
    case 'NL':
    case 'PE':
      return [{ label: 'HST', rate: 0.15, on: true }];
    case 'QC':
      return [
        { label: 'GST', rate: 0.05, on: true },
        { label: 'QST', rate: 0.09975, on: true },
      ];
    case 'SK':
      return [
        { label: 'GST', rate: 0.05, on: true },
        { label: 'PST', rate: 0.06, on: true },
      ];
    case 'BC':
      return [
        { label: 'GST', rate: 0.05, on: true },
        { label: 'PST', rate: 0.07, on: false },
      ];
    case 'MB':
      return [
        { label: 'GST', rate: 0.05, on: true },
        { label: 'RST', rate: 0.07, on: MECHANICAL.includes(tool) },
      ];
    default:
      return [{ label: 'GST', rate: 0.05, on: true }];
  }
}

const KEY = 'pt:v1:business';

export const EMPTY_BUSINESS: BusinessProfile = {
  name: '',
  address: '',
  phone: '',
  email: '',
  taxNumber: '',
  provTaxNumber: '',
  province: 'ON',
  logo: '',
};

export function loadBusiness(): BusinessProfile {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const b = JSON.parse(raw);
      const province = PROVINCES.some(([p]) => p === b.province) ? b.province : 'ON';
      return { ...EMPTY_BUSINESS, ...b, province };
    }
  } catch {
    /* fall through */
  }
  return { ...EMPTY_BUSINESS };
}

export function saveBusiness(b: BusinessProfile): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    /* non-fatal */
  }
}
