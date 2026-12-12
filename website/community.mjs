import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';
import { splitFrontmatter } from './content.mjs';
import { renderMarkdown } from './markdown.mjs';

function resolveMember(id, profiles, context) {
  const { name, route, avatar } = profiles.get(id) ?? {};
  if (!name?.trim() || name.trim().toLowerCase() === id.toLowerCase()) {
    throw new Error(`Set a display name in content/_data/authors/${id}.adoc for this ${context}.`);
  }
  return { id, name, route, avatar };
}

export function sigRoster({ leads = [], participants = [] }, profiles) {
  const resolve = (ids) => ids.map((id) => resolveMember(id, profiles, 'SIG member'));
  const sorted = resolve(participants).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const split = Math.round(sorted.length / 2);
  return {
    leads: resolve(leads),
    participants: sorted.length > 8 ? [sorted.slice(0, split), sorted.slice(split)] : [sorted],
  };
}

export function gsodRoster({ technicalWriter, mentors, advisors }, profiles) {
  return [
    ['Technical writer', technicalWriter ? [technicalWriter] : []],
    ['Mentors', mentors ?? []],
    ['Advisors', advisors ?? []],
  ].map(([title, ids]) => ({
    title,
    members: ids.filter((id) => id?.trim()).map((id) => resolveMember(id.trim(), profiles, 'GSoD team member')),
  })).filter(({ members }) => members.length > 0);
}

export async function loadCommunity(contentDir, authored, blog) {
  const read = (file) => readFile(join(contentDir, file), 'utf8');
  async function page(route, source, kind, data) {
    const { metadata } = splitFrontmatter(await read(source), source);
    return { route, source, kind, metadata, ...data };
  }
  const solutions = authored.filter(({ kind }) => kind === 'solution');
  for (const solution of solutions) {
    const key = solution.route.split('/')[2];
    const data = parse(await read(`_data/solutions/${key}.yml`));
    Object.assign(solution, { key, data, posts: blog.posts.filter(({ tags }) =>
      tags.some(({ name }) => data.blog_tags?.includes(name))).slice(0, 9) });
  }
  const sigs = authored.filter(({ route, metadata, redirect }) =>
    /^\/sigs\/[^/]+\/$/.test(route) && !redirect && metadata.links);
  for (const page of authored.filter(({ kind }) => kind === 'sig')) {
    page.roster = sigRoster(page.metadata, blog.profiles);
  }
  for (const page of authored.filter(({ kind }) => kind === 'gsodproject')) {
    page.roster = gsodRoster(page.metadata, blog.profiles);
  }
  const pages = await Promise.all([
    page('/events/', 'events/index.html.haml', 'events-index', { events: blog.events }),
    page('/sigs/', 'sigs/index.html.haml', 'sigs-index', { sigs }),
    page('/solutions/', 'solutions/index.html.haml', 'solutions-index', { solutions }),
    page('/doc/pipeline/examples/', 'doc/pipeline/examples.html.haml', 'pipeline-examples', {
      examples: await loadExamples(contentDir),
    }),
    page('/doc/feedback-form/', 'doc/feedback-form.adoc', 'feedback-form'),
    page('/doc/thank-you-for-your-feedback/', 'doc/thank-you-for-your-feedback.adoc', 'feedback-thanks'),
  ]);
  const alias = (route, redirect) => ({
    route, redirect, kind: 'legacy-redirect', metadata: { title: 'Page moved' }, localized: [],
  });
  pages.push(alias('/s/index.html/', '/solutions/'),
    ...solutions.map(({ key, route }) => alias(`/s/${key}/`, route)));
  return pages;
}

export async function loadExamples(contentDir) {
  const root = '_tmp/examples/pipeline-examples-master/pipeline-examples';
  let entries;
  try {
    entries = await readdir(join(contentDir, root), { withFileTypes: true });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    throw new Error('Missing Pipeline examples. Run make fetch before building the site.', { cause: error });
  }
  const examples = [];
  for (const entry of entries.filter((item) => item.isDirectory() && !item.name.startsWith('.'))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const id = entry.name;
    const directory = join(contentDir, root, id);
    const files = await readdir(directory, { withFileTypes: true });
    if (!files.some((file) => file.name === 'README.md' && file.isFile())) continue;
    const readme = await readFile(join(directory, 'README.md'), 'utf8');
    const code = await Promise.all(files.filter((file) => file.isFile() && file.name.endsWith('.groovy'))
      .map(({ name }) => name).sort().map(async (name) => [name, await readFile(join(directory, name), 'utf8')]));
    examples.push({ id, code, title: id.replace(/(^|-)([a-z])/g, (_, separator, char) => (separator ? ' ' : '') + char.toUpperCase()),
      html: renderMarkdown(readme, { headingOffset: 2,
        base: `https://github.com/jenkinsci/pipeline-examples/blob/master/pipeline-examples/${encodeURIComponent(id)}/` }) });
  }
  if (!examples.length) throw new Error('No Pipeline examples with a README were found. Refresh them with make fetch-reset and make fetch.');
  return examples;
}
