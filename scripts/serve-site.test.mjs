import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { assembleSite } from './assemble-site.mjs';

test('serves both renderers with legacy fallback', { timeout: 10_000 }, (t) => verifyPreview(t, false));
test('serves both renderers without legacy fallback', { timeout: 10_000 }, (t) => verifyPreview(t, true));

test('interrupting preview startup stops the child build and never starts listening', { timeout: 10_000 }, async (t) => {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'jenkins-preview-interrupt-'));
  t.after(() => rm(root, { recursive: true }));
  for (const directory of ['content', 'website', 'antora', 'scripts', 'bin']) {
    await mkdir(join(root, directory));
  }
  await writeFile(join(root, 'bin/make'), '#!/bin/sh\necho "build started"\nexec sleep 30\n', { mode: 0o755 });
  const child = spawn(process.execPath, [
    fileURLToPath(new URL('./serve-site.mjs', import.meta.url)),
    '--watch', 'build/site', 'build',
  ], {
    cwd: root,
    env: { ...process.env, PORT: '0', PATH: `${join(root, 'bin')}:${process.env.PATH}` },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => { if (child.exitCode === null) child.kill('SIGKILL'); });
  const lines = createInterface(child.stdout);
  const exited = once(child, 'close');
  const [started] = await Promise.race([
    once(lines, 'line'),
    exited.then(([code]) => { throw new Error(`Preview exited before building: ${code}`); }),
  ]);
  assert.equal(started, 'build started');
  child.kill('SIGINT');
  assert.deepEqual(await exited, [130, null]);
});

async function verifyPreview(t, standalone) {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'jenkins-preview-test-'));
  t.after(() => rm(root, { recursive: true }));
  const home = '/doc/lts/2.580/';
  const page = `${home}book/installing/`;
  const rendered = join(root, 'rendered');
  const base = join(rendered, 'antora/doc/lts');
  const files = [
    [join(rendered, 'antora/.jenkins-antora-output'), 'Jenkins Antora LTS\n'],
    [join(rendered, 'react/_react-preview/routes.json'), '{"renderer":"react"}'],
    [join(base, 'routes.json'), JSON.stringify({
      latest: '2.580',
      retiredLines: ['2.452'],
      lines: [{ line: '2.580', home, patches: ['2.580.1'], routes: { 'book/installing/': page } }],
    })],
    [join(base, 'redirects.json'), JSON.stringify({
      redirects: [
        { from: '/doc/lts/', to: home },
        { from: '/doc/book/installing/', to: page },
        { from: '/doc/book/removed/', to: home },
        { from: '/doc/tutorials/old/', to: `${page}#install` },
      ],
    })],
    [join(rendered, 'antora', page, 'index.html'), 'Antora Handbook'],
    [join(rendered, 'react/index.html'), 'React home'],
    [join(rendered, 'react/doc/index.html'), 'React docs'],
    [join(rendered, 'react/404/index.html'), 'React not found'],
    [join(rendered, 'react/.well-known/security.txt'), 'Contact: https://www.jenkins.io/security/reporting/'],
    [join(rendered, 'react/rss.xml'), '<feed/>'],
    [join(root, 'legacy/index.html'), 'Legacy home'],
    [join(root, 'legacy/404/index.html'), 'Legacy not found'],
    [join(root, 'legacy/doc/book/removed/index.html'), 'Removed Handbook page'],
    [join(root, 'legacy/doc/lts/9.999/index.html'), 'Stale unknown version'],
    [join(root, 'legacy/doc/upgrade-guide/2.580/index.html'), 'Legacy upgrade guide'],
  ];
  for (const [path, contents] of files) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, contents);
  }

  if (standalone) {
    await assembleSite(rendered);
    await writeFile(join(rendered, 'site/.jenkins-migration-output.json'), '{}');
  }
  const args = standalone ? ['--standalone', join(rendered, 'site')] : [join(root, 'legacy'), rendered];
  const child = spawn(process.execPath, [
    fileURLToPath(new URL('./serve-site.mjs', import.meta.url)),
    ...args,
  ], {
    env: { ...process.env, LISTEN: '', PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(async () => {
    if (child.exitCode !== null) return;
    const closed = once(child, 'close');
    child.kill();
    await closed;
  });
  const lines = createInterface(child.stdout);
  const [ready] = await Promise.race([
    once(lines, 'line'),
    once(child, 'close').then(([code]) => { throw new Error(`Preview exited before listening: ${code}`); }),
  ]);
  const port = new URL(ready.split(' ').at(-1)).port;
  const request = (path) => fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual' });

  for (const [from, to] of [
    ['/doc/lts/', home],
    ['/doc/book/installing?ref=legacy', `${page}?ref=legacy`],
    ['/doc/book/removed/', home],
    ['/doc/tutorials/old/index.html?ref=legacy', `${page}?ref=legacy#install`],
    ['/doc/lts/2.452/book/installing/', page],
    ['/doc/lts/2.452/book/missing/', home],
    ['/doc/lts/2.580.1/book/installing/', page],
  ]) {
    const response = await request(from);
    assert.equal(response.status, 302, from);
    assert.equal(response.headers.get('location'), to, from);
  }
  for (const [path, expected] of [
    ['/', 'React home'],
    [page, 'Antora Handbook'],
    ['/doc/', 'React docs'],
    ['/.well-known/security.txt', 'Contact: https://www.jenkins.io/security/reporting/'],
    ['/rss.xml', '<feed/>'],
    ...(!standalone ? [['/doc/upgrade-guide/2.580/', 'Legacy upgrade guide']] : []),
  ]) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    assert.equal(await response.text(), expected, path);
  }
  for (const path of ['/doc/lts/9.999/', '/doc/lts/2.580.999/', '/doc/book/missing/', '/missing/',
    ...(standalone ? ['/doc/upgrade-guide/2.580/', '/.jenkins-site-output.json', '/.jenkins-migration-output.json'] : [])]) {
    const response = await request(path);
    assert.equal(response.status, 404, path);
    assert.equal(await response.text(), 'React not found');
  }
}
