import { expect, test } from './fixture.js';

const TALL = '<main style="height:3000px;position:relative"></main>';
const FULL = 'position:fixed;inset:0;';
const FADE = 'background:linear-gradient(#e63946,#1d3557)';
const pseudo = (selector: string, css: string) => `<style>${selector}{content:"";${css}}</style>`;

/** Each page is compared with a screenshot of itself, so nothing here states an answer. */
const PAGES: Record<string, [body: string, head?: string]> = {
  'body::before fixed gradient': [TALL, pseudo('body::before', `${FULL}z-index:-1;${FADE}`)],
  'body::after fixed gradient': [TALL, pseudo('body::after', `${FULL}z-index:-1;${FADE}`)],
  'html::before fixed gradient': [TALL, pseudo('html::before', `${FULL}z-index:-1;${FADE}`)],
  'body::before with no z-index, over a body color': [TALL, `<style>body{background:#fa0}</style>${pseudo('body::before', FULL + FADE)}`],
  'body::before that ignores the pointer': [TALL, pseudo('body::before', `${FULL}pointer-events:none;${FADE}`)],
  'body::before above every section': ['<section style="background:#0a0"></section><section></section>', pseudo('body::before', `${FULL}z-index:5;${FADE}`)],
  'body::before beneath an opaque section': ['<section style="background:#0a0"></section><section></section>', pseudo('body::before', `${FULL}z-index:-1;${FADE}`)],
  '::before and ::after at once': [TALL, pseudo('body::before', `${FULL}z-index:-1;${FADE}`) + pseudo('body::after', `${FULL}z-index:-1;background:rgb(255 255 0/.4)`)],
  'half-transparent body::before': [TALL, `<style>body{background:#246}</style>${pseudo('body::before', `${FULL}z-index:-1;opacity:.5;${FADE}`)}`],
  'body::before hidden by <html> and <body> colors': [TALL, `<style>html{background:#345}body{background:#f7f}</style>${pseudo('body::before', `${FULL}z-index:-1;${FADE}`)}`],
  'body::before kept in front by isolation': [TALL, `<style>html{background:#345}body{background:#f7f;isolation:isolate}</style>${pseudo('body::before', `${FULL}z-index:-1;${FADE}`)}`],
  'body::before only at the top': [TALL, pseudo('body::before', `position:fixed;left:0;top:0;width:100%;height:80px;${FADE}`)],
  'body::before with display: none': [TALL, `<style>body{background:#246}</style>${pseudo('body::before', `${FULL}display:none;${FADE}`)}`],
  'section::before that fills its section': ['<section style="position:relative"></section><section></section>', pseudo('section::before', `position:absolute;inset:0;${FADE}`)],
  'section::before under the section text': ['<section style="position:relative;isolation:isolate;background:#fff"><p style="margin:0;height:100vh;background:#0a08">Text</p></section>', pseudo('section::before', `position:absolute;inset:0;z-index:-1;${FADE}`)],
  'section::after over the children': ['<section style="position:relative"><p style="margin:0;height:100vh;background:#0a0">Text</p></section>', pseudo('section::after', `position:absolute;inset:0;background:rgb(0 0 255/.5)`)],
  'moved body::before': [TALL, pseudo('body::before', `${FULL}z-index:-1;transform:translateY(-30px) scaleX(2);${FADE}`)],
  'fixed gradient div': [`<div style="${FULL}z-index:-1;${FADE}"></div>${TALL}`],
  'click-through gradient div': [`<div style="${FULL}pointer-events:none;${FADE}"></div>${TALL}`],
  'click-through div behind the page': [`<div style="${FULL}z-index:-1;pointer-events:none;${FADE}"></div>${TALL}`],
  'click-through div inside a wrapper': [`<div style="pointer-events:none"><div><div style="${FULL}${FADE}"></div></div></div>${TALL}`],
  'click-through layers by z-index': [`<div style="${FULL}z-index:2;pointer-events:none;background:#0a0"></div><div style="${FULL}z-index:1;pointer-events:none;background:#a00"></div>${TALL}`],
  'click-through layers in page order': [`<div style="${FULL}pointer-events:none;background:#0a0"></div><div style="${FULL}pointer-events:none;background:#a00"></div>${TALL}`],
  'see-through click-through div': [`<div style="${FULL}pointer-events:none;opacity:.3;background:#a00"></div>${TALL}`, '<style>body{background:#8cf}</style>'],
  'hidden click-through div': [`<div style="${FULL}pointer-events:none;visibility:hidden;background:#a00"></div>${TALL}`, '<style>body{background:#8cf}</style>'],
  'click-through div with a pseudo-element': [`<div id="bg" style="${FULL}pointer-events:none"></div>${TALL}`, pseudo('#bg::before', `position:absolute;inset:0;${FADE}`)],
  'click-through div under an opaque section': [`<div style="${FULL}z-index:-1;pointer-events:none;background:#a00"></div><section style="background:#0a0"></section><section></section>`],
  'fixed background attachment': [TALL, `<style>body{${FADE} fixed}</style>`],
  'gradient over a colored body': [TALL, '<style>body{background:linear-gradient(#0000,#000a) #6cf}</style>'],
};

/** Beyond the light edition: pseudo-elements on ordinary elements, and transforms. */
const FULL_ONLY = /^(?:section::|moved|click-through div with a pseudo)/;

for (const light of [false, true]) {
  test.describe(light ? 'light edition' : 'full edition', () => {
    for (const [name, [body, head]] of Object.entries(PAGES)) {
      if (light && FULL_ONLY.test(name)) continue;
      test(`matches the screen: ${name}`, async ({ h }) => {
        h.light = light;
        await h.open(body, {}, head);
        await h.expectReal();
        await h.scroll(700);
        await h.expectReal();
        await h.scroll(1e5);
        await h.expectReal();
      });
    }

    test('finds a click-through layer added later, and forgets it once removed', async ({ h, page }) => {
      h.light = light;
      await h.open(TALL);
      await h.expect('#ffffff', '#ffffff');
      await page.evaluate((style) => {
        const el = document.createElement('div');
        el.id = 'late';
        el.style.cssText = style;
        document.body.prepend(el);
      }, `${FULL}pointer-events:none;background:#00aa00`);
      await h.expect('#00aa00', '#00aa00');
      await page.evaluate(() => document.getElementById('late')!.remove());
      await h.expect('#ffffff', '#ffffff');
    });

    test('sample() sees a layer added on the line before it', async ({ h, page }) => {
      h.light = light;
      await h.open(TALL);
      const top = await page.evaluate((style) => {
        document.body.insertAdjacentHTML('afterbegin', `<div style="${style}"></div>`);
        window.bar.sample();
        return window.bar.state.top.color;
      }, `${FULL}pointer-events:none;background:#00aa00`);
      expect(top).toBe('#00aa00');
    });

    test('notices a layer that only a stylesheet rule adds', async ({ h, page }) => {
      h.light = light;
      await h.open(TALL, {}, '<style id="sheet"></style>');
      await page.evaluate((style) => {
        (document.getElementById('sheet') as HTMLStyleElement).sheet!.insertRule(`body::before{content:"";${style}}`);
        window.bar.refresh();
      }, `${FULL}z-index:-1;background:#00aa00`);
      await h.expect('#00aa00', '#00aa00');
    });

    test('follows a pseudo-element that a class changes', async ({ h, page }) => {
      h.light = light;
      await h.open(TALL, {}, `${pseudo('body::before', `${FULL}z-index:-1;background:#00aa00`)}<style>.night::before{background:#111122!important}.off::before{content:none!important}</style>`);
      await h.expect('#00aa00', '#00aa00');
      await page.evaluate(() => (document.body.className = 'night'));
      await h.expect('#111122', '#111122');
      await page.evaluate(() => (document.body.className = 'off'));
      await h.expect('#ffffff', '#ffffff');
    });

    test('attributes still win over a click-through layer', async ({ h }) => {
      h.light = light;
      await h.open(`<div data-huebar-top="#123456" data-huebar-bottom="ignore" style="${FULL}pointer-events:none;background:#a00"></div>${TALL}`);
      await h.expect('#123456', '#ffffff');
    });
  });
}

test('does not search more of the page than it needs to', async ({ h, page }) => {
  await h.open(TALL + '<div><i></i></div>'.repeat(5000));
  const styles = await page.evaluate(async () => {
    const real = window.getComputedStyle;
    let count = 0;
    window.getComputedStyle = (...args) => (count++, real(...args));
    for (let i = 0; i < 20; i++) {
      scrollTo(0, i * 20);
      await new Promise(requestAnimationFrame);
    }
    return count / 20;
  });
  expect(styles).toBeLessThan(15);
});
