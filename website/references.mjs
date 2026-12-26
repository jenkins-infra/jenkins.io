import { readFile, readdir } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { defaultTreeAdapter as tree, html } from 'parse5';
import { renderAsciiDoc, splitFrontmatter } from './content.mjs';

export const pipelineRoot = '/doc/pipeline/steps/';
export const extensionsRoot = '/doc/developer/extensions/';
const compare = (a, b) => a === b ? 0 : a < b ? -1 : 1;
const attr = (node, name) => node.attrs?.find((attribute) => attribute.name === name)?.value;
const text = (node) => node.value ?? node.childNodes?.map(text).join('') ?? '';

// The public JSON lists use the legacy filename sort (including the extension).
function referenceOrder(a, b) {
  const segments = (name) => (name.replaceAll('_', '').match(/[a-z\d]+/gi) ?? []).map((part) => {
    const leading = /^(\d+)([a-z]*)$/i.exec(part);
    if (leading) return [0, Number(leading[1]), leading[2]];
    const trailing = /^([a-z]+)(\d+)$/i.exec(part);
    return trailing ? [1, trailing[1], Number(trailing[2])] : [1, part, -1];
  });
  const left = segments(a);
  const right = segments(b);
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const result = compare(left[i][0], right[i][0]) || compare(left[i][1], right[i][1]) || compare(left[i][2], right[i][2]);
    if (result) return result;
  }
  return compare(left.length, right.length) || compare(a, b);
}

export function javadocLinks(body) {
  return body.replace(/(?<![A-Za-z\d\\-])(jenkinsdoc|staplerdoc):((?:[\w.-]+:){0,2})([\w.$]+)(#[^\s\[]+)?\[((?:\\.|[^\]])*)\]/g,
    (_, macro, scope, name, fragment = '', label) => {
      const segments = scope.split(':').filter(Boolean);
      const id = segments.at(-1);
      const path = macro === 'staplerdoc' ? 'component/stapler/' : id ? `${segments[0] === 'component' ? 'component' : 'plugin'}/${id}/` : '';
      const parts = name.split('.');
      const classIndex = parts.findIndex((part) => !/^[a-z]/.test(part));
      const classPath = classIndex > 0 ? `${parts.slice(0, classIndex).join('/')}/${parts.slice(classIndex).join('.')}.html` : (id || macro === 'staplerdoc') ? `${name}.html` : `byShortName/${name}`;
      return `link:https://javadoc.jenkins.io/${path}${classPath}${fragment.replaceAll('()', '--')}[${label || (id ? `${name} in ${id}` : name)}]`;
    });
}

const element = (name, attrs = []) => tree.createElement(name, html.NS.HTML, attrs);

function foldParameters(list) {
  if (!list.childNodes.some((node) => node.tagName === 'b' && /Nested/.test(text(node)))) return;
  for (const item of list.childNodes.filter((node) => node.tagName === 'li')) {
    const [label, ...content] = item.childNodes;
    if (!['code', 'span'].includes(label?.tagName) || !content.some((node) => node.tagName || text(node).trim())) continue;
    const disclosure = element('details');
    const summary = element('summary');
    tree.detachNode(label);
    tree.appendChild(summary, label);
    tree.appendChild(disclosure, summary);
    for (const node of content) {
      tree.detachNode(node);
      tree.appendChild(disclosure, node);
    }
    tree.appendChild(item, disclosure);
  }
}

export function renderReference(body, route, legacyOrigin, assets, localRoutes, pipeline) {
  const headings = [];
  const transform = (fragment) => {
    let dockerHeading;
    function visit(node) {
      if (/^h[23]$/.test(node.tagName ?? '') && attr(node, 'id')) {
        headings.push({ level: Number(node.tagName[1]), id: attr(node, 'id'), label: text(node).trim() });
        if (route === `${pipelineRoot}docker-plugin/` && attr(node, 'id') === 'dockernode-docker-node-experimental') dockerHeading = node;
      }
      for (const child of node.childNodes ?? []) visit(child);
      if (pipeline && node.tagName === 'ul') foldParameters(node);
    }
    visit(fragment);
    // Asciidoctor.js drops the emoji variation selector from this legacy permalink.
    if (dockerHeading) {
      tree.insertBefore(tree.getParentNode(dockerHeading),
        element('span', [{ name: 'id', value: 'dockernode-docker-node-\uFE0F-experimental' }]), dockerHeading);
    }
  };
  const rendered = renderAsciiDoc(pipeline ? body : javadocLinks(body), route, legacyOrigin, assets, {
    localRoutes, pluginLinks: true, transform,
  });
  return { ...rendered, headings };
}

export async function loadReferences(contentDir, legacyOrigin, assets) {
  const read = (source) => readFile(join(contentDir, source), 'utf8');
  async function sources(root, pipeline) {
    const base = root.slice(1, -1);
    const directory = join(contentDir, base);
    const files = await readdir(directory, { recursive: true, withFileTypes: true });
    return files.filter((entry) => entry.isFile() && /\.(?:ad|adoc)$/.test(entry.name))
      .map(({ parentPath, name }) => {
        const file = relative(directory, join(parentPath, name)).replaceAll(sep, '/');
        const stem = file.replace(/\.(?:ad|adoc)$/, '');
        return { source: `${base}/${file}`, file, stem, route: stem === 'index' ? root : `${root}${stem}/`, pipeline };
      })
      .sort((a, b) => referenceOrder(a.file, b.file));
  }
  const [steps, extensions] = await Promise.all([sources(pipelineRoot, true), sources(extensionsRoot, false)]);
  if (!steps.some(({ stem }) => stem === 'workflow-basic-steps') || !extensions.some(({ stem }) => stem === 'jenkins-core')
    || !extensions.some(({ stem }) => stem === 'index')) {
    throw new Error('Missing generated Pipeline Steps or developer extension reference sources. Run make fetch before building the site.');
  }
  const localRoutes = new Set([pipelineRoot, ...[...steps, ...extensions].map(({ route }) => route)]);
  async function page({ source, stem, route, pipeline }) {
    const { metadata, body } = splitFrontmatter(await read(source), source);
    if (metadata.layout !== (pipeline ? 'pipelinesteps' : 'developerextension')) {
      throw new Error(`Unexpected generated reference layout in ${source}`);
    }
    const extensionTitle = /^# (.+)$/m.exec(body)?.[1];
    const title = metadata.title ?? extensionTitle;
    if (typeof title !== 'string' || !title) throw new Error(`Missing generated reference title in ${source}`);
    const { html: referenceHtml, headings } = renderReference(body, route, legacyOrigin, assets, localRoutes, pipeline);
    return {
      route, source, metadata: { ...metadata, title, uneditable: true },
      kind: pipeline ? 'pipeline-reference' : 'extension-reference',
      html: referenceHtml, headings, stem, hasFeedback: pipeline,
    };
  }
  const stepPages = [];
  const extensionPages = [];
  for (const source of steps) stepPages.push(await page(source));
  for (const source of extensions) extensionPages.push(await page(source));
  const topSteps = stepPages.filter(({ stem }) => !stem.includes('/'));
  const indexSource = `${pipelineRoot.slice(1)}index.html.haml`;
  const { metadata } = splitFrontmatter(await read(indexSource), indexSource);
  const index = {
    route: pipelineRoot, source: indexSource, kind: 'pipeline-reference-index', metadata, hasFeedback: true,
    plugins: topSteps.map(({ route, metadata, headings }) => ({
      route, title: headings.find(({ level }) => level === 2)?.label || metadata.title,
      steps: headings.filter(({ level }) => level === 3),
    })).sort((a, b) => compare(a.title.toLowerCase(), b.title.toLowerCase())),
  };
  const contents = (pages) => `${JSON.stringify(pages.map(({ stem }) => basename(stem)))}\n`;
  return {
    pages: [index, ...stepPages, ...extensionPages],
    files: new Map([
      [`${pipelineRoot.slice(1)}contents.json`, contents(topSteps)],
      [`${extensionsRoot.slice(1)}contents.json`, contents(extensionPages.filter(({ stem }) => stem !== 'index'))],
    ]),
  };
}
