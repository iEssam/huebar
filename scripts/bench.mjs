// What Huebar costs on a page with 6,000 elements. Pass other script-tag builds
// to compare them under the same conditions: npm run bench -- old/huebar.global.js
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const builds = ['dist/huebar.global.js', 'dist/huebar-light.global.js', ...process.argv.slice(2)];
const cards = '<article><div><p>Text</p><p>More</p></div></article>'.repeat(150);
const sections = Array.from({ length: 10 }, (_, i) => `<section style="background:hsl(${i * 36} 60% 50%)">${cards}</section>`).join('');
const PAGES = {
  sections: `<style>article{padding:20px}</style>${sections}`,
  'fixed gradient': `<style>article{padding:20px}body::before{content:"";position:fixed;inset:0;z-index:-1;background:linear-gradient(red,blue)}</style>${sections.replace(/background:[^"]+/g, '')}`,
};

const browser = await chromium.launch();
for (const [name, html] of Object.entries(PAGES)) {
  console.log(`\n${name}`);
  for (const throttle of [1, 6]) {
    for (const file of builds) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width">${html}`);
      await page.addScriptTag({ content: readFileSync(file, 'utf8') });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
      const r = await page.evaluate(async () => {
        // Strips are forced on where the edition allows it, as on iPhone.
        const bar = window.Huebar.createHuebar({ transition: false, strips: true });
        const stats = (times) => {
          times.sort((a, b) => a - b);
          return [times[times.length >> 1], times[Math.floor(times.length * 0.95)]];
        };
        // One forced read, with nothing remembered.
        const reads = [];
        for (let i = 0; i < 300; i++) {
          scrollTo(0, i * 97);
          void document.documentElement.scrollTop;
          const start = performance.now();
          bar.sample();
          reads.push(performance.now() - start);
        }
        // Script time in each animation frame while scrolling.
        const frames = [];
        let calls = 0;
        const style = window.getComputedStyle;
        const real = window.requestAnimationFrame;
        window.requestAnimationFrame = (fn) => real((now) => {
          const start = performance.now();
          fn(now);
          frames.push(performance.now() - start);
        });
        let writes = 0;
        const observer = new MutationObserver((list) => (writes += list.length));
        observer.observe(document, { subtree: true, attributes: true, childList: true });
        for (let i = 0; i < 240; i++) {
          if (i === 200) window.getComputedStyle = (...args) => (calls++, style(...args));
          scrollTo(0, i * 25);
          await new Promise(real);
        }
        bar.destroy();
        return { read: stats(reads), frame: stats(frames), writes: writes / 240, calls: calls / 40 };
      });
      const ms = ([median, p95]) => `${median.toFixed(2)} / ${p95.toFixed(2)} ms`;
      console.log(`  ${throttle}x ${file.padEnd(38)} read ${ms(r.read)}   frame ${ms(r.frame)}   ${r.calls.toFixed(1)} style reads, ${r.writes.toFixed(2)} DOM writes a frame`);
      await page.close();
    }
  }
}
await browser.close();
