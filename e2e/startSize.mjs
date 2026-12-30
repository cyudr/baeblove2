/**
 * The files a phone downloads before the app opens (the scripts and styles named in index.html),
 * compressed. Fails above the limit, so a big library or screen does not slip into the start by
 * accident. Raise the limit only on purpose.   node e2e/startSize.mjs dist
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const LIMIT_KB = 460;
const dist = process.argv[2] ?? 'dist';
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const files = [...new Set([...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]))];
if (files.length === 0) throw new Error(`No start files found in ${dist}/index.html`);
let total = 0;
for (const file of files) {
  const kb = gzipSync(readFileSync(join(dist, file))).length / 1024;
  total += kb;
  console.log(`${kb.toFixed(0).padStart(5)} KB  ${file}`);
}
console.log(`${total.toFixed(0).padStart(5)} KB  in total, limit ${LIMIT_KB} KB`);
if (total > LIMIT_KB) {
  console.error('The app starts with more than the limit. Load the new part only when it is opened (React.lazy).');
  process.exit(1);
}
