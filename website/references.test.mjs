import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extensionsRoot, pipelineRoot, renderReference } from './references.mjs';

test('generated Pipeline sections expose their anchors and disclose nested arguments without JavaScript', () => {
  const route = `${pipelineRoot}sample/`;
  const parameter = `${pipelineRoot}params/sample/`;
  const doc = `== Sample plugin

=== \`sample\`: Run the sample

++++
<ul><b>Nested Choice of Objects</b>
<li><code>sample</code><div>Nested argument</div></li>
<li><span><a href="${parameter}">Separate parameter page</a></span></li>
</ul>
++++
`;
  const { html, headings } = renderReference(doc, route, 'https://www.jenkins.io', new Set(), new Set([route, parameter]), true);
  assert.deepEqual(headings[1], { level: 3, id: 'sample-run-the-sample', label: 'sample: Run the sample' });
  assert.match(html, /<details><summary><code>sample<\/code><\/summary><div>Nested argument<\/div><\/details>/);
  assert.ok(html.includes(`<li><span><a href="${parameter}">Separate parameter page</a></span></li>`));
});

test('generated extension points link core and plugin classes to their Javadoc', () => {
  const route = `${extensionsRoot}example/`;
  const doc = '# Example\n\n## Sample point\n\n`jenkinsdoc:example:io.jenkins.Sample.Inner[]`\n\n`jenkinsdoc:hudson.model.Job[]`\n';
  const { html } = renderReference(doc, route, '', new Set(), new Set([route]), false);
  assert.match(html, /href="https:\/\/javadoc\.jenkins\.io\/plugin\/example\/io\/jenkins\/Sample\.Inner\.html"/);
  assert.match(html, /href="https:\/\/javadoc\.jenkins\.io\/hudson\/model\/Job\.html"/);
  assert.match(html, /<h2 id="sample-point">/);
});

test('staplerdoc and italic-wrapped jenkinsdoc macros link to Javadoc', () => {
  const route = `${extensionsRoot}example/`;
  const doc = '# Example\n\n## Sample point\n\n`staplerdoc:org.kohsuke.stapler.StaplerProxy[]`\n\n`_jenkinsdoc:Job[]_`\n';
  const { html } = renderReference(doc, route, '', new Set(), new Set([route]), false);
  assert.match(html, /href="https:\/\/javadoc\.jenkins\.io\/component\/stapler\/org\/kohsuke\/stapler\/StaplerProxy\.html"/);
  assert.match(html, /<em><a href="https:\/\/javadoc\.jenkins\.io\/byShortName\/Job">Job<\/a><\/em>/);
});
