import { expect, test } from './fixture.js';

const SECTIONS = `
  <section style="background:#e5482d"></section>
  <section style="background:#0f3d2e"></section>
  <section style="background:#f2d338"></section>`;

test('follows sections as they pass each edge', async ({ h, page }) => {
  await h.open(SECTIONS);
  await h.expect('#e5482d', '#e5482d');
  const height = await page.evaluate(() => innerHeight);
  await h.scroll(height / 2);
  await h.expect('#e5482d', '#0f3d2e');
  await h.scroll(height * 1.5);
  await h.expect('#0f3d2e', '#f2d338');
});

test('reads scrolling containers, not only the document', async ({ h, page }) => {
  await h.open(`<div id="s" style="height:100vh;overflow:auto">${SECTIONS}</div>`);
  await h.expect('#e5482d', '#e5482d');
  await page.evaluate(() => document.getElementById('s')!.scrollTo({ top: innerHeight, behavior: 'instant' }));
  await h.expect('#0f3d2e', '#0f3d2e');
});

test('composites translucent layers, opacity and the page canvas', async ({ h }) => {
  await h.open(
    `<div style="position:fixed;inset:0 0 auto;height:50px;background:rgb(0 0 0/.5)"></div>
     <div style="position:fixed;inset:auto 0 0;height:50px;background:#000;opacity:.5"></div>
     <section></section>`,
    {},
    '<style>body{background:#fff}</style>',
  );
  await h.expect('#808080', '#808080');
});

test('falls back to the page background', async ({ h }) => {
  await h.open('<section></section>', {}, '<style>html{background:#123456}</style>');
  await h.expect('#123456', '#123456');
});

test('reads gradients at the edge', async ({ h }) => {
  await h.open('<section style="background:linear-gradient(#f00,#00f)"></section>');
  const s = await h.state();
  expect(s.top.color).toMatch(/^#f[de]00/);
  expect(s.bottom.color).toMatch(/^#0\w00f[de]/);
});

test('understands wide-gamut and modern color syntax', async ({ h }) => {
  await h.open('<section style="background:oklch(0 0 0)"></section>');
  await h.expect('#000000', '#000000');
});

test('ignores small elements that happen to sit on the edge', async ({ h }) => {
  await h.open(`<section style="background:#0f3d2e"><button style="position:fixed;top:0;left:45%;width:10%;height:40px;background:#fff;border:0"></button></section>`);
  await h.expect('#0f3d2e', '#0f3d2e');
});

test('ignores wide buttons and cards that float clear of both sides', async ({ h, page }) => {
  await h.open(`<section style="background:#6fc2a5">
    <button style="position:fixed;bottom:0;left:24px;right:24px;width:calc(100% - 48px);height:46px;background:#14161a;border:0"></button></section>`);
  await h.expect('#6fc2a5', '#6fc2a5');
  // Reaching one side is enough, so split layouts still count.
  await page.evaluate(() => document.querySelector('button')!.style.setProperty('left', '0'));
  await h.expect('#6fc2a5', '#14161a');
});

test('keeps reading the page while iOS Safari is pinch-zoomed', async ({ h, page }) => {
  await h.open(SECTIONS);
  await h.expect('#e5482d', '#e5482d');
  // iOS shrinks innerWidth and innerHeight to the visible part, makes client
  // coordinates relative to it, and finds nothing outside. clientWidth stays.
  await page.evaluate(() => {
    const [width, height] = [innerWidth / 2.75, innerHeight / 2.75];
    const real = document.elementsFromPoint.bind(document);
    Object.defineProperty(window, 'innerWidth', { value: width });
    Object.defineProperty(window, 'innerHeight', { value: height });
    document.elementsFromPoint = (x, y) => (x < width && y < height ? real(x, y) : []);
    window.bar.sample();
  });
  await h.expect('#e5482d', '#e5482d');
});

test('obeys data-huebar attributes', async ({ h }) => {
  await h.open(`
    <header data-huebar="ignore" style="position:fixed;inset:0 0 auto;height:60px;background:#fff"></header>
    <section data-huebar-top="#111111" data-huebar-bottom="var(--foot)" style="--foot:#222222;background:#f00"></section>`);
  await h.expect('#111111', '#222222');
});

test('finds marked backgrounds that ignore pointer events', async ({ h }) => {
  await h.open(`<div data-huebar="#334455" style="position:fixed;inset:0;pointer-events:none"></div><section></section>`);
  await h.expect('#334455', '#334455');
});

test('looks inside open shadow roots', async ({ h, page }) => {
  await h.open('<x-page></x-page>');
  await page.evaluate(() => {
    document.querySelector('x-page')!.attachShadow({ mode: 'open' }).innerHTML =
      '<div style="height:100vh;background:#abcdef"></div>';
    window.bar.refresh();
  });
  await h.expect('#abcdef', '#abcdef');
});

test('notices route changes and replaced content', async ({ h, page }) => {
  await h.open('<main><section style="background:#e5482d"></section></main>');
  await h.expect('#e5482d', '#e5482d');
  await page.evaluate(() => {
    history.pushState({}, '', '/next');
    document.querySelector('main')!.innerHTML = '<section style="background:#0f3d2e"></section>';
  });
  await h.expect('#0f3d2e', '#0f3d2e');
});

test('survives a router replacing head and body', async ({ h, page }) => {
  await h.open('<section style="background:#e5482d"></section>');
  await page.evaluate(() => {
    document.head.innerHTML = '<meta name="theme-color" content="#ff00ff">';
    const body = document.createElement('body');
    body.innerHTML = '<div style="height:100vh;background:#0f3d2e"></div>';
    body.style.margin = '0';
    document.body.replaceWith(body);
  });
  await h.expect('#0f3d2e', '#0f3d2e');
  await expect.poll(h.meta).toBe('#0f3d2e');
});

test('follows theme changes through classes, variables and CSS transitions', async ({ h, page }) => {
  await h.open(
    '<section></section>',
    {},
    '<style>:root{--bg:#ffffff}:root.dark{--bg:#101010}html{background:var(--bg);transition:background-color .2s}</style>',
  );
  await h.expect('#ffffff', '#ffffff');
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await h.expect('#101010', '#101010');
  await page.evaluate(() => document.documentElement.style.setProperty('--bg', '#203040'));
  await h.expect('#203040', '#203040');
});

test('follows the system color scheme', async ({ h, page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await h.open('<section></section>', {}, '<style>html{background:#fff}@media(prefers-color-scheme:dark){html{background:#000}}</style>');
  await h.expect('#ffffff', '#ffffff');
  await page.emulateMedia({ colorScheme: 'dark' });
  await h.expect('#000000', '#000000');
});
