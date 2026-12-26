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
const light = readFileSync('dist/huebar-light.global.js', 'utf8');
const RESET = `<style>*{box-sizing:border-box}html,body{margin:0}section{height:100vh}</style>`;

class Harness {
  /** Load the light edition instead. */
  light = false;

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
    await this.page.addScriptTag({ content: this.light ? light : library });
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

  /** The colors the browser really painted at the top and bottom center. */
  async pixels(): Promise<[string, string]> {
    const shot = (await this.page.screenshot({ scale: 'css' })).toString('base64');
    return this.page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.width, image.height];
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const at = (y: number) => {
        const [r, g, b] = context.getImageData(image.width / 2, y, 1, 1).data;
        return `#${[r, g, b].map((n) => n!.toString(16).padStart(2, '0')).join('')}`;
      };
      return [at(2), at(image.height - 3)] as [string, string];
    }, shot);
  }

  /** Every edge must match what is on the screen, within 3 of 255 levels. */
  async expectReal() {
    const gap = (a: string, b: string) =>
      Math.max(...[1, 3, 5].map((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16))));
    const real = await this.pixels();
    await expect
      .poll(async () => {
        const s = await this.state();
        const read = [s.top.color, s.bottom.color];
        return Math.max(...read.map((color, i) => gap(color, real[i]!))) <= 3 ? 'match' : { read, real };
      })
      .toBe('match');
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
