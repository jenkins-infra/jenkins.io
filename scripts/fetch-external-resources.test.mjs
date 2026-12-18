import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parse } from 'yaml';
import { contributorsYaml, fetchExternalResources } from './fetch-external-resources.mjs';

test('preserves contributor field names and string values in YAML', () => {
  assert.deepEqual(parse(contributorsYaml(' GH_HANDLE ,FULL_NAME,COUNT\r\n" my-handle ","Doe, Jane",003\r\n')), [
    { GH_HANDLE: 'my-handle', FULL_NAME: 'Doe, Jane', COUNT: '003' },
  ]);
  assert.deepEqual(parse(contributorsYaml('GH_HANDLE,FULL_NAME\n')), []);
});

test('fetches and publishes text, YAML, and ZIP files at their expected paths', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'jenkins-fetch-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const content = join(root, 'content');
  const inputs = [
    ['https://example.test/version', '_tmp/latestCore.txt'],
    ['https://example.test/data.json', '_data/_generated/data.yml'],
    ['https://example.test/docs.zip', '_tmp/docs.zip', 'doc/pipeline/steps'],
  ];
  const requestFor = (zip) => async (url) => new Response(
    url.endsWith('.zip') ? zip : url.endsWith('.json') ? '{"plugins":{"example":{"title":"Example"}}}' : '2.580\n',
  );
  await writeFile(join(root, 'example.adoc'), 'Example step');
  execFileSync('zip', ['-q', 'docs.zip', 'example.adoc'], { cwd: root });
  const archive = await readFile(join(root, 'docs.zip'));
  await fetchExternalResources(content, { inputs, request: requestFor(archive) });
  const read = (path) => readFile(join(content, path), 'utf8');
  assert.equal(await read('_tmp/latestCore.txt'), '2.580\n');
  assert.deepEqual(parse(await read('_data/_generated/data.yml')), { plugins: { example: { title: 'Example' } } });
  assert.equal(await read('doc/pipeline/steps/example.adoc'), 'Example step');
  assert.deepEqual(await readFile(join(content, '_tmp/docs.zip')), archive);

  await symlink('example.adoc', join(root, 'link.adoc'));
  execFileSync('zip', ['-qy', 'invalid.zip', 'link.adoc'], { cwd: root });
  await assert.rejects(fetchExternalResources(content, {
    inputs, request: requestFor(await readFile(join(root, 'invalid.zip'))),
  }), /Invalid ZIP entry/);
  assert.equal(await read('doc/pipeline/steps/example.adoc'), 'Example step');
  assert.ok(!(await readdir(content)).some((path) => path.startsWith('.fetch-')));
});
