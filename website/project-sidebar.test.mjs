import assert from 'node:assert/strict';
import test from 'node:test';
import { renderAsciiDoc } from './content.mjs';
import { projectSidebar } from './project-sidebar.mjs';

test('project outlines use rendered IDs, preserve nesting, and honor AsciiDoc depth', () => {
  const { outline } = renderAsciiDoc(`== *Parent*

[[custom-id]]
=== Child

==== Deeper than the default outline

== Next`, '/participate/example/', '', new Set(), { outline: true });
  assert.deepEqual(outline, [
    { id: 'parent', title: 'Parent', children: [{ id: 'custom-id', title: 'Child', children: [] }] },
    { id: 'next', title: 'Next', children: [] },
  ]);
  assert.deepEqual(renderAsciiDoc('No sections here.', '/support/', '', new Set(), { outline: true }).outline, []);
});

test('section permalinks are labelled with their heading text', () => {
  const { html } = renderAsciiDoc('== Use `sh` & "bat"', '/participate/example/', '', new Set());
  assert.match(html, /aria-label="Permalink to Use sh &amp; &quot;bat&quot;"/);
});

test('recent posts honor page tags and noblogs, and only appear for project layouts', () => {
  const posts = Array.from({ length: 12 }, (_, i) => ({ route: `/blog/${i}/`, tags: [{ name: 'events' }] }));
  posts.unshift({ route: '/blog/unrelated/', tags: [{ name: 'other' }] });
  const page = { metadata: { layout: 'project', tags: ['events'] }, outline: [{ id: 'example' }] };
  assert.deepEqual(projectSidebar(page, posts).recent, posts.slice(1, 11));
  assert.deepEqual(projectSidebar({ ...page, metadata: { layout: 'project' } }, posts).recent, posts.slice(0, 10));
  assert.deepEqual(projectSidebar({ ...page, metadata: { ...page.metadata, noblogs: true } }, posts).recent, []);
  assert.equal(projectSidebar({ ...page, metadata: { layout: 'simplepage' } }, posts), undefined);
});
