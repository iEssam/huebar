import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { build, context } from 'esbuild';
import { compile } from 'tailwindcss';

const serve = process.argv.includes('--serve');
rmSync('site/dist', { recursive: true, force: true });
mkdirSync('site/dist', { recursive: true });
for (const file of ['index.html', 'stage.html', 'extended.html', 'favicon.svg', 'og.png']) cpSync(`site/${file}`, `site/dist/${file}`);

const options = {
  entryPoints: ['site/main.ts', 'site/stage.ts', 'site/main.css', 'site/stage.css'],
  outdir: 'site/dist',
  bundle: true,
  define: { __LIGHT__: 'false' },
  external: ['./light.js'],
  minify: !serve,
  sourcemap: serve,
  format: 'esm',
  target: ['es2022', 'safari16', 'chrome110', 'firefox115'],
  loader: { '.woff2': 'file' },
  assetNames: 'fonts/[name]',
  logLevel: 'info',
};

// Experimental page uses the unchanged full library, bundled separately.
await build({ ...options, entryPoints: [{ in: 'src/index.ts', out: 'extended-huebar' }], external: [] });

// The light edition is a build of its own, as it is on npm.
await build({ ...options, entryPoints: ['site/light.ts'], external: [], define: { __LIGHT__: 'true' }, mangleProps: /^_[a-z]/ });

// The Tailwind scene uses real Tailwind output.
const { outputFiles } = await build({ entryPoints: ['src/tailwind.ts'], bundle: true, format: 'esm', write: false });
const { default: plugin } = await import(`data:text/javascript,${encodeURIComponent(outputFiles[0].text)}`);
const tailwind = await compile(
  `@theme { --color-indigo-950: oklch(0.257 0.09 281.288); --color-amber-300: oklch(0.879 0.169 91.605); --color-rose-500: oklch(0.645 0.246 16.439); --color-emerald-700: oklch(0.508 0.118 165.612); }
  @plugin "huebar/tailwind"; @tailwind utilities;`,
  { loadModule: async () => ({ path: '', base: '', module: plugin }) },
);
writeFileSync(
  'site/dist/tailwind.css',
  tailwind.build(['bg-amber-300', 'bg-emerald-700', 'bg-rose-500', 'huebar-indigo-950', 'huebar-bottom-rose-500', 'huebar-auto']),
);

if (serve) {
  const ctx = await context(options);
  await ctx.watch();
  await ctx.serve({ servedir: 'site/dist', host: '0.0.0.0', port: 4173 });
} else {
  await build(options);
}
