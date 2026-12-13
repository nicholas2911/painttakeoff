/* Every corpus page: dimension-string verdict vs the page's written scale
 * note. Disagreements are either a wrong note (half-size print, wrong
 * viewport) or a wrong dimension verdict — listed for checking.
 * node ts-run.mjs bench/dim-survey.ts */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkScaleWithDimensions } from '../../app/src/pdf/dimensionCheck';
import { readScaleNote } from '../../app/src/pdf/scaleNotes';

const CORPUS = path.resolve(process.cwd(), '../sample-plans/corpus');
const legacy = pathToFileURL(path.resolve(process.cwd(), '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href;
const { getDocument } = await import(/* @vite-ignore */ legacy);
const PPM1 = 72 / 0.0254;
let pages = 0, verdicts = 0, agree = 0, disagree = 0, noNote = 0;
let tMax = 0;
for (const file of fs.readdirSync(CORPUS).filter((f) => f.endsWith('.pdf'))) {
  let doc: any;
  try { doc = await getDocument({ data: new Uint8Array(fs.readFileSync(path.join(CORPUS, file))), verbosity: 0, isEvalSupported: false }).promise; } catch { console.log(`skip ${file} (unreadable)`); continue; }
  for (let p = 1; p <= Math.min(doc.numPages, 25); p++) {
    const page = await doc.getPage(p);
    pages++;
    const t0 = performance.now();
    const chk = await checkScaleWithDimensions(page);
    tMax = Math.max(tMax, performance.now() - t0);
    page.cleanup();
    if (!chk) continue;
    verdicts++;
    const ratio = PPM1 / chk.pointsPerMeter;
    const note = await readScaleNote(page);
    const tag = !note ? 'NO NOTE' : Math.abs(note.ratio / ratio - 1) <= 0.04 ? 'agree' : 'DISAGREE';
    if (tag === 'agree') agree++; else if (tag === 'DISAGREE') disagree++; else noNote++;
    console.log(`${tag.padEnd(8)} ${file} p${p}: dims 1:${ratio.toFixed(1)} (${chk.agree}/${chk.measured}, e.g. ${chk.examples.map((e) => e.text).join(', ')}) · note ${note ? `1:${note.ratio} “${note.note}”` : '—'}`);
  }
  await doc.destroy();
}
console.log(`\n${pages} pages · ${verdicts} verdicts · agree with note ${agree} · disagree ${disagree} · no note ${noNote} · slowest ${tMax.toFixed(0)} ms`);
