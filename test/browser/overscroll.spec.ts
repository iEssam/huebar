import { expect, test } from './fixture.js';

const PAGE = '<section style="background:#0a0"></section><section style="background:#00f"></section><section></section>';
/** Only the page-end layers sit at the very back. */
const parts = () => [...document.querySelectorAll<HTMLElement>('html > [data-huebar-ui]')].filter((el) => +el.style.zIndex < 0).length;

for (const light of [false, true]) {
  test.describe(light ? 'light edition' : 'full edition', () => {
    test.beforeEach(({ h, page }) => {
      h.light = light;
      // Only iPhone and iPad get these layers, so the light edition has to be told it is one.
      if (light) return page.addInitScript(() => {
        Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile Safari/604.1' });
      });
    });

    test('adds page-end layers without changing what the page looks like', async ({ h, page }) => {
      await h.open(PAGE + '<footer style="height:300px"></footer>');
      if (!light) await page.evaluate(() => window.bar.configure({ overscroll: false }));
      await h.scroll(1e5);
      const size = () => page.evaluate(() => [document.documentElement.scrollHeight, document.documentElement.scrollWidth, scrollY]);
      const before = await size();
      if (light) {
        await page.evaluate(() => window.bar.destroy());
        const plain = await page.screenshot();
        await page.evaluate(() => (window.bar = window.Huebar.createHuebar({ transition: false })));
        await page.evaluate(() => dispatchEvent(new Event('scroll')));
        await expect.poll(() => page.evaluate(parts)).toBeGreaterThan(1);
        expect(await page.screenshot()).toEqual(plain);
      } else {
        const plain = await page.screenshot();
        await page.evaluate(() => window.bar.configure({ overscroll: true }));
        await expect.poll(() => page.evaluate(parts)).toBeGreaterThan(1);
        expect(await page.screenshot()).toEqual(plain);
      }
      expect(await size()).toEqual(before);
    });

    test('keeps the page background visible above a short footer', async ({ h, page }) => {
      const body = '<main style="height:2500px"></main><footer style="height:120px;background:#7a2048"></footer>';
      await h.open(body, light ? {} : { overscroll: true }, '<style>body{background:#8cf}</style>');
      await h.scroll(1e5);
      await expect.poll(() => page.evaluate(parts)).toBeGreaterThan(1);
      const covered = await page.screenshot();
      await page.evaluate(() => window.bar.destroy());
      expect(covered).toEqual(await page.screenshot());
    });

    test('keeps the layers away until the end is near, and removes them on destroy', async ({ h, page }) => {
      await h.open(PAGE, light ? {} : { overscroll: true });
      expect(await page.evaluate(parts)).toBe(0);
      await h.scroll(1e5);
      await expect.poll(() => page.evaluate(parts)).toBeGreaterThan(1);
      await h.scroll(0);
      await expect.poll(() => page.evaluate(parts)).toBe(0);
      await h.scroll(1e5);
      await expect.poll(() => page.evaluate(parts)).toBeGreaterThan(1);
      await page.evaluate(() => window.bar.destroy());
      expect(await page.evaluate(() => document.querySelectorAll('[data-huebar-ui]').length)).toBe(0);
    });

    test('adds nothing to a short page until it is touched', async ({ h, page }) => {
      await h.open('<section style="background:#7a2048"></section>', light ? {} : { overscroll: true });
      await h.expect('#7a2048', '#7a2048');
      await page.waitForTimeout(300);
      expect(await page.evaluate(parts)).toBe(0);
      await page.evaluate(() => document.body.dispatchEvent(new Event('touchstart', { bubbles: true })));
      await expect.poll(() => page.evaluate(parts)).toBeGreaterThan(1);
    });

    test('steps aside while a color animates, then takes the final one', async ({ h, page }) => {
      await h.open(PAGE, light ? {} : { overscroll: true });
      await h.scroll(1e5);
      await expect.poll(() => page.evaluate(parts)).toBeGreaterThan(1);
      const during = await page.evaluate(async () => {
        const layers = () => [...document.querySelectorAll<HTMLElement>('html > [data-huebar-ui]')].filter((el) => +el.style.zIndex < 0).length;
        window.bar.set('#7a2048', 1500 as never);
        const seen: number[] = [];
        // Frames, not time: a slow machine draws only a few in a while.
        while (seen.length < 5) {
          await new Promise(requestAnimationFrame);
          seen.push(layers());
        }
        return seen.slice(1);
      });
      expect(Math.max(...during)).toBe(0);
      await expect
        .poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('html > [data-huebar-ui]')].filter((el) => +el.style.zIndex < 0)[0]?.style.backgroundColor))
        .toBe('rgb(122, 32, 72)');
    });

    test('stands back when the page canvas is a gradient', async ({ h, page }) => {
      await h.open('<main style="height:3000px"></main>', light ? {} : { overscroll: true }, '<style>body{background:linear-gradient(red,blue)}</style>');
      await h.scroll(1e5);
      await h.expectReal();
      expect(await page.evaluate(parts)).toBe(0);
    });
  });
}

test('leaves other browsers alone by default', async ({ h, page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit is where the layers belong.');
  await h.open(PAGE);
  await h.scroll(1e5);
  await h.expect('#ffffff', '#ffffff');
  expect(await page.evaluate(parts)).toBe(0);
});

test('stands back when the bottom bar is see-through', async ({ h, page }) => {
  await h.open(PAGE, { overscroll: true });
  await h.scroll(1e5);
  await expect.poll(() => page.evaluate(parts)).toBeGreaterThan(1);
  await page.evaluate(() => window.bar.set({ bottom: 'transparent' }));
  await expect.poll(() => page.evaluate(parts)).toBe(0);
});
