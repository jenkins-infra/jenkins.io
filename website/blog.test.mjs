import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadBlog } from './blog.mjs';

test('dated redirects occupy archive slots but are not displayed as cards or feed entries', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'jenkins-blog-'));
  t.after(() => rm(root, { recursive: true }));
  for (const path of ['blog/authors', 'images/avatars', '_data/authors', '_data/events']) {
    await mkdir(join(root, path), { recursive: true });
  }
  await writeFile(join(root, 'blog/authors/index.adoc'), '---\ntitle: Contributors\n---\n');
  for (let index = 1; index <= 13; index++) {
    const day = String(index).padStart(2, '0');
    await writeFile(join(root, `blog/2026-01-${day}-post-${day}.adoc`), day === '13'
      ? '---\nlayout: redirect\nredirect_url: /blog/2026/01/12/post-12/\n---\n'
      : `---\nlayout: post\ntitle: Post ${day}\n---\n\nArchive entry.\n`);
  }
  const { pages, files } = await loadBlog(root, '', new Set());
  const first = pages.find(({ route }) => route === '/blog/');
  const second = pages.find(({ route }) => route === '/blog/page/2.html');
  const redirect = pages.find(({ route }) => route === '/blog/2026/01/13/post-13/');
  assert.equal(redirect.redirect, '/blog/2026/01/12/post-12/');
  assert.equal(first.entries.length, 11);
  assert.equal(first.entries[0].metadata.title, 'Post 12');
  assert.equal(first.next, second.route);
  assert.deepEqual(second.entries.map(({ metadata }) => metadata.title), ['Post 01']);
  assert.equal(second.previous, first.route);
  const contributors = pages.find(({ route }) => route === '/blog/authors/');
  assert.equal(contributors.metadata.title, 'Contributors');
  assert.equal(contributors.source, 'blog/authors/index.adoc');
  assert.equal(second.next, null);
  assert.doesNotMatch(files.get('rss.xml'), /post-13/);
});

test('blog AsciiDoc converts plugin macros to plugin links by default', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'jenkins-blog-plugin-'));
  t.after(() => rm(root, { recursive: true }));
  for (const path of ['blog', 'images/avatars', '_data/authors', '_data/events']) {
    await mkdir(join(root, path), { recursive: true });
  }
  const source = 'blog/2026-12-13-plugin-macro.adoc';
  await writeFile(join(root, source), [
    '---', 'layout: post', 'title: Plugin macro example', '---', '',
    'See plugin:pipeline-graph-view[Pipeline Graph View] and plugin:git[].', '',
  ].join('\n'));

  const { posts } = await loadBlog(root, '', new Set());
  assert.match(posts[0].html, /href="https:\/\/plugins\.jenkins\.io\/pipeline-graph-view\/">Pipeline Graph View<\/a>/);
  assert.match(posts[0].html, /href="https:\/\/plugins\.jenkins\.io\/git\/">git<\/a>/);
});
