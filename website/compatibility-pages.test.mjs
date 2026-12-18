import assert from 'node:assert/strict';
import test from 'node:test';
import { issueLinks } from './issue-chooser.mjs';

test('the issue chooser preserves static Jira links and preselects valid plugin details', () => {
  const read = (href) => new URL(href).searchParams;
  const defaults = issueLinks();
  assert.equal(read(defaults.bug).get('components'), null);
  assert.equal(read(defaults.bug).get('issuetype'), '1');
  assert.equal(read(defaults.rfe).get('issuetype'), '2');
  assert.equal(read(defaults.security).get('pid'), '10180');
  assert.match(read(defaults.security).get('summary'), /INSERT_PLUGIN_ID_HERE/);

  const plugin = issueLinks('#12345/example_plugin-2');
  assert.equal(read(plugin.bug).get('components'), '12345');
  assert.equal(read(plugin.rfe).get('components'), '12345');
  assert.equal(read(plugin.security).get('components'), '17329');
  assert.equal(read(plugin.security).get('summary'), '[example_plugin-2] Insert Summary Here');
  assert.deepEqual(issueLinks('#not-a-component/not a plugin'), defaults);
});
