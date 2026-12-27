// README pictures, made from the made-up shop page.
import { launch, serve } from '../test/harness.js';

const site = await serve();
const ext = await launch({ options: { viewport: { width: 700, height: 620 }, deviceScaleFactor: 2 } });
const shot = (page, name) => page.screenshot({ path: `docs/${name}.png` });
try {
  // Before: the same page with the extension turned off.
  const plain = await launch({ grant: false, options: { viewport: { width: 700, height: 620 }, deviceScaleFactor: 2 } });
  const before = await plain.newPage();
  await before.goto(`${site.url}shop.html`);
  await before.waitForTimeout(1000);
  await shot(before, 'before');
  await plain.close();

  const page = await ext.newPage();
  await page.goto(`${site.url}shop.html`);
  await page.waitForTimeout(1500);
  await shot(page, 'after');
  const ui = await ext.popup(page);
  await ui.getByRole('listitem').first().waitFor();
  await ui.setViewportSize({ width: 372, height: 660 });
  await ui.locator('#site').evaluate((p) => { p.textContent = 'shop.example'; });
  await ui.screenshot({ path: 'docs/popup.png', fullPage: true });
} finally {
  await ext.close();
  site.close();
}
