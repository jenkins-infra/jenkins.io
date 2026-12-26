import assert from 'node:assert/strict';
import test from 'node:test';
import { renderAsciiDoc } from './content.mjs';

test('AsciiDoc inline extensions convert Javadoc, Jira, and JEP macros to links', () => {
  const body = [
    'jenkinsdoc:hudson.model.Job[]',
    'jira:JENKINS-12345[Track *the change*]',
    'jira:WEBSITE-42[]',
    'jep:210#backwards-compatibility[]',
    'jep:224[System Read permission]',
  ].join('\n\n');
  const { html } = renderAsciiDoc(
    body, '/doc/developer/example/', '', new Set(),
  );

  assert.match(html, /href="https:\/\/javadoc\.jenkins\.io\/hudson\/model\/Job\.html">hudson\.model\.Job<\/a>/);
  assert.match(html, /href="https:\/\/issues\.jenkins\.io\/browse\/JENKINS-12345">Track <strong>the change<\/strong><\/a>/);
  assert.match(html, /href="https:\/\/issues\.jenkins\.io\/browse\/WEBSITE-42">WEBSITE-42<\/a>/);
  assert.match(html, /href="https:\/\/github\.com\/jenkinsci\/jep\/blob\/master\/jep\/210\/README\.adoc#backwards-compatibility">JEP-210<\/a>/);
  assert.match(html, /href="https:\/\/github\.com\/jenkinsci\/jep\/blob\/master\/jep\/224\/README\.adoc">System Read permission<\/a>/);
});

test('keeps invalid macros and macro-like words as literal AsciiDoc text', () => {
  const body = 'jira:NOT_AN_ISSUE[] jep:current[] jenkinsdoc:[] notjira:JENKINS-123[] x-jira:JENKINS-456[] and jira:JENKINS-789[valid]';
  const { html } = renderAsciiDoc(body, '/doc/developer/example/', '', new Set());
  assert.match(html, /jira:NOT_AN_ISSUE\[\]/);
  assert.match(html, /jep:current\[\]/);
  assert.match(html, /jenkinsdoc:\[\]/);
  assert.match(html, /notjira:JENKINS-123\[\]/);
  assert.match(html, /x-jira:JENKINS-456\[\]/);
  assert.match(html, /href="https:\/\/issues\.jenkins\.io\/browse\/JENKINS-789">valid<\/a>/);
});

test('an escaped macro does not consume a later valid macro match', () => {
  const body = String.raw`\jira:JENKINS-123[] then jira:JENKINS-123[valid]`;
  const { html } = renderAsciiDoc(body, '/doc/developer/example/', '', new Set());
  assert.match(html, /jira:JENKINS-123\[\] then <a href="https:\/\/issues\.jenkins\.io\/browse\/JENKINS-123">valid<\/a>/);
});

test('converts inline macros inside code spans through the extension API', () => {
  const { html } = renderAsciiDoc('Use `jira:JENKINS-123[]` as an example.', '/doc/developer/example/', '', new Set());
  assert.match(html, /<code><a href="https:\/\/issues\.jenkins\.io\/browse\/JENKINS-123">JENKINS-123<\/a><\/code>/);
});
