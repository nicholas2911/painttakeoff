/* Quick Area on a house with section lines through it, drawn as some programs
 * do: a sliver filled in and outlined, a hair off straight, with a hook.
 *   node section-lines-app.mjs */
import fs from 'node:fs';
import { checker, launch, newPerson, trade } from './fresh.mjs';
import { openPdf, skipDoubleCheck } from './helpers.mjs';
const { check, done } = checker();
const [W, H] = [1224, 792];
const p = (pts, end) => pts.map(([x, y], i) => `${x} ${y} ${i ? 'l' : 'm'}`).join(' ') + ` ${end}`;
const M = 72 / 0.0254 / 48; // points a metre, 1:48
const T = 0.13 * M;
const rooms = []; // four rooms, 5 x 4 m each
const walls = [];
const [ox, oy, rw, rh] = [300, 130, 5 * M, 4 * M];
for (const i of [0, 1]) for (const j of [0, 1]) {
  const [x, y] = [ox + i * (rw + T), oy + j * (rh + T)];
  rooms.push([x, y]);
  walls.push(p([[x, y], [x + rw, y], [x + rw, y + rh], [x, y + rh]], 'h S'));
}
walls.push(p([[ox - T, oy - T], [ox + 2 * rw + 2 * T, oy - T], [ox + 2 * rw + 2 * T, oy + 2 * rh + 2 * T], [ox - T, oy + 2 * rh + 2 * T]], 'h S'));
const [L, R, B, U] = [ox - 70, ox + 2 * rw + T + 70, oy - 70, oy + 2 * rh + T + 70];
const across = (y) => `${p([[L, y], [L, y + 1.1], [R, y + 2]], 'h')} ${p([[L, y], [R, y + 2], [R, y + 0.9]], 'h')} ${p([[R, y], [R + 1, y], [R + 1, y + 12], [R, y + 12]], 'h')} B`;
const down = (x) => `${p([[x, B], [x + 1.1, B], [x + 2, U]], 'h')} ${p([[x, B], [x + 2, U], [x + 0.9, U]], 'h')} ${p([[x, U], [x + 12, U], [x + 12, U + 1], [x, U + 1]], 'h')} B`;
const make = (lines) => {
  const content = ['0 G 0 g 0.7 w', ...walls, '0 w', ...lines].join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << >> /Contents 4 0 R >>`, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let pdf = '%PDF-1.4\n';
  const offs = objs.map((o, i) => { const n = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; });
  const x0 = pdf.length;
  return pdf + `xref\n0 5\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${x0}\n%%EOF\n`;
};
fs.writeFileSync('.section-lines.pdf', make([across(oy + rh * 0.45), across(oy + rh * 1.6), down(ox + rw * 0.4), down(ox + rw * 1.7)]), 'latin1');
const browser = await launch();
const page = await newPerson(browser);
await openPdf(page, '.section-lines.pdf');
await page.selectOption('.preset-select', '1:48');
await skipDoubleCheck(page);
await trade(page, 'Paint').catch(() => {});
await page.locator('.unit-toggle button', { hasText: 'meters' }).click();
await page.getByRole('button', { name: 'Quick Area' }).click();
for (const [i, [x, y]] of rooms.entries()) {
  const c = await page.locator('.pdf-canvas').first().boundingBox();
  await page.mouse.click(c.x + ((x + rw * 0.2) / W) * c.width, c.y + ((H - y - rh * 0.25) / H) * c.height);
  await page.locator('.qa-card').waitFor({ timeout: 30000 });
  await page.waitForTimeout(500);
  const m2 = Number(await page.locator('.qa-card input.qa-num').first().inputValue());
  check(`room ${i + 1}: all 20 m² of it, across the section lines`, Math.abs(m2 / 20 - 1) < 0.04, `${m2}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  if (!(await page.locator('.qa-card').count())) await page.getByRole('button', { name: 'Quick Area' }).click();
}
check('no errors', page.errors.length === 0, page.errors.join(' | '));
await browser.close();
fs.rmSync('.section-lines.pdf', { force: true });
done();
