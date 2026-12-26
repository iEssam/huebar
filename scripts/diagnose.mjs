import { devices, webkit } from '@playwright/test';
import { readFileSync } from 'node:fs';
const browser = await webkit.launch();
const NEW = readFileSync('dist/huebar.global.js', 'utf8'), OLD = readFileSync('../old/dist/huebar.global.js', 'utf8');
const L = `[...document.querySelectorAll('html > [data-huebar-ui]')].filter(e=>+e.style.zIndex<0)`;
const set = (i, p, v) => `${L}[${i}]?.style.setProperty('${p}','${v}','important')`;
const V = { old: [OLD, {}], new: [NEW, {}], 'no overscroll': [NEW, { overscroll: false }] };
for (const [name, [lib, options, tweak]] of Object.entries(V)) {
  const page = await browser.newPage({ ...devices['iPhone 15'] });
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}section{height:100vh}</style><section style="background:#000"></section>');
  await page.addScriptTag({ content: lib });
  const r = await page.evaluate(async ([options, tweak]) => {
    const Lib = window.Huebar;
    const bar = Lib.createHuebar({ transition: false, ...options });
    await new Promise((r) => setTimeout(r, 300));
    const out = [];
    for (let i = 0; i < 12; i++) {
      bar.set('#000', false);
      await new Promise((r) => setTimeout(r, 80));
      if (tweak) eval(tweak);
      await new Promise((r) => setTimeout(r, 80));
      out.push(await new Promise((r) => { let n = 0; const off = bar.on('paint', (e) => { n++; if (e.top === '#ffffff') { off(); r(n); } }); bar.set('#fff', { duration: 150, easing: 'linear' }); }));
    }
    return out;
  }, [options, tweak]);
  console.log('@@', name.padEnd(28), r.join(' '));
  await page.close();
}
await browser.close();
