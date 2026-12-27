import { expect, test } from './fixture.js';

const PAGE = '<section style="background:#e5482d"></section><section style="background:#0f3d2e"></section>';

test('holds and releases each edge independently', async ({ h, page }) => {
  await h.open(PAGE);
  await page.evaluate(() => window.bar.set({ top: '#000' }));
  await h.expect('#000000', '#e5482d');
  expect((await h.state()).top.source).toBe('manual');
  await page.evaluate(() => window.bar.set('#fff'));
  await h.expect('#ffffff', '#ffffff');
  await page.evaluate(() => window.bar.auto('bottom'));
  await h.expect('#ffffff', '#e5482d');
  await page.evaluate(() => window.bar.auto());
  await h.expect('#e5482d', '#e5482d');
});

test('stacks layers and removes them in any order', async ({ h, page }) => {
  await h.open(PAGE);
  await page.evaluate(() => {
    const first = window.bar.push('#111111');
    const second = window.bar.push({ bottom: '#222222' });
    window.log = [first, second];
  });
  await h.expect('#111111', '#222222');
  await page.evaluate(() => (window.log[0] as () => void)());
  await h.expect('#e5482d', '#222222');
  await page.evaluate(() => {
    (window.log[1] as () => void)();
    (window.log[1] as () => void)();
  });
  await h.expect('#e5482d', '#e5482d');
});

test('rejects invalid colors by name', async ({ h, page }) => {
  await h.open(PAGE);
  const message = await page.evaluate(() => {
    try {
      window.bar.set('blurple');
    } catch (error) {
      return String(error);
    }
    return '';
  });
  expect(message).toContain('"blurple" is not a CSS color');
  await h.expect('#e5482d', '#e5482d');
});

test('runs fully manually with auto off', async ({ h }) => {
  await h.open(PAGE, { auto: false, colors: { top: 'rebeccapurple', bottom: 'var(--x, #010203)' } });
  await h.expect('#663399', '#010203');
});

test('animates through intermediate colors and ends exactly', async ({ h, page }) => {
  await h.open('<section style="background:#000"></section>');
  const frames = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const seen: string[] = [];
        window.bar.on('paint', (event) => {
          seen.push(event.top);
          if (event.top === '#ffffff') resolve(seen);
        });
        window.bar.set('#fff', { duration: 150, easing: 'linear' });
      }),
  );
  expect(frames.length).toBeGreaterThan(3);
  expect([...frames].sort()).toEqual(frames);
  // The last animated frame can round to white just before the final write.
  await expect.poll(h.meta).toBe('#ffffff');
});

test('respects reduced motion unless told otherwise', async ({ h, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await h.open('<section style="background:#000"></section>', { transition: 5000 });
  await page.evaluate(() => window.bar.set('#fff'));
  expect(await h.meta()).toBe('#ffffff');
  await page.evaluate(() => {
    window.bar.configure({ respectReducedMotion: false });
    window.bar.set('#000');
  });
  expect(await h.meta()).not.toBe('#000000');
});

test('adjusts colors before painting', async ({ h, page }) => {
  await h.open(PAGE);
  await page.evaluate(() => window.bar.configure({ adjust: (color, edge) => (edge === 'top' ? '#123123' : color) }));
  await h.expect('#123123', '#e5482d');
});

test('publishes custom properties and events once per change', async ({ h, page }) => {
  await h.open(PAGE);
  await page.evaluate(() => {
    window.log = [];
    window.bar.on('change', (state) => window.log.push(state.top.color));
    window.bar.set('#fff');
    window.bar.set('#fff');
  });
  expect(await page.evaluate(() => window.log)).toEqual(['#ffffff']);
  const vars = await page.evaluate(() => {
    const s = getComputedStyle(document.documentElement);
    return ['--huebar-top', '--huebar-top-text', '--huebar-collapsed'].map((n) => s.getPropertyValue(n));
  });
  expect(vars).toEqual(['#ffffff', '#000', '0']);
});

test('leaves nothing behind after destroy', async ({ h, page }) => {
  const head = '<meta name="theme-color" content="#abcabc" media="(min-width: 1px)">';
  await h.open(PAGE, { strips: true, root: 'bottom' }, head);
  expect(await h.meta()).toBe('#e5482d');
  const left = await page.evaluate(() => {
    window.bar.destroy();
    window.bar.destroy();
    window.bar.sample();
    return {
      html: document.documentElement.getAttribute('style') || '',
      body: document.body.getAttribute('style') || '',
      ui: document.querySelectorAll('[data-huebar-ui]').length,
    };
  });
  expect(left).toEqual({ html: '', body: '', ui: 0 });
  expect(await h.meta()).toBe('#abcabc');
});

test('goes quiet when nothing changes', async ({ h, page }) => {
  await h.open(PAGE, { strips: true, root: 'bottom' });
  await page.waitForTimeout(300);
  const frames = await page.evaluate(async () => {
    let count = 0;
    const original = window.requestAnimationFrame;
    window.requestAnimationFrame = (fn) => (count++, original(fn));
    await new Promise((resolve) => setTimeout(resolve, 400));
    window.requestAnimationFrame = original;
    return count;
  });
  expect(frames).toBe(0);
});
