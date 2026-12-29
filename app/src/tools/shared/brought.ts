/** Permits, cranes and extra charges are costs, not things to bring or order. */
export const isBrought = (i: { item: string; unit: string }): boolean => !(i.unit === 'lot' && !/fittings|couplings/.test(i.item)) && !/^(Testing and balancing|Concrete pump|Dump fees|Winter handling)/.test(i.item);
