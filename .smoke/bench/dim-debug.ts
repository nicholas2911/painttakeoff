/* Dump the vector segments around one written dimension (for tuning
 * dimensionCheck.ts). node ts-run.mjs bench/dim-debug.ts <file> <page> <text> */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { pageDimTexts, pageSegments } from '../../app/src/pdf/dimensionCheck';
const [file, pg, want] = process.argv.slice(3);
const CORPUS = path.resolve(process.cwd(), '../sample-plans/corpus');
const legacy = pathToFileURL(path.resolve(process.cwd(), '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href;
const { getDocument } = await import(/* @vite-ignore */ legacy);
const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(path.join(CORPUS, file))), verbosity: 0, isEvalSupported: false }).promise;
const page = await doc.getPage(+pg);
const texts = await pageDimTexts(page);
const segs = await pageSegments(page);
const d = texts.find((t) => t.text === want)!;
console.log(d);
const R = 40;
for (const s of segs) {
  const mx = (s.x0 + s.x1) / 2, my = (s.y0 + s.y1) / 2;
  if (Math.max(Math.abs(s.x0 - d.cx), Math.abs(s.x1 - d.cx), Math.abs(mx - d.cx)) > R * 2 && Math.abs(mx - d.cx) > R) continue;
  if (Math.abs(my - d.cy) > R / 2 && Math.abs(s.y0 - d.cy) > R / 2 && Math.abs(s.y1 - d.cy) > R / 2) continue;
  console.log(`(${(s.x0 - d.cx).toFixed(1)}, ${(s.y0 - d.cy).toFixed(1)}) → (${(s.x1 - d.cx).toFixed(1)}, ${(s.y1 - d.cy).toFixed(1)})`);
}
