import assert from 'node:assert/strict';
import test from 'node:test';
import { renderAsciiDoc } from './content.mjs';

test('plugin and issue shortcuts link to plugins.jenkins.io, the issue tracker, and JEPs', () => {
  const { html } = renderAsciiDoc(`plugin:claim[Claim] plugin:git[]

jira:JENKINS-1[] jira:JENKINS-2[Some bug]

jep:14[] jep:202[External Artifact Storage] jep:200#compat[JEP-200]`, '/security/advisory/example/', '', new Set());
  assert.ok(html.includes('<a href="https://plugins.jenkins.io/claim/">Claim</a>'));
  assert.ok(html.includes('<a href="https://plugins.jenkins.io/git/">git</a>'));
  assert.ok(html.includes('<a href="https://issue-redirect.jenkins.io/JENKINS-1">JENKINS-1</a>'));
  assert.ok(html.includes('<a href="https://issue-redirect.jenkins.io/JENKINS-2">JENKINS-2: Some bug</a>'));
  assert.ok(html.includes('<a href="https://github.com/jenkinsci/jep/blob/master/jep/14/README.adoc">JEP-14</a>'));
  assert.ok(html.includes('<a href="https://github.com/jenkinsci/jep/blob/master/jep/202/README.adoc">JEP-202: External Artifact Storage</a>'));
  assert.ok(html.includes('<a href="https://github.com/jenkinsci/jep/blob/master/jep/200/README.adoc#compat">JEP-200: JEP-200</a>'));
});

test('Javadoc shortcuts link core, plugin, Stapler, and Java classes', () => {
  const { html } = renderAsciiDoc(`jenkinsdoc:MarkupFormatter[markup formatter] jenkinsdoc:hudson.model.Job#getUrl()[]

jenkinsdoc:example:io.jenkins.Sample.Inner[]

staplerdoc:org.kohsuke.stapler.StaplerProxy[] javadoc:java.text.DecimalFormat[\`DecimalFormat\`]`, '/doc/developer/example/', '', new Set());
  assert.ok(html.includes('<a href="https://javadoc.jenkins.io/byShortName/MarkupFormatter">markup formatter</a>'));
  assert.ok(html.includes('<a href="https://javadoc.jenkins.io/hudson/model/Job.html#getUrl--">hudson.model.Job</a>'));
  assert.ok(html.includes('<a href="https://javadoc.jenkins.io/plugin/example/io/jenkins/Sample.Inner.html">io.jenkins.Sample.Inner in example</a>'));
  assert.ok(html.includes('<a href="https://javadoc.jenkins.io/component/stapler/org/kohsuke/stapler/StaplerProxy.html">org.kohsuke.stapler.StaplerProxy</a>'));
  assert.ok(html.includes('<a href="https://docs.oracle.com/javase/8/docs/api/java/text/DecimalFormat.html"><code>DecimalFormat</code></a>'));
});

test('shortcut names inside Javadoc plugin IDs and chat addresses do not start another shortcut', () => {
  const { html } = renderAsciiDoc(`\`jenkinsdoc:build-pipeline-plugin:au.com.centrumsystems.BuildCardExtension[]\`

jenkinsdoc:jira:hudson.plugins.jira.selector.AbstractIssueSelector[]

jenkinsci_gitlab-plugin:gitter.im[chat]

jenkinsdoc:#isApplicable[]`, '/doc/developer/extensions/example/', '', new Set());
  assert.ok(html.includes('<code><a href="https://javadoc.jenkins.io/plugin/build-pipeline-plugin/au/com/centrumsystems/BuildCardExtension.html">au.com.centrumsystems.BuildCardExtension in build-pipeline-plugin</a></code>'));
  assert.ok(html.includes('<a href="https://javadoc.jenkins.io/plugin/jira/hudson/plugins/jira/selector/AbstractIssueSelector.html">hudson.plugins.jira.selector.AbstractIssueSelector in jira</a>'));
  assert.ok(html.includes('<p>jenkinsci_gitlab-plugin:gitter.im[chat]</p>'));
  assert.ok(html.includes('<p>jenkinsdoc:#isApplicable[]</p>'));
  assert.doesNotMatch(html, /plugins\.jenkins\.io|issue-redirect/);
});

test('escaped shortcuts and listing blocks keep their source text', () => {
  const { html } = renderAsciiDoc(`\\plugin:escaped[]

----
plugin:literal[]
----`, '/blog/2017/01/17/example/', '', new Set());
  assert.match(html, /<p>plugin:escaped\[\]<\/p>/);
  assert.match(html, /<pre>plugin:literal\[\]<\/pre>/);
  assert.doesNotMatch(html, /<a /);
});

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
