/* A job saved by the last released version must cost exactly the same in
 * this one, in every trade: random jobs, with random sizes, types and
 * prices, priced by both.
 *   node same-price.mjs [v0.14.1] */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const git = (...a) => execFileSync('git', a, { cwd: root, maxBuffer: 1e9 });
const tag = process.argv[2] ?? git('tag', '--sort=-v:refname').toString().trim().split('\n')[0];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-same-price-'));
fs.writeFileSync(path.join(dir, 'old.tar'), git('archive', tag, 'app/src'));
execFileSync('tar', ['-xf', 'old.tar'], { cwd: dir });
const load = async (name, src) => {
  const out = path.join(dir, `${name}.mjs`);
  execFileSync(process.execPath, [path.join(root, 'app/node_modules/esbuild/bin/esbuild'), path.join(here, 'same-price.ts'), '--bundle', '--platform=node', '--format=esm', '--log-level=error', '--loader:.json=json', '--jsx=automatic', `--alias:@app=${src}`, `--outfile=${out}`,
    "--banner:js=import{createRequire}from'module';const require=createRequire(import.meta.url);"], { stdio: 'inherit', env: { ...process.env, NODE_PATH: path.join(root, 'app/node_modules') } });
  return import(pathToFileURL(out).href);
};
const was = await load('old', path.join(dir, 'app/src'));
const now = await load('new', path.join(root, 'app/src'));

// The same random jobs every time.
let seed = 20261228;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const from = (a, b) => a + rnd() * (b - a);
const one = (list) => list[Math.floor(rnd() * list.length)];
/** Some of its numbers changed, as a user would. */
const shaken = (x, share) => {
  if (typeof x === 'number') return rnd() < share && x > 0 ? (Number.isInteger(x) ? Math.max(1, Math.round(x * from(0.4, 9))) : +(x * from(0.6, 1.8)).toFixed(3)) : x;
  if (Array.isArray(x)) return x.map((v) => shaken(v, share));
  return x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, shaken(v, share)])) : x;
};
const RUNS = ['wall', 'trim', 'tilewall', 'siding', 'gutter', 'soffit', 'eave', 'rake', 'ridge', 'hip', 'valley', 'circuit', 'homerun', 'feeder', 'lowvolt', 'coldwater', 'hotwater', 'drain', 'vent', 'gaspipe', 'footing', 'concwall', 'masonwall', 'supplyduct', 'returnduct', 'flexduct', 'exhaustduct', 'lineset', 'demowall', 'cabinets'];
const SHAPES = [undefined, 'floor', 'strip', 'roof', 'slab', 'masonface'];
const jobOf = (st) => {
  let n = 0;
  const id = () => `m${++n}`;
  const items = [];
  for (let k = Math.ceil(from(3, 45)); k > 0; k--) {
    const kind = rnd();
    if (kind < 0.62) {
      const m = from(0.5, 28);
      items.push({ id: id(), kind: 'length', purpose: one(RUNS), label: 'x', points: [{ x: 0, y: 0 }, { x: m, y: 0 }, ...(rnd() < 0.5 ? [{ x: m, y: m }] : [])], totalMeters: m, ...(rnd() < 0.7 ? { wallHeightM: from(1, 8) } : {}), createdAt: 1 });
    } else if (kind < 0.8) {
      const [a, b] = [from(1, 16), from(1, 16)];
      items.push({ id: id(), kind: 'ceiling', purpose: one(SHAPES), label: 'x', points: [{ x: 0, y: 0 }, { x: a, y: 0 }, { x: a, y: b }, { x: 0, y: b }], areaM2: a * b, perimeterM: 2 * (a + b), createdAt: 1 });
    } else if (kind < 0.88) items.push({ id: id(), kind: 'area', label: 'x', floorAreaM2: from(3, 60), perimeterM: from(8, 34), wallHeightM: from(2, 6), wallAreaM2: 0, cutouts: [], createdAt: 1 });
    else {
      const t = one(['electrical', 'plumbing', 'hvac', 'concrete']);
      const tools = { electrical: { device: one(st.electrical.devices).id }, plumbing: { fixture: one(st.plumbing.fixtures).id }, hvac: { item: one(st.hvac.items).id }, concrete: { type: one(st.concrete.pads).id } };
      items.push({ id: id(), kind: 'count', label: 'x', points: Array.from({ length: Math.ceil(from(0, 12)) }, (_, i) => ({ x: i, y: 0 })), countAs: 'none', tools: { [t]: tools[t] }, createdAt: 1 });
    }
  }
  const on = items.filter((m) => m.kind === 'area' || (m.kind === 'length' && ['wall', 'siding', 'concwall', 'masonwall'].includes(m.purpose)));
  for (let k = Math.floor(from(0, 7)); k > 0; k--) items.push({ id: id(), kind: 'opening', openType: one(['door', 'window']), label: 'x', point: { x: 0, y: 0 }, sfM2: from(0.5, 6), assignedTo: on.length && rnd() < 0.8 ? one(on).id : null, createdAt: 1 });
  return [{ pageNum: 1, items, defaultHeightM: 2.6, deduct: rnd() < 0.8 }];
};

const starters = was.starters();
const JOBS = 1500;
const off = {};
const priced = {};
for (let i = 0; i < JOBS; i++) {
  const saved = i < 100 ? starters : shaken(starters, i % 3 ? 0.15 : 0.6);
  const pages = jobOf(starters);
  const [a, b] = [was.prices(saved, pages), now.prices(saved, pages)];
  for (const t of Object.keys(a)) {
    if (a[t] > 0) priced[t] = (priced[t] ?? 0) + 1;
    if (Math.abs(a[t] - b[t]) > 0.0001 || Number.isNaN(b[t])) (off[t] ??= []).push(`job ${i}: ${a[t]} → ${b[t]}`);
  }
}
fs.rmSync(dir, { recursive: true, force: true });
for (const t of Object.keys(priced)) console.log(`${off[t] ? 'FAIL' : 'PASS'}  ${t}: ${priced[t]} jobs cost the same as in ${tag}${off[t] ? `  (${off[t].length} don't: ${off[t].slice(0, 3).join('; ')})` : ''}`);
const all = Object.keys(priced).length === 9;
console.log(all ? 'PASS  all nine trades had jobs' : 'FAIL  a trade had none');
console.log(Object.keys(off).length || !all ? '\nFAILED' : '\nALL PASS');
process.exitCode = Object.keys(off).length || !all ? 1 : 0;
