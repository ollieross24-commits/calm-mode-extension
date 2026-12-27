import { test, expect } from '@playwright/test';
import { launch, serve } from '../harness.js';

let site;
let ext;
test.beforeAll(async () => { site = await serve(); });
test.afterAll(() => site.close());
test.afterEach(async () => {
  if (!ext) return;
  const { errors } = ext;
  await ext.close();
  ext = null;
  expect(errors).toEqual([]);
});

const open = async (name, options) => {
  ext = await launch(options);
  const page = await ext.newPage();
  await page.goto(site.url + name);
  return page;
};
const paused = (page, id) => page.evaluate((i) => document.getElementById(i).paused, id);
const overflow = (page) => page.evaluate(() => getComputedStyle(document.body).overflowY);
const registered = () => ext.worker.evaluate(() => chrome.scripting.getRegisteredContentScripts());
const origins = () => ext.worker.evaluate(async () => (await chrome.permissions.getAll()).origins);

test('nothing is touched or accessible before a site is turned on', async () => {
  const page = await open('shop.html', { grant: false });
  await page.waitForTimeout(1500);
  expect(await origins()).toEqual([]);
  expect(await registered()).toEqual([]);
  await expect(page.locator('#promo')).toBeVisible();
  await expect(page.locator('#stock')).toBeVisible();
  expect(await paused(page, 'auto')).toBe(false);
});

test('hides the pop-up, its dimmer and hurry-up messages, stops autoplay, restores scrolling', async () => {
  const page = await open('shop.html');
  await page.waitForTimeout(1500); // no checks before this: evaluate() counts as a user gesture
  for (const id of ['promo', 'dim', 'stock', 'viewers', 'countdown']) await expect(page.locator(`#${id}`), id).toBeHidden();
  await expect(page.locator('#price')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Green teapot' })).toBeVisible();
  expect(await paused(page, 'auto')).toBe(true);
  expect(await overflow(page)).toBe('auto');
});

test('a video the user starts is left playing', async () => {
  const page = await open('shop.html');
  await page.waitForTimeout(1500);
  await page.locator('#manual').focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(800);
  expect(await paused(page, 'manual')).toBe(false);
});

test('pop-ups and scripted videos that arrive late are caught', async () => {
  const page = await open('late.html');
  await page.waitForTimeout(6500);
  await expect(page.locator('#ready')).toBeHidden();
  await expect(page.locator('#late')).toBeHidden();
  expect(await paused(page, 'scripted')).toBe(true);
});

test('cookie, security, error, sign-in, payment, age, legal and deadline messages stay', async () => {
  const page = await open('keep.html');
  await page.waitForTimeout(1500);
  const kept = page.locator('[data-keep]');
  expect(await kept.count()).toBeGreaterThan(20);
  for (const item of await kept.all()) await expect(item, await item.textContent()).toBeVisible();
  expect(await overflow(page)).toBe('hidden');
  expect(await page.locator('#accept').evaluate(() => document.cookie)).toBe('');
});

test('a hidden pop-up comes back if it turns into an error', async () => {
  const page = await open('shop.html');
  await expect(page.locator('#promo')).toBeHidden();
  await page.locator('#promo p').evaluate((p) => { p.textContent = 'Error: we could not save your email.'; });
  await expect(page.locator('#promo')).toBeVisible();
});

test('popup lists what was hidden and Show again brings it back', async () => {
  const page = await open('shop.html');
  await page.waitForTimeout(1500);
  const ui = await ext.popup(page);
  await expect(ui.getByRole('switch')).toBeChecked();
  await expect(ui.locator('#site')).toHaveText('localhost');
  await expect(ui.getByRole('listitem')).toHaveCount(5);

  await ui.getByRole('button', { name: /^Show again: Pop-up/ }).press('Enter');
  await expect(page.locator('#promo')).toBeVisible();
  await expect(page.locator('#dim')).toBeVisible();
  expect(await overflow(page)).toBe('hidden'); // the page's own lock is back
  await ui.getByRole('button', { name: /^Show again: Hurry-up message: Only 2/ }).click();
  await expect(page.locator('#stock')).toBeVisible();
  await ui.getByRole('button', { name: /^Play again: Video paused: Teapot advert/ }).click();
  await expect(ui.getByRole('listitem')).toHaveCount(2);
  await page.waitForTimeout(800);
  await expect(page.locator('#promo')).toBeVisible(); // a rescan does not hide it again
  await expect(page.locator('#stock')).toBeVisible();
});

test('Turn everything off: one click, no reload, access given back', async () => {
  const page = await open('shop.html');
  await expect(page.locator('#promo')).toBeHidden();
  await page.evaluate(() => { window.notReloaded = true; });
  const ui = await ext.popup(page);
  await ui.getByRole('button', { name: 'Turn everything off' }).click();
  for (const id of ['promo', 'dim', 'stock', 'viewers', 'countdown']) await expect(page.locator(`#${id}`), id).toBeVisible();
  await expect(ui.getByRole('status')).toHaveText('Everything is off.');
  await expect(ui.getByRole('switch')).not.toBeChecked();
  await expect(ui.getByRole('listitem')).toHaveCount(0);
  expect(await page.evaluate(() => window.notReloaded)).toBe(true);
  expect(await overflow(page)).toBe('hidden');
  await expect.poll(origins).toEqual([]);
  await expect.poll(registered).toEqual([]);
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(page.locator('#promo')).toBeVisible();
});

test('the site switch removes the permission, and asks for it from the click', async () => {
  const page = await open('shop.html');
  await expect(page.locator('#promo')).toBeHidden();
  const ui = await ext.popup(page);
  await ui.getByRole('switch').press('Space');
  await expect(ui.getByRole('status')).toHaveText('Off for this site.');
  await expect(page.locator('#promo')).toBeVisible();
  expect(await origins()).toEqual([]);
  await expect.poll(registered).toEqual([]);

  // Chrome's prompt cannot be automated, so stand in for the answer and check what was asked.
  await ui.evaluate(() => {
    chrome.permissions.request = async (wanted) => { window.asked = { wanted, gesture: navigator.userActivation.isActive }; return false; };
  });
  await ui.getByRole('switch').click();
  await expect(ui.getByRole('status')).toHaveText('Nothing changed.');
  await expect(ui.getByRole('switch')).not.toBeChecked();
  expect(await ui.evaluate(() => window.asked)).toEqual({ wanted: { origins: ['http://localhost/*'] }, gesture: true });

  await ui.evaluate(() => { chrome.permissions.request = async () => { throw new Error('no'); }; });
  await ui.getByRole('switch').click();
  await expect(ui.getByRole('status')).toHaveText('Chrome would not change this site.');
});
