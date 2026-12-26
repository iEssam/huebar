import { test } from './fixture.js';

const CANVAS = '<canvas width="300" height="300" style="display:block;width:100%;height:100vh"></canvas>';

test('reads a 2D canvas and keeps following it', async ({ h, page }) => {
  await h.open(CANVAS);
  const paint = (top: string, bottom: string) =>
    page.evaluate(([a, b]) => {
      const c = document.querySelector('canvas')!.getContext('2d')!;
      c.fillStyle = a!;
      c.fillRect(0, 0, 300, 150);
      c.fillStyle = b!;
      c.fillRect(0, 150, 300, 150);
    }, [top, bottom]);
  await paint('#e5482d', '#0f3d2e');
  await h.expect('#e5482d', '#0f3d2e');
  await paint('#f2d338', '#101010');
  await h.expect('#f2d338', '#101010');
});

test('reads WebGL right after a draw and keeps the last good color', async ({ h, page }) => {
  await h.open(`<div style="background:#ffffff">${CANVAS}</div>`);
  const drawn = await page.evaluate(() => {
    const gl = document.querySelector('canvas')!.getContext('webgl');
    if (!gl) return false;
    gl.clearColor(0, 0.2, 0.4, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    window.bar.sample();
    return true;
  });
  test.skip(!drawn, 'WebGL is unavailable here');
  await h.expect('#003366', '#003366');
  // The buffer is cleared after presenting, so later reads come back empty.
  await page.waitForTimeout(400);
  await h.expect('#003366', '#003366');
});

test('takes colors from a source function', async ({ h, page }) => {
  await h.open(CANVAS);
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    window.log = [window.bar.source(canvas, ({ edge }) => (edge === 'top' ? '#112233' : '#445566'))];
  });
  await h.expect('#112233', '#445566');
  await page.evaluate(() => (window.log[0] as () => void)());
  await h.expect('#ffffff', '#ffffff');
});

test('reads images and skips cross-origin pixels', async ({ h, page }) => {
  const svg = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#336699"/></svg>');
  await h.open(`<div style="background:#eeeeee"><img src="data:image/svg+xml,${svg}" style="display:block;width:100%;height:100vh;object-fit:cover"></div>`);
  await h.expect('#336699', '#336699');

  await page.route('http://other.test/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: decodeURIComponent(svg) }),
  );
  await page.evaluate(() => (document.querySelector('img')!.src = 'http://other.test/a.svg'));
  await h.expect('#eeeeee', '#eeeeee');
  // One tainted read must not break later ones.
  await page.evaluate((s) => (document.querySelector('img')!.src = `data:image/svg+xml,${s}`), svg);
  await h.expect('#336699', '#336699');
});
