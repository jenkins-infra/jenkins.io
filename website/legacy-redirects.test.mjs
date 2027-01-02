import assert from 'node:assert/strict';
import { test } from 'node:test';
import { legacyDestination } from './legacy-redirect-client.mjs';
import { loadLegacyRedirects } from './legacy-redirects.mjs';

test('historical redirect frontmatter preserves default and localized destinations', async () => {
  const pages = await loadLegacyRedirects('content');
  const aliases = new Map(pages.map(({ route, ...page }) => [route, page]));
  assert.equal(aliases.size, pages.length);
  assert.equal(aliases.get('/content/event-calendar/').redirect, '/event-calendar');
  assert.equal(aliases.get('/content/thank-you-downloading-windows-installer/').redirect,
    '/download/thank-you-downloading-windows-installer');
  assert.ok(aliases.has('/redirect/project/remoting/protocols/'));
  assert.ok(!aliases.has('/redirect/project/remoting/protocols/index/'));
  assert.ok(aliases.has('/node/338/'));
  assert.deepEqual(aliases.get('/redirect/fingerprint/').localized, [
    ['ja', 'https://wiki.jenkins.io/display/JA/Fingerprint'],
  ]);
});

test('redirect navigation retains local URL context without forwarding it off-site', () => {
  const current = new URL('https://www.jenkins.io/redirect/example/?source=legacy#old');
  const links = [
    { href: '/default/#section' },
    { href: 'https://wiki.jenkins.io/display/JA/Example', hreflang: 'ja' },
  ];
  assert.equal(legacyDestination(links, 'en', current).href, 'https://www.jenkins.io/default/?source=legacy#section');
  assert.equal(legacyDestination(links, 'ja-JP', current).href, links[1].href);
  assert.equal(legacyDestination([{ href: '/another/?key=value' }], 'en', current).href,
    'https://www.jenkins.io/another/?key=value#old');
});
