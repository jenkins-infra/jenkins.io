import assert from 'node:assert/strict';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { checksumUrl, loadReleases, loadWarChecksum } from './releases.mjs';
import { initReleaseActions, issueLink } from './release-actions.mjs';

const contentDir = fileURLToPath(new URL('../content/', import.meta.url));
const assets = new Set();
const checksum = 'ab'.repeat(32);
const { pages, files } = await loadReleases(contentDir, 'https://legacy.example', assets, {
  checksumFor: async () => checksum,
});
const byRoute = new Map(pages.map((page) => [page.route, page]));

test('publishes recent changelogs and individual LTS entries under both legacy namespaces', () => {
  assert.equal(byRoute.size, pages.length);
  assert.equal(byRoute.get('/changelog/').releases.length, 30);
  assert.equal(byRoute.get('/changelog-stable/').releases.length, 25);
  const version = '2.541.1';
  const entry = byRoute.get(`/changelog-stable/${version}/`);
  assert.equal(entry.release, byRoute.get(`/changelog/${version}/`).release);
  assert.deepEqual(entry.release.configurations.jdks, ['17', '21', '25']);
  assert.ok(entry.release.lts_changes.length > 0);
  assert.ok(byRoute.get('/changelog-old/').releases.length > 30);
  assert.ok(byRoute.get('/changelog-stable-old/').historical.includes('2.7.1'));
  assert.equal(byRoute.get('/changelog-preview/').preview, true);
  assert.equal(byRoute.get('/changelog.html/').redirect, '/changelog');
});

test('emits badge and RSS files with published versions and permanent links', () => {
  const weekly = files.get('changelog/rss.xml');
  const stable = files.get('changelog-stable/rss.xml');
  assert.equal(files.size, 4);
  assert.equal([...weekly.matchAll(/<item>/g)].length, 30);
  assert.ok([...stable.matchAll(/<item>/g)].length > 25);
  for (const root of ['changelog', 'changelog-stable']) {
    const { releases } = byRoute.get(`/${root}/`);
    const { version } = releases[0];
    const badge = JSON.parse(files.get(`${root}/badge.json`));
    assert.equal(badge.message, version);
    assert.equal(badge.schemaVersion, 1);
    assert.ok(files.get(`${root}/rss.xml`).includes(`/${root}/#v${version}</link>`));
  }
  assert.ok(stable.includes('/changelog-stable/2.60.1/</link>'));
  assert.ok(weekly.includes('&lt;li&gt;'));
});

test('loads all download pages, preserves redirects, and tracks their installer assets', async () => {
  assert.equal(pages.filter(({ route }) => route.startsWith('/download/')).length, 13);
  const download = byRoute.get('/download/');
  for (const { version, windows, thankYou, checksum: digest, checksumUrl: source } of download.lines) {
    assert.equal(byRoute.get(`/download/${thankYou}/`).download, `https://get.jenkins.io/${windows}/${version}/jenkins.msi`);
    assert.equal(digest, checksum);
    assert.equal(source, checksumUrl(version));
  }
  for (const provider of download.cloudProviders) {
    assert.deepEqual(Object.keys(provider).sort(), ['background', 'href', 'image', 'title']);
  }
  assert.equal(byRoute.get('/download/thank-you-downloading-osx-installer-stable/').redirect, '/download/lts/macos');
  assert.match(byRoute.get('/download/weekly/').html, /href="\/changelog\/rss.xml"/);
  assert.match(byRoute.get('/download/verify/').html, /id="war-file-verification"/);
  await Promise.all([...assets].map((path) => access(join(contentDir, path))));
});

test('validates official SHA-256 digests and caches them by exact version', async (t) => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'jenkins-war-test-'));
  t.after(() => rm(cacheDir, { recursive: true, force: true }));
  const version = '2.541.1';
  const request = async (url) => {
    assert.equal(url, checksumUrl(version));
    return new Response(`${checksum.toUpperCase()}\n`);
  };
  assert.equal(await loadWarChecksum(version, { cacheDir, request }), checksum);
  const offline = async () => assert.fail('A cached checksum should not need the network');
  assert.equal(await loadWarChecksum(version, { cacheDir, request: offline }), checksum);
  await assert.rejects(loadWarChecksum('2.541.2', { cacheDir, request: async () => new Response('<html>not a digest</html>') }),
    /Invalid SHA-256 checksum/);
});

function fakeElement() {
  return {
    attributes: {}, children: [], dataset: {}, listeners: {}, hidden: true,
    append(...children) { this.children.push(...children); },
    addEventListener(name, handler) { this.listeners[name] = handler; },
    setAttribute(name, value) { this.attributes[name] = value; },
  };
}

test('starts the installer and copies the selected checksum', async () => {
  const url = byRoute.get('/download/thank-you-downloading-windows-installer-stable/').download;
  const status = {};
  const button = Object.assign(fakeElement(), {
    dataset: { copyChecksum: 'checksum-lts' },
    parentElement: { querySelector: () => status },
  });
  const doc = {
    querySelector: () => ({ href: url }),
    querySelectorAll: (selector) => selector === '[data-copy-checksum]' ? [button] : [],
    getElementById: (id) => { assert.equal(id, 'checksum-lts'); return { textContent: checksum }; },
  };
  let navigated;
  let copied;
  const browser = {
    location: { assign(href) { navigated = href; } },
    navigator: { clipboard: { async writeText(text) { copied = text; } } },
  };
  await initReleaseActions(doc, browser);
  assert.equal(navigated, url);
  assert.equal(button.hidden, false);
  await button.listeners.click();
  assert.equal(copied, checksum);
  assert.equal(status.textContent, 'Checksum copied.');
});

test('renders live rating counts and linked issues, and submits only confirmed votes', async () => {
  const version = '2.541.1';
  const card = Object.assign(fakeElement(), { dataset: { releaseRating: version } });
  const status = {};
  const doc = {
    querySelector: (selector) => selector === '[data-ratings-status]' ? status : null,
    querySelectorAll: (selector) => selector === '[data-release-rating]' ? [card] : [],
    createElement: fakeElement,
  };
  let promptReply = null;
  let reloaded = false;
  const browser = { prompt: () => promptReply, alert: () => {}, location: { reload() { reloaded = true; } } };
  const requests = [];
  await initReleaseActions(doc, browser, async (url) => {
    requests.push(url);
    browser.data = { [version]: [8, 3, 1, '12345', 1, 'https://github.com/jenkinsci/jenkins/issues/456', 3] };
  });
  assert.equal(card.hidden, false);
  const [controls, issues] = card.children;
  assert.equal(controls.className, 'app-status-container__icons');
  const [good, notable, rollback] = controls.children;
  assert.deepEqual([good, notable, rollback].map(({ attributes, children }) => [attributes['aria-label'], children[0], children[1].attributes.name]), [
    ['I had no major issues with this release (8)', '8', 'sunny-outline'],
    ['I experienced notable issues (3)', '3', 'cloud-outline'],
    ['I had to roll back (1)', '1', 'thunderstorm-outline'],
  ]);
  assert.equal(issues.className, 'app-status-container__issues');
  assert.equal(issues.children[2].href, 'https://github.com/jenkinsci/jenkins/issues/456');
  assert.equal(issues.children[4].href, 'https://issue-redirect.jenkins.io/issue/12345');
  assert.equal(issueLink('javascript:invalid'), null);
  await notable.listeners.click();
  assert.equal(requests.length, 1);
  assert.equal(notable.disabled, false);
  promptReply = 'https://github.com/jenkinsci/jenkins/issues/456';
  await notable.listeners.click();
  const submitted = new URL(requests[1]);
  assert.equal(submitted.href.split('?')[0], 'https://rating.jenkins.io/rate/submit.php');
  assert.deepEqual(Object.fromEntries(submitted.searchParams), { version, rating: '0', issue: promptReply });
  assert.equal(reloaded, true);
});
