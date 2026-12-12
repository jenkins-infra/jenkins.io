import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { productionOrigin } from './content.mjs';

const xml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[character]);

export function makeReleaseFeed({ releaseHistory }) {
  if (!Array.isArray(releaseHistory) || releaseHistory.length === 0) {
    throw new Error('Release history has no entries');
  }
  const prefix = 'urn:63067410335c11e0bc8e0800200c9a66:';
  const ga = (gav) => gav.split(':').slice(0, -1).join(':');
  const first = new Map();
  for (const day of releaseHistory) {
    for (const { gav } of day.releases) if (gav && !first.has(ga(gav))) first.set(ga(gav), gav);
  }
  const entries = [...releaseHistory].reverse().slice(0, 31).flatMap(({ releases }) => releases)
    .filter(({ gav, title }) => gav && title);
  if (!entries.length) throw new Error('Release history has no publishable recent entries');
  const updated = new Date(Math.max(...entries.map(({ timestamp }) => timestamp))).toISOString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
<id>${prefix}feed</id><title>Jenkins plugin releases</title><updated>${updated}</updated>
<author><name>Jenkins History Bot</name></author>
<link href="${productionOrigin}/"/><link href="${productionOrigin}/releases.rss" rel="self" type="application/atom+xml"/>
${entries.map(({ gav, title, version, timestamp, url }) => {
    const date = new Date(timestamp).toISOString();
    const summary = xml(`${title} ${version}`);
    return `<entry><id>${prefix}${xml(gav)}</id><title>${summary}${first.get(ga(gav)) === gav ? ' (new)' : ''}</title>`
      + `<summary>${summary}</summary><link href="${xml(url)}" rel="alternate" type="text/html"/>`
      + `<published>${date}</published><updated>${date}</updated></entry>`;
  }).join('\n')}
</feed>\n`;
}

export async function loadPublicFiles(contentDir, pages, { releaseHistory, ltsRoutes } = {}) {
  const files = new Map();
  for (const entry of await readdir(contentDir, { withFileTypes: true })) {
    if (entry.isFile() && /\.(?:ico|pdf|png|svg|webmanifest|xml)$/.test(entry.name)) {
      files.set(entry.name, await readFile(join(contentDir, entry.name)));
    }
  }
  const security = '.well-known/security.txt';
  files.set(security, await readFile(join(contentDir, security)));
  if (releaseHistory) files.set('releases.rss', makeReleaseFeed(JSON.parse(await readFile(releaseHistory, 'utf8'))));
  const routes = new Set(pages.filter(({ redirect, kind }) =>
    !redirect && !['not-found', 'download-template', 'plugin-template'].includes(kind)).map(({ route }) => route));
  if (ltsRoutes) {
    const inventory = JSON.parse(await readFile(ltsRoutes, 'utf8'));
    for (const { routes: version } of inventory.lines) {
      for (const route of Object.values(version)) routes.add(route);
    }
  }
  files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...routes].sort().map((route) => `  <url><loc>${xml(new URL(route, productionOrigin).href)}</loc></url>`).join('\n')}
</urlset>\n`);
  return files;
}
