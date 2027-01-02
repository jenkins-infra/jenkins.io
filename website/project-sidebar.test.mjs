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

test('recent posts honor page tags and noblogs, and only appear for project layouts', () => {
  const posts = Array.from({ length: 12 }, (_, i) => ({ route: `/blog/${i}/`, tags: [{ name: 'events' }] }));
  posts.unshift({ route: '/blog/unrelated/', tags: [{ name: 'other' }] });
  const page = { metadata: { layout: 'project', tags: ['events'] }, outline: [{ id: 'example' }] };
  const pages = new Map();
  assert.deepEqual(projectSidebar(page, posts, pages).recent, posts.slice(1, 11));
  assert.deepEqual(projectSidebar({ ...page, metadata: { layout: 'project' } }, posts, pages).recent, posts.slice(0, 10));
  assert.deepEqual(projectSidebar({ ...page, metadata: { ...page.metadata, noblogs: true } }, posts, pages).recent, []);
  assert.equal(projectSidebar({ ...page, metadata: { layout: 'simplepage' } }, posts, pages), undefined);
});

test('connect links come from the page, then its project, then its SIG', () => {
  const pages = new Map([
    ['/projects/gsoc/', { metadata: { sig: 'gsoc', links: { matrix: '!room:g4v.dev', meetings: '/projects/gsoc/#office-hours' } } }],
    ['/sigs/gsoc/', { metadata: { links: { matrix: 'unused', forum: 'gsoc' } } }],
    ['/sigs/docs/', { metadata: { links: { googlegroup: 'docs', matrix: 'docs:matrix.org', meetings: '/sigs/docs/#meetings' } } }],
  ]);
  const connections = (metadata) => Object.fromEntries(
    (projectSidebar({ metadata: { noblogs: true, ...metadata } }, [], pages)?.connections ?? []).map(({ label, href }) => [label, href]));
  const gsoc = { Chat: 'https://matrix.to/#/!room:g4v.dev', Meetings: '/projects/gsoc/#office-hours' };
  const forum = 'https://community.jenkins.io/c/contributing/gsoc';
  assert.deepEqual(connections({ layout: 'gsocprojectidea' }), { ...gsoc, Forum: forum });
  assert.deepEqual(connections({ layout: 'gsocproject2', links: { gitter: 'own' } }),
    { ...gsoc, Chat: 'https://app.gitter.im/#/room/#own', Forum: forum });
  assert.deepEqual(connections({ layout: 'gsocproject', sig: 'retired' }), gsoc, 'a retired SIG does not fall back to the project SIG');
  assert.deepEqual(connections({ layout: 'project', sig: 'docs', links: { github: 'https://github.com/jenkinsci/docker' } }), {
    'Mailing list': 'https://groups.google.com/g/docs', Chat: 'https://matrix.to/#/#docs:matrix.org',
    GitHub: 'https://github.com/jenkinsci/docker', Meetings: '/sigs/docs/#meetings',
  });
  assert.deepEqual(connections({ layout: 'project' }), {});
});
