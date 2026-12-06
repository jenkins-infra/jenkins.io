import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { parse } from 'parse5';

const output = resolve(process.argv[2] ?? 'build/react');
const read = (path) => readFile(join(output, path), 'utf8');
const scope = JSON.parse(await read('_react-preview/routes.json'));
const expected = [
  '/doc/',
  ...['getting-started', 'hello-world', 'running-multiple-steps', 'agents',
    'environment', 'tests-and-artifacts', 'post', 'deployment'].map((step) => `/doc/pipeline/tour/${step}/`),
];
assert.equal(scope.renderer, 'react');
assert.match(await read('_react-preview/site-shell.mjs'), /from '\.\/code-copy\.mjs'/);
assert.ok(await read('_react-preview/code-copy.mjs'));
const routes = scope.routes.map(({ route }) => route);
assert.deepEqual(routes.filter((route) => route.startsWith('/doc/')), expected);
const pageFile = (route) => decodeURIComponent(route.slice(1)) + (route.endsWith('/') ? 'index.html' : '');
const paths = (await readdir(output, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map(({ parentPath, name }) => relative(output, join(parentPath, name)));
assert.deepEqual(paths.filter((path) => path.endsWith('.html')).sort(), routes.map(pageFile).sort());

function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

const attr = (node, name) => node.attrs.find((item) => item.name === name)?.value;
const pages = new Map();
for (const route of expected) {
  const raw = await read(pageFile(route));
  const nodes = [...elements(parse(raw))];
  const find = (tag) => nodes.find((node) => node.tagName === tag);
  assert.match(raw, /^<!DOCTYPE html>/);
  assert.equal(attr(find('html'), 'lang'), 'en');
  assert.equal(nodes.filter((node) => node.tagName === 'h1').length, 1, route);
  assert.equal(attr(find('main'), 'id'), 'main-content');
  const navbar = find('jio-navbar');
  const footer = find('jio-footer');
  assert.equal(attr(navbar, 'property'), 'https://www.jenkins.io');
  assert.equal(attr(navbar, 'theme'), 'auto');
  assert.equal(attr(navbar, 'showsearchbox'), '');
  assert.ok([...elements(navbar)].some((node) => node.tagName === 'nav'));
  assert.equal(attr(footer, 'githubrepo'), 'jenkins-infra/jenkins.io');
  assert.equal(attr(footer, 'reportaproblemtemplate'), '4-bug.yml');
  assert.equal(attr(footer, 'sourcepath'), scope.routes.find((page) => page.route === route).source);
  assert.ok([...elements(footer)].some((node) => node.tagName === 'footer'));
  assert.deepEqual(nodes.filter((node) => node.tagName === 'script')
    .map((node) => [attr(node, 'type'), attr(node, 'src')]), [['module', '/_react-preview/site-shell.mjs']], route);
  assert.ok(nodes.some((node) => node.tagName === 'link' && attr(node, 'href') === '/_react-preview/code-copy.css'), route);
  assert.ok(nodes.every((node) => !node.attrs.some(({ name }) => /^on/.test(name))), route);
  assert.equal(attr(nodes.find((node) => node.tagName === 'link' && attr(node, 'rel') === 'canonical'), 'href'),
    `https://www.jenkins.io${route}`);
  for (const node of nodes) {
    const asset = attr(node, 'src') ?? attr(node, 'srcset')
      ?? (node.tagName === 'link' ? attr(node, 'href') : undefined);
    if (asset?.startsWith('/') && !asset.startsWith('//')) assert.ok(paths.includes(asset.slice(1)), asset);
  }
  pages.set(route, {
    raw,
    hrefs: nodes.filter((node) => node.tagName === 'a').map((node) => attr(node, 'href')).filter(Boolean),
    ids: new Set(nodes.map((node) => attr(node, 'id')).filter(Boolean)),
  });
}

for (const [route, page] of pages) {
  for (const href of page.hrefs.filter((href) => href.startsWith('#') || href.startsWith('/'))) {
    const { pathname, hash } = new URL(href, `https://www.jenkins.io${route}`);
    if (hash && pages.has(pathname)) {
      assert.ok(pages.get(pathname).ids.has(decodeURIComponent(hash.slice(1))), `${route} → ${href}`);
    }
  }
}

assert.match(pages.get('/doc/').raw, /Jenkins User Documentation/);
assert.ok(pages.get('/doc/').hrefs.some((href) => new URL(href, 'https://www.jenkins.io').pathname === '/doc/tutorials/'));
assert.ok(pages.get('/doc/pipeline/tour/getting-started/').hrefs.includes('/doc/pipeline/tour/hello-world/'));
assert.match(pages.get('/doc/pipeline/tour/hello-world/').raw, /Declarative[\s\S]+Scripted/);
assert.match(pages.get('/doc/pipeline/tour/agents/').raw, /\[guided-tour\] Running shell script/);
const blog = await read('blog/index.html');
assert.match(blog, /class="app-cards"/);
assert.match(blog, /id="tag-switcher"/);
assert.match(blog, /aria-label="Jump to page"/);
assert.match(blog, /href="\/blog\/page\/2\.html"/);
assert.match(await read('blog/page/2.html'), /href="\/blog\/"/);
const post = await read('blog/2010/02/02/welcome-to-continuous-blog/index.html');
assert.match(post, /Welcome to Continuous Blog!/);
assert.match(post, /Back to blog/);
assert.match(post, /min read/);
assert.match(post, /Share on LinkedIn/);
assert.match(await read('blog/authors/krisstern/index.html'), /Kris Stern/);
assert.match(await read('blog/tags/core/index.html'), /Jenkins Blog: core/);
assert.match(await read('blog/2020/02/10/t-mobile-case-study/index.html'), /0; url=\/404\/index.html/);
const feed = await read('rss.xml');
const fullFeed = await read('full-rss.xml');
assert.equal([...feed.matchAll(/<entry>/g)].length, 50);
assert.equal([...fullFeed.matchAll(/<entry>/g)].length,
  scope.routes.filter(({ route, redirect }) => /^\/blog\/\d{4}\//.test(route) && !redirect).length);
const homepage = await read('index.html');
const hasClass = (node, name) => attr(node, 'class')?.split(/\s+/).includes(name);
const twoAuthorPost = await read('blog/2026/09/07/adopt-a-modern-idp-without-replacing-your-ci/index.html');
const multiAuthorPost = await read('blog/2026/12/03/election-results/index.html');
for (const [html, expectedAuthorCount] of [[homepage], [blog], [post, 1], [twoAuthorPost, 2], [multiAuthorPost, 3]]) {
  const authorRows = [...elements(parse(html))].filter((node) => hasClass(node, 'app-card__details__authors'));
  assert.ok(authorRows.length);
  for (const row of authorRows) {
    const authors = [...elements(row)].filter((node) => hasClass(node, 'app-author-link'));
    if (expectedAuthorCount !== undefined) assert.equal(authors.length, expectedAuthorCount);
    const compact = authors.length > 1;
    assert.equal(hasClass(row, 'app-card__details__authors--compact'), compact);
    for (const author of authors) {
      const avatar = [...elements(author)].find((node) => hasClass(node, 'app-avatar'));
      assert.ok(avatar && !hasClass(avatar, 'app-avatar-image'), 'Byline avatars must use chip sizing');
      const visibleName = author.childNodes.find((node) => node.tagName === 'span' && !hasClass(node, 'app-avatar'));
      assert.equal(Boolean(visibleName), !compact);
      if (compact) assert.ok(attr(author, 'aria-label') && attr(author, 'data-user-name') === attr(author, 'aria-label'));
      else assert.equal(attr(author, 'aria-label'), undefined);
    }
  }
}
assert.match(homepage, /<h1 class="page-title">Jenkins<\/h1>/);
assert.match(homepage, /\/_react-preview\/home-carousel\.mjs/);
assert.match(homepage, /aria-label="Previous slide"/);
assert.match(homepage, /aria-label="Next slide"/);
assert.match(homepage, /data-carousel-pause="" aria-label="Pause slideshow"/);
assert.ok([...homepage.matchAll(/data-slide=""/g)].length > 1);
for (const section of ['highlights', 'features', 'recent-posts', 'supporters']) assert.ok(homepage.includes(`id="${section}"`));
assert.ok(homepage.includes('href="/download/"') && homepage.includes('href="/doc/"'));
for (const path of ['images/logos/jenkins/jenkins.svg', 'podcast.xml']) assert.ok(paths.includes(path), path);
const sponsorFiles = [...homepage.matchAll(/src="\/(images\/sponsors\/[^"]+\.svg)"/g)].map(([, path]) => path);
assert.ok(sponsorFiles.includes('images/sponsors/github.svg'));
for (const path of sponsorFiles) {
  assert.ok(paths.includes(path), path);
  assert.match(await read(path), /<svg\b[^>]*\bxmlns="http:\/\/www\.w3\.org\/2000\/svg"/, path);
}
assert.equal(await read('.well-known/security.txt'),
  await readFile(new URL('../content/.well-known/security.txt', import.meta.url), 'utf8'));
const sitemap = await read('sitemap.xml');
assert.match(sitemap, /<loc>https:\/\/www\.jenkins\.io\/<\/loc>/);
assert.doesNotMatch(sitemap, /t-mobile-case-study/);
for (const route of [
  '/download/', '/download/verify/', '/changelog/', '/changelog-stable/',
  '/changelog-old/', '/changelog-stable-old/', '/changelog-preview/', '/changelog.html/',
  '/security/advisories/', '/project/board/', '/project/roadmap/', '/projects/',
]) assert.ok(routes.includes(route), route);
assert.match(await read('changelog.html/index.html'), /0; url=\/changelog/);
assert.match(await read('project/board/index.html'), /Basil Crow/);
const security = await read('security/index.html');
assert.match(security, /href="\/_react-preview\/css\/font-awesome\.min\.css"/);
for (const icon of ['important', 'warning']) assert.match(security, new RegExp(`class="fa icon-${icon}"`));
assert.ok(paths.includes('_react-preview/fonts/fontawesome-webfont.woff2'));
const releaseScript = '/_react-preview/release-actions.mjs';
assert.ok(paths.includes(releaseScript.slice(1)));
const download = await read('download/index.html');
const downloadNodes = [...elements(parse(download))];
for (const [name, count] of [
  ['app-download-page__release-lines', 1],
  ['app-download-page__download-list', 2],
  ['app-download-page__war', 2],
]) {
  assert.equal(downloadNodes.filter((node) => hasClass(node, name)).length, count, name);
}
assert.ok(downloadNodes.some((node) => hasClass(node, 'app-info-cards__item') && attr(node, 'style')?.includes('--card-background:')));
const contributorNotes = /<aside class="thank-you-block"[^>]*>[\s\S]*?<\/aside>/;
assert.equal(homepage.match(contributorNotes)?.[0], download.match(contributorNotes)?.[0]);
if (download.match(contributorNotes)) {
  assert.match(download.match(contributorNotes)[0], /class="image-div"><img[\s\S]*<time dateTime="\d{4}-\d{2}">/);
}
for (const key of ['lts', 'weekly']) {
  assert.match(download, new RegExp(`<code id="checksum-${key}">[a-f0-9]{64}</code>`));
  assert.ok(download.includes(`data-copy-checksum="checksum-${key}"`));
}
for (const suffix of ['', '-stable']) {
  const installer = await read(`download/thank-you-downloading-windows-installer${suffix}/index.html`);
  assert.ok(installer.includes(`src="${releaseScript}"`));
  assert.match(installer, new RegExp(`data-start-download="" href="https://get.jenkins.io/windows${suffix}/[\\d.]+/jenkins.msi"`));
}
for (const route of ['changelog', 'changelog-stable', 'changelog-preview']) {
  const html = await read(`${route}/index.html`);
  assert.ok(html.includes(`src="${releaseScript}"`));
  assert.match(html, /class="app-container app-container--compact app-changelog"/);
  assert.match(html, /class="app-app-bar__content"><h1>/);
  if (route === 'changelog-preview') {
    assert.match(html, /href="\/changelog\/">weekly release changelog/);
    continue;
  }
  assert.match(html, /class="app-status-container" data-release-rating="[\d.]+" hidden/);
  assert.match(html, new RegExp(`href="/${route}/rss\\.xml" aria-label="RSS feed"><svg`));
  assert.match(html, /class="app-banner">[^<]*historical releases/);
  const nodes = [...elements(parse(html))];
  const header = nodes.find((node) => hasClass(node, 'app-releases__list__header'));
  const heading = [...elements(header)].find((node) => hasClass(node, 'app-releases__item__title'));
  assert.equal(heading.tagName, 'h2');
  const version = attr(heading, 'id').slice(1);
  assert.ok([...elements(header)].some((node) => attr(node, 'data-release-rating') === version));
  assert.ok(nodes.some((node) => hasClass(node, 'app-releases__list__items')));
  const entry = await read(`${route}/${version}/index.html`);
  assert.ok(entry.includes(`id="v${version}">Changelog for ${version}</h1>`));
  assert.ok(entry.includes(`data-release-rating="${version}"`));
  assert.match(entry, /class="app-back-link"/);
  if (route === 'changelog-stable') {
    assert.match(html, /app-releases__tested-configs__left/);
    assert.match(entry, /app-releases__upgrade-guide__description/);
  }
}
for (const route of ['changelog-old', 'changelog-stable-old']) {
  const html = await read(`${route}/index.html`);
  assert.match(html, /class="app-banner[^"]*">\s*This is the changelog archive/);
  assert.doesNotMatch(html, /data-release-rating=/);
}
if (scope.assets.includes('releases.rss')) {
  assert.match(await read('releases.rss'), /<title>Jenkins plugin releases<\/title>[\s\S]*<entry>/);
  assert.match(sitemap, /<loc>https:\/\/www\.jenkins\.io\/doc\/lts\/\d+\.\d+\//);
}
console.log(`Verified ${routes.length} static pages, including blog archives, redirects and feeds.`);
