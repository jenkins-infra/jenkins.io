import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const assetRoots = [
  'css', 'doc/book/resources', 'doc/developer/security/resources', 'doc/tutorials/kubernetes',
  'files', 'fonts', 'images', 'js', 'sites', 'verifications',
];
const assetExtension = /\.(?:ai|css|eot|gif|ico|jfif|jpe?g|js|map|otf|pdf|png|psd|svg|ttf|txt|webp|woff2?|ya?ml)$/i;

async function* filesAt(root, path = '') {
  const entries = await readdir(join(root, path), { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    if (/^[._]/.test(entry.name)) continue;
    const file = path ? `${path}/${entry.name}` : entry.name;
    if (entry.isDirectory()) yield* filesAt(root, file);
    else if (entry.isFile()) yield file;
  }
}

export async function collectStaticAssets(contentDir, assets) {
  for (const root of assetRoots) {
    for await (const file of filesAt(contentDir, root)) {
      if (assetExtension.test(file)) assets.add(file);
    }
    for (const path of [
      'images/developer/architecture/jenkins-dataflow.diagrams.net',
      'images/os/COPYING',
      'images/post-images/fosdem',
    ]) assets.add(path);
  }
}

export async function loadVendorAssets(nodeModules) {
  const files = new Map();
  for (const name of ['bootstrap', 'jquery', '@popperjs/core', 'anchor-js']) {
    const root = join(nodeModules, name, name === 'anchor-js' ? '' : 'dist');
    for await (const file of filesAt(root)) {
      if (name === 'anchor-js' ? !/^[^/]+\.js$/.test(file) : !/\.(?:css|js|mjs|map|flow|ts)$/.test(file)) continue;
      files.set(`assets/bower/${name}/${file}`, await readFile(join(root, file)));
    }
  }
  return files;
}
