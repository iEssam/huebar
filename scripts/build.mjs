import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

rmSync('dist', { recursive: true, force: true });

const shared = { target: 'es2022', sourcemap: true, logLevel: 'warning' };
const entryPoints = ['src/index.ts', 'src/auto.ts'];

await Promise.all([
  // Splitting lets the two entries share one copy of the library.
  build({ ...shared, entryPoints, outdir: 'dist', bundle: true, splitting: true, format: 'esm', chunkNames: 'huebar' }),
  build({ ...shared, entryPoints, outdir: 'dist/cjs', bundle: true, format: 'cjs' }),
  build({
    ...shared,
    stdin: { contents: "export { createHuebar, detectSupport } from './index.js'; ", resolveDir: 'src', loader: 'ts' },
    outfile: 'dist/huebar.global.js',
    bundle: true,
    minify: true,
    format: 'iife',
    globalName: 'Huebar',
  }),
]);

execFileSync('npx', ['tsc', '-p', 'tsconfig.build.json'], { stdio: 'inherit' });

// CommonJS consumers need declarations inside a CommonJS scope.
mkdirSync('dist/cjs', { recursive: true });
writeFileSync('dist/cjs/package.json', '{ "type": "commonjs" }\n');
const KEEP = new Set(['index.d.ts', 'auto.d.ts', 'huebar.d.ts', 'platform.d.ts', 'types.d.ts']);
for (const file of readdirSync('dist').filter((name) => name.endsWith('.d.ts'))) {
  // Internal modules are bundled, so their declarations would point nowhere.
  if (KEEP.has(file)) cpSync(`dist/${file}`, `dist/cjs/${file}`);
  else rmSync(`dist/${file}`);
}
