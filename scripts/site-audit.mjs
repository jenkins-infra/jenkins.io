import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describeHtml } from './describe-html.mjs';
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

const covered = new Map();
for (const root of outputs) {
  for (const path of await filesAt(root)) {
    if (!covered.has(path)) covered.set(path, []);
    covered.get(path).push(root);
  }
}
const origin = 'https://www.jenkins.io';

async function missingAnchors(root, path, anchors) {
  const seen = new Set();
  let fragment;
  while (!seen.has(path)) {
    seen.add(path);
    const page = describeHtml(await readFile(join(root, path), 'utf8'), { scriptingEnabled: false });
    const target = page.redirect?.match(/^\s*0(?:\.0*)?\s*;\s*url\s*=\s*(.+?)\s*$/i)?.[1];
    if (!target) {
      const ids = new Set(page.anchors);
      return anchors.filter((anchor) => !ids.has(fragment ?? anchor));
    }

    const url = URL.parse(target, new URL('/' + path.replace(/(^|\/)index\.html$/, '$1'), origin));
    if (!url || url.origin !== origin) return [];
    let pathname;
    try {
      pathname = decodeURI(url.pathname);
      if (url.hash) fragment = decodeURIComponent(url.hash.slice(1));
    } catch {
      return anchors;
    }
    const route = (resolveBlogTagAlias(pathname) ?? pathname).slice(1);
    const candidates = [route, join(route, 'index.html'), route + '.html'];
    const previous = path;
    path = candidates.find((candidate) => covered.get(candidate)?.includes(root));
    if (!path || !path.endsWith('.html')) return anchors;
    if (fragment && path === previous) {
      return page.anchors.includes(fragment) ? [] : anchors;
    }
  }
  return anchors;
}

const report = new Map();
for (const path of (await filesAt(baseline)).sort()) {
  const family = path.includes('/') ? path.split('/')[0] : '(root files)';
  const counts = report.get(family) ?? { pages: 0, files: 0, missingPages: [], missingFiles: [], removedAnchors: [] };
  if (path.endsWith('.html')) {
    counts.pages++;
    const route = `/${path.replace(/(^|\/)index\.html$/, '$1')}`;
    const alias = resolveBlogTagAlias(route);
    const aliasPath = alias && `${alias.slice(1)}index.html`;
    const target = covered.has(aliasPath) ? aliasPath : path;
    if (target === aliasPath) {
      (counts.serverRedirects ??= []).push({ from: route, to: alias });
    }
    if (!covered.has(target)) {
      counts.missingPages.push(route);
    } else {
      const { anchors } = describeHtml(await readFile(join(baseline, path), 'utf8'));
      if (anchors.length) {
        const missing = new Set();
        for (const root of covered.get(target)) {
          for (const anchor of await missingAnchors(root, target, anchors)) missing.add(anchor);
        }
        for (const anchor of [...missing].sort()) counts.removedAnchors.push(`${route}#${encodeURIComponent(anchor)}`);
      }
    }
  } else {
    counts.files++;
    if (!covered.has(path)) counts.missingFiles.push(`/${path}`);
  }
  report.set(family, counts);
}
console.log(JSON.stringify(Object.fromEntries(report), null, 2));
