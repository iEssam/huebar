import { compile } from 'tailwindcss';
import plugin from '../../src/tailwind.js';
import { test } from './fixture.js';

async function styles(classes: string) {
  const { build } = await compile('@theme{--color-brand:#123456;--color-sky:oklch(0.746 0.16 232.661)}@custom-variant dark (&:where(.dark, .dark *));@plugin "huebar/tailwind";@tailwind utilities;', {
    loadModule: async () => ({ path: '', base: '', module: plugin as never }),
  });
  return `<style>${build(classes.split(' '))}:root{--color-brand:#123456}</style>`;
}

for (const light of [false, true]) {
  test.describe(light ? 'light edition' : 'full edition', () => {
    test.beforeEach(({ h }) => {
      h.light = light;
    });

    test('utilities color the bars, children included', async ({ h }) => {
      await h.open('<section class="huebar-brand huebar-bottom-[#ff0000]"><div style="height:100vh;background:#0a0"></div></section>', {}, await styles('huebar-brand huebar-bottom-[#ff0000]'));
      await h.expect('#123456', '#ff0000');
    });

    test('variants change the bars with the theme', async ({ h, page }) => {
      await h.open('<section class="huebar-brand dark:huebar-[#000000]"></section>', {}, await styles('huebar-brand dark:huebar-[#000000]'));
      await h.expect('#123456', '#123456');
      await page.evaluate(() => (document.documentElement.className = 'dark'));
      await h.expect('#000000', '#000000');
    });

    test('ignore skips an element, and auto reads inside one', async ({ h }) => {
      await h.open(
        '<div class="huebar-ignore" style="position:fixed;inset:0;background:#f00"></div><section class="huebar-brand"><div class="huebar-auto" style="height:100vh;background:#00aa00"></div></section>',
        {},
        await styles('huebar-ignore huebar-brand huebar-auto'),
      );
      await h.expect('#00aa00', '#00aa00');
    });

    test('attributes win over utilities', async ({ h }) => {
      await h.open('<section class="huebar-brand" data-huebar-top="#ff0000"></section>', {}, await styles('huebar-brand'));
      await h.expect('#ff0000', '#123456');
    });
  });
}
