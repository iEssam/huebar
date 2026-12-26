import { readFileSync } from 'node:fs';
import { expect, test as base } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Edge, Huebar, HuebarOptions, HuebarState } from '../../src/types.js';

declare global {
  interface Window {
    bar: Huebar;
    Huebar: { createHuebar(options?: HuebarOptions): Huebar };
    log: unknown[];
  }
}

const library = readFileSync('dist/huebar.global.js', 'utf8');
const RESET = `<style>*{box-sizing:border-box}html,body{margin:0}section{height:100vh}</style>`;

class Harness {
  constructor(readonly page: Page) {}

  /** Load markup on a real origin and start the library without transitions. */
  async open(body: string, options: HuebarOptions = {}, head = '') {
    await this.page.route('http://huebar.test/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">${RESET}${head}</head><body>${body}</body></html>`,
      }),
    );
    await this.page.goto('http://huebar.test/');
    await this.page.addScriptTag({ content: library });
    await this.page.evaluate((given) => {
      window.bar = window.Huebar.createHuebar({ transition: false, ...given });
    }, options);
  }

  state = (): Promise<HuebarState> => this.page.evaluate(() => window.bar.state);

  /** Wait for both target colors, `[top, bottom]`. */
  async expect(top: string, bottom: string) {
    await expect
      .poll(async () => {
        const s = await this.state();
        return [s.top.color, s.bottom.color];
      })
      .toEqual([top, bottom]);
  }

  scroll = (y: number) => this.page.evaluate((to) => window.scrollTo({ top: to, behavior: 'instant' }), y);

  meta = () =>
    this.page.evaluate(() => document.querySelector<HTMLMetaElement>('meta[name=theme-color]')?.content ?? null);

  strip = (edge: Edge) =>
    this.page.evaluate((e) => {
      const el = document.querySelector(`[data-huebar-strip=${e}]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { color: getComputedStyle(el).backgroundColor, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    }, edge);
}

export const test = base.extend<{ h: Harness }>({
  h: async ({ page }, use) => use(new Harness(page)),
});
export { expect };
