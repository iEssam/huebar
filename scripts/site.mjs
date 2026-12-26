import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { build, context } from 'esbuild';

const serve = process.argv.includes('--serve');
rmSync('site/dist', { recursive: true, force: true });
mkdirSync('site/dist', { recursive: true });
for (const file of ['index.html', 'stage.html', 'favicon.svg', 'og.png']) cpSync(`site/${file}`, `site/dist/${file}`);

const options = {
  entryPoints: ['site/main.ts', 'site/stage.ts', 'site/main.css', 'site/stage.css'],
  outdir: 'site/dist',
  bundle: true,
  minify: !serve,
  sourcemap: serve,
  format: 'esm',
  target: ['es2022', 'safari16', 'chrome110', 'firefox115'],
  loader: { '.woff2': 'file' },
  assetNames: 'fonts/[name]',
  logLevel: 'info',
};

if (serve) {
  const ctx = await context(options);
  await ctx.watch();
  await ctx.serve({ servedir: 'site/dist', host: '0.0.0.0', port: 4173 });
} else {
  await build(options);
}
