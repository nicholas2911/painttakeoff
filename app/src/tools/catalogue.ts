/**
 * Every trade the Tool Box plans to have, in build order (TOOLBOX-PLAN.md,
 * "Build order"). Built tools come from the registry; the rest are shown as
 * "coming" on Home, the welcome screen and the Tools page.
 */
import { TOOLS } from './registry';

export interface ToolCard {
  id: string;
  name: string;
  /** One line on what it does. */
  blurb: string;
  /** Built into this copy of the app (can be switched on). */
  built: boolean;
}

const PLANNED: readonly Omit<ToolCard, 'built'>[] = [
  { id: 'paint', name: 'Paint', blurb: '' },
  { id: 'walls', name: 'Walls & Ceilings', blurb: 'Uses the walls you already measured: board, studs, mud and tape.' },
  { id: 'flooring', name: 'Flooring & Tile', blurb: 'Room floors, finish codes, waste, seams and base.' },
  { id: 'gc', name: 'General Contractor', blurb: 'Rolls the interior trades into one bid.' },
  { id: 'exterior', name: 'Exterior', blurb: 'Siding, gutters and roofing by pitch.' },
  { id: 'electrical', name: 'Electrical', blurb: 'Device counts and wire runs.' },
  { id: 'plumbing', name: 'Plumbing', blurb: 'Fixtures and pipe by size.' },
  { id: 'concrete', name: 'Concrete & Masonry', blurb: 'Volumes, forms, rebar and block.' },
  { id: 'hvac', name: 'HVAC', blurb: 'Equipment counts, duct and pipe.' },
];

/** Every planned trade, built ones carrying their own name and blurb. */
export function catalogue(): ToolCard[] {
  return PLANNED.map((p) => {
    const t = TOOLS.find((x) => x.id === p.id);
    return t ? { id: t.id, name: t.name, blurb: t.blurb, built: true } : { ...p, built: false };
  });
}
