import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { renderAsciiDoc, splitFrontmatter } from './content.mjs';
import { compareVersions } from './releases.mjs';

const root = '/doc/upgrade-guide/';
const indexSource = 'doc/upgrade-guide.adoc';
const notesDir = '_data/upgrades';
const noteName = /^\d+-\d+-\d+\.adoc$/;
const builtInNode = 'doc/book/managing/_built-in-node-migration.adoc';
const builtInNodeInclude = /^include::doc\/book\/managing\/_built-in-node-migration\.adoc\[leveloffset=\+2\][ \t]*$/m;
const windowsSource = 'doc/upgrade-guide/2.60/windows.adoc';
const windowsRoute = `${root}2.60/windows/`;

export async function loadUpgradeGuide(contentDir, legacyOrigin, assets, stableVersion) {
  const read = (path) => readFile(join(contentDir, path), 'utf8');
  const versions = (await readdir(join(contentDir, notesDir), { withFileTypes: true }))
    .filter((entry) => entry.isFile() && noteName.test(entry.name))
    .map(({ name }) => name.slice(0, -'.adoc'.length).replaceAll('-', '.'))
    .filter((version) => compareVersions(version, stableVersion) <= 0)
    .sort((a, b) => compareVersions(b, a));
  const groups = Map.groupBy(versions, (version) => version.split('.').slice(0, 2).join('.'));
  const lines = [...groups].map(([line, patches]) => ({
    line, route: `${root}${line}/`,
    notes: patches.map((version) => {
      const slug = version.replaceAll('.', '-');
      return { version, anchor: `upgrading-to-jenkins-lts-${slug}`, source: `${notesDir}/${slug}.adoc` };
    }),
  }));
  const localRoutes = new Set([root, windowsRoute, ...lines.map(({ route }) => route)]);
  const pages = await Promise.all(lines.map(async ({ line, route, notes }, index) => {
    const rendered = await Promise.all(notes.map(async (note) => {
      let body = (await read(note.source)).replace(/\r\n/g, '\n');
      if (builtInNodeInclude.test(body)) {
        const partial = await read(builtInNode);
        body = body.replace(builtInNodeInclude, () => `:leveloffset: +2\n\n${partial}\n\n:leveloffset!:`);
      }
      const { html } = renderAsciiDoc(body, route, legacyOrigin, assets, { localRoutes, pluginLinks: true });
      return { ...note, html };
    }));
    return {
      route, source: notes[0].source, kind: 'upgrade-guide-line',
      metadata: { title: `Upgrading to Jenkins LTS ${line}.x` },
      notes: rendered, previous: lines[index + 1]?.notes[0].version ?? '1.651.3',
    };
  }));
  const { metadata, body } = splitFrontmatter(await read(windowsSource), windowsSource);
  const { metadata: indexMetadata } = splitFrontmatter(await read(indexSource), indexSource);
  return [{
    route: root, source: indexSource, kind: 'upgrade-guide-index',
    metadata: indexMetadata, lines,
  }, ...pages, {
    route: windowsRoute, source: windowsSource, metadata,
    ...renderAsciiDoc(body, windowsRoute, legacyOrigin, assets, { localRoutes, pluginLinks: true }),
  }];
}
