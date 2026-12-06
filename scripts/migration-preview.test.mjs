import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';

test('serves both previews without changing unrelated legacy routes', { timeout: 10_000 }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'jenkins-preview-test-'));
  t.after(() => rm(root, { recursive: true }));
  const home = '/doc/lts/2.580/';
  const page = `${home}book/installing/`;
  const base = join(root, 'migration/antora/doc/lts');
  const files = [
    [join(base, 'routes.json'), JSON.stringify({
      latest: '2.580',
      retiredLines: ['2.452'],
      lines: [{ line: '2.580', home, patches: ['2.580.1'], routes: { 'book/installing/': page } }],
    })],
    [join(base, 'redirects.json'), JSON.stringify({
      redirects: [{ from: '/doc/lts/', to: home }],
      legacyCandidates: [
        { from: '/doc/book/installing/', to: page },
        { from: '/doc/upgrade-guide/2.580/', to: `${home}upgrade-guide/` },
      ],
    })],
    [join(root, 'migration/antora', page, 'index.html'), 'Antora Handbook'],
    [join(root, 'migration/react/index.html'), 'React home'],
    [join(root, 'migration/react/doc/index.html'), 'React docs'],
    [join(root, 'migration/react/.well-known/security.txt'), 'Contact: https://www.jenkins.io/security/reporting/'],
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

  const child = spawn(process.execPath, [
    new URL('./migration-preview.mjs', import.meta.url).pathname,
    join(root, 'legacy'), join(root, 'migration'),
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
    ['/doc/upgrade-guide/2.580/', 'Legacy upgrade guide'],
  ]) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.equal(await response.text(), expected, path);
  }
  for (const path of ['/doc/lts/9.999/', '/doc/lts/2.580.999/', '/doc/book/missing/', '/missing/']) {
    const response = await request(path);
    assert.equal(response.status, 404, path);
    assert.equal(await response.text(), 'Legacy not found');
  }
});
