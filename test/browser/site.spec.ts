import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { expect, test } from '@playwright/test';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

test.beforeEach(async ({ page }) => {
  await page.route('http://site.test/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace(/\/$/, '/index.html');
    return route.fulfill({ contentType: TYPES[extname(path)], body: readFileSync(`site/dist${path}`) });
  });
});

test('every showcase scene runs and drives the drawn bars', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://site.test/');
  const scenes = await page.locator('#scenes button').allTextContents();
  expect(scenes).toHaveLength(8);
  for (const name of scenes) {
    await page.getByRole('tab', { name, exact: true }).click();
    // WebKit all but stops frames that are off screen, as this one is on phones.
    await page.locator('#lab-phone').scrollIntoViewIfNeeded();
    await expect(page.locator('#lab-phone .readout code')).toHaveCount(2);
    const read = () => page.locator('#lab-phone .top .after').evaluate((el) => el.style.background);
    await expect.poll(read, { message: `${name} left the bar white` }).not.toMatch(/^(?:|rgb\(255, 255, 255\))$/);
  }
  expect(errors).toEqual([]);
});

test('controls update the phone and the generated setup', async ({ page }) => {
  await page.goto('http://site.test/');
  // The demo loads lazily, and starts below the fold on phones.
  await page.locator('#lab-phone').scrollIntoViewIfNeeded();
  await expect(page.locator('#lab-phone .readout code')).toHaveCount(2);
  await page.locator('[name=holdTop]').check();
  await page.locator('[name=space]').selectOption('srgb');
  await expect(page.locator('#lab-phone .readout code').first()).toHaveText('#6b2fd6');
  await expect(page.locator('#config-code')).toContainText("colors: { top: '#6b2fd6' }");
  await expect(page.locator('#config-code')).toContainText("space: 'srgb'");
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.locator('#config-code')).toContainText('createHuebar()');
});
