import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readlink, realpath, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { assembleSite } from './assemble-site.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'jenkins-stage-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const put = async (path, content) => {
    const destination = join(root, path);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, content);
  };
  await put('antora/.jenkins-antora-output', 'Jenkins Antora LTS\n');
  await put('antora/doc/lts/routes.json', '{}');
  await put('antora/doc/lts/redirects.json', '{}');
  await put('antora/doc/lts/2.580/index.html', 'Antora LTS');
  await put('react/_react-preview/routes.json', '{"renderer":"react"}');
  await put('react/index.html', 'React home');
  await put('react/404/index.html', 'React 404');
  await put('react/doc/index.html', 'React docs');
  await put('legacy/legacy-only/index.html', 'Awestruct');
  return { root, put, read: (path) => readFile(join(root, path), 'utf8') };
}

test('assembles both renderers and removes stale owned files without copying legacy output', async (t) => {
  const { root, put, read } = await fixture(t);
  assert.equal((await assembleSite(root)).files, 6);
  assert.equal(await read('site/doc/index.html'), 'React docs');
  assert.equal(await read('site/doc/lts/2.580/index.html'), 'Antora LTS');
  for (const path of ['legacy-only/index.html', '.jenkins-antora-output', '_react-preview/routes.json']) {
    await assert.rejects(read(`site/${path}`), { code: 'ENOENT' });
  }
  await unlink(join(root, 'antora/doc/lts/2.580/index.html'));
  await put('antora/doc/lts/2.597/index.html', 'New LTS');
  await assembleSite(root);
  assert.equal(await read('site/doc/lts/2.597/index.html'), 'New LTS');
  await assert.rejects(read('site/doc/lts/2.580/index.html'), { code: 'ENOENT' });
});

test('rebuilds output owned by the previous marker without replacing unlisted files', async (t) => {
  const { root, put, read } = await fixture(t);
  const marker = 'site/.jenkins-site-output.json';
  const previousMarker = 'site/.jenkins-migration-output.json';
  await assembleSite(root);
  await rename(join(root, marker), join(root, previousMarker));
  await put('react/index.html', 'Updated React home');

  await put('site/keep.txt', 'Not generated');
  await assert.rejects(assembleSite(root), /unowned staging output/);
  assert.equal(await read('site/keep.txt'), 'Not generated');
  assert.equal(await read('site/index.html'), 'React home');
  await unlink(join(root, 'site/keep.txt'));

  await assembleSite(root);
  assert.equal(await read('site/index.html'), 'Updated React home');
  assert.equal(JSON.parse(await read(marker)).schema, 1);
  await assert.rejects(read(previousMarker), { code: 'ENOENT' });
});

test('a collision leaves existing staging output unchanged', async (t) => {
  const { root, put, read } = await fixture(t);
  await assembleSite(root);
  for (const [conflict, subtree] of [
    ['doc/lts/2.580/index.html', 'doc/lts'],
    ['doc/LTS/example.html', 'doc/LTS'],
    ['doc/lts/routes.json/index.html', 'doc/lts'],
  ]) {
    await put(`react/${conflict}`, 'Conflicting React file');
    await assert.rejects(assembleSite(root), /Output collision/);
    await rm(join(root, 'react', subtree), { recursive: true });
  }
  assert.equal(await read('site/doc/lts/2.580/index.html'), 'Antora LTS');
});

test('refuses unowned output and links in input or output', async (t) => {
  const { root, put, read } = await fixture(t);
  await put('site/keep.txt', 'Not generated');
  await assert.rejects(assembleSite(root), /unowned staging output/);
  assert.equal(await read('site/keep.txt'), 'Not generated');
  await unlink(join(root, 'site/keep.txt'));
  await assembleSite(root);
  await put('site/keep.txt', 'Added after assembly');
  await assert.rejects(assembleSite(root), /unowned staging output/);
  await unlink(join(root, 'site/keep.txt'));
  for (const directory of ['react', 'site']) {
    const link = join(root, directory, 'linked.html');
    await symlink(join(root, 'legacy/legacy-only/index.html'), link);
    await assert.rejects(assembleSite(root), /Unexpected link or special file/);
    await unlink(link);
  }
});

test('explains how to recover from a legacy archive self-link without replacing the site', async (t) => {
  const { root, put, read } = await fixture(t);
  const output = join(root, 'site');
  const backup = join(root, 'site-backup');
  const link = join(output, '_site');
  await assembleSite(root);
  await symlink('_site', link);
  await put('react/index.html', 'Updated React home');

  await assert.rejects(assembleSite(root), (error) => {
    assert.ok(error.message.includes(`Unexpected link or special file: ${link}`));
    assert.match(error.message, /Move the existing output directory aside or choose a new output directory/);
    return true;
  });
  assert.equal(await read('site/index.html'), 'React home');
  assert.equal(await readlink(link), '_site');

  await rename(output, backup);
  await assembleSite(root);
  assert.equal(await read('site/index.html'), 'Updated React home');
  assert.equal(await readlink(join(backup, '_site')), '_site');
});
