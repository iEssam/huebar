import { execFileSync } from 'node:child_process';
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

// What `npm install` downloads and writes to disk.
const PACKAGE = { size: 140 * 1024, unpackedSize: 400 * 1024 };
const packed = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { encoding: 'utf8' }));
const [report] = Object.values(packed); // An array, or an object keyed by name in newer npm.
for (const [key, limit] of Object.entries(PACKAGE)) {
  console.log(`package ${key === 'size' ? 'download' : 'unpacked'}: ${kb(report[key])} (limit ${kb(limit)})`);
  if (!(report[key] <= limit)) process.exitCode = 1;
}
