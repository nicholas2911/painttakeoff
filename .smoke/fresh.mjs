/* A brand-new person on the sample house: no prices of their own yet.
 * (Every other test starts with prices filled in, see browser.mjs.) */
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromePath } from './chrome.mjs';
import { openPdf, skipDoubleCheck } from './helpers.mjs';

export const APP = process.env.PT_URL ?? 'http://localhost:5199/';
export const SAMPLE = path.join(path.dirname(fileURLToPath(import.meta.url)), '../app/src/tour/sample-house.pdf');
export const ALL_TOOLS = ['walls', 'flooring', 'gc', 'exterior', 'electrical', 'plumbing', 'concrete', 'hvac'];

export function checker() {
  let bad = 0;
  const check = (name, ok, extra = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !extra ? '' : `  (${extra})`}`);
    if (!ok) bad++;
  };
  return { check, done: () => { console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exitCode = bad ? 1 : 0; } };
}

export const launch = () => chromium.launch({ executablePath: chromePath() });

/** A page with its own storage. `rows` are saved before the app starts. */
export async function newPerson(browser, { tools = ALL_TOOLS, rows = {}, size = { width: 1400, height: 875 } } = {}) {
  const ctx = await browser.newContext({ viewport: size, colorScheme: 'light' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  await page.goto(APP, { waitUntil: 'networkidle' });
  const all = { 'pt:v1:tools-on': JSON.stringify(tools), ...rows };
  await page.evaluate((r) => { for (const [k, v] of Object.entries(r)) localStorage.setItem(k, v); }, all);
  await page.reload({ waitUntil: 'networkidle' });
  return page;
}

export async function openSample(page) {
  await openPdf(page, SAMPLE);
  await page.selectOption('.preset-select', '1:48');
  await skipDoubleCheck(page);
  await page.locator('.unit-toggle button', { hasText: 'ft & in' }).click();
}

/** A spot on the sample house (its drawing is 68 by 44). */
export async function spot(page, x, y) {
  const c = await page.locator('.pdf-canvas').first().boundingBox();
  return [c.x + (x / 68) * c.width, c.y + (y / 44) * c.height];
}

export async function room(page, x, y) {
  await page.getByRole('button', { name: 'Quick Area' }).click();
  await page.waitForTimeout(300);
  await page.mouse.click(...(await spot(page, x, y)));
  await page.locator('.qa-card').waitFor({ timeout: 40000 });
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await page.waitForTimeout(300);
}

export async function line(page, ...pts) {
  await page.getByRole('button', { name: 'Measure', exact: true }).click();
  await page.waitForTimeout(300);
  for (const p of pts.slice(0, -1)) await page.mouse.click(...(await spot(page, ...p)));
  await page.mouse.dblclick(...(await spot(page, ...pts.at(-1))));
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await page.waitForTimeout(300);
}

/** Go to a trade; the first-time window is skipped unless told otherwise. */
export async function trade(page, name, { skip = true } = {}) {
  await page.locator('.tool-tabs').getByRole('tab', { name, exact: true }).click();
  await page.waitForTimeout(300);
  if (skip && (await page.locator('.price-basics').count())) await page.getByRole('button', { name: 'Skip for now' }).click();
}

export const words = async (page, sel) => ((await page.locator(sel).first().textContent({ timeout: 2000 }).catch(() => '')) ?? '').replace(/\s+/g, ' ');

/** Type a number of their own in every empty box of the questions, and in
 *  the ones that turn up after. `by(n)` picks the nth number. */
export async function answer(page, by) {
  let n = 0;
  for (;;) {
    const i = await page.locator('.price-ask input').evaluateAll((e) => e.findIndex((x) => x.value.trim() === ''));
    if (i < 0) return n;
    const box = page.locator('.price-ask input').nth(i);
    const ours = parseFloat(((await box.getAttribute('placeholder')) ?? '').replace('e.g. ', ''));
    await box.fill(String(by(n++, ours)));
    await box.blur();
    if (n > 150) throw new Error('the questions never end');
  }
}
