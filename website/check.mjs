import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { parse } from 'parse5';

const output = resolve(process.argv[2] ?? 'build/react');
const read = (path) => readFile(join(output, path), 'utf8');
const scope = JSON.parse(await read('_react-preview/routes.json'));
const guide = '/doc/upgrade-guide/';
const guideLines = scope.routes.map(({ route }) => route).filter((route) => /^\/doc\/upgrade-guide\/\d+\.\d+\/$/.test(route));
const expected = [
  '/doc/',
  ...['getting-started', 'hello-world', 'running-multiple-steps', 'agents',
    'environment', 'tests-and-artifacts', 'post', 'deployment'].map((step) => `/doc/pipeline/tour/${step}/`),
  guide, ...guideLines, `${guide}2.60/windows/`,
];
assert.equal(scope.renderer, 'react');
assert.match(await read('_react-preview/site-shell.mjs'), /from '\.\/code-copy\.mjs'/);
assert.ok(await read('_react-preview/code-copy.mjs'));
const routes = scope.routes.map(({ route }) => route);
const referenceRoots = ['/doc/pipeline/steps/', '/doc/developer/extensions/'];
for (const route of expected) assert.ok(routes.includes(route), `Missing documentation page: ${route}`);
assert.ok(!routes.some((route) => /^\/doc\/(?:book|tutorials|lts)\//.test(route)), 'Versioned routes belong to Antora');
const pageFile = (route) => decodeURIComponent(route.slice(1)) + (route.endsWith('/') ? 'index.html' : '');
const paths = (await readdir(output, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map(({ parentPath, name }) => relative(output, join(parentPath, name)).replaceAll(sep, '/'));
assert.deepEqual(paths.filter((path) => path.endsWith('.html')).sort(), routes.map(pageFile).sort());

function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

const attr = (node, name) => node.attrs.find((item) => item.name === name)?.value;
const roadmap = [...elements(parse(await read('project/roadmap/index.html')))];
assert.ok(roadmap.some((node) => node.tagName === 'link' && attr(node, 'href') === '/css/roadmap.css'));
assert.ok(roadmap.some((node) => node.tagName === 'script' && attr(node, 'src') === '/js/roadmap.js'));
const roadmapTable = roadmap.find((node) => node.tagName === 'table' && attr(node, 'class') === 'roadmap-table');
assert.ok(roadmapTable);
const roadmapNodes = [...elements(roadmapTable)];
assert.equal(roadmapNodes.filter((node) => node.tagName === 'th').length, 5);
assert.ok(roadmapNodes.some((node) => node.tagName === 'tr' && attr(node, 'class') === 'status-category'));
assert.ok(roadmapNodes.some((node) => node.tagName === 'td' && attr(node, 'data-header') === 'Released'));
assert.ok(roadmapNodes.some((node) => node.tagName === 'a' && attr(node, 'data-bs-toggle') === 'tooltip' && attr(node, 'title')));
assert.ok(roadmap.some((node) => node.tagName === 'label' && [...elements(node)].some((child) => attr(child, 'id') === 'initiative-label-feature')));
for (const path of [
  ...['code', 'connect', 'design', 'document', 'help', 'how-to-guides', 'meet', 'report-issue', 'review-changes', 'test', 'track-issue']
    .map((name) => `participate/${name}`),
  'events/online-meetup', 'projects', 'sigs/docs', 'support',
]) {
  const nodes = [...elements(parse(await read(`${path}/index.html`)))];
  const outline = nodes.find((node) => attr(node, 'aria-labelledby') === 'project-outline-title');
  assert.ok(outline, `Missing section outline on /${path}/`);
  const sections = [...elements(outline)].filter((node) => node.tagName === 'a');
  assert.ok(sections.length > 0);
  for (const section of sections) {
    const id = decodeURIComponent(attr(section, 'href').slice(1));
    assert.ok(nodes.some((node) => attr(node, 'id') === id), `Missing section target /${path}/#${id}`);
  }
  const recent = nodes.find((node) => attr(node, 'aria-labelledby') === 'project-recent-posts-title');
  if (path === 'projects') assert.equal(recent, undefined);
  else if (path !== 'support') assert.ok(recent, `Missing recent posts on /${path}/`);
  if (recent) {
    const posts = [...elements(recent)].filter((node) => node.tagName === 'a');
    assert.ok(posts.length > 0 && posts.length <= 10);
    assert.ok(posts.every((node) => routes.includes(attr(node, 'href'))));
  }
}
assert.match(await read('doc/developer/architecture/index.html'), /href="\/doc\/developer\/architecture\/remoting\/"/);
assert.match(await read('doc/developer/javadoc/index.html'), /href="https:\/\/javadoc\.jenkins\.io\/archive\/jenkins-2\.\d+\.\d+"/);
assert.match(await read('doc/administration/requirements/java/index.html'), /\/doc\/book\/platform-information\/support-policy-java\//);
assert.match(await read('404/index.html'), /The page you requested could not be found/);
for (const [path, markup] of [
  ['2.0', /id="pipelines".*id="ux".*id="compat".*id="feedback"/s],
  ['awards', /class="award-item"/],
  ['books', /class="compatibility-book"/],
  ['images/jams/ToulouseJam/README', /Toulouse Jenkins Area Meetup/],
  ['license', /Permission is hereby granted/],
  ['mailing-lists', /mailto:jenkinsci-users@googlegroups.com/],
  ['participate', /href="\/participate\/review-changes\/"/],
  ['participate/report-issue/redirect', /id="link-bug".*id="link-rfe".*id="link-security"/s],
  ['plugins', /<div id="grid-box"><\/div>/],
  ['stable-rc', /war-stable-rc\/latest\/jenkins\.war/],
  ['template', /<div id="grid-box">\{\{ content \}\}<\/div>/],
  ['templates/downloads', /<ul class="artifact-list">\{\{ content \}\}<\/ul>/],
  ['templates/updates', /id="version-specific-update-sites"/],
]) {
  assert.match(await read(`${path}/index.html`), markup, path);
}
const artwork = [...elements(parse(await read('artwork/index.html')))];
assert.ok(artwork.some((node) => attr(node, 'class') === 'app-container app-container--compact app-artwork'));
const logoCards = artwork.filter((node) => attr(node, 'class') === 'logo-card');
assert.ok(logoCards.length > 1);
assert.equal(artwork.filter((node) => node.tagName === 'hr').length, 4);
const logoIds = new Set();
function checkArtworkPermalink(heading) {
  const id = attr(heading, 'id');
  const link = heading.childNodes.find((node) => node.tagName === 'a');
  assert.ok(id && link && attr(link, 'aria-label'), 'Missing accessible artwork permalink');
  assert.equal(attr(link, 'href'), `#${id}`);
  return id;
}
for (const card of logoCards) {
  assert.equal(attr(card.parentNode, 'class'), 'col-12 col-md-6 col-lg-4');
  const [heading, fullSize, credits] = card.childNodes;
  assert.equal(heading.tagName, 'h3');
  const id = checkArtworkPermalink(heading);
  assert.ok(!logoIds.has(id), `Duplicate artwork fragment: ${id}`);
  logoIds.add(id);
  const thumbnail = fullSize.childNodes.find((node) => node.tagName === 'img');
  assert.ok(thumbnail && attr(thumbnail, 'alt'), `Missing artwork thumbnail: ${id}`);
  assert.equal(attr(thumbnail, 'class'), 'logo-thumb');
  assert.match(attr(thumbnail, 'src'), /^\/images\/logos\//);
  assert.match(attr(fullSize, 'href'), /^\/images\/logos\//);
  assert.equal(credits.tagName, 'p');
  if (id === 'jcasc') {
    const svg = [...elements(credits)].find((node) => node.tagName === 'a' &&
      attr(node, 'href') === '/images/logos/JCasC/JCasC.svg');
    assert.equal(svg?.parentNode.tagName, 'small');
  }
}
assert.equal([...logoIds][0], 'jcasc');
assert.ok(logoIds.has('diwali-(india)'));
for (const [first, second] of [['jenkins', 'jenkins-is-the-way'], ['paris', 'paris-(eiffel)']]) {
  assert.ok(logoIds.has(first) && logoIds.has(second) && [...logoIds].indexOf(first) < [...logoIds].indexOf(second),
    `Artwork order should place ${first} before ${second}`);
}
for (const [id, tagName] of [['artwork', 'h1'], ['3d-model', 'h2'], ['heroforge-3d-model', 'h2'], ['adding-a-logo', 'h3']]) {
  const heading = artwork.find((node) => node.tagName === tagName && attr(node, 'id') === id);
  assert.ok(heading, `Missing artwork heading: ${id}`);
  checkArtworkPermalink(heading);
}
for (const path of ['template', 'templates/downloads']) {
  const html = await read(`${path}/index.html`);
  assert.match(html, /<title>\{\{ title \}\}<\/title>/);
  assert.match(html, /name="description" content="\{\{ description \}\}"/);
  assert.match(html, /property="og:image" content="\{\{ opengraphImage \}\}"/);
}
const eventNodes = [...elements(parse(await read('events/index.html')))];
const eventById = (id) => eventNodes.find((node) => attr(node, 'id') === id);
for (const [id, tag] of [['jenkins-events', 'h1'], ['major-events', 'h2'], ['event-calendar', 'h2']]) {
  const heading = eventById(id);
  assert.equal(heading?.tagName, tag);
  const permalink = [...elements(heading)].find((node) => node.tagName === 'a' && attr(node, 'href') === `#${id}`);
  assert.ok(permalink && attr(permalink, 'aria-label'), `Missing accessible permalink for ${id}`);
  assert.ok([...elements(permalink)].some((node) => node.tagName === 'svg'), `Missing permalink icon for ${id}`);
}
for (const href of ['/events/online-meetup/', '/projects/jam/', '/events/contributor-summit/', '/events/devops-world/', '/events/hacktoberfest/']) {
  assert.ok(eventNodes.some((node) => node.tagName === 'a' && attr(node, 'href') === href));
}
const calendar = [...elements(eventById('calendar-container'))].find((node) => node.tagName === 'iframe');
const calendarParams = new URL(attr(calendar, 'src')).searchParams;
assert.equal(calendarParams.get('mode'), 'WEEK');
assert.equal(calendarParams.get('showCalendars'), '0');
assert.equal(calendarParams.get('wkst'), '1');
assert.ok(eventNodes.some((node) => node.tagName === 'a' && attr(node, 'href').endsWith('/public/basic.ics')));
const timezone = eventById('selected_timezone');
assert.deepEqual(timezone.childNodes.filter((node) => node.tagName === 'option').map((node) => attr(node, 'value')),
  ['', 'GMT', 'CET', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo', 'Asia/Shanghai']);
assert.ok(eventNodes.indexOf(calendar) < eventNodes.indexOf(timezone), 'Time zone selector belongs below the calendar');
assert.match(await read('sigs/index.html'), /href="\/sigs\/docs\/"/);
const documentationSig = [...elements(parse(await read('sigs/docs/index.html')))];
for (const id of ['krisstern', 'gounthar']) {
  const member = documentationSig.find((node) => node.tagName === 'a' && attr(node, 'class') === 'app-author-link' &&
    attr(node, 'href') === `/blog/authors/${id}/`);
  assert.ok(member && attr(member, 'data-user-name') !== id, `Missing SIG display name for ${id}`);
  const avatar = [...elements(member)].find((node) => node.tagName === 'img' && attr(node, 'class') === 'app-avatar__image');
  assert.ok(avatar, `Missing SIG avatar for ${id}`);
  assert.match(attr(avatar, 'src'), new RegExp(`^/images/avatars/${id}\\.`));
  assert.ok((await readFile(join(output, attr(avatar, 'src').slice(1)))).length > 0);
}
const gsodPath = 'sigs/docs/gsod/2020/projects/document-jenkins-on-kubernetes';
const gsodHtml = await read(`${gsodPath}/index.html`);
assert.match(gsodHtml, /<strong>Status:<\/strong> Completed<\/p><p><a href="\/blog\/2020\/12\/04\/gsod-project-report\/">Read the final project report<\/a><\/p><h2>Team<\/h2>/);
assert.ok(routes.includes('/blog/2020/12/04/gsod-project-report/'));
const gsodNodes = [...elements(parse(gsodHtml))];
for (const [role, expectedMembers] of [
  ['Technical writer', [['zaycodes', 'Zainab Daodu', 'zaycodes.jpg']]],
  ['Mentors', [
    ['oleg_nenashev', 'Oleg Nenashev', 'oleg_nenashev.png'],
    ['markewaite', 'Mark Waite', 'markewaite.jpg'],
    ['kwhetstone', 'Kristin Whetstone'],
    ['markyjackson-taulia', 'Marky Jackson', 'markyjackson-taulia.png'],
  ]],
]) {
  const heading = gsodNodes.find((node) => node.tagName === 'h3' && node.childNodes[0]?.value === role);
  assert.ok(heading, `Missing GSoD team role: ${role}`);
  const members = [...elements(heading.parentNode)].filter((node) => node.tagName === 'a');
  assert.equal(members.length, expectedMembers.length, role);
  for (const [index, [id, name, photo]] of expectedMembers.entries()) {
    const member = members[index];
    assert.equal(attr(member, 'href'), `/blog/authors/${id}/`);
    const [avatar, label] = member.childNodes;
    assert.equal(attr(avatar, 'class'), 'app-avatar', id);
    assert.equal(label?.childNodes[0]?.value, name);
    const image = avatar.childNodes.find((node) => node.tagName === 'img');
    if (photo) {
      assert.equal(attr(image, 'src'), `/images/avatars/${photo}`);
      assert.ok((await readFile(join(output, 'images/avatars', photo))).length > 0);
    } else {
      assert.equal(image, undefined, `Expected the default avatar for ${name}`);
    }
  }
}
assert.match(await read('solutions/index.html'), /href="\/solutions\/docker\/"/);
const dockerSolution = await read('solutions/docker/index.html');
assert.equal(dockerSolution.match(/<h1/g).length, 1);
assert.match(dockerSolution, /class="jumbotron jumbotron-fluid featured" style="[^"]*url\(\/images\/full-whale-low\.jpg\)/);
assert.match(dockerSolution, /class="card media" href="https:\/\/youtu\.be\/C00AmRN9BbU"/);
assert.match(await read('solutions/embedded/index.html'), /<div class="url">www\.slideshare\.net<\/div>/);
assert.match(await read('s/docker/index.html'), /url=\/solutions\/docker\//);
assert.match(await read('s/index.html/index.html'), /url=\/solutions\//);
assert.match(await read('doc/feedback-form/index.html'), /name="entry\.640207764"/);
assert.match(await read('doc/thank-you-for-your-feedback/index.html'), /href="\/doc\/"/);
const examples = await read('doc/pipeline/examples/index.html');
assert.match(examples, /href="#gitcommit"/);
assert.match(examples, /id="gitcommit"/);
assert.match(examples, /<pre><code class="language-groovy">/);
for (const path of ['css/jenkins.css', 'fonts/fontawesome-webfont.woff2', 'assets/bower/jquery/jquery.min.js',
  'doc/developer/security/resources/cli_flow.svg']) assert.ok(await read(path));
for (const root of referenceRoots) {
  const plugins = JSON.parse(await read(`${root.slice(1)}contents.json`));
  assert.ok(plugins.length > 1);
  assert.equal(new Set(plugins).size, plugins.length);
  for (const plugin of plugins) assert.ok(routes.includes(`${root}${plugin}/`), `${root}${plugin}/`);
}
const steps = referenceRoots[0];
const pipelineIndex = await read(pageFile(steps));
assert.match(pipelineIndex, /id="pipeline-step-filter"/);
assert.ok(pipelineIndex.includes(`${steps}workflow-scm-step/#checkout-check-out-from-version-control`));
const scmStep = await read(pageFile(`${steps}workflow-scm-step/`));
assert.match(scmStep, /<details><summary>/);
assert.ok(scmStep.includes(`href="${steps}params/scmgit/"`));
assert.ok(routes.includes(`${steps}params/scmgit/`));
const extension = await read(pageFile(`${referenceRoots[1]}configuration-as-code/`));
assert.match(extension, /id="cascconfigfetcher"/);
assert.match(extension, /https:\/\/javadoc\.jenkins\.io\/plugin\/configuration-as-code\/io\/jenkins\/plugins\/casc\/fetcher\/CasCConfigFetcher\.html/);
const guideIndex = [...elements(parse(await read(pageFile(guide))))];
const guideLinks = guideIndex.map((node) => attr(node, 'href'))
  .filter((href) => href?.startsWith(guide) && href.includes('#upgrading-to-jenkins-lts-'));
assert.ok(guideLines.length >= 10);
assert.ok(guideLinks.length > guideLines.length);
for (const route of guideLines) {
  const nodes = [...elements(parse(await read(pageFile(route))))];
  const patches = nodes.filter(({ tagName }) => tagName === 'h3')
    .map((node) => attr(node, 'id')).filter((id) => id?.startsWith('upgrading-to-jenkins-lts-'));
  assert.ok(patches.length, route);
  assert.deepEqual(guideLinks.filter((href) => href.startsWith(`${route}#`)), patches.map((id) => `${route}#${id}`));
}
const builtInNodeGuide = [...elements(parse(await read(pageFile(`${guide}2.319/`))))];
assert.ok(builtInNodeGuide.some((node) => attr(node, 'id') === 'affected-features'));
assert.ok(builtInNodeGuide.some((node) => attr(node, 'href') === 'https://plugins.jenkins.io/workflow-durable-task-step/'));
const alias = await read('redirect/fingerprint/index.html');
assert.match(alias, /<noscript><meta http-equiv="refresh" content="0; url=\/doc\/book\/using\/fingerprints\/"\/><\/noscript>/i);
assert.match(alias, /href="https:\/\/wiki\.jenkins\.io\/display\/JA\/Fingerprint" hrefLang="ja"/i);
assert.ok(await read('_react-preview/legacy-redirect-client.mjs'));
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
const blogNodes = [...elements(parse(blog))];
const tagSwitcher = blogNodes.find((node) => attr(node, 'id') === 'tag-switcher');
assert.equal(attr(tagSwitcher, 'aria-label'), 'Filter by tag');
assert.match(attr(tagSwitcher.parentNode, 'class'), /\bapp-tags-picker\b/);
assert.ok([...elements(tagSwitcher.parentNode)].some((node) => node.tagName === 'svg'));
for (const label of ['Jenkins Blog RSS', 'Jenkins on X']) {
  const control = blogNodes.find((node) => attr(node, 'aria-label') === label);
  assert.match(attr(control, 'class'), /\bapp-mobile-hide\b/);
}
assert.ok(blogNodes.some((node) => node.tagName === 'a' && attr(node, 'href') === '/blog/authors/'));
const coreTag = await read('blog/tags/core/index.html');
assert.match(coreTag, /app-tags-picker--active/);
assert.match(coreTag, /<span aria-hidden="true">core<\/span>/);
assert.match(coreTag, /<option value="\/blog\/tags\/core\/" selected="">core<\/option>/);
assert.match(await read('authors/index.html'), /0; url=\/blog\/authors\//);
const authorCards = [...elements(parse(await read('blog/authors/index.html')))]
  .filter((node) => attr(node, 'class') === 'author-card');
assert.ok(authorCards.length > 1);
const firstContributor = [...elements(authorCards[0])];
assert.ok(firstContributor.some((node) => attr(node, 'class') === 'author name stretched-link'));
assert.ok(firstContributor.some((node) => attr(node, 'class') === 'app-avatar app-avatar-image'));
assert.ok(firstContributor.some((node) => attr(node, 'aria-label') === 'GitHub'));
for (const [path, previous, next] of [
  ['blog/index.html', undefined, '/blog/page/2.html'],
  ['blog/page/2.html', '/blog/', '/blog/page/3.html'],
]) {
  const pagination = [...elements(parse(await read(path)))].find((node) =>
    node.tagName === 'nav' && attr(node, 'aria-label') === 'Blog pagination');
  assert.ok(pagination, path);
  const controls = [...elements(pagination)];
  assert.ok(!controls.some((node) => node.tagName === 'select'), path);
  const links = controls.filter((node) => node.tagName === 'a');
  assert.ok(links.some((node) => attr(node, 'aria-current') === 'page'), path);
  for (const [rel, href] of [['prev', previous], ['next', next]]) {
    const link = links.find((node) => attr(node, 'rel') === rel);
    assert.equal(link && attr(link, 'href'), href, path);
  }
}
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
for (const path of ['project/board', 'project/past-board', 'blog/2010/02/02/welcome-to-continuous-blog']) {
  const profiles = [...elements(parse(await read(`${path}/index.html`)))].filter((node) => hasClass(node, 'app-author'));
  assert.ok(profiles.some((node) => {
    const parts = [...elements(node)];
    return parts.some((part) => hasClass(part, 'app-avatar__image')) && parts.some((part) => attr(part, 'aria-label') === 'GitHub');
  }), `${path} needs author photos and social buttons`);
}
assert.match(await read('project/board/index.html'), /Basil Crow/);
assert.match(await read('projects/gsoc/2026/project-ideas/index.html'), /class="app-author-link"[^>]*><span class="app-avatar"[^>]*><img/);
const security = await read('security/index.html');
assert.match(security, /href="\/_react-preview\/css\/font-awesome\.min\.css"/);
for (const icon of ['important', 'warning']) assert.match(security, new RegExp(`class="fa icon-${icon}"`));
assert.ok(paths.includes('_react-preview/fonts/fontawesome-webfont.woff2'));
const releaseScript = '/_react-preview/release-actions.mjs';
assert.ok(paths.includes(releaseScript.slice(1)));
const download = await read('download/index.html');
const downloadNodes = [...elements(parse(download))];
const downloadMain = downloadNodes.find((node) => node.tagName === 'main');
const downloadHeadings = [...elements(downloadMain)].filter((node) => /^h[1-6]$/.test(node.tagName));
assert.deepEqual(downloadHeadings.map((node) => attr(node, 'id')), [
  'download-and-deploy', 'stable-lts', 'weekly-releases', 'downloading-jenkins',
  'downloads-lts', 'downloads-weekly', 'deploying-jenkins-in-public-cloud',
]);
for (const heading of downloadHeadings) {
  const id = attr(heading, 'id');
  const permalink = [...elements(heading)].find((node) => node.tagName === 'a' && attr(node, 'href') === `#${id}`);
  assert.ok(permalink && attr(permalink, 'aria-label'), `Missing accessible download permalink for ${id}`);
}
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
