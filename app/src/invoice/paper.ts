import { createContext, useContext } from 'react';
import { EMPTY_BUSINESS, type BusinessProfile, type Province } from './business';

/** What every printed page needs: who it's from, and where the job is. */
export interface Paper {
  business: BusinessProfile;
  onBusinessChange(b: BusinessProfile): void;
  province: Province;
  onProvince(p: Province): void;
}

export const PaperContext = createContext<Paper>({
  business: EMPTY_BUSINESS,
  onBusinessChange: () => {},
  province: 'ON',
  onProvince: () => {},
});

export const usePaper = () => useContext(PaperContext);
