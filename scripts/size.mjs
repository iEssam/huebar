import { readFileSync } from 'node:fs';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const LIMIT = 13 * 1024;
const code = readFileSync('dist/huebar.global.js');
const gzip = gzipSync(code, { level: 9 }).length;
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
console.log(`huebar: ${kb(code.length)} minified, ${kb(gzip)} gzip, ${kb(brotliCompressSync(code).length)} brotli (limit ${kb(LIMIT)} gzip)`);
if (gzip > LIMIT) process.exit(1);
