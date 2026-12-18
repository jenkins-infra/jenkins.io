import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nginxLtsAliases } from './lts-aliases.mjs';
import { nginxBlogTagAliases } from './blog-tag-aliases.mjs';

const [manifest, output] = process.argv.slice(2);
if (!manifest || !output) throw new Error('Usage: node scripts/generate-lts-nginx.mjs ROUTES_JSON CONFIG_DIRECTORY');
const { http, server } = nginxLtsAliases(JSON.parse(await readFile(manifest, 'utf8')));
await mkdir(output, { recursive: true });
await Promise.all([
  writeFile(join(output, 'lts-aliases.http'), http),
  writeFile(join(output, 'lts-aliases.server'), server),
  writeFile(join(output, 'blog-tag-aliases.server'), nginxBlogTagAliases()),
]);
