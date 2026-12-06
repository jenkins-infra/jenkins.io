import assert from 'node:assert/strict';
import test from 'node:test';
import { renderMarkdown } from './markdown.mjs';
import { feedbackSource } from './community-controls.mjs';
import { gsodRoster, sigRoster } from './community.mjs';

test('SIG rosters resolve profile avatars, preserve lead order, and split sorted participants', () => {
  const ids = Array.from({ length: 9 }, (_, index) => `user${index}`);
  const profiles = new Map(ids.map((id, index) => [id, { name: `Member ${8 - index}`, route: `/blog/authors/${id}/` }]));
  profiles.get('user0').avatar = 'images/avatars/user0.png';
  const roster = sigRoster({ leads: ['user0', 'user8'], participants: ids }, profiles);
  assert.deepEqual(roster.leads.map(({ id }) => id), ['user0', 'user8']);
  assert.equal(roster.leads[0].avatar, 'images/avatars/user0.png');
  assert.equal(roster.leads[1].avatar, undefined);
  assert.deepEqual(roster.participants.map((column) => column.map(({ name }) => name)), [
    ['Member 0', 'Member 1', 'Member 2', 'Member 3', 'Member 4'],
    ['Member 5', 'Member 6', 'Member 7', 'Member 8'],
  ]);
  assert.throws(() => sigRoster({ leads: ['unknown'] }, profiles), /Set a display name.*unknown\.adoc/);
  profiles.get('user0').name = 'User0';
  assert.throws(() => sigRoster({ participants: ['user0'] }, profiles), /Set a display name.*user0\.adoc/);
});

test('GSoD rosters resolve contributor profiles and preserve role order', () => {
  const profiles = new Map([
    ['writer', { name: 'Technical Writer', route: '/blog/authors/writer/', avatar: 'images/avatars/writer.jpg' }],
    ['mentor', { name: 'Project Mentor', route: '/blog/authors/mentor/' }],
  ]);
  const roster = gsodRoster({ technicalWriter: 'writer', mentors: ['mentor', 'writer'] }, profiles);
  assert.deepEqual(roster, [
    { title: 'Technical writer', members: [{ id: 'writer', ...profiles.get('writer') }] },
    { title: 'Mentors', members: [
      { id: 'mentor', ...profiles.get('mentor'), avatar: undefined },
      { id: 'writer', ...profiles.get('writer') },
    ] },
  ]);
  assert.deepEqual(gsodRoster({ advisors: ['writer'] }, profiles).map(({ title }) => title), ['Advisors']);
  assert.throws(() => gsodRoster({ technicalWriter: 'unknown' }, profiles), /Set a display name.*unknown\.adoc.*GSoD/);
});

test('fetched Markdown remains static and resolves relative README links', () => {
  const html = renderMarkdown('# Example\n\n[Source](example.groovy)\n\n<div>Omit raw HTML</div>\n\n[Invalid](ftp://example.test/)', {
    base: 'https://example.test/examples/demo/',
    headingOffset: 2,
  });
  assert.match(html, /<h3>Example<\/h3>/);
  assert.match(html, /href="https:\/\/example\.test\/examples\/demo\/example\.groovy"/);
  assert.doesNotMatch(html, /Omit raw HTML|ftp:/);
});

test('feedback only includes the path of a same-origin documentation page', () => {
  const origin = 'https://example.test';
  assert.equal(feedbackSource(`${origin}/doc/lts/2.580/?query=ignored#section`, origin), '/doc/lts/2.580/');
  assert.equal(feedbackSource('https://elsewhere.test/doc/book/', origin), '');
  assert.equal(feedbackSource(`${origin}/doc/feedback-form/`, origin), '');
});
