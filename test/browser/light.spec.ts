import { expect, test } from './fixture.js';

const PAGE = '<section style="background:#0a0"></section><section style="background:#00f"></section><section></section>';

test.beforeEach(({ h }) => {
  h.light = true;
});

test('reads each edge as the page scrolls', async ({ h, page }) => {
  await h.open(PAGE);
  await h.expect('#00aa00', '#00aa00');
  await h.scroll(300);
  await h.expect('#00aa00', '#0000ff');
  expect(await h.meta()).toBe('#00aa00');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--huebar-bottom-text'))).toBe('#fff');
});

test('holds and releases colors', async ({ h, page }) => {
  await h.open(PAGE);
  await page.evaluate(() => window.bar.set({ top: '#123456' }));
  await h.expect('#123456', '#00aa00');
  expect((await h.state()).top.source).toBe('manual');
  await page.evaluate(() => window.bar.auto());
  await h.expect('#00aa00', '#00aa00');
  await page.evaluate(() => window.bar.set('rebeccapurple'));
  await h.expect('#663399', '#663399');
  await expect(page.evaluate(() => window.bar.set('nope'))).rejects.toThrow('is not a CSS color');
});

test('follows a theme change, an animated one included', async ({ h, page }) => {
  await h.open('<main style="height:2000px"></main>', {}, '<style>body{background:#fff;transition:background-color .3s}.dark{background:#111}</style>');
  await page.evaluate(() => (document.body.className = 'dark'));
  await h.expect('#111111', '#111111');
});

test('honors attributes', async ({ h }) => {
  await h.open('<section data-huebar-top="#abcdef" style="background:#0a0"></section>');
  await h.expect('#abcdef', '#00aa00');
});

test('fades by default and finishes on the exact color', async ({ h, page }) => {
  await h.open(PAGE, { transition: 200 });
  await h.scroll(1e5);
  await expect.poll(() => h.meta()).toBe('#ffffff');
  await page.evaluate(() => window.bar.set('#000', false));
  expect(await h.meta()).toBe('#000000');
});

test('leaves nothing behind', async ({ h, page }) => {
  await h.open(PAGE);
  const html = () => page.evaluate(() => document.documentElement.cloneNode(false) as HTMLElement).then(() => page.evaluate(() => [document.documentElement.getAttribute('style'), document.body.getAttribute('style'), document.querySelectorAll('[data-huebar-ui],meta[name=theme-color]').length]));
  await h.scroll(500);
  await page.evaluate(() => window.bar.destroy());
  expect(await html()).toEqual([null, null, 0]);
});
