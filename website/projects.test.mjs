import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { loadProjects } from './projects.mjs';

const content = new URL('../content/', import.meta.url);
const assets = new Set();
const profiles = new Map([
  ['basil', { name: 'Basil Crow', avatar: 'images/avatars/basil.png', body: 'See link:/project/board/[the board].' }],
  ['kohsuke', { name: 'Kohsuke Kawaguchi' }],
]);
const loaded = loadProjects(fileURLToPath(content), 'https://legacy.example', assets, profiles);

test('project pages keep local canonical links, redirects, and exact file bytes', async () => {
  const { pages, files } = await loaded;
  const byRoute = new Map(pages.map((page) => [page.route, page]));
  assert.equal(byRoute.size, pages.length);
  assert.equal(byRoute.get('/projects/jenkins-x/').redirect, 'https://jenkins-x.io/');
  assert.match(byRoute.get('/project/election-walkthrough/').html, /href="\/project\/board-election-process\/"/);
  assert.match(byRoute.get('/project/election-walkthrough/').html, /src="\/project\/election-walkthrough-screenshots\/new-message.png"/);
  assert.match(byRoute.get('/projects/blueocean/about/').html, /Blue Ocean has been deprecated/);
  assert.match(byRoute.get('/projects/gsoc/2020/application/').html, /<h2[^>]*>.*Organization Profile/);
  const draft = 'projects/gsoc/2019/project-ideas/ath-improvements-draft.pdf';
  assert.ok(byRoute.get('/projects/gsoc/2019/project-ideas/ath-improvements/').links.some(({ href }) => href === `/${draft}`));
  for (const file of [draft, 'projects/blueocean/img/jenkins 600.png', 'projects/gsoc/2024/project-ideas/prj-idea-template.adoc_text']) {
    assert.deepEqual(files.get(file), await readFile(new URL(file, content)));
    assert.ok(!assets.has(file));
  }
});

test('special indexes derive data from authored front matter and fixtures', async () => {
  const { pages } = await loaded;
  const byRoute = new Map(pages.map((page) => [page.route, page]));
  const { members } = byRoute.get('/project/board/');
  const basil = members.find(({ id }) => id === 'basil');
  assert.equal(basil.name, 'Basil Crow');
  assert.equal(basil.start, '2023/12/11');
  assert.equal(basil.avatar, 'images/avatars/basil.png');
  assert.match(basil.html, /href="\/project\/board\/"/);
  assert.equal(members.find(({ id }) => id === 'uhafner').name, 'uhafner');
  const { officers } = byRoute.get('/project/board/');
  assert.deepEqual(officers.map(({ role }) => role), ['Security', 'Release', 'Infrastructure', 'Events', 'Documentation']);
  const releaseOfficer = officers.find(({ role }) => role === 'Release');
  assert.equal(releaseOfficer.id, 'timja');
  assert.equal(releaseOfficer.end, '2027/12/02');
  assert.equal(byRoute.get('/project/past-board/').founder.name, 'Kohsuke Kawaguchi');
  assert.ok(byRoute.get('/project/adopters/').companies.some(({ name }) => name === 'CERN'));
  assert.ok(assets.has('images/adopters/CERN.jpg'));
  assert.ok(byRoute.get('/project/roadmap/').categories.some(({ initiatives }) => initiatives.length > 0));
  assert.ok(!byRoute.get('/project/roadmap/').statuses.some(({ id }) => id === 'withdrawn'));
  assert.equal(byRoute.get('/projects/jam/suggest/').action, 'https://formspree.io/jenkinsci-jam@googlegroups.com');
  const index = byRoute.get('/projects/gsoc/2026/project-ideas/');
  assert.ok(index.ideas.some(({ route }) => route.endsWith('/plugin-modernizer-stats-visualization/')));
  assert.ok(index.ideas.every(({ route }) => byRoute.has(route)));
});
