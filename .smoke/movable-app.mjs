/* Every box over the plan can be dragged out of the way, stays inside the
 * plan's area, remembers its place, and its buttons still work. */
import { checker, launch, newPerson, openSample, room, spot } from './fresh.mjs';
import { reopenProject } from './helpers.mjs';

const { check, done } = checker();
const browser = await launch();
const at = (p, sel) => p.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(), a = document.querySelector('.viewer-wrap').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, in: r.x >= a.x - 1 && r.y >= a.y - 1 && r.right <= a.right + 1 && r.bottom <= a.bottom + 1 }; });
/** Take a box by its top strip (or `by`) and drag it. */
const drag = async (p, sel, dx, dy, by = [30, 6]) => {
  const b = await at(p, sel);
  await p.mouse.move(b.x + by[0], b.y + by[1]);
  await p.mouse.down();
  await p.mouse.move(b.x + by[0] + dx / 2, b.y + by[1] + dy / 2, { steps: 4 });
  await p.mouse.move(b.x + by[0] + dx, b.y + by[1] + dy, { steps: 4 });
  await p.mouse.up();
  await p.waitForTimeout(80);
  return b;
};
const moved = async (p, name, sel, dx, dy, by) => {
  const a = await drag(p, sel, dx, dy, by);
  const b = await at(p, sel);
  check(`${name} moves with the mouse`, Math.abs(b.x - a.x - dx) < 2 && Math.abs(b.y - a.y - dy) < 2, JSON.stringify({ a, b, dx, dy }));
  await drag(p, sel, -3000, -3000, by);
  check(`…and can’t be lost off the edge`, (await at(p, sel)).in, JSON.stringify(await at(p, sel)));
  const back = await at(p, sel);
  await p.mouse.dblclick(back.x + (by ?? [30, 6])[0], back.y + (by ?? [30, 6])[1]);
  await p.waitForTimeout(80);
  const c = await at(p, sel);
  check('…a double-click puts it back', Math.abs(c.x - a.x) < 2 && Math.abs(c.y - a.y) < 2, JSON.stringify({ a, c }));
};
const press = async (p, name) => { await p.getByRole('button', { name, exact: true }).click(); await p.waitForTimeout(300); };

async function cards() {
  const p = await newPerson(browser, { tools: ['walls'] });
  await openSample(p);
  await press(p, 'Count');
  await moved(p, 'The Count box', '.count-card', -250, 120);
  await drag(p, '.count-card', -300, 60, [60, 60]);
  check('it moves by its words too', (await at(p, '.count-card')).x < 1400 - 320 - 200);
  const put = await at(p, '.count-card');
  // It never eats a click on the plan, or draws on it.
  check('dragging it draws nothing on the plan', (await p.locator('.count-total').count()) === 0);
  await p.locator('.count-card').getByRole('button', { name: 'Close' }).click();
  check('its buttons still work', (await p.locator('.count-card').count()) === 0);
  await press(p, 'Quick Area');
  await p.mouse.click(...(await spot(p, 44, 30)));
  await p.locator('.qa-card').waitFor({ timeout: 40000 });
  await p.waitForTimeout(500);
  const qa = await at(p, '.qa-card');
  check('Quick Area opens where that box was left', Math.abs(qa.x - put.x) < 2 && qa.in, JSON.stringify({ put, qa }));
  await p.mouse.dblclick(qa.x + 30, qa.y + 6);
  await p.waitForTimeout(80);
  await moved(p, 'The Quick Area box', '.qa-card', -160, 20);
  const still = await at(p, '.qa-card');
  const name = p.locator('.qa-name');
  const nb = await name.boundingBox();
  await p.mouse.move(nb.x + 5, nb.y + 8); await p.mouse.down(); await p.mouse.move(nb.x + 90, nb.y + 60, { steps: 5 }); await p.mouse.up();
  const qb = await at(p, '.qa-card');
  check('selecting text in it doesn’t drag it', Math.abs(still.x - qb.x) < 1 && (await p.evaluate(() => !document.querySelector('.moving'))));
  await name.fill('Den');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(400);
  await p.keyboard.press('Escape');
  check('…and typing in it still saves the room', await p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('pt:v1:measure:') && localStorage.getItem(k).includes('Den'))));
  await p.keyboard.press('v');

  await press(p, 'Openings');
  await p.mouse.click(...(await spot(p, 16, 7)));
  await p.locator('.opening-popover').waitFor();
  await moved(p, 'The door and window box', '.opening-popover', 200, 90);
  await p.locator('.opening-popover .op-buttons button').first().click();
  check('…and still takes the answer', (await p.locator('.opening-popover').count()) === 0);
  await p.keyboard.press('Escape');
  await p.keyboard.press('v');
  check('no errors (cards)', p.errors.length === 0, p.errors.join(' | '));
  await p.context().close();
}

async function bars() {
  const p = await newPerson(browser, { tools: ['walls'], size: { width: 900, height: 900 } });
  await openSample(p);
  await press(p, 'Overlay');
  await press(p, 'Count');
  const [o, c] = [await at(p, '.scratch-banner'), await at(p, '.count-card')];
  check('narrow window: the Overlay bar isn’t squashed or under the Count box', o.h < 60 && o.in && (o.y >= c.y + c.h || o.x + o.w <= c.x), JSON.stringify({ o, c }));
  await moved(p, 'The Overlay bar', '.scratch-banner', 5, -200, [6, 6]);
  const slider = p.locator('.scratch-opacity input');
  const s = await slider.boundingBox();
  await p.mouse.move(s.x + 4, s.y + s.height / 2); await p.mouse.down(); await p.mouse.move(s.x + s.width - 4, s.y + s.height / 2, { steps: 6 }); await p.mouse.up();
  check('…its slider slides without moving the bar', (await slider.inputValue()) === '1' && Math.abs((await at(p, '.scratch-banner')).x - o.x) < 2, await slider.inputValue());
  await p.getByRole('button', { name: 'Exit overlay' }).click();
  check('…Exit overlay works', (await p.locator('.scratch-banner').count()) === 0);
  await p.locator('.count-card').getByRole('button', { name: 'Close' }).click();

  if (!(await p.locator('.measure-panel').count())) await p.getByRole('button', { name: /^Measurements/ }).first().click();
  await p.locator('.measure-panel').waitFor();
  await drag(p, '.measure-panel', -400, 0, [60, 24]);
  const left = await at(p, '.measure-panel');
  check('the Measurements list slides to the other side', left.x < 220 && left.in, JSON.stringify(left));
  await p.reload({ waitUntil: 'networkidle' });
  await reopenProject(p);
  check('…and is there after a restart', Math.abs((await at(p, '.measure-panel')).x - left.x) < 2, JSON.stringify(await at(p, '.measure-panel')));
  await drag(p, '.measure-panel', 2000, 0, [60, 24]);
  await p.setViewportSize({ width: 900, height: 640 });
  await p.waitForTimeout(300);
  check('a smaller window keeps it on screen', (await at(p, '.measure-panel')).in, JSON.stringify(await at(p, '.measure-panel')));
  check('no errors (bars)', p.errors.length === 0, p.errors.join(' | '));
  await p.context().close();
}

async function tour() {
  const p = await newPerson(browser);
  await p.getByRole('button', { name: 'Start the tour' }).click();
  await p.locator('.tour-card').waitFor({ timeout: 20000 });
  await p.waitForTimeout(400);
  await moved(p, 'The tour card', '.tour-card', 420, 150);
  await drag(p, '.tour-card', 500, 260);
  const put = await at(p, '.tour-card');
  await p.locator('.tour-next').click();
  await p.waitForTimeout(400);
  const next = await at(p, '.tour-card');
  check('…stays where it was put on Next', Math.abs(next.x - put.x) < 2 && Math.abs(next.y - put.y) < 60 && next.in, JSON.stringify({ put, next }));
  await p.locator('.tour-faq summary').first().click();
  check('…its questions still open', await p.locator('.tour-faq details[open]').first().isVisible());
  await press(p, 'Measure');
  const after = await at(p, '.tour-card');
  check('…and it stays there while they try a button', Math.abs(after.x - put.x) < 2 && after.in, JSON.stringify(after));
  check('no errors (tour)', p.errors.length === 0, p.errors.join(' | '));
  await p.context().close();
}

async function areas() {
  const p = await newPerson(browser, { tools: ['walls'] });
  await openSample(p);
  await p.locator('.preset-select').selectOption({ label: await p.locator('.preset-select option', { hasText: 'Box a drawing' }).textContent() });
  await p.locator('.scale-area-card').waitFor();
  await moved(p, 'The scale box', '.scale-area-card', -300, 100);
  await p.context().close();
}

const run = (name, f) => f().catch((e) => check(`${name} ran to the end`, false, e.message.slice(0, 400)));
await Promise.all([run('Cards', cards), run('Bars', bars), run('Tour', tour), run('Scale box', areas)]);
await browser.close();
done();
