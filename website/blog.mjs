import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, join, sep } from 'node:path';
import { parseFragment, serialize } from 'parse5';
import { linkTo, productionOrigin, renderAsciiDoc, splitFrontmatter } from './content.mjs';

const perPage = 12;
const csv = (value) => value == null ? [] : Array.isArray(value) ? value.map(String) : [String(value)];
const authorSlug = (name) => name.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase().replace(/\s+/g, '-');
const pathSegment = (name) => encodeURIComponent(name).replaceAll('%2F', '/');
const authorPath = (name) => `/blog/authors/${pathSegment(authorSlug(name))}/`;
const tagPath = (tag) => `/blog/tags/${pathSegment(tag)}/`;
const archivePath = (root, index) => index ? `${root}page/${index + 1}.html` : root;
const newestFirst = (a, b) => b.published.localeCompare(a.published)
  || Number(b.metadata.sequence ?? 0) - Number(a.metadata.sequence ?? 0) || a.route.localeCompare(b.route);
const xml = (value) => String(value).replace(/[&<>"']/g, (character) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[character]
));

function feedHtml(post) {
  const fragment = parseFragment(post.html);
  function visit(node) {
    for (const attr of node.attrs ?? []) {
      if (['href', 'src'].includes(attr.name) && !/^[a-z][a-z\d+.-]*:/i.test(attr.value)) {
        const url = URL.parse(attr.value, productionOrigin + post.route);
        if (!url) throw new Error(`Invalid relative URL ${attr.value} in ${post.source}`);
        attr.value = url.href;
      }
    }
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(fragment);
  return serialize(fragment);
}

function atom(posts, path) {
  const url = productionOrigin + path;
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en-US">
<id>${productionOrigin}/</id><title>Jenkins Blog</title><author><name>Jenkins Project</name></author>
<link rel="self" href="${url}"/><link rel="alternate" href="${productionOrigin}/blog/"/>
<updated>${posts[0].published}</updated>
${posts.map((post) => {
    const permalink = xml(productionOrigin + post.route);
    return `<entry><id>${permalink}</id><title>${xml(post.metadata.title)}</title>
<published>${post.published}</published><updated>${post.published}</updated>
<link rel="alternate" href="${permalink}"/>
${post.authors.map(({ name }) => `<author><name>${xml(name)}</name></author>`).join('')}
${post.tags.map(({ name }) => `<category term="${xml(name)}"/>`).join('')}
<content type="html">${xml(feedHtml(post))}</content></entry>`;
  }).join('\n')}
</feed>\n`;
}

export async function loadBlog(contentDir, legacyOrigin, assets, authoredPages = []) {
  const read = (source) => readFile(join(contentDir, source), 'utf8');
  const avatars = new Map();
  for (const file of (await readdir(join(contentDir, 'images/avatars'))).sort()) {
    const match = /^(.+)\.(bmp|gif|ico|jpe?g|png|svg)$/i.exec(file);
    if (match && !avatars.has(match[1])) avatars.set(match[1], `images/avatars/${file}`);
  }
  for (const icon of ['rss', 'x', 'linkedin', 'mastodon', 'bluesky', 'blog', 'github']) assets.add(`images/symbols/${icon}.svg`);
  const profiles = new Map();
  for (const file of (await readdir(join(contentDir, '_data/authors'))).sort()) {
    if (!file.endsWith('.adoc')) continue;
    const source = `_data/authors/${file}`;
    const id = basename(file, '.adoc');
    const { metadata, body } = splitFrontmatter(await read(source), source);
    const route = authorPath(id);
    const avatar = avatars.get(id);
    if (avatar) assets.add(avatar);
    const blogUrl = typeof metadata.blog === 'string' ? URL.parse(metadata.blog) : null;
    const social = [
      ['blog', 'Blog', blogUrl && ['http:', 'https:'].includes(blogUrl.protocol) ? metadata.blog : null],
      ['github', 'GitHub', metadata.github && `https://github.com/${encodeURIComponent(metadata.github)}`],
      ['x', 'X (formerly Twitter)', metadata.twitter && `https://twitter.com/${encodeURIComponent(metadata.twitter)}`],
      ['linkedin', 'LinkedIn', metadata.linkedin && `https://www.linkedin.com/in/${encodeURIComponent(metadata.linkedin)}`],
    ].filter(([, , href]) => href);
    profiles.set(id, {
      name: metadata.name ?? id, route, source, avatar, social,
      html: renderAsciiDoc(body, route, legacyOrigin).html,
    });
  }

  const posts = [];
  const redirects = [];
  for (const file of (await readdir(join(contentDir, 'blog'), { recursive: true })).map((path) => path.replaceAll(sep, '/')).sort()) {
    if (!file.endsWith('.adoc')) continue;
    const source = `blog/${file}`;
    const match = basename(file).match(/^(\d{4})-(\d{2})-(\d{2})-(.+)\.adoc$/);
    if (!match) throw new Error(`Unexpected blog post filename: ${source}`);
    const [, year, month, day, slug] = match;
    const { metadata, body } = splitFrontmatter(await read(source), source);
    metadata.title ??= body.match(/^= (.+)$/m)?.[1];
    const published = new Date(metadata.date ?? `${year}-${month}-${day}`).toISOString();
    // YearPosts stopped at the first dot in dated filenames, not the final extension.
    const route = `/blog/${published.slice(0, 10).replaceAll('-', '/')}/${pathSegment(metadata.slug ?? slug.split('.')[0])}/`;
    if (metadata.layout === 'redirect') {
      const target = new URL(metadata.redirect_url, productionOrigin + route);
      if (!['http:', 'https:'].includes(target.protocol)) throw new Error(`Invalid blog redirect in ${source}`);
      redirects.push({ route, source, metadata: { title: 'Page moved', sequence: metadata.sequence },
        published, redirect: metadata.redirect_url });
      continue;
    }
    if (metadata.layout !== 'post' || typeof metadata.title !== 'string') {
      throw new Error(`Expected a blog post with a title: ${source}`);
    }
    const authors = [...new Set([...csv(metadata.author), ...csv(metadata.authors)])].map((id) => ({
      id, ...(profiles.get(id) ?? { name: id, route: authorPath(id) }),
    }));
    const tags = [...new Set(csv(metadata.tags))];
    const input = (metadata.note ? `NOTE: ${metadata.note}\n\n` : '') + body;
    const article = renderAsciiDoc(input, route, legacyOrigin);
    const asText = (node) => node.nodeName === '#text' ? node.value
      : (node.childNodes ?? []).map(asText).join(' ');
    const words = asText(parseFragment(article.html)).trim().split(/\s+/).filter(Boolean);
    const teaser = metadata.summary ?? `${words.slice(0, 60).join(' ')}${words.length > 60 ? '…' : ''}`;
    let previewImage;
    if (typeof metadata.opengraph?.image === 'string') {
      const url = new URL(metadata.opengraph.image, productionOrigin + route);
      const path = decodeURIComponent(url.pathname.slice(1));
      const local = url.origin === productionOrigin && path.startsWith('images/') && !/[\\\x00-\x1f]/.test(path)
        && !path.split('/').some((part) => part === '.' || part === '..');
      if (local && (await stat(join(contentDir, path)).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      }))?.isFile()) {
        assets.add(path);
        previewImage = url.pathname + url.search + url.hash;
      } else previewImage = linkTo(metadata.opengraph.image, route, legacyOrigin);
    }
    posts.push({ route, source, metadata, published, authors, tags, kind: 'post',
      ...article, teaser, previewImage, readingTime: Math.max(1, Math.ceil(words.length / 200)) });
  }
  posts.sort(newestFirst);

  const spellings = new Map();
  for (const { tags } of posts) {
    for (const tag of tags) {
      const key = tag.toLowerCase();
      if (!spellings.has(key)) spellings.set(key, tag);
      else if (spellings.get(key) !== tag) spellings.set(key, key);
    }
  }
  for (const post of posts) {
    post.tags = [...new Map(post.tags.map((name) => {
      const route = tagPath(spellings.get(name.toLowerCase()));
      return [route, { name, route }];
    })).values()];
  }

  const pages = [...posts, ...redirects];
  const byAuthor = new Map([...profiles].map(([id, profile]) => [id, { ...profile, posts: [] }]));
  const byTag = new Map();
  for (const post of posts) {
    for (const [groups, items] of [[byAuthor, post.authors], [byTag, post.tags]]) {
      for (const item of items) {
        const key = item.id ?? item.route;
        if (!groups.has(key)) groups.set(key, { ...item, posts: [] });
        groups.get(key).posts.push(post);
      }
    }
  }
  const tags = [...byTag.values()].sort((a, b) => a.name.localeCompare(b.name));
  const authors = [...byAuthor.values()].sort((a, b) => a.name.localeCompare(b.name));
  const events = [];
  for (const file of await readdir(join(contentDir, '_data/events'))) {
    if (!file.endsWith('.adoc')) continue;
    const source = `_data/events/${file}`;
    const { metadata, body } = splitFrontmatter(await read(source), source);
    const start = Date.parse(metadata.date);
    if (Date.parse(metadata.endDate ?? metadata.date) > Date.now()) {
      events.push({ ...metadata, start, body: body.trim() });
    }
  }
  events.sort((a, b) => a.start - b.start);
  function archive(root, title, entries, { profile, selectedTag } = {}) {
    const count = Math.max(1, Math.ceil(entries.length / perPage));
    for (let index = 0; index < count; index++) {
      pages.push({
        route: archivePath(root, index), kind: 'blog-archive', metadata: { title },
        source: profile?.source, profile, selectedTag, index, count,
        archiveRoot: root, events: root === '/blog/' ? events : null,
        entries: entries.slice(index * perPage, (index + 1) * perPage).filter((post) => !post.redirect), tags,
        previous: index ? archivePath(root, index - 1) : null,
        next: index + 1 < count ? archivePath(root, index + 1) : null,
      });
    }
  }
  // YearPosts paginated dated redirects too, but the card template skipped them.
  archive('/blog/', 'The Jenkins Blog', [...posts, ...redirects].sort(newestFirst));
  for (const tag of tags) archive(tag.route, `Jenkins Blog: ${tag.name}`, tag.posts, { selectedTag: tag });
  for (const author of authors) archive(author.route, author.name, author.posts, { profile: author });
  const sigs = authoredPages.filter(({ route, redirect, metadata }) =>
    /^\/sigs\/[^/]+\/$/.test(route) && !redirect && metadata.links && metadata.logo);
  const contributors = [...byAuthor].filter(([, author]) => author.posts.length > 0)
    .sort(([aId, a], [bId, b]) => b.posts.length - a.posts.length || (aId < bId ? -1 : 1))
    .map(([id, { name, route, avatar, social }]) => {
      const memberships = sigs.flatMap(({ route, metadata: { logo, title, leads, participants } }) => {
        const role = leads?.includes(id) ? 'Lead' : participants?.includes(id) ? 'Participant' : null;
        return role ? [{ route, logo, title, role }] : [];
      });
      memberships.sort((a, b) => Number(b.role === 'Lead') - Number(a.role === 'Lead'));
      return { name, route, avatar, social, memberships };
    });
  const directory = '/blog/authors/';
  pages.push(
    { route: directory, source: 'blog/authors/index.html.haml', kind: 'blog-authors', authors: contributors,
      metadata: { title: 'Jenkins Community Blog Contributors' } },
    { route: '/authors/', redirect: directory, kind: 'legacy-redirect', metadata: { title: 'Page moved' }, localized: [] },
  );
  return { pages, posts, events, profiles, files: new Map([
    ['rss.xml', atom(posts.slice(0, 50), '/rss.xml')],
    ['full-rss.xml', atom(posts, '/full-rss.xml')],
  ]) };
}
