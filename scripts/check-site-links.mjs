import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { parse } from 'parse5';
import { fileURLToPath } from 'node:url';
import { createLtsAliasResolver } from './lts-aliases.mjs';
import { resolveBlogTagAlias } from './blog-tag-aliases.mjs';

const [root] = process.argv.slice(2);
if (!root) throw new Error('Usage: node scripts/check-site-links.mjs SITE_DIR');
const origin = 'https://www.jenkins.io';
const lts = createLtsAliasResolver(JSON.parse(await readFile(join(root, 'doc/lts/routes.json'), 'utf8')));
const files = new Set((await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile()).map(({ parentPath, name }) => `/${relative(root, join(parentPath, name)).replaceAll(sep, '/')}`));
// These URLs are served by origin rewrites rather than static files.
const nginx = await readFile(fileURLToPath(new URL('../docker/default.conf', import.meta.url)), 'utf8');
const originRoutes = [...nginx.matchAll(/^\s*rewrite\s+(\^\S+)\s/gm)].map(([, pattern]) => new RegExp(pattern));
const broken = new Set();
for (const file of files) {
  if (!file.endsWith('.html')) continue;
  const page = file.replace(/\/index\.html$/, '/');
  const visit = (node) => {
    for (const { name, value } of node.attrs ?? []) {
      if ((name !== 'href' && name !== 'src') || !value || value.startsWith('#')) continue;
      const url = URL.parse(value, origin + page);
      if (!url || !['www.jenkins.io', 'jenkins.io'].includes(url.hostname)) continue;
      const path = decodeURI(url.pathname);
      const target = resolveBlogTagAlias(path) ?? lts(path) ?? path;
      if (!files.has(target) && !files.has(`${target.replace(/\/?$/, '/')}index.html`)
          && !files.has(`${target}.html`) && !originRoutes.some((pattern) => pattern.test(target))) {
        broken.add(`${page} → ${path}`);
      }
    }
    for (const child of node.childNodes ?? []) visit(child);
  };
  visit(parse(await readFile(join(root, file), 'utf8')));
}
for (const entry of [...broken].sort()) console.log(`BROKEN ${entry}`);
console.log(`${broken.size} broken internal URL(s)`);
process.exitCode = broken.size ? 1 : 0;
