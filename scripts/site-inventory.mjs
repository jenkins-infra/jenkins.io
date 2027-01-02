import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describeHtml } from './describe-html.mjs';

async function inventory(directory, prefix = '/') {
  const pages = [];
  const files = [];
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const path = join(directory, entry.name);
    const url = `${prefix}${entry.name}`;
    if (entry.isDirectory()) {
      const sub = await inventory(path, `${url}/`);
      pages.push(...sub.pages);
      files.push(...sub.files);
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      pages.push({ url: entry.name === 'index.html' ? prefix : url, ...describeHtml(await readFile(path, 'utf8')) });
    } else {
      files.push(url);
    }
  }
  return { pages, files };
}

const [directory] = process.argv.slice(2);
if (!directory) throw new Error('Usage: node scripts/site-inventory.mjs SITE_DIRECTORY');
await readFile(join(directory, 'index.html'));
console.log(JSON.stringify(await inventory(directory), null, 2));
