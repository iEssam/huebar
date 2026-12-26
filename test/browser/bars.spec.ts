import { expect, test } from './fixture.js';

const PAGE = '<section style="background:#e5482d"></section><section style="background:#0f3d2e"></section>';
const rgb = { red: 'rgb(229, 72, 45)', green: 'rgb(15, 61, 46)' };

test.describe('Safari strips', () => {
  // These are the conditions in WebKit's LocalFrameView::fixedContainerEdges().
  test('meet every condition WebKit checks', async ({ h, page }) => {
    await h.open(PAGE, { strips: true });
    await h.scroll(await page.evaluate(() => innerHeight / 2));
    await h.expect('#e5482d', '#0f3d2e');
    const size = await page.evaluate(() => ({ w: document.documentElement.clientWidth, h: innerHeight }));
    const top = (await h.strip('top'))!;
    const bottom = (await h.strip('bottom'))!;
    expect([top.color, bottom.color]).toEqual([rgb.red, rgb.green]);
    expect(top.top).toBe(0);
    expect(bottom.bottom).toBeCloseTo(size.h, 0);
    for (const strip of [top, bottom]) {
      expect(strip.height).toBeGreaterThan(10);
      expect(strip.width).toBeGreaterThanOrEqual(size.w * 0.9);
    }
    const style = await page.evaluate(() => {
      const strip = document.querySelector('[data-huebar-strip=top]')!;
      const s = getComputedStyle(strip);
      // The strip has to be the topmost thing 4px in, ignoring pointer-events.
      (strip as HTMLElement).style.setProperty('pointer-events', 'auto', 'important');
      const hit = document.elementFromPoint(innerWidth / 2, 4) === strip;
      return { position: s.position, opacity: s.opacity, visibility: s.visibility, willChange: s.willChange, hit };
    });
    expect(style).toEqual({ position: 'fixed', opacity: '1', visibility: 'visible', willChange: 'transform', hit: true });
  });

  test('are invisible by default and never block input', async ({ h, page }) => {
    await h.open('<button style="position:fixed;inset:0 0 auto;height:10px;background:#fff;border:0" onclick="this.id=\'hit\'"></button>', { strips: true, auto: false, colors: '#ff0000' });
    const shot = async () => (await page.screenshot({ clip: { x: 0, y: 0, width: 40, height: 10 } })).toString('base64');
    const hidden = await shot();
    await page.evaluate(() => window.bar.configure({ strips: false }));
    expect(await shot()).toBe(hidden);
    await page.evaluate(() => window.bar.configure({ strips: true, stripFeather: 12 }));
    expect(await shot()).not.toBe(hidden);
    await page.mouse.click(100, 4);
    await expect(page.locator('#hit')).toHaveCount(1);
  });

  test('stay out of browsers that do not read them', async ({ h, page }) => {
    await h.open(PAGE);
    const webkit = await page.evaluate(() => window.bar.support.engine === 'webkit');
    expect(!!(await h.strip('top'))).toBe(webkit);
  });

  test('rise above a modal and settle back', async ({ h, page }) => {
    await h.open(`${PAGE}<dialog>Hello</dialog>`, { strips: true, stripFeather: 12 }, '<style>dialog::backdrop{background:rgb(0 0 0/.5)}</style>');
    await page.evaluate(() => document.querySelector('dialog')!.showModal());
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('[data-huebar-ui]:popover-open').length)).toBe(1);
    const strip = (await h.strip('top'))!;
    expect([strip.top, strip.height]).toEqual([0, 12]);
    await page.evaluate(() => document.querySelector('dialog')!.close());
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('[data-huebar-ui][popover]').length)).toBe(0);
    await expect.poll(async () => (await h.strip('top'))!.color).toBe(rgb.red);
  });
});

test.describe('modals', () => {
  test('blend the backdrop over the page', async ({ h, page }) => {
    await h.open('<section style="background:#fff"></section><dialog>Hi</dialog>', {}, '<style>dialog::backdrop{background:rgb(0 0 0/.5)}</style>');
    await h.expect('#ffffff', '#ffffff');
    await page.evaluate(() => document.querySelector('dialog')!.showModal());
    await h.expect('#808080', '#808080');
    await page.keyboard.press('Escape');
    await h.expect('#ffffff', '#ffffff');
  });

  test('split the edges for a bottom sheet', async ({ h, page }) => {
    await h.open('<section style="background:#fff"></section><dialog>Hi</dialog>', {}, `<style>
      dialog{border:0;margin:auto 0 0;width:100%;max-width:none;height:300px;background:#204060}
      dialog::backdrop{background:rgb(0 0 0/.5)}</style>`);
    await page.evaluate(() => document.querySelector('dialog')!.showModal());
    await h.expect('#808080', '#204060');
  });

  test('show the backdrop around a sheet that floats clear of the sides', async ({ h, page }) => {
    await h.open(
      `<section style="background:#ffffff"></section>
       <dialog style="margin:auto auto 0;width:calc(100% - 48px);max-width:none;height:200px;border:0;padding:0;background:#ff0000"></dialog>
       <style>::backdrop{background:rgb(0 0 0/.5)}</style>`,
      { strips: true },
    );
    await page.evaluate(() => document.querySelector('dialog')!.showModal());
    await h.expect('#808080', '#808080');
    await page.evaluate(() => document.querySelector('dialog')!.close());
    await h.expect('#ffffff', '#ffffff');
  });

  test('work for popovers and plain overlays', async ({ h, page }) => {
    await h.open('<section style="background:#fff"></section><div id="p" popover>Hi</div>', {}, '<style>#p::backdrop{background:#000}</style>');
    await page.evaluate(() => document.getElementById('p')!.showPopover());
    await h.expect('#000000', '#000000');
    await page.evaluate(() => {
      document.getElementById('p')!.hidePopover();
      document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0;background:#0000ff"></div>');
    });
    await h.expect('#0000ff', '#0000ff');
  });
});

test.describe('theme-color', () => {
  test('goes ahead of existing media-specific tags', async ({ h }) => {
    await h.open(PAGE, {}, '<meta name="theme-color" content="#fff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#000" media="(prefers-color-scheme: dark)">');
    expect(await h.meta()).toBe('#e5482d');
  });
  test('can be left alone', async ({ h }) => {
    await h.open(PAGE, { themeColor: false }, '<meta name="theme-color" content="#abcabc">');
    expect(await h.meta()).toBe('#abcabc');
  });
});

test.describe('root background', () => {
  test('follows the bottom edge without recoloring the page', async ({ h, page }) => {
    await h.open(
      `<section style="background:#0f3d2e"></section><section id="clear"></section><section style="background:#e5482d"></section>`,
      { root: 'bottom' },
      '<style>html{background:#fafafa}</style>',
    );
    const root = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    expect(await root()).toBe(rgb.green);
    // The transparent section still shows the original page color.
    const height = await page.evaluate(() => innerHeight);
    await h.scroll(height);
    await h.expect('#fafafa', '#fafafa');
    await h.scroll(height * 1.5);
    await h.expect('#fafafa', '#e5482d');
    expect(await root()).toBe(rgb.red);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(250, 250, 250)');
  });

  test('re-reads the page color when the theme changes', async ({ h, page }) => {
    await h.open('<section></section>', { root: 'bottom' }, '<style>html{background:#fff;transition:background .2s}html.dark{background:#111}</style>');
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    await h.expect('#111111', '#111111');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(17, 17, 17)');
  });
});

test('reports viewport geometry', async ({ h, page }) => {
  await h.open(PAGE);
  const read = () => page.evaluate(() => window.bar.viewport);
  const before = await read();
  expect(before.height).toBeGreaterThan(0);
  expect(before.large).toBeGreaterThanOrEqual(before.small);
  await page.setViewportSize({ width: 500, height: 400 });
  await expect.poll(async () => (await read()).height).not.toBe(before.height);
});
