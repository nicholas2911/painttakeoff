/* Shift + scroll zooms (mouse wheel, and Shift + two-finger swipe on a
 * trackpad, which Windows may deliver as a sideways scroll), centred on the
 * cursor; plain scroll still pans; Ctrl + scroll / pinch still zooms.
 * The lock button (and L) freezes the page against scroll, trackpad and
 * drag, with a hint, while the zoom buttons still work.
 *   node zoom-lock-app.mjs */
import { chromium } from 'playwright-core';
import { openPdf } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await page.goto('http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await openPdf(page, PDF);
await page.waitForTimeout(800);

const zoom = async () => parseInt((await page.locator('.zoom-pct').textContent()) ?? '0', 10);
const layer = async () => page.locator('.page-layer').evaluate((el) => getComputedStyle(el).transform);
// page point (PDF points) under a screen point, from where the picture really
// is. The canvas holds one piece of the page, placed by left/top; until the
// sharp picture is drawn the old one is stretched by the layer's scale (a),
// and the zoom shown already includes that stretch.
const pageFrac = async (x, y) => {
  const c = await page.evaluate(() => {
    const el = document.querySelector('.page-layer canvas');
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, left: parseFloat(el.style.left), top: parseFloat(el.style.top), a: new DOMMatrix(getComputedStyle(document.querySelector('.page-layer')).transform).a };
  });
  const z = (await zoom()) / 100;
  return [(x - c.x + c.left * c.a) / z, (y - c.y + c.top * c.a) / z];
};
const vb = await page.locator('.viewer').boundingBox();
const cx = vb.x + vb.width * 0.35;
const cy = vb.y + vb.height * 0.45;
await page.mouse.move(cx, cy);
const settle = () => page.waitForTimeout(450);

// ---- Shift + wheel zooms in at the cursor ----
const z0 = await zoom();
const f0 = await pageFrac(cx, cy);
await page.keyboard.down('Shift');
await page.mouse.wheel(0, -300);
await page.keyboard.up('Shift');
await settle();
const z1 = await zoom();
const f1 = await pageFrac(cx, cy);
check('Shift + scroll up zooms in', z1 > z0 * 1.3, `${z0}% → ${z1}%`);
check('…keeping the spot under the cursor', Math.abs(f1[0] / f0[0] - 1) < 0.015 && Math.abs(f1[1] / f0[1] - 1) < 0.015, `page pt ${f0.map((v) => v.toFixed(0))} → ${f1.map((v) => v.toFixed(0))}`);

// ---- Shift + sideways scroll (how Windows can deliver it) zooms out ----
await page.keyboard.down('Shift');
await page.mouse.wheel(300, 0);
await page.keyboard.up('Shift');
await settle();
const z2 = await zoom();
check('Shift + sideways scroll zooms out', z2 < z1 / 1.3, `${z1}% → ${z2}%`);

// ---- trackpad: many small Shift + two-finger deltas ----
await page.keyboard.down('Shift');
for (let i = 0; i < 20; i++) await page.mouse.wheel(0, -8);
await page.keyboard.up('Shift');
await settle();
const z3 = await zoom();
check('Shift + two-finger swipe zooms smoothly', z3 > z2 * 1.2 && z3 < z2 * 1.8, `${z2}% → ${z3}%`);

// ---- plain scroll still pans; Ctrl + scroll still zooms ----
const t0 = await layer();
await page.mouse.wheel(0, 200);
await settle();
check('plain scroll pans, no zoom', (await zoom()) === z3 && (await layer()) !== t0);
await page.keyboard.down('Control');
await page.mouse.move(cx, cy);
await page.mouse.wheel(0, -200);
await page.keyboard.up('Control');
await settle();
const z4 = await zoom();
check('Ctrl + scroll (pinch) still zooms', z4 > z3, `${z3}% → ${z4}%`);

// ---- lock ----
await page.getByRole('button', { name: 'Lock the page' }).click();
check('lock button shows locked', (await page.getByRole('button', { name: 'Unlock the page' }).getAttribute('aria-pressed')) === 'true');
const tl = await layer();
await page.mouse.move(cx, cy);
await page.mouse.wheel(0, 300);
await page.keyboard.down('Shift');
await page.mouse.wheel(0, -300);
await page.keyboard.up('Shift');
await page.keyboard.down('Control');
await page.mouse.wheel(0, -300);
await page.keyboard.up('Control');
await settle();
check('locked: scroll, Shift and Ctrl scroll leave the page put', (await zoom()) === z4 && (await layer()) === tl);
const toast = (await page.locator('.toast').allTextContents()).join(' ');
check('locked: says how to unlock', toast.includes('The page is locked'), toast);
// drag in Move Around mode
await page.getByRole('button', { name: 'Move Around' }).click();
await page.mouse.move(cx, cy);
await page.mouse.down();
await page.mouse.move(cx + 200, cy + 120, { steps: 8 });
await page.mouse.up();
await settle();
check('locked: dragging leaves the page put', (await layer()) === tl);
await page.getByRole('button', { name: 'Zoom in (+)' }).click().catch(async () => page.locator('button[title="Zoom in (+)"]').click());
await settle();
check('locked: zoom buttons still work', (await zoom()) > z4);

// ---- L unlocks ----
await page.keyboard.press('l');
await page.waitForTimeout(150);
check('L unlocks', (await page.getByRole('button', { name: 'Lock the page' }).count()) === 1);
const tu = await layer();
await page.mouse.move(cx, cy);
await page.mouse.wheel(0, -200);
await settle();
check('unlocked: scroll pans again', (await layer()) !== tu);

// shortcuts list mentions it
await page.locator('button[title*="hortcut"], button[aria-label*="hortcut"]').first().click().catch(() => {});
const modal = (await page.locator('.modal').allTextContents()).join(' ');
if (modal) check('shortcut list mentions Shift + scroll and L', modal.includes('Shift + scroll') && modal.includes('Lock / unlock'), modal.slice(0, 120));

await browser.close();
console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
