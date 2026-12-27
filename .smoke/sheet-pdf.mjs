/** A small plan PDF made of sheets, for tests. Each sheet: { no, text, size,
 *  color } — `no` goes in the title block, `color` fills the sheet so a
 *  test can tell from a pixel which one is showing. */
export function sheetPdf(sheets, id = 'aa') {
  const objs = [];
  const add = (s) => objs.push(s);
  const n = sheets.length;
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(`<< /Type /Pages /Count ${n} /Kids [${sheets.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  sheets.forEach((s, i) => {
    const [w, h] = s.size ?? [842, 595];
    const body = [
      s.color ? `${s.color.join(' ')} rg 0 0 ${w} ${h} re f 0 0 0 rg` : '',
      `2 w 100 150 400 300 re S`,
      s.no ? `BT /F1 20 Tf ${w - 90} 25 Td (${s.no}) Tj ET` : '',
      s.text ? `BT /F1 12 Tf 60 60 Td (${s.text}) Tj ET` : '',
    ].join('\n');
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const at = objs.map((o, i) => {
    const p = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return p;
  });
  const x = out.length;
  const fid = id.padEnd(32, '0').slice(0, 32);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /ID [<${fid}> <${fid}>] >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
