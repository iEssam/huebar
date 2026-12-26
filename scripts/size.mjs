import { readFileSync } from 'node:fs';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const LIMITS = { 'huebar.global.js': 15 * 1024, 'huebar-light.global.js': 8.5 * 1024 };
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
for (const [file, limit] of Object.entries(LIMITS)) {
  const code = readFileSync(`dist/${file}`);
  const gzip = gzipSync(code, { level: 9 }).length;
  console.log(`${file}: ${kb(code.length)} minified, ${kb(gzip)} gzip, ${kb(brotliCompressSync(code).length)} brotli (limit ${kb(limit)} gzip)`);
  if (gzip > limit) process.exitCode = 1;
}
