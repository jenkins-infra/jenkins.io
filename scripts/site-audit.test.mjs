import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('reports anchors removed from a surviving page across generated outputs', async (t) => {
  const temporary = await mkdtemp(join(tmpdir(), 'site-audit-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const directories = ['baseline', 'first', 'second'].map((name) => join(temporary, name));
  for (const directory of directories) await mkdir(directory);
  const [baseline, first, second] = directories;
  await writeFile(join(baseline, 'index.html'), '<h2 id="old"></h2><a name="legacy"></a>');
  await writeFile(join(first, 'index.html'), '<h2 id="new"></h2><a id="legacy"></a>');
  await writeFile(join(second, 'index.html'), '<a id="legacy"></a><h2 id="old"></h2>');
  await writeFile(join(first, 'other.html'), '<h2 id="old"></h2>');
  await writeFile(join(baseline, 'gone.html'), '<h2 id="missing"></h2>');

  const original = '<h2 id="kept"></h2><h2 id="lost"></h2>';
  await mkdir(join(baseline, 'blog/tags/AI'), { recursive: true });
  await mkdir(join(first, 'blog/tags/ai'), { recursive: true });
  await writeFile(join(baseline, 'blog/tags/AI/index.html'), original);
  await writeFile(join(first, 'blog/tags/ai/index.html'), '<h2 id="kept"></h2>');
  await writeFile(join(baseline, 'moved.html'), original);
  await writeFile(join(first, 'moved.html'), '<noscript><meta http-equiv="refresh" content="0; url=blog/tags/AI/"></noscript>');

  const script = fileURLToPath(new URL('./site-audit.mjs', import.meta.url));
  const report = JSON.parse(execFileSync(process.execPath, [script, ...directories]));
  assert.deepEqual(report['(root files)'].removedAnchors, ['/#old', '/moved.html#lost']);
  assert.deepEqual(report.blog.removedAnchors, ['/blog/tags/AI/#lost']);
  assert.deepEqual(report.blog.serverRedirects, [{ from: '/blog/tags/AI/', to: '/blog/tags/ai/' }]);
  assert.deepEqual(report['(root files)'].missingPages, ['/gone.html']);
});
