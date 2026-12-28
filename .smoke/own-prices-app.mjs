/* The user's own prices, as a new person meets them: the first-time window,
 * empty boxes, 0 as an answer, step 4, saving, clearing, the bid that waits
 * for its trades, and people who already had prices before this. */
import { answer, APP, checker, launch, newPerson, openSample, room, trade, words } from './fresh.mjs';
import { reopenProject } from './helpers.mjs';

const { check, done } = checker();
const browser = await launch();
const bar = (p) => words(p, '.totals-bar');
const ls = (p, k) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
const box = (p, label) => p.locator('.price-ask', { hasText: label }).locator('input').first();
const money = (t) => parseFloat((t.match(/\$([\d,]+(\.\d+)?)/)?.[1] ?? 'NaN').replace(/,/g, ''));
const quote = (p) => p.locator('.modal', { has: p.getByRole('button', { name: 'Create invoice' }) }).first();

async function paint() {
  const p = await newPerson(browser, { tools: ['walls'] });
  await openSample(p);
  await trade(p, 'Paint', { skip: false });
  check('the first time a trade is picked it asks for the hourly rate and markup', /Before you price Paint/.test(await words(p, '.price-basics')));
  check('…empty, with our numbers only as examples', (await p.locator('.price-basics input').evaluateAll((e) => e.every((x) => x.value === '' && /^e\.g\. /.test(x.placeholder)))));
  await p.getByRole('button', { name: 'Skip for now' }).click();
  await trade(p, 'Walls & Ceilings');
  await trade(p, 'Paint', { skip: false });
  check('…once only', (await p.locator('.price-basics').count()) === 0);
  check('nothing measured: nothing asked for yet', !/still needed/.test(await bar(p)) && !/Step 4/.test(await words(p, '.step-bar')), await bar(p));
  await room(p, 12, 18);
  check('measured: step 4 asks for prices', /Step 4 of 4.*Check your Paint prices/.test(await words(p, '.step-bar')), await words(p, '.step-bar'));
  check('…and there is no price anywhere', !/\$\d/.test((await p.locator('body').innerText())));
  await p.locator('.step-bar').getByRole('button', { name: 'Fill them in' }).click();
  const total = await p.locator('.price-ask').count();
  const left = (n, name) => words(p, '.price-left').then((t) => check(name, t.startsWith(`${n} still needed`), t));
  await box(p, 'Hourly rate').fill('0');
  await left(total - 1, 'a typed 0 counts as an answer');
  await box(p, 'Hourly rate').fill('');
  await left(total, 'emptied while typing, it is asked for again');
  await box(p, 'Hourly rate').fill('60');
  await p.keyboard.press('Enter');
  check('Enter goes to the next empty box', await p.evaluate(() => document.activeElement?.tagName === 'INPUT' && document.activeElement.value === ''));
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  check('Later keeps what was typed, and still shows no price', new RegExp(`No price yet · ${total - 1} still needed`).test(await bar(p)), await bar(p));
  await p.reload({ waitUntil: 'networkidle' });
  await reopenProject(p);
  check('…also after a restart', new RegExp(`No price yet · ${total - 1} still needed`).test(await bar(p)), await bar(p));
  await p.keyboard.press('q');
  check('the quote can’t open yet: no invoice, proposal or price', (await quote(p).count()) === 0 && (await p.locator('.price-questions').count()) === 1);
  await answer(p, (i, ours) => ours);
  await p.locator('.price-questions .go-button').click();
  const q1 = await words(p, '.modal');
  check('all filled in: the quote opens with its price', (await quote(p).count()) === 1 && /Quote price.*\$\d/i.test(q1), q1.slice(0, 200));
  await p.keyboard.press('Escape');
  const price = money(await bar(p));
  check('…step 4 is done', price > 0 && !/Step 4/.test(await words(p, '.step-bar')));

  // The next job asks for nothing it already knows.
  await p.locator('.toolbar button').first().click();
  await p.locator('.dashboard').waitFor();
  await openSample(p);
  await trade(p, 'Paint', { skip: false });
  await room(p, 12, 18);
  check('the next job has a price straight away', money(await bar(p)) === price, `${await bar(p)} vs ${price}`);

  await p.getByTitle('Your rates — labour, paint, markup').click();
  await p.getByRole('button', { name: 'Clear all my prices' }).click();
  await p.getByRole('button', { name: /Click again/ }).click();
  await p.getByRole('button', { name: 'Done' }).click();
  check('cleared: no price until they are typed again', /No price yet/.test(await bar(p)), await bar(p));
  check('no errors (Paint)', p.errors.length === 0, p.errors.join(' | '));
  await p.context().close();
}

async function before() {
  // Someone from 0.13.1: their own labour rate, the rest never touched.
  const p = await newPerson(browser, { tools: ['walls'], rows: { 'pt:v1:pricebook': JSON.stringify({ labourRate: 72 }) } });
  await openSample(p);
  await trade(p, 'Paint');
  await room(p, 12, 18);
  await p.keyboard.press('q');
  const asked = await words(p, '.price-questions');
  check('someone who had set their labour rate isn’t asked for it again', asked !== '' && !/Hourly rate/.test(asked), asked.slice(0, 300));
  check('…but is asked about numbers that were still ours', /Markup/i.test(asked));
  await answer(p, (i, ours) => ours);
  check('…and theirs is kept', (await ls(p, 'pt:v1:pricebook')).labourRate === 72);
  check('no errors (had prices)', p.errors.length === 0, p.errors.join(' | '));
  await p.context().close();
}

async function bid() {
  const p = await newPerson(browser, { tools: ['gc'] });
  await openSample(p);
  await trade(p, 'Paint');
  await room(p, 12, 18);
  await trade(p, 'General Contractor', { skip: false });
  const first = await words(p, '.price-basics');
  check('the bid’s first questions: profit, overhead, contingency', /profit/i.test(first) && /overhead/i.test(first) && /contingency/i.test(first), first);
  await p.getByRole('button', { name: 'Skip for now' }).click();
  await p.keyboard.press('q');
  const sheet = p.locator('.gc-sheet');
  await sheet.waitFor();
  const text = async () => ((await sheet.textContent()) ?? '').replace(/\s+/g, ' ');
  check('the bid has no price, and says so', /No price yet/.test(await text()) && (await sheet.locator('[data-testid=gc-needs]').count()) === 1);
  check('…Paint in it needs its prices first', /needs your prices/.test(await text()));
  check('…and it can’t be sent', await sheet.getByRole('button', { name: 'Create invoice' }).isDisabled());
  await sheet.getByLabel('Job length (weeks)').fill('3');
  await sheet.getByLabel('Job length (weeks)').blur();
  await sheet.locator('[data-testid=gc-needs]').getByRole('button', { name: 'Fill them in' }).click();
  await answer(p, (i, ours) => ours || 5);
  await p.locator('.price-questions .go-button').click();
  await p.waitForTimeout(300);
  check('the bid’s own numbers aren’t enough while Paint’s are missing', /No price yet/.test(await text()));
  await sheet.getByRole('button', { name: /needs your prices/ }).click();
  await p.locator('.price-questions').waitFor();
  await answer(p, (i, ours) => ours);
  await p.locator('.price-questions .go-button').click();
  await p.waitForTimeout(300);
  if (!(await sheet.count())) {
    await p.keyboard.press('Escape');
    await trade(p, 'General Contractor');
    await p.keyboard.press('q');
    await sheet.waitFor();
  }
  check('with both, the bid has its price', /\$\d/.test((await words(p, '[data-testid=gc-price]'))) && (await sheet.getByRole('button', { name: 'Create invoice' }).isEnabled()), await words(p, '[data-testid=gc-price]'));
  // Our leftovers must not move it.
  const was = await words(p, '[data-testid=gc-price]');
  const moved = await p.evaluate(() => {
    const own = new Set(JSON.parse(localStorage.getItem('pt:v1:mine:gc')));
    const book = JSON.parse(localStorage.getItem('pt:v1:gc-pricebook'));
    let n = 0;
    const walk = (o, at) => { for (const [k, v] of Object.entries(o)) { const path = at ? `${at}.${k}` : k; if (typeof v === 'number' && !own.has(path)) { o[k] = v ? v * 1.9 : 1; n++; } else if (v && typeof v === 'object') walk(v, path); } };
    walk(book, '');
    localStorage.setItem('pt:v1:gc-pricebook', JSON.stringify(book));
    return n;
  });
  await p.reload({ waitUntil: 'networkidle' });
  await reopenProject(p);
  await trade(p, 'General Contractor');
  await p.keyboard.press('q');
  await sheet.waitFor();
  check(`our other ${moved} bid numbers don’t move it`, (await words(p, '[data-testid=gc-price]')) === was, `${was} → ${await words(p, '[data-testid=gc-price]')}`);
  check('no errors (bid)', p.errors.length === 0, p.errors.join(' | '));
  await p.context().close();
}

const run = (name, f) => f().catch((e) => check(`${name} ran to the end`, false, e.message.slice(0, 500)));
await Promise.all([run('Paint', paint), run('Earlier prices', before), run('Bid', bid)]);
await browser.close();
done();
