/* The tutorial: offered once, points at the real buttons, Next / Back / Exit,
 * a list of parts, opens where they stopped, worded for the trade, and its
 * sample house works with every button it talks about. */
import { ALL_TOOLS, checker, launch, newPerson, openSample, spot, trade, words } from './fresh.mjs';

const { check, done } = checker();
const browser = await launch();
const card = (p) => p.locator('.tour-card');
const title = (p) => words(p, '.tour-title');
const start = async (p) => { await p.getByRole('button', { name: 'Start the tour' }).click(); await card(p).waitFor({ timeout: 20000 }); };
const next = async (p) => { await p.locator('.tour-next').click(); await p.waitForTimeout(300); };
/** The gold rings, against the buttons they mean. */
const ringed = (p, names) => p.evaluate((names) => {
  const rings = [...document.querySelectorAll('.tour-ring')].map((r) => r.getBoundingClientRect());
  return names.every((n) => {
    const b = document.querySelector(`[data-tour="${n}"]`)?.getBoundingClientRect();
    return b && rings.some((r) => r.left <= b.left && r.right >= b.right && r.top <= b.top && r.bottom >= b.bottom);
  });
}, names);
/** On screen, and not over the buttons it points at. */
const placed = (p) => p.evaluate(() => {
  const c = document.querySelector('.tour-card').getBoundingClientRect();
  const over = [...document.querySelectorAll('.tour-ring')].some((r) => { const b = r.getBoundingClientRect(); return b.left < c.right && b.right > c.left && b.top < c.bottom - 1 && b.bottom > c.top + 7; });
  return c.left >= 0 && c.top >= 0 && c.right <= innerWidth + 1 && c.bottom <= innerHeight + 1 && !over ? '' : JSON.stringify({ l: c.left, t: c.top, r: c.right, b: c.bottom, over });
});

async function tour() {
  const p = await newPerson(browser);
  check('a new person is offered the tour', /New here\?/.test(await words(p, '.tour-offer')));
  await start(p);
  check('it opens our sample house', /Sample house/.test(await words(p, '.toolbar')));
  const parts = [
    ['Your plans', ['plans']], ['Set the scale', ['scale', 'scale-list', 'scale-read']], ['Measure walls, trim and ceilings', ['measure']], ['Quick Area', ['quickarea']],
    ['Doors and windows', ['openings']], ['Count symbols', ['count']], ['Switch trades', ['trades']], ['Your prices and your quote', ['prices', 'main']],
  ];
  for (const [i, [name, points]] of parts.entries()) {
    const where = await placed(p);
    check(`part ${i + 1}, ${name}: right buttons ringed, card clear of them`, (await title(p)) === name && (await ringed(p, points)) && !where, `${await title(p)} ${where}`);
    const faq = await p.locator('.tour-faq summary').count();
    check('…with questions that open', faq > 0 && (await (async () => { await p.locator('.tour-faq summary').first().click(); return p.locator('.tour-faq details[open] p').isVisible(); })()));
    if (i === 1) {
      await p.locator('[data-tour="scale-read"]').click();
      await p.waitForTimeout(400);
      check('…the real button works while the tour is up', /Scale is set/.test(await words(p, '.toolbar')) && (await card(p).count()) === 1);
    }
    if (i === 4) {
      await p.locator('.tour-foot button', { hasText: 'Back' }).click();
      check('Back goes back', (await title(p)) === 'Quick Area');
      await next(p);
    }
    await next(p);
  }
  check('Done closes it', (await card(p).count()) === 0);
  await p.getByRole('button', { name: 'Tutorial', exact: true }).click();
  check('…and next time it starts from the top', (await title(p)) === 'Your plans');
  await p.locator('.tour-where').click();
  check('the list shows every part, the seen ones ticked', (await p.locator('.tour-list li').count()) === 8 && (await p.locator('.tour-list .price-tick').count()) === 8);
  await p.locator('.tour-list button', { hasText: 'Count symbols' }).click();
  check('…and jumps to any of them', (await title(p)) === 'Count symbols');
  await p.keyboard.press('Escape');
  check('Esc closes it', (await card(p).count()) === 0);
  await p.locator('.toolbar button').first().click();
  await p.locator('.dashboard').waitFor();
  check('not offered again', (await p.locator('.tour-offer').count()) === 0);
  await p.getByRole('button', { name: 'Tutorial', exact: true }).click();
  await card(p).waitFor();
  check('from Home it opens where they stopped, on the same sample house', (await title(p)) === 'Count symbols' && (await p.evaluate(() => JSON.parse(localStorage.getItem('pt:v1:projects')).length)) === 1);
  check('no errors (tour)', p.errors.length === 0, p.errors.join(' | '));

  // Electrical: its own words, and the outlets can be counted.
  await p.locator('.tour-exit').click();
  await trade(p, 'Electrical');
  await p.getByRole('button', { name: 'Tutorial', exact: true }).click();
  check('worded for the trade', (await title(p)) === 'Count outlets, switches and lights', await title(p));
  await p.getByRole('button', { name: 'Count', exact: true }).click();
  await p.locator('.count-card').waitFor();
  await p.waitForTimeout(400);
  const [a, b] = [await spot(p, 47.9, 7.2), await spot(p, 50.1, 9.2)];
  await p.mouse.move(...a);
  await p.mouse.down();
  await p.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 });
  await p.mouse.move(...b, { steps: 4 });
  await p.mouse.up();
  await p.waitForFunction(() => /found/.test(document.querySelector('.count-total')?.textContent ?? '') && !/Counting…/.test(document.querySelector('.count-card')?.textContent ?? ''), null, { timeout: 30000 });
  check('…and all 20 outlets on the sample house are found', /^20 found/.test(await words(p, '.count-total')), await words(p, '.count-total'));
  check('the tour card isn’t on top of the count card', await p.evaluate(() => { const [a, b] = ['.tour-card', '.count-card'].map((s) => document.querySelector(s).getBoundingClientRect()); return a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top; }));
  await p.context().close();
}

async function noThanks() {
  const p = await newPerson(browser);
  await p.getByRole('button', { name: 'No thanks' }).click();
  await p.reload({ waitUntil: 'networkidle' });
  check('No thanks is remembered', (await p.locator('.tour-offer').count()) === 0 && (await p.getByRole('button', { name: 'Tutorial', exact: true }).count()) === 1);
  await openSample(p);
  await p.getByRole('button', { name: 'Tutorial', exact: true }).click();
  await card(p).waitFor();
  check('with their own plan open it stays on it', (await p.evaluate(() => JSON.parse(localStorage.getItem('pt:v1:projects')).length)) === 1);
  await p.locator('.tour-exit').click();
  check('Exit closes it', (await card(p).count()) === 0);
  await p.context().close();
}

async function small() {
  // One trade only, a small window, every part.
  const p = await newPerson(browser, { tools: [], size: { width: 1024, height: 700 } });
  await start(p);
  let n = 0, bad = '';
  for (; (await card(p).count()) && n < 12; n++) { bad ||= (await placed(p)) && `${await title(p)} ${await placed(p)}`; await next(p); }
  check('one trade, small window: 7 parts (no Switch trades), all on screen', n === 7 && !bad, `${n} ${bad}`);
  check('…and one trade’s first questions wait for the tour', (await p.locator('.price-basics').count()) === 0);
  await p.context().close();
}

async function words9() {
  const p = await newPerson(browser, { tools: ALL_TOOLS });
  await start(p);
  await p.locator('.tour-exit').click();
  const seen = [];
  for (const t of ['Paint', 'Walls & Ceilings', 'Flooring & Tile', 'General Contractor', 'Exterior', 'Electrical', 'Plumbing', 'Concrete & Masonry', 'HVAC']) {
    await trade(p, t);
    await p.getByRole('button', { name: 'Tutorial', exact: true }).click();
    if (t !== 'Paint') await p.locator('.tour-where').click();
    else await p.locator('.tour-where').click();
    seen.push(await p.locator('.tour-list button span:first-child').allTextContents());
    await p.locator('.tour-list button').nth(2).click();
    const text = await words(p, '.tour-text');
    check(`${t}: says what it draws`, new RegExp(`For ${t.replace('&', '\\&')} you can draw: \\w+`).test(text), text);
    await p.locator('.tour-exit').click();
  }
  check('each trade’s last part is named after its own price page', new Set(seen.map((s) => s.at(-1))).size >= 2 && seen.every((s) => s.length === 8), JSON.stringify(seen.map((s) => s.at(-1))));
  await p.context().close();
}

const run = (name, f) => f().catch((e) => check(`${name} ran to the end`, false, e.message.slice(0, 500)));
await Promise.all([run('Tour', tour), run('No thanks', noThanks), run('Small window', small), run('Every trade', words9)]);
await browser.close();
done();
