import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';
import { renderAsciiDoc, splitFrontmatter } from './content.mjs';
import { renderMarkdown } from './markdown.mjs';

export async function loadCompatibilityPages(contentDir, authored, legacyOrigin, assets) {
  const read = (path) => readFile(join(contentDir, path), 'utf8');
  const yaml = async (key) => {
    const path = `_data/${key}`;
    const keys = (await readdir(join(contentDir, path))).filter((file) => file.endsWith('.yml'))
      .map((file) => file.slice(0, -4)).sort();
    return Promise.all(keys.map(async (name) => parse(await read(`${path}/${name}.yml`))));
  };
  const adoc = (body, route) => renderAsciiDoc(body, route, legacyOrigin, assets).html;
  const page = async (route, source, kind, data) => {
    const { metadata, body } = splitFrontmatter(await read(source), source);
    const html = /\.(?:adoc|asciidoc)$/.test(source) ? adoc(body, route)
      : source.endsWith('.md') ? renderMarkdown(body, { base: `https://www.jenkins.io${route}` })
        : source.endsWith('.html') ? body : undefined;
    return { route, source, kind, metadata, html, ...data };
  };

  const mailRoute = '/mailing-lists/';
  const mailText = async (name) => adoc(await read(`_partials/mailing-lists/${name}.adoc`), mailRoute);
  const mailingLists = [
    ['English-language discussion lists', [
      ['jenkinsci-users'], ['jenkinsci-dev'],
      ['jenkins-advocacy-and-outreach-sig', 'Mailing list for events, meet-ups, outreach programs, and fostering local communities.'],
      ['jenkins-infra'],
    ]],
    ['Governance board mailing list', [['jenkinsci-board']]],
    ['Read-only lists', [['jenkinsci-advisories']]],
    ['Special Interest Groups Mailing Lists', authored.filter(({ kind, metadata }) =>
      kind === 'sig' && metadata.links?.googlegroup).map(({ route, metadata }) => [
      metadata.links.googlegroup, `Mailing list for link:${route}[${metadata.title}] group.`,
    ])],
  ];

  return Promise.all([
    page('/2.0/', '2.0.adoc'),
    page('/artwork/', 'artwork/index.html.haml', 'artwork', { logos: await yaml('logo') }),
    page('/awards/', 'awards.html.haml', 'awards', {
      awards: (await yaml('awards')).reverse().sort((a, b) =>
        b.year - a.year || (b.name ?? '').localeCompare(a.name ?? '')),
    }),
    page('/books/', 'books.html.haml', 'books', {
      intro: adoc(await read('_partials/books.adoc'), '/books/'),
      books: (await yaml('books')).sort((a, b) => b.publication_year - a.publication_year || a.title.localeCompare(b.title)),
    }),
    page('/images/jams/ToulouseJam/README/', 'images/jams/ToulouseJam/README.asciidoc'),
    page('/license/', 'license.md'),
    page(mailRoute, 'mailing-lists/index.html.haml', 'mailing-lists', {
      intro: await mailText('summary'),
      groups: await Promise.all(mailingLists.map(async ([title, groups]) => [title, await Promise.all(
        groups.map(async ([name, description]) => ({ name, html: description ? adoc(description, mailRoute) : await mailText(name) })),
      )])),
    }),
    page('/participate/', 'participate/index.html.haml', 'participate'),
    page('/participate/report-issue/redirect/', 'participate/report-issue/redirect.html.haml', 'issue-chooser'),
    page('/plugins/', 'plugins.html.haml', 'plugin-frame'),
    page('/stable-rc/', 'stable-rc.html'),
    page('/template/', 'template.html.haml', 'plugin-template'),
    page('/templates/downloads/', 'templates/downloads.html.haml', 'download-template'),
    page('/templates/updates/', 'templates/updates.adoc'),
  ]);
}
