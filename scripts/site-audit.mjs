import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { resolveBlogTagAlias } from './blog-tag-aliases.mjs';

const [baseline, ...outputs] = process.argv.slice(2);
if (!baseline || !outputs.length) {
  throw new Error('Usage: node scripts/site-audit.mjs BASELINE_SITE GENERATED_SITE...');
}

async function filesAt(root, prefix = '') {
  const files = [];
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const path = join(prefix, entry.name);
    if (entry.isDirectory()) files.push(...await filesAt(root, path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

const covered = new Set((await Promise.all(outputs.map((root) => filesAt(root)))).flat());
const report = new Map();
for (const path of (await filesAt(baseline)).sort()) {
  const family = path.includes('/') ? path.split('/')[0] : '(root files)';
  const counts = report.get(family) ?? { pages: 0, files: 0, missingPages: [], missingFiles: [] };
  if (path.endsWith('.html')) {
    counts.pages++;
    const route = `/${path.replace(/(^|\/)index\.html$/, '$1')}`;
    const alias = resolveBlogTagAlias(route);
    if (alias && covered.has(`${alias.slice(1)}index.html`)) {
      (counts.serverRedirects ??= []).push({ from: route, to: alias });
    } else if (!covered.has(path)) {
      counts.missingPages.push(route);
    }
  } else {
    counts.files++;
    if (!covered.has(path)) counts.missingFiles.push(`/${path}`);
  }
  report.set(family, counts);
}
console.log(JSON.stringify(Object.fromEntries(report), null, 2));
