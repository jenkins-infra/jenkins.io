import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { loadSecurity } from './security.mjs';

const { pages, files } = await loadSecurity(fileURLToPath(new URL('../content/', import.meta.url)),
  'https://legacy.example', new Set());
const byRoute = new Map(pages.map((page) => [page.route, page]));

test('preserves historical pages and local links', () => {
  assert.equal(byRoute.size, pages.length);
  assert.match(byRoute.get('/security/').html, /href="\/security\/advisories\/"/);
  assert.match(byRoute.get('/security/').html, /href="https:\/\/legacy\.example\/doc\/book\/security\//);
  assert.ok(byRoute.has('/security/advisory/2013-01-04/re-keying/'));
  assert.equal(byRoute.get('/security/advisory/').redirect, '/security/advisories/');
  assert.equal(byRoute.get('/security/gift/').redirect, '/security/reporting/#bug-bounty-reward-gift');
});

test('issue redirects preserve the first numbered fragment and resolve to advisory anchors', () => {
  assert.equal(byRoute.get('/security/issue/SECURITY-1605/').redirect,
    '/security/advisory/2019-12-17/#SECURITY-1605%20(1)');
  for (const { route, redirect } of pages.filter(({ route }) => route.startsWith('/security/issue/'))) {
    const [target, fragment] = redirect.split('#');
    const id = decodeURIComponent(fragment);
    const page = byRoute.get(target);
    assert.ok(page.descriptions.some((issue) => issue.id === id)
      || page.severity.some(({ anchor }) => anchor === id)
      || page.html?.includes(`id="${id}"`), route);
  }
});

test('the archive and RSS retain publication order and canonical links', () => {
  const { advisories } = byRoute.get('/security/advisories/');
  assert.deepEqual(advisories.map(({ date }) => date), advisories.map(({ date }) => date).sort().reverse());
  const feed = files.get('security/advisories/rss.xml');
  assert.match(feed, /href="https:\/\/www\.jenkins\.io\/security\/advisories\/rss\.xml"/);
  assert.deepEqual([...feed.matchAll(/jenkins-advisory-(\d{4}-\d{2}-\d{2})/g)].map(([, date]) => date),
    advisories.filter(({ date }) => date >= '2020-01-01').map(({ date }) => date));
});
