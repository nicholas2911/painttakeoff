/* Shared helpers for the smoke suites (v0.6+: everything opens through
 * the project flow — New Project → page picker → viewer). */

/** Open a PDF through the full project flow (all pages selected). */
export async function openPdf(page, pdfPath, { timeout = 60000 } = {}) {
  await page.setInputFiles('input[type=file]', pdfPath);
  await page.waitForSelector('.modal .np-input.big', { timeout: 15000 });
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.waitForSelector('.picker-modal', { timeout: 30000 });
  await page.locator('.picker-footer .go-button').click();
  await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout });
  await page.waitForTimeout(500);
}

/** Reopen the (single) project from the dashboard after a reload. */
export async function reopenProject(page, { timeout = 60000 } = {}) {
  await page.waitForSelector('.dash-card', { timeout: 15000 });
  await page.locator('.dash-card').first().click();
  await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout });
  await page.waitForTimeout(500);
}

/** Click "Skip this" on the scale double-check, if it's still up: the plan's
 *  own dimensions may confirm the scale and close the prompt first. */
export async function skipDoubleCheck(page) {
  const btn = page.getByRole('button', { name: 'Skip this' });
  await btn.waitFor({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(600);
  if (await btn.count()) await btn.click({ timeout: 3000 }).catch(() => {});
}

/** Take every example price in the window that is open ("Use 55"). */
export async function useExamples(page) {
  const use = page.locator('.modal .price-use');
  while (await use.count()) await use.first().click();
}

/** A General Contractor bid asks how long the job is: 4 weeks. Leaves the
 *  bid closed, on the General Contractor tab. */
export async function fourWeeks(page) {
  await page.locator('.tool-tabs').getByRole('tab', { name: 'General Contractor', exact: true }).click();
  await page.keyboard.press('q');
  const weeks = page.locator('.gc-sheet').getByLabel('Job length (weeks)');
  await weeks.fill('4');
  await weeks.blur();
  await page.keyboard.press('Escape');
  await page.locator('.gc-sheet').waitFor({ state: 'detached' });
}
