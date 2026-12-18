import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeCopyText } from './code-copy.mjs';

test('ordinary snippets preserve indentation, whitespace and dollar signs', () => {
  const snippet = '$ example\n  line with spaces  \n';
  assert.equal(codeCopyText(snippet, false), snippet);
});

test('console snippets copy only commands, including continued lines', () => {
  const snippet = '$ docker run \\\n    --rm jenkins\noutput\n$ echo done\n done\n';
  assert.equal(codeCopyText(snippet, true), 'docker run --rm jenkins && echo done');
});

test('unprompted console snippets are copied as written', () => {
  const snippet = 'console output\n  indented output\n';
  assert.equal(codeCopyText(snippet, true), snippet);
});
