import { parse } from 'parse5';

export function describeHtml(html, parseOptions) {
  const result = {};
  const anchors = new Set();
  function visit(node) {
    const attr = Object.fromEntries((node.attrs || []).map(({ name, value }) => [name, value]));
    if (node.tagName === 'title') {
      result.title = node.childNodes.map((child) => child.value || '').join('').trim();
    }
    if (node.tagName === 'link' && attr.rel === 'canonical') result.canonical = attr.href;
    if (node.tagName === 'meta' && attr['http-equiv']?.toLowerCase() === 'refresh') {
      result.redirect = attr.content;
    }
    if (attr.id) anchors.add(attr.id);
    if (node.tagName === 'a' && attr.name) anchors.add(attr.name);
    for (const child of node.childNodes || []) visit(child);
  }
  visit(parse(html, parseOptions));
  return { ...result, anchors: [...anchors].sort() };
}
