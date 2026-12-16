// Fails the build if any dev-only studio path made it into dist/.
import { readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
if (!existsSync(dist)) { console.error('check-dist: dist/ missing'); process.exit(1); }
const banned = /^(hub|tools|api)(\/|\.html$|$)/;
const bad = [];
(function walk(d) {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    const rel = relative(dist, p);
    if (banned.test(rel)) bad.push(rel);
    if (statSync(p).isDirectory()) walk(p);
  }
})(dist);
if (bad.length) {
  console.error('check-dist: dev-only paths found in dist/:\n  ' + bad.join('\n  '));
  process.exit(1);
}
console.log('check-dist: OK, dist/ has no hub/, tools/ or api/ paths');
