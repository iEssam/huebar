import { createRequire } from 'node:module';
import postcss from 'postcss';
import { compile } from 'tailwindcss';
import { describe, expect, it } from 'vitest';
import plugin from '../../src/tailwind.js';

const three = createRequire(import.meta.url)('tailwindcss3') as (config: object) => postcss.AcceptedPlugin;
const theme = '@theme{--color-red-500:#f00;--color-brand:#123456}';

const build = {
  async 3(classes: string) {
    const config = { content: [{ raw: `<i class="${classes}">` }], darkMode: 'class', plugins: [plugin], theme: { extend: { colors: { red: { 500: '#f00' }, brand: '#123456' } } } };
    return (await postcss([three(config)]).process('@tailwind utilities', { from: undefined })).css;
  },
  async 4(classes: string) {
    const css = `${theme}@custom-variant dark (&:where(.dark, .dark *));@plugin "huebar/tailwind";@tailwind utilities;`;
    const { build } = await compile(css, { loadModule: async () => ({ path: '', base: '', module: plugin as never }) });
    return build(classes.split(' '));
  },
};

describe.each([3, 4] as const)('Tailwind %i', (version) => {
  const css = async (classes: string) => (await build[version](classes)).replace(/\s+/g, ' ');

  it('sets every edge, or one', async () => {
    const all = await css('huebar-red-500');
    for (const edge of ['top', 'bottom', 'left', 'right']) expect(all).toMatch(new RegExp(`--huebar-use-${edge}: `));
    const top = await css('huebar-top-brand');
    expect(top).toMatch(/--huebar-use-top: /);
    expect(top).not.toContain('--huebar-use-bottom');
  });

  it('lets one edge override the general utility', async () => {
    const out = await css('huebar-top-brand huebar-red-500');
    expect(out.indexOf('.huebar-red-500')).toBeGreaterThan(-1);
    expect(out.indexOf('.huebar-red-500')).toBeLessThan(out.indexOf('.huebar-top-brand'));
  });

  it('takes arbitrary colors, opacity, keywords and variants', async () => {
    expect(await css('huebar-[#abcdef]')).toContain('--huebar-use-top: #abcdef');
    expect(await css('huebar-brand/50')).toMatch(/--huebar-use-top: (?:rgb\(18 52 86 \/ 0\.5\)|color-mix|#12345680)/);
    expect(await css('huebar-transparent')).toContain('--huebar-use-top: transparent');
    expect(await css('huebar-bottom-ignore')).toContain('--huebar-use-bottom: ignore');
    expect(await css('huebar-auto')).toContain('--huebar-use-left: auto');
    expect(await css('dark:huebar-brand')).toContain('dark');
  });

  it('adds the bar colors and sizes to the theme', async () => {
    const out = await css('bg-huebar-top text-huebar-top-text h-huebar-screen pb-huebar-safe-bottom');
    expect(out).toContain('var(--huebar-top)');
    expect(out).toContain('var(--huebar-top-text)');
    expect(out).toContain('height: var(--huebar-height, 100dvh)');
    expect(out).toContain('padding-bottom: var(--huebar-safe-bottom, env(safe-area-inset-bottom, 0px))');
  });
});
