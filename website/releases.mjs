import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { parse } from 'yaml';
import { renderAsciiDoc, splitFrontmatter } from './content.mjs';

const weeklyRoot = '/changelog/';
const ltsRoot = '/changelog-stable/';
const changelogData = (key) => `_data/changelogs/${key}.yml`;
const versionPattern = /^\d+(?:\.\d+)+$/;

export function checksumUrl(version) {
  if (!versionPattern.test(version)) throw new Error(`Invalid Jenkins release version: ${version}`);
  return `https://repo.jenkins-ci.org/releases/org/jenkins-ci/main/jenkins-war/${version}/jenkins-war-${version}.war.sha256`;
}

export async function loadWarChecksum(version, { cacheDir, request = fetch } = {}) {
  const url = checksumUrl(version);
  const validate = (value) => {
    const checksum = value.trim();
    if (!/^[a-f\d]{64}$/i.test(checksum)) throw new Error(`Invalid SHA-256 checksum for Jenkins ${version}`);
    return checksum.toLowerCase();
  };
  const cached = cacheDir && join(cacheDir, `${version}.sha256`);
  if (cached) {
    try {
      return validate(await readFile(cached, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const response = await request(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Unable to fetch Jenkins ${version} SHA-256 checksum: HTTP ${response.status} (${url})`);
  const checksum = validate(await response.text());
  if (cached) {
    await mkdir(cacheDir, { recursive: true });
    const temp = `${cached}.${randomUUID()}.tmp`;
    try {
      await writeFile(temp, `${checksum}\n`);
      await rename(temp, cached);
    } finally {
      await rm(temp, { force: true });
    }
  }
  return checksum;
}

export function compareVersions(left, right) {
  const a = String(left).split('.').map(Number);
  const b = String(right).split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

function released(entries, version, today) {
  // The legacy fetch step records the published version; a fresh checkout can
  // still build offline from entries with release dates that have passed.
  const cutoff = version?.trim() || entries.find(({ date }) => date && date <= today)?.version;
  if (!versionPattern.test(cutoff ?? '')) throw new Error(`Invalid or missing Jenkins release version: ${cutoff}`);
  return {
    version: cutoff,
    entries: entries.filter((entry) => compareVersions(entry.version, cutoff) <= 0),
  };
}

function testedConfigurations(config, version) {
  const matching = (items = []) => items
    .filter(({ from, to }) => compareVersions(version, from) >= 0 && (!to || compareVersions(version, to) <= 0))
    .map(({ value }) => value);
  return { platforms: matching(config?.platforms), jdks: matching(config?.jdks) };
}

const xml = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const rssDate = (date) => new Date(`${date}T00:00:00Z`).toUTCString();
const feedList = (changes = []) => `<ul>${changes.map(({ type, message }) =>
  `<li>${type.replace(/\w+/g, (word) => word === 'rfe' ? 'RFE' : word[0].toUpperCase() + word.slice(1))}: ${message}</li>`).join('')}</ul>`;

function rss(root, entries, stable, indexLimit) {
  const url = `https://jenkins.io${root}`;
  const latestDate = entries.find(({ date }) => date)?.date;
  const items = entries.map((entry, index) => {
    const { version, date, changes, lts_changes: notable, lts_baseline: baseline, lts_predecessor: predecessor } = entry;
    const description = (notable && baseline ? `<strong>Changes since ${baseline}:</strong>` : '')
      + feedList(changes)
      + (notable ? (predecessor ? `<strong>Notable changes since ${predecessor}:</strong>` : '') + feedList(notable) : '');
    return `    <item>
      <title>Jenkins ${xml(version)}</title>
      <link>${url}${index < indexLimit ? '#v' : ''}${xml(version)}${index < indexLimit ? '' : '/'}</link>
      <description>${xml(description)}</description>
      <guid isPermaLink="false">jenkins-${xml(version)}</guid>${date ? `\n      <pubDate>${rssDate(date)}</pubDate>` : ''}
    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="https://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Jenkins ${stable ? 'LTS ' : ''}Changelog</title>
    <link>${url}</link>
    <atom:link href="${url}rss.xml" rel="self" type="application/rss+xml" />
    <description>Changelog for Jenkins ${stable ? 'LTS' : 'weekly'} releases</description>${latestDate ? `\n    <lastBuildDate>${rssDate(latestDate)}</lastBuildDate>` : ''}
${items.join('\n')}
  </channel>
</rss>
`;
}

const badge = (label, message) => `${JSON.stringify({
  schemaVersion: 1, label, message, color: 'blue', cacheSeconds: 300,
}, null, 2)}\n`;

const downloadDocs = [
  'lts/index', 'weekly/index', 'mirrors', 'verify',
  'thank-you-downloading-osx-installer', 'thank-you-downloading-osx-installer-stable',
];

const downloadLines = [
  { key: 'lts', label: 'Stable (LTS)', changelog: ltsRoot, war: 'war-stable', windows: 'windows-stable', thankYou: 'thank-you-downloading-windows-installer-stable' },
  { key: 'weekly', label: 'Weekly releases', changelog: weeklyRoot, war: 'war', windows: 'windows', thankYou: 'thank-you-downloading-windows-installer' },
];

const packages = [
  ['docker', 'Docker', 'https://hub.docker.com/r/jenkins/jenkins/'],
  ['kubernetes', 'Kubernetes', 'https://artifacthub.io/packages/helm/jenkinsci/jenkins', null],
  ['ubuntu', 'Ubuntu/Debian', '/doc/book/installing/linux/#debianubuntu', '/doc/book/installing/linux/#debian-weekly'],
  ['redhat', 'Red Hat Enterprise Linux and derivatives', '/doc/book/installing/linux/#red-hat-centos', '/doc/book/installing/linux/#red-hat-weekly'],
  ['fedora', 'Fedora', '/doc/book/installing/linux/#fedora', '/doc/book/installing/linux/#fedora-weekly'],
  ['windows', 'Windows', '/download/thank-you-downloading-windows-installer-stable/', '/download/thank-you-downloading-windows-installer/'],
  ['opensuse', 'openSUSE', 'https://pkg.jenkins.io/rpm-stable/', 'https://pkg.jenkins.io/rpm/'],
  ['archlinux', 'Arch Linux', null, 'https://archlinux.org/packages/extra/any/jenkins/', true],
  ['freebsd', 'FreeBSD', 'https://www.freshports.org/devel/jenkins-lts', 'https://www.freshports.org/devel/jenkins', true],
  ['gentoo', 'Gentoo', 'https://packages.gentoo.org/packages/dev-util/jenkins-bin', undefined, true],
  ['apple', 'macOS', '/download/lts/macos/', '/download/weekly/macos/', true],
  ['openbsd', 'OpenBSD', '/download/lts/openbsd/', '/download/weekly/openbsd/', true],
  ['openindiana', 'OpenIndiana Hipster', 'https://pkg.openindiana.org/hipster/en/search.shtml?token=jenkins-core-lts',
    'https://pkg.openindiana.org/hipster/en/search.shtml?token=jenkins-core-weekly', true],
];

export const cloudProviders = [
  ['aws', 'Jenkins with AWS CodeBuild and AWS CodeDeploy', 'https://aws.amazon.com/blogs/devops/setting-up-a-ci-cd-pipeline-by-integrating-jenkins-with-aws-codebuild-and-aws-codedeploy/', '#FF9900'],
  ['azure', 'Jenkins quickstarts, tutorials, samples, and resources for Azure', 'https://docs.microsoft.com/en-us/azure/developer/jenkins/', '#0b61ca'],
  ['google-cloud', 'Using Jenkins for distributed builds on Compute Engine', '/doc/tutorials/tutorials-for-installing-jenkins-on-Google-Cloud/', '#34a853'],
  ['civo', 'Jenkins one-click deployment on Civo Kubernetes', 'https://github.com/civo/kubernetes-marketplace/tree/master/jenkins', '#239DFF'],
  ['oracle', 'Set up Jenkins for cloud deployments in Oracle Cloud', 'https://docs.oracle.com/en/solutions/cicd-pipeline/', '#C74634'],
  ['bitnami', 'Images for Amazon Web Services, Azure, and Google Cloud', 'https://bitnami.com/stack/jenkins/cloud', '#00577B'],
  ['cloudzy', 'Jenkins one-click deployment on Cloudzy', 'https://cloudzy.com/marketplace/jenkins', '#040B1A'],
  ['pethost', 'Jenkins one-click deployment on Pethost', 'https://pethost.dev/templates/jenkins/', '#0E0E0E'],
  ['simafri', 'Self-host Jenkins on a Simafri managed VPS', 'https://www.simafri.com/en/guides/self-host-jenkins/', '#0066BF'],
  ['hostim', 'Jenkins one-click deployment on Hostim', 'https://hostim.dev/docs/templates/jenkins/', '#171717'],
  ['weeny-cloud', 'Jenkins one-click deployment on Weeny.Cloud', 'https://weeny.cloud/deploy/jenkins', '#101815'],
];

export async function loadReleases(contentDir, _legacyOrigin, assets, { checksumFor = loadWarChecksum } = {}) {
  const read = (source) => readFile(join(contentDir, source), 'utf8');
  async function optional(source) {
    try {
      return await read(source);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const [weeklyYaml, ltsYaml, configurations, latest, stable, contributors] = await Promise.all([
    read(changelogData('weekly')),
    read(changelogData('lts')),
    optional(changelogData('tested_configurations')),
    optional('_tmp/latestCore.txt'),
    optional('_tmp/latestLTSCore.txt'),
    optional('_data/indexpage/thank_you.yml'),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const configs = parse(configurations ?? '') ?? {};
  const weekly = parse(weeklyYaml).reverse();
  const byLine = {
    weekly: released(weekly, latest, today),
    lts: released(parse(ltsYaml).reverse(), stable, today),
  };
  const versions = [...new Set(Object.values(byLine).map(({ version }) => version))];
  const checksums = new Map(await Promise.all(versions.map(async (version) => [version, await checksumFor(version)])));
  const pages = [];
  const files = new Map();
  for (const line of downloadLines) {
    const { key, changelog: root } = line;
    const { entries, version } = byLine[key];
    const lts = key === 'lts';
    const title = lts ? 'LTS Changelog' : 'Changelog';
    const limit = lts ? 25 : 30;
    const releases = entries.map((entry) => ({
      ...entry,
      configurations: testedConfigurations(configs[key], entry.version),
    }));
    pages.push({
      route: root, source: `${root.slice(1)}index.html.haml`, kind: 'release-changelog',
      metadata: { title }, lts, releases: releases.slice(0, limit), feed: `${root}rss.xml`, showRatings: true,
    });
    const archive = lts ? 'changelog-stable-old' : 'changelog-old';
    pages.push({
      route: `/${archive}/`, kind: 'release-changelog', source: `${archive}/index.html.haml`,
      metadata: { title: lts ? 'Archived LTS Changelog' : 'Changelog Archive' },
      lts, releases: releases.slice(limit), historical: await read(`_partials/${lts ? 'changelog-stable' : archive}.html`),
      back: root,
    });
    for (const release of releases) {
      const roots = lts ? [ltsRoot, weeklyRoot] : [weeklyRoot];
      for (const routeRoot of roots) {
        pages.push({
          route: `${routeRoot}${release.version}/`,
          source: changelogData(key),
          kind: 'release-entry',
          metadata: { title: `Changelog for ${release.version}` },
          release, lts, showRatings: true,
        });
      }
    }
    files.set(`${root.slice(1)}badge.json`, badge(lts ? 'Jenkins LTS' : 'Jenkins Weekly', entries[0]?.version ?? version));
    files.set(`${root.slice(1)}rss.xml`, rss(root, lts ? entries : entries.slice(0, limit), lts, limit));
  }
  pages.push({
    route: '/changelog-preview/', source: 'changelog-preview/index.html.haml', kind: 'release-changelog',
    metadata: { title: 'Changelog preview' }, back: weeklyRoot, preview: true, showRatings: true,
    releases: weekly.filter(({ version }) => compareVersions(version, byLine.weekly.version) > 0).slice(0, 30),
  });
  const changelogAlias = 'changelog.html.adoc';
  pages.push({
    route: '/changelog.html/', source: changelogAlias, metadata: { title: 'Page moved' },
    redirect: splitFrontmatter(await read(changelogAlias), changelogAlias).metadata.redirect_url,
  });

  for (const name of downloadDocs) {
    const source = `download/${name}.adoc`;
    const route = `/download/${name.replace(/\/index$/, '')}/`;
    const { metadata, body } = splitFrontmatter(await read(source), source);
    if (metadata.redirect_url) {
      pages.push({ route, source, metadata: { title: 'Page moved' }, kind: 'release-redirect', redirect: metadata.redirect_url });
    } else {
      pages.push({
        route, source, metadata, kind: 'release-document',
        // The React shell resolves links after every page and file is registered.
        ...renderAsciiDoc(body, route, '', assets),
      });
    }
  }

  const lines = [];
  for (const line of downloadLines) {
    const { key, thankYou, windows } = line;
    const version = byLine[key].version;
    const source = `download/${thankYou}.html.haml`;
    const { metadata } = splitFrontmatter(await read(source), source);
    pages.push({
      route: `/download/${thankYou}/`, source, metadata, kind: 'release-windows',
      download: `https://get.jenkins.io/${windows}/${version}/jenkins.msi`,
    });
    for (const platform of ['macos', 'openbsd']) {
      const route = `/download/${key}/${platform}/`;
      const source = `${route.slice(1, -1)}.html.haml`;
      const { metadata } = splitFrontmatter(await read(source), source);
      pages.push({ route, source, metadata, kind: 'release-platform', platform, lts: key === 'lts' });
    }
    const platforms = packages.flatMap(([image, title, stableHref, weeklyHref = stableHref, thirdParty]) => {
      const href = key === 'lts' ? stableHref : weeklyHref;
      return href ? [{ image, title, href, thirdParty }] : [];
    });
    lines.push({ ...line, version, platforms, checksum: checksums.get(version), checksumUrl: checksumUrl(version) });
  }
  const source = 'download/index.html.haml';
  const { metadata } = splitFrontmatter(await read(source), source);
  pages.push({ route: '/download/', source, metadata, kind: 'release-download', lines, contributors: parse(contributors ?? '') ?? [] });
  for (const image of ['coffee', ...packages.map(([image]) => image), ...cloudProviders.map(([image]) => image)]) {
    assets.add(`images/symbols/${image}.svg`);
  }
  assets.add('images/windows/protected-your-pc-1.png');
  assets.add('images/windows/protected-your-pc-2.png');
  return { pages, files, stableVersion: byLine.lts.version, ltsEntries: byLine.lts.entries };
}
