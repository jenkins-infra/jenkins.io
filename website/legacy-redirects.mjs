import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { productionOrigin, splitFrontmatter } from './content.mjs';

export function validateTarget(target, source) {
  if (typeof target !== 'string' || !/^(?:https?:\/\/|\/(?!\/))/.test(target) || /[\\\x00-\x20]/.test(target)
      || !URL.canParse(target, productionOrigin)) {
    throw new Error(`Invalid redirect destination in ${source}: ${target}`);
  }
  return target;
}

export async function loadLegacyRedirects(contentDir) {
  const pages = [];
  for (const family of ['content', 'node', 'redirect']) {
    const files = await readdir(join(contentDir, family), { recursive: true, withFileTypes: true });
    const paths = files.filter((file) => file.isFile() && /\.(?:adoc|html(?:\.haml)?)$/.test(file.name))
      .map(({ parentPath, name }) => join(parentPath, name)).sort();
    for (const path of paths) {
      const source = relative(contentDir, path).replaceAll(sep, '/');
      const { metadata, body } = splitFrontmatter(await readFile(path, 'utf8'), source);
      if (metadata.layout !== 'redirect' || body.trim()) throw new Error(`Expected a legacy redirect in ${source}`);
      const localized = Object.entries(metadata.localized_urls ?? {}).map(([language, target]) => {
        if (!/^[a-z]{2,3}(?:-[a-z0-9]+)*$/i.test(language)) throw new Error(`Invalid redirect language in ${source}: ${language}`);
        return [language.toLowerCase(), validateTarget(target, source)];
      });
      pages.push({
        route: `/${source.replace(/\.(?:adoc|html(?:\.haml)?)$/, '').replace(/\/index$/, '')}/`,
        source, metadata: { title: 'Page moved' }, kind: 'legacy-redirect',
        redirect: validateTarget(metadata.redirect_url, source), localized,
      });
    }
  }
  return pages;
}
