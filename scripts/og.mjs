// Draws the share image, site/og.png, with the showcase's own styles.
// Run after changing it: npm run site && node scripts/og.mjs
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const address = '<span class="address">your-site.com</span>';
const html = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/main.css"><style>
  html, body { width: 1200px; height: 630px; overflow: hidden; background: var(--tomato); }
  .mark { position: absolute; left: 64px; top: 52px; font-size: 40px; }
  h1 { position: absolute; left: 60px; bottom: 60px; width: 720px; font-size: 110px; line-height: 0.95; text-wrap: initial; }
  .phone { position: absolute; right: 70px; top: 36px; width: 330px; height: 558px; box-shadow: none; }
  .screen { grid-template-rows: 62px 1fr 92px; }
  .page { grid-area: 2 / 1; display: grid; grid-template-rows: 1fr 118px; }
  .page div { padding: 0 26px 24px; display: grid; align-content: end; }
  .page b { font-size: 58px; font-stretch: 118%; font-weight: 740; letter-spacing: -0.04em; line-height: 1; }
  .paint.after { clip-path: none; }
  .top .paint { font-size: 19px; background: var(--lemon); color: var(--ink); }
  .bottom .paint { background: var(--pine); color: #fff; }
  .address { font-size: 18px; }
</style>
<span class="mark">Huebar</span>
<h1>Browser bars that match your page</h1>
<div class="phone"><div class="screen">
  <div class="bar top"><div class="paint after"><span>9:41</span><span class="battery"></span></div></div>
  <div class="page"><div style="background:var(--lemon)"><b>Lemon</b></div><div style="background:var(--pine);color:var(--leaf)"><b>Pine</b></div></div>
  <div class="bar bottom"><div class="paint after">${address}</div></div>
</div></div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.route('http://og.test/**', (route) => {
  const { pathname } = new URL(route.request().url());
  return pathname === '/' ? route.fulfill({ contentType: 'text/html', body: html }) : route.fulfill({ body: readFileSync(`site/dist${pathname}`) });
});
await page.goto('http://og.test/');
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: 'site/og.png' });
await browser.close();
