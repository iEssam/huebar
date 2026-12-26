import { expect, test } from './fixture.js';

test('drives theme-color from the top and the root from the bottom', async ({ h, page }) => {
  await h.open('<section style="background:#e5482d"></section><section style="background:#0f3d2e"></section>');
  const android = await page.evaluate(() => window.bar.support.platform === 'android');
  test.skip(!android, 'Android emulation only');
  await h.scroll(await page.evaluate(() => innerHeight / 2));
  await h.expect('#e5482d', '#0f3d2e');
  expect(await h.meta()).toBe('#e5482d');
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor))
    .toBe('rgb(15, 61, 46)');
  expect(await page.evaluate(() => window.bar.support.independent)).toBe(true);
});
