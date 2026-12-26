// Cost of one full read of both edges on a page with 4,000 elements.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const cards = '<article><div><p>Text</p><p>More</p></div></article>'.repeat(100);
await page.setContent(`<!doctype html><style>article{padding:20px}</style>${Array.from({ length: 10 }, (_, i) => `<section style="background:hsl(${i * 36} 60% 50%)">${cards}</section>`).join('')}`);
await page.addScriptTag({ content: readFileSync('dist/huebar.global.js', 'utf8') });
for (const throttle of [1, 6]) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  const result = await page.evaluate(() => {
    const bar = window.Huebar.createHuebar({ transition: false });
    const times = [];
    for (let i = 0; i < 400; i++) {
      scrollTo(0, i * 97);
      void document.documentElement.scrollTop;
      const start = performance.now();
      bar.sample();
      times.push(performance.now() - start);
    }
    bar.destroy();
    times.sort((a, b) => a - b);
    return { median: times[200], p95: times[380] };
  });
  console.log(`${throttle}x CPU slowdown: median ${result.median.toFixed(2)} ms, p95 ${result.p95.toFixed(2)} ms`);
}
await browser.close();
