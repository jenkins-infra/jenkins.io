import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadUpgradeGuide } from './upgrade-guide.mjs';

test('shared guide only lists published notes and sorts release lines and patches numerically', async () => {
  const [index, ...pages] = await loadUpgradeGuide('content', 'https://www.jenkins.io', new Set(), '2.319.2');
  const latest = index.lines[0];
  assert.equal(latest.line, '2.319');
  assert.deepEqual(latest.notes.map(({ anchor }) => anchor), [
    'upgrading-to-jenkins-lts-2-319-2', 'upgrading-to-jenkins-lts-2-319-1',
  ]);
  assert.ok(index.lines.findIndex(({ line }) => line === '2.107') < index.lines.findIndex(({ line }) => line === '2.89'));
  assert.equal(pages[0].previous, '2.303.3');
  assert.match(pages[0].notes.at(-1).html, /<h4 id="affected-features">/);
});
