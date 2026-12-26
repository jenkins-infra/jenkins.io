import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { stageLine } from '../antora/stage.mjs';
import { renderAsciiDoc } from './content.mjs';

test('React pages resolve jenkins-docker-stable from site.yml', () => {
  const { html } = renderAsciiDoc('Use `{jenkins-docker-stable}-jdk21`.', '/support/', '');
  assert.match(html, /<code>\d+(?:\.\d+)+(?:-\d+)?-jdk21<\/code>/);
});

test('versioned pages set jenkins-docker-stable to the newest release of their line', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'jenkins-docker-tag-'));
  t.after(() => rm(root, { recursive: true }));
  const page = '---\ntitle: Page\n---\n\nText.\n';
  for (const area of ['book', 'tutorials']) {
    await mkdir(join(root, 'content/doc', area), { recursive: true });
    await writeFile(join(root, 'content/doc', area, 'index.adoc'), page);
  }
  await writeFile(join(root, 'content/doc/book/_book.yml'), 'chapters: []\n');
  stageLine({
    pin: { line: '2.580', date: '2026-09-30' }, snapshot: root, stage: join(root, 'stage'),
    patches: ['2.580.1', '2.580.2'], base: '/doc/lts/', note: () => '', image: () => null,
  });
  const staged = await readFile(join(root, 'stage/modules/ROOT/pages/tutorials/index.adoc'), 'utf8');
  assert.match(staged, /^:jenkins-docker-stable: 2\.580\.2$/m);
});
