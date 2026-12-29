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
    ['Send it to your client', ['main']], ['Floors and apartments that repeat', ['edit']], ['Find words and leave notes', ['edit']], ['Two sheets at once', ['edit']], ['Your supplier’s prices', ['prices']], ['Keep track of your bids', ['home']], ['After you win the job', ['main']],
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
  check('the list shows every part, the seen ones ticked', (await p.locator('.tour-list li').count()) === 15 && (await p.locator('.tour-list .price-tick').count()) === 15);
  const listed = await p.evaluate(() => { const c = document.querySelector('.tour-card').getBoundingClientRect(); return c.bottom <= innerHeight + 1 && c.top >= 0; });
  check('…and the whole list fits on screen', listed);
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
  for (; (await card(p).count()) && n < 20; n++) { bad ||= (await placed(p)) && `${await title(p)} ${await placed(p)}`; await next(p); }
  check('one trade, small window: 14 parts (no Switch trades), all on screen', n === 14 && !bad, `${n} ${bad}`);
  await p.getByRole('button', { name: 'Tutorial', exact: true }).click();
  await p.locator('.tour-where').click();
  check('…and the list of them too', !(await placed(p)), await placed(p));
  await p.locator('.tour-exit').click();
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
    // What it says to click is there, by that name.
    const gc = t === 'General Contractor';
    await p.locator('.tour-where').click();
    await p.locator('.tour-list button', { hasText: 'Send it to your client' }).click();
    const paper = (await words(p, '.tour-text')).match(/click ([A-Z][a-z]+ [a-z]+)\./)?.[1];
    check(`${t}: its client’s copy by its own name`, paper === (t === 'Paint' ? 'Client proposal' : gc ? 'Client bid' : 'Client copy'), paper);
    await p.locator('.tour-exit').click();
    await p.locator('[data-tour="prices"]').click();
    await p.locator('.pricebook-modal').waitFor();
    const link = await p.getByRole('button', { name: 'Update from a supplier’s price file…' }).count();
    check(`${t}: the supplier part only where there’s such a button`, link === (gc ? 0 : 1) && seen.at(-1).includes('Your supplier’s prices') === !gc, String(link));
    await p.keyboard.press('Escape');
  }
  const priced = seen.map((s) => s.find((x) => /^Your prices and/.test(x)));
  check('each trade’s price part is named after its own price page', new Set(priced).size >= 2 && seen.every((s, i) => s.length === (i === 3 ? 14 : 15)), JSON.stringify(priced));
  await p.getByRole('button', { name: 'Edit ▾' }).click();
  for (const name of ['Save marked-up plan…', 'Notes and highlights…', 'Floors and units…']) check(`Edit has “${name}”`, await p.getByRole('button', { name, exact: true }).isVisible());
  await p.keyboard.press('Escape');
  await p.locator('[data-tour="home"]').click();
  await p.locator('.dashboard').waitFor();
  check('Home has “Your bids”', await p.getByRole('button', { name: /^Your bids/ }).isVisible());
  await p.context().close();
}

/** Someone who did the tutorial in 0.14.2, before it had the later parts. */
async function returning() {
  const p = await newPerson(browser);
  await start(p);
  const again = async (saved) => { await p.locator('.tour-exit').click(); await p.evaluate((s) => localStorage.setItem('pt:v1:tour', JSON.stringify({ ...s, offered: true })), saved); await p.getByRole('button', { name: 'Tutorial', exact: true }).click(); return title(p); };
  const old = ['plans', 'scale', 'measure', 'quickarea', 'openings', 'count', 'trades', 'prices'];
  check('done it before: it opens at the first new part', (await again({ at: 'plans', seen: old })) === 'Send it to your client');
  check('stopped partway: it opens there', (await again({ at: 'openings', seen: old.slice(0, 5) })) === 'Doors and windows');
  check('only looked at the first part: it starts there', (await again({ at: 'plans', seen: ['plans'] })) === 'Your plans');
  if (process.env.TOUR_SHOTS) {
    await p.locator('.tour-where').click();
    await p.screenshot({ path: `${process.env.TOUR_SHOTS}/tour-list.png` });
    for (const [i, name] of ['Send it', 'Floors and', 'Find words', 'Two sheets', 'Your supplier', 'Keep track', 'After you win'].entries()) {
      if (i) await p.locator('.tour-where').click();
      await p.locator('.tour-list button', { hasText: name }).click();
      await p.locator('.tour-faq summary').first().click();
      await p.waitForTimeout(200);
      await p.screenshot({ path: `${process.env.TOUR_SHOTS}/tour-${i + 1}.png` });
    }
  }
  await p.context().close();
}

const run = (name, f) => f().catch((e) => check(`${name} ran to the end`, false, e.message.slice(0, 500)));
await Promise.all([run('Tour', tour), run('No thanks', noThanks), run('Small window', small), run('Every trade', words9), run('Done before', returning)]);
await browser.close();
done();
