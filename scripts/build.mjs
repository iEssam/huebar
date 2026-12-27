import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { minify } from 'terser';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const SOURCE = `https://raw.githubusercontent.com/iEssam/huebar/v${version}/`;

rmSync('dist', { recursive: true, force: true });

const shared = {
  target: 'es2022',
  logLevel: 'warning',
  minifySyntax: true,
  // Private members start with an underscore. Their names never leave a file.
  mangleProps: /^_[a-z]/,
};
const full = { ...shared, define: { __LIGHT__: 'false' } };
const entryPoints = ['src/index.ts', 'src/auto.ts'];
// Only the minified script-tag files ship source maps. The module files are
// readable as they are, and their maps were most of the package.
const script = { bundle: true, minify: true, sourcemap: true, format: 'iife' };
const light = {
  ...shared,
  define: { __LIGHT__: 'true' },
  bundle: true,
  entryPoints: { light: 'src/light.ts', 'light-auto': 'src/light-auto.ts' },
};

await Promise.all([
  // Splitting lets the two entries share one copy of the library.
  build({ ...full, entryPoints, outdir: 'dist', bundle: true, splitting: true, format: 'esm', chunkNames: 'huebar' }),
  // CommonJS output cannot be split, so `auto` loads the main file instead.
  build({ ...full, entryPoints, outdir: 'dist/cjs', bundle: true, format: 'cjs', external: ['./index.js'] }),
  build({
    ...full,
    stdin: { contents: "import { createHuebar, detectSupport } from './index.js'; globalThis.Huebar = { createHuebar, detectSupport };", resolveDir: 'src', loader: 'ts' },
    ...script,
    outfile: 'dist/huebar.global.js',
  }),
  // Tailwind 3 loads plugins with require(), which must return the plugin itself.
  build({ ...shared, entryPoints: ['src/tailwind.ts'], outdir: 'dist', bundle: true, format: 'esm' }),
  build({ ...shared, entryPoints: ['src/tailwind.ts'], outdir: 'dist/cjs', bundle: true, format: 'cjs', footer: { js: 'module.exports = module.exports.default;' } }),
  build({ ...light, outdir: 'dist', splitting: true, format: 'esm', chunkNames: 'huebar-light' }),
  build({ ...light, outdir: 'dist/cjs', format: 'cjs', external: ['./light.js'] }),
  build({
    ...light,
    entryPoints: undefined,
    stdin: { contents: "import { createHuebar } from './light.js'; globalThis.Huebar = { createHuebar };", resolveDir: 'src', loader: 'ts' },
    ...script,
    outfile: 'dist/huebar-light.global.js',
  }),
]);

// A second pass over the script-tag files saves about 3% more.
for (const name of ['huebar.global.js', 'huebar-light.global.js']) {
  const file = `dist/${name}`;
  const { code, map } = await minify(readFileSync(file, 'utf8'), {
    compress: { passes: 3, unsafe_arrows: true, ecma: 2020 },
    mangle: true,
    toplevel: true,
    sourceMap: { content: readFileSync(`${file}.map`, 'utf8'), filename: name, url: `${name}.map` },
  });
  writeFileSync(file, code);
  // The package has no `src`, so developer tools load it from this version's tag.
  const { sources, ...rest } = JSON.parse(map);
  writeFileSync(`${file}.map`, JSON.stringify({ ...rest, sources: sources.map((path) => path.replace(/^\.\.\//, SOURCE)) }));
}

execFileSync('npx', ['tsc', '-p', 'tsconfig.build.json'], { stdio: 'inherit' });

// CommonJS consumers need declarations inside a CommonJS scope.
mkdirSync('dist/cjs', { recursive: true });
writeFileSync('dist/cjs/package.json', '{ "type": "commonjs" }\n');
const KEEP = new Set(['index.d.ts', 'auto.d.ts', 'huebar.d.ts', 'light.d.ts', 'light-auto.d.ts', 'platform.d.ts', 'tailwind.d.ts', 'types.d.ts']);
for (const file of readdirSync('dist').filter((name) => name.endsWith('.d.ts'))) {
  // Internal modules are bundled, so their declarations would point nowhere.
  if (KEEP.has(file)) cpSync(`dist/${file}`, `dist/cjs/${file}`);
  else rmSync(`dist/${file}`);
}
// The CommonJS plugin is the export itself, with no `default` inside it.
writeFileSync(
  'dist/cjs/tailwind.d.ts',
  readFileSync('dist/tailwind.d.ts', 'utf8').replace(/export default plugin;/, 'export = plugin;'),
);
