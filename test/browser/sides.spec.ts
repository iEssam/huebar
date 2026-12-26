import { expect, test } from './fixture.js';
import type { Page } from '@playwright/test';

// What Safari on a closed iPhone Duo reports: a 466px screen with an 84px bar
// beside a 382px page. Playwright's desktop Chromium has no such bar to draw.
test.use({
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1',
  viewport: { width: 382, height: 580 },
});

// Playwright makes the screen as large as the page, so say otherwise.
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    Object.defineProperty(screen, 'width', { value: 466 });
    Object.defineProperty(screen, 'height', { value: 678 });
  }),
);

const SECTIONS = ['#e5482d', '#0f3d2e', '#a9d3f5']
  .map((color) => `<section style="height:400px;background:${color}"></section>`)
  .join('');

const sides = (page: Page) =>
  page.evaluate(() =>
    (['left', 'right'] as const).map((edge) => {
      const strip = document.querySelector(`[data-huebar-strip=${edge}]`)!;
      const { display, backgroundColor } = getComputedStyle(strip);
      const { width, height } = strip.getBoundingClientRect();
      return { shown: display !== 'none', color: backgroundColor, width, height, state: window.bar.state[edge]?.color ?? null };
    }),
  );

const strip = (color: string, state: string) => ({ shown: true, color, state, width: 12, height: 580 });

test('colors the bar beside the page with what most of that side shows', async ({ h, page }) => {
  await h.open(SECTIONS);
  await h.expect('#e5482d', '#0f3d2e');
  const red = strip('rgb(229, 72, 45)', '#e5482d');
  expect(await sides(page)).toEqual([red, red]);
  await h.scroll(300);
  const green = strip('rgb(15, 61, 46)', '#0f3d2e');
  await expect.poll(() => sides(page)).toEqual([green, green]);
});

test('picks the color that covers most of a mixed side', async ({ h, page }) => {
  await h.open(`<section style="height:67px;background:#1d4ed8"></section>
    <section style="height:209px;background:#ffffff"></section>
    <section style="height:219px;background:#e11d48"></section>
    <section style="height:900px;background:#ffffff"></section>`);
  await expect.poll(async () => (await sides(page)).map((s) => s.state)).toEqual(['#ffffff', '#ffffff']);
});

test('a narrow sidebar colors the bar on its own side only', async ({ h, page }) => {
  await h.open(`<section style="height:900px;background:#ffffff"></section>
    <nav style="position:fixed;top:0;left:0;width:100px;height:100%;background:#1d4ed8"></nav>`);
  await h.expect('#ffffff', '#ffffff');
  expect((await sides(page)).map((s) => s.state)).toEqual(['#1d4ed8', '#ffffff']);
});

test('an iframe has no side bars', async ({ h, page }) => {
  await h.open('<iframe src="/frame" style="width:200px;height:300px"></iframe>');
  const frame = page.frames()[1]!;
  await frame.addScriptTag({ path: 'dist/huebar.global.js' });
  expect(await frame.evaluate(() => window.Huebar.createHuebar().state.left)).toBeNull();
});

test('drops the side bars when the phone opens, and brings them back when it closes', async ({ h, page }) => {
  await h.open(SECTIONS);
  await page.evaluate(() => {
    window.log = [];
    window.bar.on('change', (state) => window.log.push(state.right?.color ?? null));
  });
  // Opened, the page is wider than the screen that iOS goes on reporting.
  await page.setViewportSize({ width: 951, height: 585 });
  await expect.poll(async () => (await sides(page)).map((s) => [s.shown, s.state])).toEqual([[false, null], [false, null]]);
  await h.expect('#e5482d', '#0f3d2e');
  await page.setViewportSize({ width: 382, height: 580 });
  await expect.poll(async () => (await sides(page)).map((s) => [s.shown, s.state])).toEqual([[true, '#e5482d'], [true, '#e5482d']]);
  expect(await page.evaluate(() => window.log)).toEqual([null, '#e5482d']);
});

test('finds the bars in landscape too', async ({ h, page }) => {
  await page.setViewportSize({ width: 594, height: 368 });
  await h.open(SECTIONS);
  await expect.poll(async () => (await sides(page)).map((s) => s.shown)).toEqual([true, true]);
  await page.setViewportSize({ width: 678, height: 404 });
  await expect.poll(async () => (await sides(page)).map((s) => s.shown)).toEqual([false, false]);
});

test('sides can be held, marked and released like any edge', async ({ h, page }) => {
  await h.open(`<section data-huebar-right="#123456" style="height:900px;background:#e5482d"></section>`);
  const states = () => sides(page).then((all) => all.map((s) => s.state));
  expect(await states()).toEqual(['#e5482d', '#123456']);
  await page.evaluate(() => window.bar.set({ right: '#ffffff' }));
  expect(await states()).toEqual(['#e5482d', '#ffffff']);
  await page.evaluate(() => window.bar.set('#000000'));
  expect(await states()).toEqual(['#000000', '#000000']);
  await page.evaluate(() => window.bar.auto());
  expect(await states()).toEqual(['#e5482d', '#123456']);
  // Nothing lies beneath a side bar, so it keeps the page color.
  await page.evaluate(() => window.bar.set('transparent'));
  expect((await sides(page)).map((s) => s.shown)).toEqual([true, true]);
  expect(await states()).toEqual(['#e5482d', '#123456']);
});

test('follows a modal down the side', async ({ h, page }) => {
  await h.open(
    `<section style="height:900px;background:#ffffff"></section>
     <dialog style="margin:auto 0 0;width:100%;max-width:none;height:150px;border:0;padding:0;background:#ff0000"></dialog>
     <style>::backdrop{background:rgb(0 0 0/.5)}</style>`,
  );
  await page.evaluate(() => document.querySelector('dialog')!.showModal());
  await expect.poll(async () => (await sides(page)).map((s) => s.state)).toEqual(['#808080', '#808080']);
  await page.evaluate(() => document.querySelector('dialog')!.close());
  await expect.poll(async () => (await sides(page)).map((s) => s.state)).toEqual(['#ffffff', '#ffffff']);
});

test.describe('elsewhere', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Safari/605.1.15',
    hasTouch: false,
  });
  test('a narrow desktop window has no side bars', async ({ h, page }) => {
    await h.open(SECTIONS, { strips: true });
    expect((await sides(page)).map((s) => [s.shown, s.state])).toEqual([[false, null], [false, null]]);
  });
});
