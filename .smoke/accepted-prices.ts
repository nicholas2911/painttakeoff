/* The storage rows of someone who has accepted every starting price, for
 * browser.mjs.   node ts-run.mjs accepted-prices.ts   writes them again. */
import fs from 'node:fs';
import { bookAsks, itemAsks, itemAt, type ItemKit } from '../app/src/tools/shared/mine';
import type { RateGroup } from '../app/src/tools/shared/rates';
import * as el from '../app/src/tools/electrical/asks';
import * as pl from '../app/src/tools/plumbing/asks';
import * as hv from '../app/src/tools/hvac/asks';
import * as co from '../app/src/tools/concrete/asks';
import * as ex from '../app/src/tools/exterior/asks';
import * as fl from '../app/src/tools/flooring/asks';
import * as wa from '../app/src/tools/walls/asks';
import * as pa from '../app/src/tools/paint/asks';
import * as gc from '../app/src/tools/gc/asks';
import { GROUPS as elG } from '../app/src/tools/electrical/views/ElectricalRatesModal';
import { GROUPS as plG } from '../app/src/tools/plumbing/views/PlumbingRatesModal';
import { GROUPS as hvG } from '../app/src/tools/hvac/views/HvacRatesModal';
import { GROUPS as coG } from '../app/src/tools/concrete/views/ConcreteRatesModal';
import { GROUPS as exG } from '../app/src/tools/exterior/views/ExteriorRatesModal';

const books: Record<string, [readonly RateGroup[], readonly string[]]> = {
  paint: [pa.GROUPS, []], walls: [wa.GROUPS, []], flooring: [fl.GROUPS, []], gc: [gc.GROUPS, []],
  electrical: [elG, el.STANDARD], plumbing: [plG, pl.STANDARD], hvac: [hvG, hv.STANDARD], concrete: [coG, co.STANDARD], exterior: [exG, ex.STANDARD],
};
const rows: Record<string, string> = {};
for (const [tool, [groups, standard]] of Object.entries(books)) rows[`pt:v1:mine:${tool}`] = JSON.stringify(bookAsks(groups, standard).map((a) => a.path));
for (const kit of [el.KIT, pl.KIT, hv.KIT, co.KIT, ex.KIT, fl.KIT] as ItemKit<object>[]) {
  const job = kit.starter();
  rows[`pt:v1:usualitems:${kit.tool}`] = JSON.stringify(Object.fromEntries(itemAsks(job, kit.specs).map((a) => [a.path, itemAt(job, a.path)])));
}
fs.writeFileSync('accepted-prices.json', JSON.stringify(rows, null, 1) + '\n');
console.log(Object.entries(rows).map(([k, v]) => `${k} ${JSON.parse(v).length ?? Object.keys(JSON.parse(v)).length}`).join('\n'));
