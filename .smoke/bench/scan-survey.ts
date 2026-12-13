/* Which corpus pages read as scans, and at what resolution.
 * node ts-run.mjs bench/scan-survey.ts */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readScanInfo } from '../../app/src/pdf/scanCheck';
const CORPUS = path.resolve(process.cwd(), '../sample-plans/corpus');
const legacy = pathToFileURL(path.resolve(process.cwd(), '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href;
const { getDocument } = await import(/* @vite-ignore */ legacy);
for (const file of fs.readdirSync(CORPUS).filter((f) => f.endsWith('.pdf'))) {
  let doc: any;
  try { doc = await getDocument({ data: new Uint8Array(fs.readFileSync(path.join(CORPUS, file))), verbosity: 0, isEvalSupported: false }).promise; } catch { continue; }
  const res: string[] = [];
  let scans = 0;
  const n = Math.min(doc.numPages, 25);
  for (let p = 1; p <= n; p++) {
    const page = await doc.getPage(p);
    const s = await readScanInfo(page);
    if (s.scanned) { scans++; res.push(`p${p}:${s.dpi ?? '?'}dpi`); }
    page.cleanup();
  }
  console.log(`${file}: ${scans}/${n} scanned ${res.slice(0, 6).join(' ')}`);
  await doc.destroy();
}
