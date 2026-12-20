import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const [root, indexable] = process.argv.slice(2);
if (!root) throw new Error('Usage: node scripts/check-site-output.mjs SITE_DIR [0|1]');
const read = (path) => readFile(join(root, path), 'utf8');
const { latest, lines } = JSON.parse(await read('doc/lts/routes.json'));
const noindex = /<meta name="robots" content="noindex"/;
for (const path of ['index.html', 'doc/index.html', `doc/lts/${latest}/index.html`]) {
  const html = await read(path);
  assert.equal(noindex.test(html), indexable !== '1', path);
}
for (const path of ['404/index.html', 'doc/book/index.html', 's/docker/index.html']) {
  assert.match(await read(path), noindex, path);
}
const sitemap = await read('sitemap.xml');
assert.ok(sitemap.includes(`/doc/lts/${latest}/</loc>`), 'Missing Antora routes in the sitemap');
assert.ok(sitemap.includes('/doc/upgrade-guide/</loc>'), 'Missing React routes in the sitemap');
for (const { line } of lines.slice(1)) assert.ok(!sitemap.includes(`/doc/lts/${line}/`), `Older LTS line ${line} in the sitemap`);
assert.doesNotMatch(sitemap, /\/(?:404|doc\/book|s\/docker)\/<\/loc>/);
