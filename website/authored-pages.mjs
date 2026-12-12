import { readFile, readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parse } from 'yaml';
import { renderAsciiDoc, splitFrontmatter } from './content.mjs';
import { validateTarget } from './legacy-redirects.mjs';
import { renderMarkdown } from './markdown.mjs';
import { hasProjectSidebar } from './project-sidebar.mjs';
import { javadocLinks } from './references.mjs';

const roots = ['doc/administration', 'doc/developer', 'participate', 'events', 'sigs', 'solutions'];
const standalone = [
  '100k', 'account', 'chat', 'conduct', 'donate', 'event-calendar', 'friend',
  'jenkins-20-proposals', 'merchandise', 'mit-license', 'press', 'support', 'welcome',
  'doc/pipeline/index', 'infra/ci-redirects', 'pipeline/getting-started-pipelines',
];
const chapterRoot = '/doc/developer/';
const partialRoot = 'doc/developer/tutorial-improve/';
const partialFiles = ['_compile-the-plugin', '_create-a-branch', '_create-a-pull-request', '_install-apache-maven'];
const allowedLayouts = new Set(['developer', 'developerchapter', 'developersection', 'simplepage', 'project', 'sig', 'solution', 'gsodproject']);

export function convertLegacyDocLinks(body) {
  return javadocLinks(body)
    .replace(/(?<![\w\\-])jira:([A-Z][A-Z0-9]+-\d+)\[((?:\\.|[^\]])*)\]/g,
      (_, id, label) => `link:https://issues.jenkins.io/browse/${id}[${label || id}]`)
    .replace(/(?<![\w\\-])jep:(\d+)(#[^\s\[]+)?\[((?:\\.|[^\]])*)\]/g,
      (_, id, fragment = '', label) => `link:https://github.com/jenkinsci/jep/blob/master/jep/${id}/README.adoc${fragment}[${label || `JEP-${id}`}]`);
}

async function* adocFiles(dir, path) {
  for (const entry of (await readdir(join(dir, path), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (/^[._]/.test(entry.name) || (path === 'doc/developer' && entry.name === 'extensions')) continue;
    const child = `${path}/${entry.name}`;
    if (entry.isDirectory()) yield* adocFiles(dir, child);
    else if (entry.isFile() && /\.(adoc|md)$/.test(entry.name)) yield child;
  }
}

export async function loadAuthoredPages(contentDir, legacyOrigin, assets) {
  const read = (file) => readFile(join(contentDir, file), 'utf8');
  const partials = new Map(await Promise.all(partialFiles.map(async (name) => {
    const path = `${partialRoot}${name}.adoc`;
    return [path, (await read(path)).trimEnd()];
  })));
  const sources = standalone.map((name) => `${name}.adoc`);
  for (const root of roots) {
    for await (const file of adocFiles(contentDir, root)) sources.push(file);
  }
  const wip = await read('_partials/wip.adoc');
  const pages = await Promise.all(sources.map(async (source) => {
    const route = `/${source.replace(/(?:\/index)?\.(?:adoc|md)$/, '')}/`;
    const { metadata, body } = splitFrontmatter(await read(source), source);
    if (metadata.layout === 'redirect') {
      return { route, source, kind: 'legacy-redirect', metadata: { title: 'Page moved' },
        redirect: validateTarget(metadata.redirect_url, source), localized: [] };
    }
    metadata.title ??= body.match(/^= (.+)$/m)?.[1];
    if (!allowedLayouts.has(metadata.layout) || typeof metadata.title !== 'string') {
      throw new Error(`Unsupported page layout or missing title: ${source}`);
    }
    const input = body.replace(/^include::([^\n]+)\[\][ \t]*$/gm, (line, path) => partials.get(path) ?? line);
    const render = (text, outline = false) => renderAsciiDoc(convertLegacyDocLinks(text), route, legacyOrigin, assets, { pluginLinks: true, outline });
    const article = source.endsWith('.md') ? { html: renderMarkdown(input, {
      base: `https://www.jenkins.io${route}`,
    }) } : render(input, hasProjectSidebar(metadata));
    return { route, source, metadata, kind: ['sig', 'solution', 'gsodproject'].includes(metadata.layout) ? metadata.layout : undefined, ...article,
      html: (metadata.wip ? render(wip).html : '') + article.html };
  }));
  const index = new Map(pages.map((page) => [page.route, page]));
  function entries(keys, prefix) {
    return (keys ?? []).map((key) => {
      const route = `${prefix}${key}/`;
      const page = index.get(route);
      if (!page) throw new Error(`Missing developer navigation page: ${route}`);
      return { route, title: page.redirect ? basename(key) : page.metadata.title,
        summary: page.metadata.summary, description: page.metadata.description, wip: page.metadata.wip };
    });
  }
  const { chapters } = parse(await read('doc/developer/_book.yml'));
  const developer = entries(chapters, chapterRoot);
  for (const chapter of developer) {
    const { sections, guides } = parse(await read(`${chapter.route.slice(1)}_chapter.yml`)) ?? {};
    chapter.sections = entries(sections, chapter.route);
    chapter.guides = entries(guides, chapter.route);
    index.get(chapter.route).chapter = chapter;
  }
  for (const [name, kind] of [['', 'home'], ['book/', 'book'], ['guides/', 'guides'], ['javadoc/', 'javadoc']]) {
    const route = `${chapterRoot}${name}`;
    const source = `${route.replace(/\/$/, '').slice(1)}${name ? '' : '/index'}.html.haml`;
    const { metadata } = splitFrontmatter(await read(source), source);
    pages.push({ route, source, metadata, kind: `developer-${kind}` });
  }
  const { metadata: notFound } = splitFrontmatter(await read('404.html.haml'), '404.html.haml');
  pages.push({ route: '/404/', source: '404.html.haml', metadata: notFound, kind: 'not-found' });
  return { pages, developer };
}
