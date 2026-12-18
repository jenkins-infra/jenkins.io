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

export function projectSidebar(page, posts) {
  if (page.redirect || !hasProjectSidebar(page.metadata)) return;
  const { tags, noblogs, layout, showGoogleDoc, links } = page.metadata;
  const wanted = new Set(Array.isArray(tags) ? tags : (tags ?? '').split(',').map((value) => value.trim()).filter(Boolean));
  const recent = noblogs ? [] : posts.filter((post) => tags == null || post.tags.some(({ name }) => wanted.has(name))).slice(0, 10);
  const outline = layout === 'gsodproject' && showGoogleDoc && links?.draft ? [] : page.outline ?? [];
  if (outline.length || recent.length) return { outline, recent };
}
