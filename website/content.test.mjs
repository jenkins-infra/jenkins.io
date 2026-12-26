import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderAsciiDoc } from './content.mjs';

const render = (body) => renderAsciiDoc(body, '/doc/pipeline/tour/hello-world/', '', new Set()).html;

test('Pipeline examples default to Declarative and keep each syntax in its own copyable listing', () => {
  const example = `[pipeline]
----
// Script //
node {
    sh 'echo <hello>'
}
// Declarative //
pipeline {
    agent any
}
----`;
  const html = render(`${example}\n\n${example.replace('// Script //', '// Scripted //')}`);
  const listings = [...html.matchAll(/<code [^>]*>([\s\S]*?)<\/code>/g)].map((match) => match[1]);
  const pair = ['pipeline {\n    agent any\n}', "node {\n    sh 'echo &lt;hello&gt;'\n}"];
  assert.deepEqual(listings, [...pair, ...pair]);
  const groups = [...html.matchAll(/name="([^"]+)" value="declarative" checked/g)].map((match) => match[1]);
  assert.equal(new Set(groups).size, 2);
  for (const name of groups) assert.ok(html.includes(`name="${name}" value="scripted">`));
  assert.match(html, /class="listingblock declarative"[\s\S]*class="listingblock scripted"/);
});

test('a single Pipeline syntax needs no switch and ordinary Groovy comments stay intact', () => {
  const html = render('[pipeline]\n----\n// Scripted //\nnode {}\n----\n\n[source,groovy]\n----\n// Declarative //\n----');
  assert.doesNotMatch(html, /type="radio"/);
  assert.match(html, />node \{\}<\/code>/);
  assert.match(html, />\/\/ Declarative \/\/<\/code>/);
});
