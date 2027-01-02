import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import asciidoctor from '@asciidoctor/core';
import { parseFragment, serialize } from 'parse5';
import { parse } from 'yaml';
import { hideWarnings } from '../scripts/asciidoctor-warnings.mjs';
import { projectOutline } from './project-sidebar.mjs';

export const productionOrigin = 'https://www.jenkins.io';
const tour = [
  'getting-started', 'hello-world', 'running-multiple-steps', 'agents',
  'environment', 'tests-and-artifacts', 'post', 'deployment',
];
const sources = [
  'doc/index.adoc',
  ...tour.map((step) => `doc/pipeline/tour/${step}.adoc`),
];
const routeFor = (source) => `/${source.replace(/(?:\/index)?\.adoc$/, '')}/`;
const routes = new Set(sources.map(routeFor));
const asciidoc = asciidoctor();

const splitHash = (target) => target.match(/^([^#]*)(.*)$/).slice(1);
function classPage(name) {
  const parts = name.split('.');
  const classIndex = parts.findIndex((part) => !/^[a-z]/.test(part));
  return classIndex > 0 ? `${parts.slice(0, classIndex).join('/')}/${parts.slice(classIndex).join('.')}.html` : null;
}
const shortcuts = {
  plugin: (id, text) => [`https://plugins.jenkins.io/${id}/`, text || id],
  jira: (id, text) => [`https://issue-redirect.jenkins.io/${id}`, text ? `${id}: ${text}` : id],
  jep: (target, text) => {
    const [number, hash] = splitHash(target);
    return [`https://github.com/jenkinsci/jep/blob/master/jep/${number}/README.adoc${hash}`, text ? `JEP-${number}: ${text}` : `JEP-${number}`];
  },
  javadoc: (target, text) => {
    const [name, hash] = splitHash(target);
    return [`https://docs.oracle.com/javase/8/docs/api/${classPage(name)}${hash}`, text || target];
  },
  staplerdoc: (target, text) => {
    const [name, hash] = splitHash(target);
    return [`https://javadoc.jenkins.io/component/stapler/${classPage(name)}${hash}`, text || target];
  },
  jenkinsdoc: (target, text) => {
    const [reference, hash] = splitHash(target);
    const segments = reference.split(':');
    const name = segments.pop();
    const id = segments.at(-1);
    const path = id ? `${segments[0] === 'component' ? 'component' : 'plugin'}/${id}/` : '';
    const page = classPage(name) ?? (id ? `${name}.html` : `byShortName/${name}`);
    return [`https://javadoc.jenkins.io/${path}${page}${hash.replaceAll('()', '--')}`, text || (id ? `${name} in ${id}` : name)];
  },
};
const shortcutMacros = asciidoc.Extensions.create(function () {
  for (const [name, link] of Object.entries(shortcuts)) {
    this.inlineMacro(name, function () {
      this.match(new RegExp(`\\\\?(?<![\\w:-])${name}:([^\\s#]\\S*?)\\[(|.*?[^\\\\])\\]`));
      this.parseContentAs('text');
      this.process((parent, target, attrs) => {
        const [url, label] = link(target, attrs.text);
        return this.createInline(parent, 'anchor', label, { type: 'link', target: url });
      });
    });
  }
});

export function splitFrontmatter(text, source) {
  const match = text.replace(/\r\n/g, '\n').match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/);
  if (!match) throw new Error(`Missing YAML frontmatter: ${source}`);
  const metadata = Object.fromEntries(Object.entries(parse(match[1]) ?? {})
    .map(([key, value]) => [key.replace(/^:/, ''), value]));
  return { metadata, body: match[2] };
}

export function linkTo(href, route, legacyOrigin, localRoutes = routes) {
  if (/^(?:#|\?|\/\/|[a-z][a-z\d+.-]*:)/i.test(href)) return href;
  const url = new URL(href, productionOrigin + route);
  const pathname = url.pathname.replace(/\/{2,}/g, '/').replace(/\/index\.html$/, '/');
  const canonical = pathname.endsWith('/') ? pathname : `${pathname}/`;
  const destination = (routes.has(canonical) || localRoutes.has(canonical)) ? canonical
    : pathname.startsWith('/blog/') ? pathname : legacyOrigin + pathname;
  return destination + url.search + url.hash;
}

const shellAssets = [
  'images/jenkins-logo-title.svg', 'images/jenkins-logo-title-dark.svg',
  'images/logo-title-opengraph.png', 'favicon.ico',
];

// Keep each syntax in a separate AsciiDoc listing so Copy only sees one Jenkinsfile.
function pipelineBlock(_, fence, body, offset) {
  const listing = (code, role) => `[source,groovy${role ? `,role=${role}` : ''}]\n${fence}\n${code}${fence}`;
  // The style guide uses "Script", while the tour also uses "Scripted".
  const parts = body.split(/^\/\/ (Declarative|Script(?:ed)?)(?: Pipeline| Not Defined)? \/\/[ \t]*\n/m);
  if (parts[0].trim()) return listing(body);

  const variants = new Map();
  for (let i = 1; i < parts.length; i += 2) {
    const syntax = parts[i] === 'Declarative' ? 'declarative' : 'scripted';
    if (variants.has(syntax)) return listing(body);
    if (parts[i + 1].trim()) variants.set(syntax, parts[i + 1]);
  }
  const declarative = variants.get('declarative');
  const scripted = variants.get('scripted');
  if (!declarative || !scripted) return listing(declarative ?? scripted ?? body);

  // A page can contain several examples. Give each pair its own native radio group.
  return `++++
<fieldset class="pipeline-example">
<legend class="visually-hidden">Pipeline syntax</legend>
<label><input type="radio" name="pipeline-${offset}" value="declarative" checked> Declarative</label>
<label><input type="radio" name="pipeline-${offset}" value="scripted"> Scripted</label>
++++

${listing(declarative, 'declarative')}

${listing(scripted, 'scripted')}

++++
</fieldset>
++++`;
}

export function renderAsciiDoc(body, route, legacyOrigin, assets, { attributes = {}, localRoutes, transform, outline = false } = {}) {
  // Replace the Awestruct-only feedback include with a separate, static React component.
  const feedback = /^\s*'''\n\+\+\+\+\ninclude::_partials\/_feedback-footer\.html\[\]\n\+\+\+\+\s*$/m;
  const hasFeedback = feedback.test(body);
  let source = body.replace(feedback, '')
    .replace(/^\[pipeline\]\n(-{4,})\n([\s\S]*?)^\1$/gm, pipelineBlock);
  if (/^include::/m.test(source)) throw new Error(`Unsupported include in ${route}`);
  const options = {
    safe: 'secure',
    extension_registry: shortcutMacros,
    attributes: {
      'imagesdir': '/images@',
      'relfileprefix': '../',
      'outfilesuffix': '/',
      'idprefix': '',
      'idseparator': '-',
      'sectanchors': '',
      'linkattrs': '',
      'icons': 'font@',
      'notitle': '',
      ...attributes,
    },
  };
  const restoreLogger = process.env.SHOW_ASCIIDOCTOR_WARNINGS === '1' ? undefined : hideWarnings(asciidoc);
  let html, sectionOutline;
  try {
    if (outline) {
      const document = asciidoc.load(source, options);
      html = document.convert();
      sectionOutline = document.getConverter().convert(document, 'outline');
    } else html = asciidoc.convert(source, options);
  } finally {
    restoreLogger?.();
  }
  const fragment = parseFragment(html);
  function rewrite(node) {
    const attr = (name) => node.attrs?.find((item) => item.name === name);
    if (node.tagName === 'a' && attr('href')) {
      attr('href').value = linkTo(attr('href').value, route, legacyOrigin, localRoutes);
      if (attr('class')?.value.split(/\s+/).includes('anchor')) {
        node.attrs.push({ name: 'aria-label', value: 'Permalink to this section' });
      }
    }
    if (node.tagName === 'img') {
      const src = attr('src');
      if (src && !/^(?:\/\/|[a-z][a-z\d+.-]*:)/i.test(src.value)) {
        const url = new URL(src.value, productionOrigin + route);
        const path = decodeURIComponent(url.pathname.slice(1));
        if (!assets || route.startsWith('/blog/')) {
          src.value = linkTo(src.value, route, legacyOrigin);
        } else if (!/^(?:images|doc\/(?:book\/resources|developer\/security\/resources)|projects?|security|download)\//.test(path) || path.split(/[\\/]/).some((part) => part === '..')) {
          throw new Error(`Unsupported local image in ${route}: ${src.value}`);
        } else {
          assets.add(path);
          src.value = url.pathname + url.search + url.hash;
        }
      }
    }
    if (node.tagName === 'iframe') {
      node.attrs.push({ name: 'loading', value: 'lazy' }, { name: 'title', value: 'Jenkins Guided Tour video' });
    }
    for (const child of node.childNodes ?? []) rewrite(child);
  }
  rewrite(fragment);
  transform?.(fragment);
  return { html: serialize(fragment), hasFeedback, ...(outline && { outline: projectOutline(sectionOutline, fragment) }) };
}

export async function loadPages(contentDir, legacyOrigin) {
  const read = (path) => readFile(join(contentDir, path), 'utf8');
  const { chapters } = parse(await read('doc/book/_book.yml'));
  const handbook = await Promise.all(chapters.map(async (chapter) => {
    const source = `doc/book/${chapter}/index.adoc`;
    const { metadata, body } = splitFrontmatter(await read(source), source);
    const title = metadata.title ?? body.match(/^= (.+)$/m)?.[1];
    if (!title) throw new Error(`No handbook chapter title: ${source}`);
    return [routeFor(source), title];
  }));
  const assets = new Set(shellAssets);
  const pages = await Promise.all(sources.map(async (source) => {
    const route = routeFor(source);
    const { metadata, body } = splitFrontmatter(await read(source), source);
    if (metadata.layout !== 'documentation' || typeof metadata.title !== 'string') {
      throw new Error(`Expected a documentation page with a title: ${source}`);
    }
    return { route, source, metadata, ...renderAsciiDoc(body, route, legacyOrigin, assets) };
  }));
  const titles = new Map(pages.map(({ route, metadata }) => [route, metadata.title]));
  const tourRoutes = tour.map((step) => `/doc/pipeline/tour/${step}/`);
  return {
    pages,
    assets,
    nav: {
      handbook,
      tour: tourRoutes.map((route) => [route, titles.get(route)]),
    },
  };
}
