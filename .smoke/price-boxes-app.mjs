/* Small things to look at, in every trade: a grey example price is never cut
 * off, scroll bars are dark in dark mode, and the double-click that ends a
 * line doesn't select the words beside the plan. */
import { checker, launch, line, newPerson, openSample, trade } from './fresh.mjs';

const { check, done } = checker();
/** Boxes too narrow for their example. */
const cut = (page) => page.evaluate(() => {
  const c = document.createElement('canvas').getContext('2d');
  return [...document.querySelectorAll('input.price-empty')].filter((e) => e.offsetParent).flatMap((e) => {
    const s = getComputedStyle(e);
    c.font = `${s.fontStyle} ${s.fontWeight} ${getComputedStyle(e, '::placeholder').fontSize} ${s.fontFamily}`;
    const need = c.measureText(e.placeholder).width, room = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    return need > room + 0.5 ? [`${e.getAttribute('aria-label')} "${e.placeholder}" ${Math.round(need)} in ${Math.round(room)}`] : [];
  });
});
const TRADES = ['Paint', 'Walls & Ceilings', 'Flooring & Tile', 'General Contractor', 'Exterior', 'Electrical', 'Plumbing', 'Concrete & Masonry', 'HVAC'];
const browser = await launch();
const page = await newPerson(browser, { size: { width: 1920, height: 1040 }, rows: { 'pt:v1:theme': 'dark' } });
await openSample(page);
let seen = 0;
await page.locator('.toolbar').getByRole('button', { name: /Measurements/ }).first().click();
const look = async (what) => {
  await page.waitForTimeout(250);
  const n = await page.locator('input.price-empty:visible').count();
  seen += n;
  const bad = await cut(page);
  check(`${what}: ${n} examples, none cut off`, bad.length === 0, bad.slice(0, 6).join('; '));
};
for (const name of TRADES) {
  await trade(page, name);
  await page.locator('.toolbar [data-tour="prices"]').first().click();
  await look(`${name} rates`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const job = page.getByRole('button', { name: /^(This job…|Floor finishes…|Wall types…)$/ }).first();
  if (await job.count()) {
    await job.click();
    await look(`${name} job`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
}
check('there were examples to look at', seen > 200, String(seen));

await trade(page, 'Concrete & Masonry');
await line(page, [9, 10], [24, 10], [24, 21]);
check('ending a line selects no words', (await page.evaluate(() => getSelection().toString())) === '', await page.evaluate(() => getSelection().toString()));
const bars = () => page.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).scrollbarColor]);
await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
check('dark scroll bars in dark mode', (await bars())[1] !== 'auto', String(await bars()));
check('no errors', page.errors.length === 0, page.errors.join('; '));
await browser.close();
done();
