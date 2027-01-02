import { readdir, readFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { parseFragment, serialize } from 'parse5';
import { parse } from 'yaml';
import { productionOrigin, renderAsciiDoc, splitFrontmatter } from './content.mjs';

const advisoryIndex = '/security/advisories/';
const feedPath = `${advisoryIndex}rss.xml`;
const datedAdvisory = /^security\/advisory\/(\d{4}-\d{2}-\d{2})\.(?:adoc|ad)$/;
const issueNumber = (id) => Number(id.match(/^[^-]+-(\d+)/)?.[1] ?? 0);
const htmlEscape = (value) => String(value).replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);
const routeFor = (source) => `/${source.replace(/(?:\/index)?\.(?:adoc|ad)$/, '')}/`;
const uniqueBy = (items, key) => [...new Map(items.map((item) => [key(item), item])).values()];

function loadFrontmatter(text, source) {
  // Modern advisories are YAML documents with no closing delimiter or separate body.
  if (datedAdvisory.test(source) && !/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.test(text)) {
    return splitFrontmatter(`${text}\n---\n`, source);
  }
  return splitFrontmatter(text, source);
}

async function pluginCatalog(read) {
  try {
    return parse(await read('_data/_generated/update_center.yml')).plugins ?? {};
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {};
  }
}

function feed(advisories) {
  const entries = advisories.filter(({ date }) => date >= '2020-01-01');
  const published = (date) => new Date(`${date}T12:00:00Z`).toUTCString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="https://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>Jenkins Security Advisories</title>
<link>${productionOrigin}${advisoryIndex}</link>
<atom:link href="${productionOrigin}${feedPath}" rel="self" type="application/rss+xml"/>
<description>Security advisories published by the Jenkins project</description>
${entries.length ? `<lastBuildDate>${published(entries[0].date)}</lastBuildDate>\n` : ''}${entries.map((entry) => {
    const { components, core, date, indexDetails, plugins, route, title } = entry;
    const summary = indexDetails ?? `<ul>${core ? '<li>Affects Jenkins Core</li>' : ''}${plugins.map((plugin) => {
      const name = htmlEscape(plugin.title);
      return `<li>Affects plugin: ${plugin.url ? `<a href="${htmlEscape(plugin.url)}">${name}</a>` : name}</li>`;
    }).join('')}${components.map(({ title }) => `<li>Affects ${htmlEscape(title)}</li>`).join('')}</ul>`;
    return `<item>
<title>${htmlEscape(title)}</title>
<pubDate>${published(date)}</pubDate>
<link>${productionOrigin}${route}</link>
<guid isPermaLink="false">jenkins-advisory-${date}</guid>
<description>${htmlEscape(summary)}</description>
</item>`;
  }).join('\n')}
</channel>
</rss>
`;
}

export async function loadSecurity(contentDir, legacyOrigin, assets) {
  const read = (source) => readFile(join(contentDir, source), 'utf8');
  const indexSources = {
    [advisoryIndex]: 'security/advisories.adoc',
    '/security/issues/': 'security/issues/index.adoc',
  };
  const sources = (await readdir(join(contentDir, 'security'), { recursive: true }))
    .filter((file) => /\.(?:adoc|ad)$/.test(file)).map((file) => `security/${file.replaceAll(sep, '/')}`)
    .filter((source) => !Object.values(indexSources).includes(source)).sort();
  const [documents, catalog] = await Promise.all([
    Promise.all(sources.map(async (source) => ({
      source, route: routeFor(source), ...loadFrontmatter(await read(source), source),
    }))),
    pluginCatalog(read),
  ]);
  const issueTargets = new Map();
  for (const { route, metadata } of documents) {
    for (const { id } of metadata.issues ?? []) {
      // A numbered issue can have multiple headings; legacy redirects use its first entry.
      if (/ \([2-9]\)$/.test(id)) continue;
      issueTargets.set(id.split(' ')[0], `${route}#${encodeURI(id)}`);
    }
  }
  const issues = [...issueTargets].map(([id, redirect]) => ({
    id, redirect, route: `/security/issue/${id}/`, metadata: { title: 'Page moved' },
  })).sort((a, b) => issueNumber(b.id) - issueNumber(a.id));
  const localRoutes = new Set([...documents.map(({ route }) => route), ...Object.keys(indexSources),
    ...issues.map(({ route }) => route), feedPath]);

  function localHref(href, route) {
    if (/^(?:#|\?|\/\/)/.test(href)) return href;
    const url = new URL(href, productionOrigin + route);
    if (url.origin !== productionOrigin && url.origin !== legacyOrigin) return href;
    const pathname = url.pathname.replace(/\/index\.html$/, '/');
    const local = localRoutes.has(pathname) ? pathname : `${pathname}/`;
    return localRoutes.has(local) ? local + url.search + url.hash : href;
  }

  function render(body, route, embedded = false) {
    const { html, hasFeedback } = renderAsciiDoc(body, route, legacyOrigin, assets, {
      attributes: embedded ? { idprefix: '_', idseparator: '_', imagesdir: 'images@', icons: 'font' } : { icons: 'font' },
    });
    const fragment = parseFragment(html);
    function rewriteLinks(node) {
      if (node.tagName === 'a') {
        const href = node.attrs.find(({ name }) => name === 'href');
        if (href) href.value = localHref(href.value, route);
      }
      for (const child of node.childNodes ?? []) rewriteLinks(child);
    }
    rewriteLinks(fragment);
    return { html: serialize(fragment), hasFeedback };
  }

  const pluginInfo = (plugin) => ({
    ...plugin,
    title: catalog[plugin.name]?.title ?? plugin.title ?? plugin.name,
    url: catalog[plugin.name] ? `https://plugins.jenkins.io/${plugin.name}` : undefined,
  });
  const sortPlugins = (a, b) => (catalog[a.name]?.title ?? a.name).toLowerCase()
    .localeCompare((catalog[b.name]?.title ?? b.name).toLowerCase());
  const advisories = [];
  const pages = documents.map(({ source, route, metadata, body }) => {
    if (metadata.layout === 'redirect') {
      return { route, source, metadata: { title: 'Page moved' }, redirect: metadata.redirect_url };
    }
    if (typeof metadata.title !== 'string') throw new Error(`Expected a security page title: ${source}`);
    const page = { route, source, metadata, kind: 'security-page' };
    const date = source.match(datedAdvisory)?.[1];
    if (!date) return { ...page, ...render(body, route) };
    const entries = metadata.issues ?? [];
    const pluginEntries = entries.flatMap(({ plugins }) => plugins ?? []);
    const components = entries.flatMap(({ components }) => components ?? [])
      .map((component) => ({ ...component, title: component.title ?? component.name }));
    const core = metadata.core;
    advisories.push({
      route, date, title: metadata.title, type: metadata.kind, core: Boolean(core), components,
      showAffected: metadata.issues && date >= '2018',
      plugins: uniqueBy(pluginEntries, ({ name, title }) => JSON.stringify([name, title]))
        .sort(sortPlugins).map(pluginInfo),
      indexDetails: metadata.index_details ? render(metadata.index_details, advisoryIndex, true).html : undefined,
    });
    if (metadata.layout !== 'advisory') return { ...page, ...render(body, route) };

    const descriptions = entries.filter(({ title, description }) => title && description).map((issue) => {
      const plugin = issue.plugins?.[0];
      const substitute = (text) => plugin ? text.replaceAll('PLUGIN_NAME', () => `${pluginInfo(plugin).title} Plugin`) : text;
      return { id: issue.id, title: substitute(issue.title), cve: issue.cve, cvss: issue.cvss,
        plugins: issue.plugins?.map(({ name }) => name) ?? [],
        html: render(substitute(issue.description), route, true).html };
    });
    const fallback = descriptions.length ? {} : render(body, route);
    const anchors = new Set(descriptions.map(({ id }) => id));
    function collectAnchors(node) {
      const id = node.attrs?.find(({ name }) => name === 'id')?.value;
      if (id) anchors.add(id);
      for (const child of node.childNodes ?? []) collectAnchors(child);
    }
    if (fallback.html) collectAnchors(parseFragment(fallback.html));
    const credits = new Map();
    const severity = [...entries].sort((a, b) => issueNumber(a.id) - issueNumber(b.id))
      .map(({ id, cvss, reporter }) => {
        if (reporter) {
          if (!credits.has(reporter)) credits.set(reporter, new Set());
          credits.get(reporter).add(id);
        }
        // Some older advisory bodies reference issue IDs in plain text only.
        return { id, cvss, anchor: anchors.has(id) ? undefined : id };
      });
    return {
      ...page, kind: 'security-advisory', descriptions, severity, core, components,
      ...fallback,
      plugins: uniqueBy(pluginEntries, (plugin) => JSON.stringify(Object.entries(plugin).sort()))
        .sort(sortPlugins).map(pluginInfo),
      credits: [...credits].sort(([a], [b]) => a.localeCompare(b)),
      resources: (metadata.resources ?? []).map(({ title, url }) => ({ title, url: localHref(url, route) })),
    };
  });
  advisories.sort((a, b) => b.date.localeCompare(a.date));
  async function indexPage(route, kind, data) {
    const source = indexSources[route];
    const { metadata } = splitFrontmatter(await read(source), source);
    return { route, source, metadata, kind, ...data };
  }
  pages.push(
    await indexPage(advisoryIndex, 'security-advisories', { advisories, feedPath }),
    await indexPage('/security/issues/', 'security-issues', { issues }),
    ...issues.map(({ id, ...page }) => page),
  );
  return { pages, files: new Map([[feedPath.slice(1), feed(advisories)]]) };
}
