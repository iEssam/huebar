import { expect, test } from './fixture.js';

const PAGE = '<section style="background:#e5482d"></section><section style="background:#0f3d2e"></section>';
const shown = { display: 'block' };
const hidden = { display: 'none' };

const strips = (page: import('@playwright/test').Page) =>
  page.evaluate(() =>
    ['top', 'bottom'].map((edge) => ({
      display: getComputedStyle(document.querySelector(`[data-huebar-strip=${edge}]`)!).display,
    })),
  );

test('a transparent edge drops its strip and keeps following the page', async ({ h, page }) => {
  await h.open(PAGE, { strips: true, colors: { bottom: 'transparent' } });
  await h.expect('#e5482d', '#e5482d');
  expect(await strips(page)).toEqual([shown, hidden]);
  expect((await h.state()).bottom).toMatchObject({ source: 'manual', transparent: true });
  expect((await h.state()).top.transparent).toBe(false);

  await h.scroll(300);
  await h.expect('#e5482d', '#0f3d2e');
  expect(await strips(page)).toEqual([shown, hidden]);

  await page.evaluate(() => window.bar.auto());
  expect(await strips(page)).toEqual([shown, shown]);
  expect((await h.strip('bottom'))!.color).toBe('rgb(15, 61, 46)');
  expect((await h.state()).bottom.transparent).toBe(false);
});

test('a layer can cover a transparent edge, and a transparent layer can clear one', async ({ h, page }) => {
  await h.open(PAGE, { strips: true, colors: 'rgb(0 0 0 / 0)' });
  expect(await strips(page)).toEqual([hidden, hidden]);
  await page.evaluate(() => (window.log = [window.bar.push({ bottom: '#123456' })]));
  await h.expect('#e5482d', '#123456');
  expect(await strips(page)).toEqual([hidden, shown]);
  await page.evaluate(() => (window.log[0] as () => void)());
  expect(await strips(page)).toEqual([hidden, hidden]);
  await page.evaluate(() => {
    window.bar.set('#ffffff');
    window.bar.push({ top: 'transparent' });
  });
  await h.expect('#e5482d', '#ffffff');
  expect(await strips(page)).toEqual([hidden, shown]);
});

test('changes to transparency raise a change event, even when the color holds', async ({ h, page }) => {
  await h.open(PAGE, { strips: true });
  const seen = await page.evaluate(() => {
    const out: boolean[] = [];
    window.bar.on('change', (state) => out.push(state.bottom.transparent));
    window.bar.set({ bottom: 'transparent' });
    window.bar.set({ bottom: 'transparent' });
    window.bar.auto();
    return out;
  });
  expect(seen).toEqual([true, false]);
});

test('markup can make an edge transparent while it is on screen', async ({ h, page }) => {
  await h.open(
    `<section style="background:#e5482d"></section>
     <section data-huebar-bottom="transparent" style="background:#0f3d2e"><p>Text</p></section>
     <section style="background:#ffffff"></section>`,
    { strips: true },
  );
  expect(await strips(page)).toEqual([shown, shown]);
  await h.scroll(300);
  await h.expect('#e5482d', '#0f3d2e');
  await expect.poll(() => strips(page)).toEqual([shown, hidden]);
  // Only the bottom was marked.
  await page.evaluate(() => window.scrollTo(0, innerHeight + 200));
  await h.expect('#0f3d2e', '#ffffff');
  await expect.poll(() => strips(page)).toEqual([shown, shown]);
});

test('a marked body applies to the whole page, and strips added later stay hidden', async ({ h, page }) => {
  await h.open('<script>document.body.dataset.huebar="transparent"</script>', { strips: false }, '<style>body{background:#0f3d2e}</style>');
  await h.expect('#0f3d2e', '#0f3d2e');
  await page.evaluate(() => window.bar.configure({ strips: true }));
  expect(await strips(page)).toEqual([hidden, hidden]);
});

for (const how of ['markup', 'set']) test(`a modal still colors the bars when ${how} made them transparent`, async ({ h, page }) => {
  await h.open(
    `<section ${how === 'markup' ? 'data-huebar="transparent"' : ''} style="background:#ffffff"></section>
     <dialog style="margin:auto 0 0;width:100%;max-width:none;height:200px;border:0;padding:0;background:#ff0000"></dialog>
     <style>::backdrop{background:rgb(0 0 0/.5)}</style>`,
    { strips: true, ...(how === 'set' && { colors: 'transparent' }) },
  );
  expect(await strips(page)).toEqual([hidden, hidden]);
  await page.evaluate(() => document.querySelector('dialog')!.showModal());
  await h.expect('#808080', '#ff0000');
  await expect.poll(() => strips(page)).toEqual([shown, shown]);
  await page.evaluate(() => document.querySelector('dialog')!.close());
  await expect.poll(() => strips(page)).toEqual([hidden, hidden]);
});

test('a transparent layer over a held color reports the page behind it', async ({ h, page }) => {
  await h.open(PAGE, { strips: true, colors: '#ffffff' });
  const color = await page.evaluate(() => {
    window.bar.push('transparent');
    return window.bar.state.bottom.color;
  });
  expect(color).toBe('#e5482d');
});

test('a transparent mark works on a background that ignores pointer events', async ({ h, page }) => {
  await h.open(
    '<div data-huebar="transparent" style="position:absolute;inset:0;pointer-events:none"></div>',
    { strips: true },
    '<style>body{background:#0f3d2e}</style>',
  );
  await h.expect('#0f3d2e', '#0f3d2e');
  expect(await strips(page)).toEqual([hidden, hidden]);
});
