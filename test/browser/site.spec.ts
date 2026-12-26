import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { expect, test } from '@playwright/test';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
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
  expect(scenes).toHaveLength(15);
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

test('the see-through scene lets the page run under the bottom bar', async ({ page }) => {
  await page.goto('http://site.test/');
  await page.getByRole('tab', { name: 'See-through', exact: true }).click();
  const phone = page.locator('#lab-phone');
  await phone.scrollIntoViewIfNeeded();
  await expect(phone.locator('.readout code').last()).toHaveText('transparent');
  const [frame, screen] = [await phone.locator('iframe').boundingBox(), await phone.locator('.screen').boundingBox()];
  expect(Math.round(frame!.y + frame!.height)).toBe(Math.round(screen!.y + screen!.height));

  await page.getByRole('tab', { name: 'Sections', exact: true }).click();
  await page.locator('[name=clearBottom]').check();
  await expect(phone.locator('.readout code').last()).toHaveText('transparent');
  await expect(page.locator('#config-code')).toContainText("colors: { bottom: 'transparent' }");
});

test('the iPhone Duo scene follows the page closed and open', async ({ page }) => {
  await page.goto('http://site.test/');
  await page.getByRole('tab', { name: 'iPhone Duo', exact: true }).click();
  const phone = page.locator('#lab-phone');
  await phone.scrollIntoViewIfNeeded();
  await expect(phone.locator('.readout')).toContainText('Side #f4d63a');
  await expect(phone.locator('.side .after')).toHaveCSS('background-color', 'rgb(244, 214, 58)');
  // WebKit freezes a frame that is off screen, and loses a scroll made while it is.
  const scrolled = (text: string) =>
    expect(async () => {
      await phone.locator('iframe').evaluate((el) => {
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        const frame = (el as HTMLIFrameElement).contentWindow!;
        frame.scrollTo(0, 0);
        frame.scrollTo(0, 340);
      });
      await expect(phone.locator('.readout')).toContainText(text, { timeout: 1000 });
    }).toPass({ timeout: 10_000 });
  await scrolled('Side #ff5b35');

  await page.getByRole('button', { name: 'Open the phone' }).click();
  await expect(phone.locator('.bar.side')).toBeHidden();
  await expect(phone.locator('.bar.top')).toBeVisible();
  await scrolled('Top #ff5b35');
});

test('the share image exists at the size the page declares', async ({ page }) => {
  await page.goto('http://site.test/');
  const meta = (name: string) => page.locator(`meta[property="og:image${name}"]`).getAttribute('content');
  const { pathname } = new URL((await meta(''))!);
  const size = await page.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return [String(image.naturalWidth), String(image.naturalHeight)];
  }, pathname);
  expect(size).toEqual([await meta(':width'), await meta(':height')]);
});

test('the backdrop, click-through, light and Tailwind scenes read the right colors', async ({ page }) => {
  await page.goto('http://site.test/');
  const phone = page.locator('#lab-phone');
  const read = phone.locator('.readout code');
  const open = async (name: string) => {
    await page.getByRole('tab', { name, exact: true }).click();
    await phone.scrollIntoViewIfNeeded();
  };
  await open('Backdrop');
  await expect(read.first()).toHaveText(/^#ff(?:b1|b0|af)/);
  await expect(read.last()).toHaveText(/^#4[b-d]2e83$|^#4[c-e]2e8/);
  await open('Click-through');
  await expect(read.first()).toHaveText(/^#ffd/);
  await phone.frameLocator('iframe').getByRole('button').click();
  await expect(read.first()).toHaveText(/^#0[d-f]1/);
  await open('Light edition');
  await expect(read.first()).toHaveText('#ffd9e6');
  await open('Tailwind');
  // The exact color, because the last scene's pink starts with #ffd too.
  await expect(read.first()).toHaveText('#ffd230');
  // WebKit loses a scroll made while the frame is off screen.
  await expect(async () => {
    await phone.locator('iframe').evaluate((el) => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const frame = (el as HTMLIFrameElement).contentWindow!;
      frame.scrollTo(0, 0);
      frame.scrollTo(0, 340);
    });
    await expect(read.first()).toHaveText('#1e1a4d', { timeout: 800 });
  }).toPass({ timeout: 8000 });
});
