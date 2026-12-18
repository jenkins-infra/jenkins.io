import { Marked } from 'marked';
import { parseFragment, serialize } from 'parse5';

const markdown = new Marked({ gfm: true, renderer: { html: () => '' } });

export function renderMarkdown(source, { base, headingOffset = 0 } = {}) {
  const fragment = parseFragment(markdown.parse(source));
  function visit(node) {
    if (/^h[1-6]$/.test(node.tagName)) {
      node.nodeName = node.tagName = `h${Math.min(6, Number(node.tagName[1]) + headingOffset)}`;
    }
    if (node.attrs) node.attrs = node.attrs.filter((attr) => {
      if (!['href', 'src'].includes(attr.name)) return true;
      if (attr.name === 'href' && attr.value.startsWith('#')) return true;
      const url = URL.parse(attr.value, base);
      if (!url || !['https:', 'http:', ...(attr.name === 'href' ? ['mailto:'] : [])].includes(url.protocol)) return false;
      attr.value = url.href;
      return true;
    });
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(fragment);
  return serialize(fragment);
}
