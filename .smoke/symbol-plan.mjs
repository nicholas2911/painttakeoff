/** A generated three-sheet plan with two kinds of symbol, for the trades
 *  that count: A (a circle with two bars) on sheets 1 and 2, B (a circle
 *  with a cross) on all three. */
import fs from 'node:fs';

export const W = 842, H = 595;
export const SYMBOL_A = [[[120, 480], [240, 480], [360, 480], [120, 330], [520, 480], [640, 330]], [[150, 440], [300, 440], [450, 200], [600, 200]], []];
export const SYMBOL_B = [[[200, 400], [320, 400], [560, 400]], [[220, 330], [500, 330]], [[300, 300]]];

const K = 0.5523;
const circle = (x, y, r) =>
  `${x + r} ${y} m ${x + r} ${y + r * K} ${x + r * K} ${y + r} ${x} ${y + r} c ${x - r * K} ${y + r} ${x - r} ${y + r * K} ${x - r} ${y} c ` +
  `${x - r} ${y - r * K} ${x - r * K} ${y - r} ${x} ${y - r} c ${x + r * K} ${y - r} ${x + r} ${y - r * K} ${x + r} ${y} c S`;
const drawA = ([x, y]) => `${circle(x, y, 7)}\n${x - 2.5} ${y - 11} m ${x - 2.5} ${y + 11} l S\n${x + 2.5} ${y - 11} m ${x + 2.5} ${y + 11} l S`;
const drawB = ([x, y]) => `${circle(x, y, 8)}\n${x - 5.6} ${y - 5.6} m ${x + 5.6} ${y + 5.6} l S\n${x - 5.6} ${y + 5.6} m ${x + 5.6} ${y - 5.6} l S`;
const label = (x, y, s) => `BT /F1 8 Tf ${x} ${y} Td (${s}) Tj ET`;

export function writeSymbolPlan(file, title) {
  const sheet = (i) =>
    ['0 0 0 RG 3 w', '60 60 722 470 re S', '420 60 m 420 530 l S', '0.8 w', ...SYMBOL_A[i].map(drawA), ...SYMBOL_B[i].map(drawB), label(W - 200, 30, `${i + 1} ${title}  1:100`)].join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for (let i = 0; i < 3; i++) {
    const c = sheet(i);
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`, `<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
  }
  let pdf = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  fs.writeFileSync(file, pdf, 'latin1');
}
