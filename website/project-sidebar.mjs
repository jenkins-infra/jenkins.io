import { parseFragment } from 'parse5';

const layouts = new Set(['project', 'sig', 'gsodproject', 'gsocproject', 'gsocproject2', 'gsocproject3', 'gsocprojectidea']);

export const hasProjectSidebar = ({ layout }) => layouts.has(layout);

const attr = (node, name) => node.attrs?.find((item) => item.name === name)?.value;
const text = (node) => node.nodeName === '#text' ? node.value : (node.childNodes ?? []).map(text).join('');

export function projectOutline(outline, article) {
  // Asciidoctor returns an Opal nil object for documents without sections.
  if (typeof outline !== 'string') return [];
  const ids = new Set();
  function collectIds(node) {
    const id = attr(node, 'id');
    if (id) ids.add(id);
    for (const child of node.childNodes ?? []) collectIds(child);
  }
  collectIds(article);
  function entries(list) {
    return (list?.childNodes ?? []).filter((item) => item.tagName === 'li').flatMap((item) => {
      const link = item.childNodes.find((node) => node.tagName === 'a');
      const id = link && attr(link, 'href')?.slice(1);
      const children = entries(item.childNodes.find((node) => node.tagName === 'ul'));
      return ids.has(id) ? [{ id, title: text(link).trim(), children }] : children;
    });
  }
  return entries(parseFragment(outline).childNodes.find((node) => node.tagName === 'ul'));
}

const asIs = (value) => value;
const under = (base) => (value) => /^https?:/.test(value) ? value : base + value;
const connectLinks = [
  ['Mailing list', { googlegroup: under('https://groups.google.com/g/'), mailinglist: asIs }],
  ['Chat', {
    gitter: under('https://app.gitter.im/#/room/#'),
    matrix: (room) => `https://matrix.to/#/${/^[#!]/.test(room) ? '' : '#'}${room}`,
    chat: asIs,
  }],
  ['GitHub', { github: under('https://github.com/') }],
  ['Meetings', { meetings: asIs }],
  ['Forum', { forum: under('https://community.jenkins.io/c/contributing/') }],
];

// Each kind of link comes from the page, else its project, else its SIG. GSoC layouts belong to the gsoc project.
function connect({ layout, links, project, sig }, pages) {
  const parent = pages.get(`/projects/${project ?? (layout.startsWith('gsoc') && 'gsoc')}/`)?.metadata;
  const group = pages.get(`/sigs/${sig ?? parent?.sig}/`)?.metadata;
  const sources = [links, parent?.links, group?.links];
  return connectLinks.flatMap(([label, urls]) => {
    for (const source of sources) {
      for (const [key, url] of Object.entries(urls)) {
        if (source?.[key]) return { label, href: url(source[key]) };
      }
    }
    return [];
  });
}

export function projectSidebar(page, posts, pages) {
  if (page.redirect || !hasProjectSidebar(page.metadata)) return;
  const { tags, noblogs, layout, showGoogleDoc, links } = page.metadata;
  const wanted = new Set(Array.isArray(tags) ? tags : (tags ?? '').split(',').map((value) => value.trim()).filter(Boolean));
  const recent = noblogs ? [] : posts.filter((post) => tags == null || post.tags.some(({ name }) => wanted.has(name))).slice(0, 10);
  const outline = layout === 'gsodproject' && showGoogleDoc && links?.draft ? [] : page.outline ?? [];
  const connections = connect(page.metadata, pages);
  if (outline.length || connections.length || recent.length) return { outline, connections, recent };
}
