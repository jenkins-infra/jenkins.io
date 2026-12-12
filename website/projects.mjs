import { readFile, readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseFragment, serialize } from 'parse5';
import { parse } from 'yaml';
import { linkTo, productionOrigin, renderAsciiDoc, splitFrontmatter } from './content.mjs';
import { hasProjectSidebar } from './project-sidebar.mjs';

const pageExtension = /\.(?:adoc|md|html\.haml)$/;
const publicFile = /\.(?:adoc_text|gif|mp4|pdf|png|webm)$/;
const routeFor = (source) => `/${source.replace(/(?:\/index)?\.(?:adoc|md|html\.haml)$/, '')}/`;
const list = (value) => value == null ? [] : Array.isArray(value) ? value : [value];
const localOrigins = new Set([productionOrigin, 'https://jenkins.io', 'http://www.jenkins.io', 'http://jenkins.io']);
const statusInclude = 'doc/book/blueocean/_blue-ocean-status.adoc';
const ideasLogo = 'images/gsoc/jenkins-gsoc-logo_small.png';
const adopterFallback = 'images/logos/transparent/transparent.svg';
const roadmapSource = '_data/roadmap/roadmap.yml';

async function* walk(root, path) {
  const entries = await readdir(join(root, path), { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const source = `${path}/${entry.name}`;
    if (entry.isDirectory()) yield* walk(root, source);
    else if (entry.isFile()) yield source;
  }
}

// The two historical applications use ATX headings, unordered lists and inline links.
function applicationAsciiDoc(markdown) {
  return markdown.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^#{3,4}(?= )/gm, (heading) => '='.repeat(heading.length - 1))
    .replace(/^([ \t]*)[-*] /gm, (_, indent) => `${indent ? '**' : '*'} `)
    .replace(/(?<!!)\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, 'link:$2[$1]');
}

function hamlRows(body, name, source) {
  const match = body.match(new RegExp(`^  ${name} = \\[\\n([\\s\\S]*?)^  \\]`, 'm'));
  if (!match) throw new Error(`Missing ${name} in ${source}`);
  return match[1].trim().split('\n').map((line) => JSON.parse(line.trim().replace(/,$/, '')));
}

export async function loadProjects(contentDir, legacyOrigin, assets = new Set()) {
  const read = (source) => readFile(join(contentDir, source), 'utf8');
  const readPage = async (source) => {
    let text = await read(source);
    // The historical template accepted duplicate keys; this file repeats the same status.
    if (source === 'projects/gsoc/2023/projects/docker-compose-build.adoc') {
      text = text.replace(/^status: "Selected"\r?\n(?=sig:)/m, '');
    }
    return splitFrontmatter(text, source);
  };
  const sources = [];
  const files = new Map();
  for (const root of ['project', 'projects']) {
    for await (const source of walk(contentDir, root)) {
      if (pageExtension.test(source)) sources.push(source);
      else if (publicFile.test(source)) files.set(source, await readFile(join(contentDir, source)));
    }
  }

  const routes = new Set(sources.map(routeFor));
  const fallbackRoutes = new Map([...routes].map((route) => [route.toLowerCase(), route]));
  function hrefFor(href, route) {
    if (!href || /^[#?]/.test(href)) return href;
    const url = URL.parse(href, productionOrigin + route);
    if (!url || !localOrigins.has(url.origin)) return href;
    const path = url.pathname.replace(/\/+/g, '/').replace(/\/index\.html$/, '/');
    const candidate = path.endsWith('/') ? path : `${path.replace(/\.html$/, '')}/`;
    const canonical = routes.has(candidate) ? candidate : fallbackRoutes.get(candidate.toLowerCase());
    let file;
    try {
      file = decodeURIComponent(path.slice(1));
    } catch {
      return href;
    }
    const localPath = canonical ?? (files.has(file) || assets.has(file) ? path : null);
    if (localPath) return new URL(localPath, productionOrigin).pathname + url.search + url.hash;
    return /^(?:\/\/|[a-z][a-z\d+.-]*:)/i.test(href)
      ? href : linkTo(path + url.search + url.hash, route, legacyOrigin);
  }

  function render(body, route, outline = false) {
    const input = body.replace(/^include::doc\/book\/blueocean\/_blue-ocean-status\.adoc\[\]$/gm, () => blueOceanStatus)
      .replace(/(image::)\.\.\/project\/election-walkthrough-screenshots\//g, '$1/project/election-walkthrough-screenshots/')
      .replace(/\b(plugin|jira):([\w.-]+)\[([^\]\n]*)\]/g, (_, macro, id, label) => (
        `link:${macro === 'plugin' ? 'https://plugins.jenkins.io/' : 'https://issues.jenkins.io/browse/'}${id}[${label || id}]`
      ));
    const renderedAssets = new Set();
    const result = renderAsciiDoc(input, route, '', renderedAssets, { outline });
    for (const path of renderedAssets) if (!files.has(path)) assets.add(path);
    const fragment = parseFragment(result.html);
    function visit(node) {
      for (const attr of node.attrs ?? []) {
        if ((node.tagName === 'a' && attr.name === 'href') || ['src', 'poster'].includes(attr.name)) {
          attr.value = hrefFor(attr.value, route);
        }
        if (node.tagName === 'iframe' && attr.name === 'title' && attr.value === 'Jenkins Guided Tour video') {
          attr.value = 'Embedded project content';
        }
      }
      for (const child of node.childNodes ?? []) visit(child);
    }
    visit(fragment);
    return { ...result, html: serialize(fragment) };
  }

  const blueOceanStatus = sources.includes('projects/blueocean/about/index.adoc')
    || sources.includes('projects/index.adoc') ? await read(statusInclude) : '';
  const people = new Map();
  async function person(id) {
    if (!id || !/^[\w.-]+$/.test(id)) return { name: id || 'Not listed' };
    if (!people.has(id)) {
      const source = `_data/authors/${id}.adoc`;
      people.set(id, readPage(source).then(({ metadata, body }) => ({
        name: metadata.name ?? id, route: `/blog/authors/${encodeURIComponent(id.toLowerCase())}/`, body,
      })).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
        return { name: id };
      }));
    }
    return people.get(id);
  }

  async function special(page, body) {
    const { route, source, metadata } = page;
    if (/^\/projects\/gsoc\/\d{4}\/project-ideas\/$/.test(route)) {
      assets.add(ideasLogo);
      return { ...page, kind: 'project-ideas', logo: `/${ideasLogo}` };
    }
    if (route === '/project/adopters/') {
      const logos = await readdir(join(contentDir, 'images/adopters'));
      const companies = [];
      for await (const path of walk(contentDir, '_data/adopters')) {
        if (!path.endsWith('.adoc') || basename(path) === 'README.adoc') continue;
        const { metadata: company } = await readPage(path);
        const id = basename(path, '.adoc');
        const logo = logos.find((file) => basename(file, `.${file.split('.').at(-1)}`) === id);
        const image = logo ? `images/adopters/${logo}` : adopterFallback;
        assets.add(image);
        companies.push({ ...company, image: `/${image}` });
      }
      assets.add('images/adopters/stackshare.png');
      return { ...page, kind: 'project-adopters', companies };
    }
    if (route === '/project/board/' || route === '/project/past-board/') {
      const past = route === '/project/past-board/';
      async function member(id, start, end, role) {
        const { body: bio, ...profile } = await person(id);
        return { ...profile, start, end, role, html: bio && render(bio, route).html };
      }
      return {
        ...page, kind: 'project-board', past,
        founder: past ? await member('kohsuke') : undefined,
        members: await Promise.all(hamlRows(body, past ? 'past_board_members' : 'board_members', source)
          .map(([id, start, end]) => member(id, start, end))),
        officers: await Promise.all(hamlRows(body, past ? 'past_officers' : 'officers', source)
          .map(([role, id, start, end]) => member(id, start, end, role))),
      };
    }
    if (route === '/project/roadmap/') {
      const { statuses, categories, labels } = parse(await read(roadmapSource));
      return { ...page, kind: 'project-roadmap', statuses: statuses.filter(({ hide }) => !hide), categories, labels };
    }
    if (route === '/projects/jam/suggest/') {
      const action = URL.parse(body.match(/%form\{:action => '([^']+)'/)?.[1]);
      if (action?.protocol !== 'https:') throw new Error(`Invalid form action in ${source}`);
      return { ...page, kind: 'project-jam-suggest', action: action.href };
    }
    throw new Error(`Unsupported project template: ${source} (${metadata.title})`);
  }

  const pages = await Promise.all(sources.map(async (source) => {
    const { metadata, body } = await readPage(source);
    const route = routeFor(source);
    if (metadata.layout === 'redirect') {
      const target = URL.parse(metadata.redirect_url, productionOrigin + route);
      if (!metadata.redirect_url || !target || !['http:', 'https:'].includes(target.protocol)) {
        throw new Error(`Invalid project redirect in ${source}`);
      }
      return { route, source, metadata: { title: metadata.title ?? 'Page moved' }, redirect: metadata.redirect_url };
    }
    if (typeof metadata.title !== 'string' || !metadata.title.trim()) throw new Error(`Missing title in ${source}`);
    const page = { route, source, metadata };
    if (source.endsWith('.haml')) return special(page, body);
    Object.assign(page, render(source.endsWith('.md') ? applicationAsciiDoc(body) : body, route, hasProjectSidebar(metadata)));
    if (/^gsocproject(?:idea|[23])?$/.test(metadata.layout)) {
      page.kind = 'project-gsoc-detail';
      page.team = {
        contributor: metadata.student ? await person(metadata.student) : null,
        mentors: await Promise.all(list(metadata.mentors).map(person)),
        advisors: await Promise.all(list(metadata.advisors).map(person)),
      };
      page.links = Object.entries(metadata.links ?? {}).flatMap(([label, value]) => {
        const href = typeof value === 'string' && (
          label === 'github' && !value.startsWith('http') ? `https://github.com/${value}`
            : label === 'googlegroup' ? `https://groups.google.com/g/${value}`
              : /^(?:https?:|\/|\.\.?\/)/.test(value) ? value : null
        );
        return href ? [{ label, href: hrefFor(href, route) }] : [];
      });
    }
    return page;
  }));

  for (const page of pages) {
    if (page.kind === 'project-ideas') {
      page.ideas = pages.filter(({ route, metadata }) =>
        route.startsWith(page.route) && metadata.layout === 'gsocprojectidea'
          && /^[^/]+\/$/.test(route.slice(page.route.length)))
        .map(({ route, metadata, team }) => ({
          route, title: metadata.title, goal: metadata.goal, category: metadata.category,
          skills: list(metadata.skills), status: metadata.status,
          discussion: metadata.links?.emailThread, mentors: team.mentors,
        }));
    }
  }
  return { pages, files };
}
