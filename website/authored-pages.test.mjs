import assert from 'node:assert/strict';
import test from 'node:test';
import { renderAsciiDoc } from './content.mjs';
import { convertLegacyDocLinks } from './authored-pages.mjs';

test('authored AsciiDoc converts Javadoc, Jira, and JEP macros to links', () => {
  const body = [
    'jenkinsdoc:hudson.model.Job[]',
    'jira:JENKINS-12345[Track the change]',
    'jira:WEBSITE-42[]',
    'jep:210#backwards-compatibility[]',
    'jep:224[System Read permission]',
  ].join('\n\n');
  const { html } = renderAsciiDoc(
    convertLegacyDocLinks(body), '/doc/developer/example/', '', new Set(),
  );

  assert.match(html, /href="https:\/\/javadoc\.jenkins\.io\/hudson\/model\/Job\.html">hudson\.model\.Job<\/a>/);
  assert.match(html, /href="https:\/\/issues\.jenkins\.io\/browse\/JENKINS-12345">Track the change<\/a>/);
  assert.match(html, /href="https:\/\/issues\.jenkins\.io\/browse\/WEBSITE-42">WEBSITE-42<\/a>/);
  assert.match(html, /href="https:\/\/github\.com\/jenkinsci\/jep\/blob\/master\/jep\/210\/README\.adoc#backwards-compatibility">JEP-210<\/a>/);
  assert.match(html, /href="https:\/\/github\.com\/jenkinsci\/jep\/blob\/master\/jep\/224\/README\.adoc">System Read permission<\/a>/);
});

test('leaves text that is not a recognized legacy macro unchanged', () => {
  const body = 'jira:NOT_AN_ISSUE[] jep:current[] jenkinsdoc:[] notjira:JENKINS-123[]';
  assert.equal(convertLegacyDocLinks(body), body);
});
