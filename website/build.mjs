import { lstat, mkdir, readdir, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build, createServer } from 'vite';
import { compile } from 'sass';
import { asciidocIconAssets } from '../scripts/asciidoc-icon-assets.mjs';
import { linkTo, loadPages, productionOrigin } from './content.mjs';
import { loadBlog } from './blog.mjs';
import { loadHome } from './home.mjs';
import { loadPublicFiles } from './public-files.mjs';
import { loadProjects } from './projects.mjs';
import { loadReleases, loadWarChecksum } from './releases.mjs';
import { loadSecurity } from './security.mjs';
import { loadUpgradeGuide } from './upgrade-guide.mjs';
import { loadLegacyRedirects } from './legacy-redirects.mjs';
import { loadReferences } from './references.mjs';
import { collectStaticAssets, loadVendorAssets } from './static-assets.mjs';
import { loadAuthoredPages } from './authored-pages.mjs';
import { loadCommunity } from './community.mjs';
import { loadCompatibilityPages } from './compatibility-pages.mjs';
import { blogTagAliases } from '../scripts/blog-tag-aliases.mjs';
import { projectSidebar } from './project-sidebar.mjs';
import { assembleSite } from '../scripts/assemble-site.mjs';
import { buildTimer } from '../scripts/build-timing.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const repo = resolve(root, '..');
const contentDir = join(repo, 'content');
const scopeFile = '_react-preview/routes.json';
function pageFile(route) {
  if (route === '/') return 'index.html';
  if (route === '/authors/') return 'authors/index.html';
  const path = decodeURIComponent(route.slice(1));
  if (!route.startsWith('/') || !/^(?:doc|blog|download|changelog(?:-stable|-old|-stable-old|-preview|\.html)?|security|projects?|content|node|redirect|participate|infra|pipeline|events|sigs|solutions|s|404|100k|account|chat|conduct|donate|event-calendar|friend|jenkins-20-proposals|merchandise|mit-license|press|support|welcome|2\.0|artwork|awards|books|images\/jams\/ToulouseJam\/README|license|mailing-lists|plugins|stable-rc|template|templates)\//.test(path)
      || /[\\\x00-\x1f]|\/\//.test(path) || path.split('/').some((part) => part === '.' || part === '..')
      || !(path.endsWith('/') || path.endsWith('.html'))) throw new Error(`Invalid React route: ${route}`);
  return path.endsWith('/') ? `${path}index.html` : path;
}
function checkAsset(path) {
  if (typeof path !== 'string' || /[\\\x00-\x1f]/.test(path)
      || path.split('/').some((part) => !part || part === '.' || part === '..')
      || !/^(?:[\w.-]+\.(?:ico|pdf|png|svg|webmanifest|xml|rss)|\.well-known\/security\.txt|doc\/(?:pipeline\/steps|developer\/extensions)\/contents\.json|(?:_react-preview|assets\/bower|css|files|fonts|images|js|sites|verifications|stylesheets|doc\/(?:book\/resources|developer\/security\/resources|tutorials\/kubernetes)|changelog(?:-stable)?|security|projects?|download)\/.+)$/.test(path)
      || path.endsWith('.html')) throw new Error(`Unexpected React asset: ${path}`);
}
const { values } = parseArgs({
  options: {
    'build-dir': { type: 'string', default: 'build' },
    'output-dir': { type: 'string' },
    'legacy-origin': { type: 'string', default: productionOrigin },
    'release-history': { type: 'string' },
    'lts-routes': { type: 'string' },
    indexable: { type: 'boolean' },
    'preview-site': { type: 'string' },
    help: { type: 'boolean' },
  },
});

if (values.help) {
  console.log(`Usage: node website/build.mjs [--build-dir build] [--output-dir DIR] [--legacy-origin ${productionOrigin}|local] [--indexable]
Output defaults to BUILD_DIR/react and must be a dedicated subdirectory of BUILD_DIR.
The build root must be inside the checkout, separate from source trees and _site.
Use --legacy-origin local when a combined preview supplies the other routes.`);
  process.exit(0);
}

const buildDir = resolve(values['build-dir']);
const output = values['output-dir'] ? resolve(values['output-dir']) : join(buildDir, 'react');
const buildParts = relative(repo, buildDir).toLowerCase().split(sep);
const outputParts = relative(buildDir, output).toLowerCase().split(sep);
if (!buildParts[0] || ['..', 'content', 'website', '.git', 'node_modules'].includes(buildParts[0])
  || !outputParts[0] || outputParts[0] === '..' || [...buildParts, ...outputParts].includes('_site')) {
  throw new Error('Choose a dedicated preview directory under the build root, separate from sources and _site.');
}

let legacyOrigin = '';
if (values['legacy-origin'] !== 'local') {
  const url = new URL(values['legacy-origin']);
  if (!['http:', 'https:'].includes(url.protocol) || url.href !== `${url.origin}/`) {
    throw new Error('--legacy-origin must be an HTTP(S) origin or local.');
  }
  legacyOrigin = url.origin;
}

async function statIfPresent(path) {
  return lstat(path).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
}

async function checkPath(path, isFile = false) {
  let current = repo;
  const parts = relative(repo, path).split(sep);
  for (const [index, part] of parts.entries()) {
    current = join(current, part);
    const stat = await statIfPresent(current);
    if (!stat) return;
    const finalFile = isFile && index === parts.length - 1;
    if (finalFile ? !stat.isFile() || stat.nlink > 1 : !stat.isDirectory()) {
      throw new Error(`Unexpected file, directory, or link in preview output: ${current}`);
    }
  }
}

async function startRenderer() {
  return createServer({
    root,
    configFile: false,
    publicDir: false,
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
  });
}

async function buildWebsite(render) {
  const timing = buildTimer('React');
  await checkPath(output);
  const priorFiles = new Set();
  if (await statIfPresent(output) && (await readdir(output)).length) {
    const marker = join(output, scopeFile);
    await checkPath(marker, true);
    const old = await statIfPresent(marker) && JSON.parse(await readFile(marker, 'utf8'));
    if (old?.renderer !== 'react' || !Array.isArray(old.routes)) {
      throw new Error(`Refusing to write into a non-preview directory: ${output}`);
    }
    for (const { route } of old.routes) {
      priorFiles.add(pageFile(route));
    }
    for (const path of old.assets ?? []) {
      checkAsset(path);
      priorFiles.add(path);
    }
  }

  const { pages, nav, assets } = await loadPages(contentDir, legacyOrigin);
  const authored = await loadAuthoredPages(contentDir, legacyOrigin, assets);
  pages.push(...authored.pages);
  nav.developer = authored.developer;
  const blog = await loadBlog(contentDir, legacyOrigin, assets, authored.pages);
  pages.push(...blog.pages);
  pages.push(...await loadCommunity(contentDir, authored.pages, blog));
  pages.push(...await loadCompatibilityPages(contentDir, authored.pages, legacyOrigin, assets));
  pages.push(await loadHome(contentDir, assets, blog.pages));
  const [projects, releases, security, references] = await Promise.all([
    loadProjects(contentDir, legacyOrigin, assets),
    loadReleases(contentDir, legacyOrigin, assets, {
      checksumFor: (version) => loadWarChecksum(version, { cacheDir: join(buildDir, 'war-checksums') }),
    }),
    loadSecurity(contentDir, legacyOrigin, assets),
    loadReferences(contentDir, legacyOrigin, assets),
  ]);
  const sections = [projects, releases, security, references];
  nav.javadocVersions = [...new Map(releases.ltsEntries.slice(0, 9).reverse()
    .map(({ version }) => [version.split('.').slice(0, 2).join('.'), version])).values()].reverse();
  for (const section of sections) pages.push(...section.pages);
  const [guides, legacyRedirects] = await Promise.all([
    loadUpgradeGuide(contentDir, legacyOrigin, assets, releases.stableVersion),
    loadLegacyRedirects(contentDir),
  ]);
  pages.push(...guides, ...legacyRedirects);
  const pagesByRoute = new Map(pages.map((page) => [page.route, page]));
  for (const page of pages) {
    const sidebar = projectSidebar(page, blog.posts, pagesByRoute);
    if (sidebar) page.projectSidebar = sidebar;
  }
  const publicFiles = await loadPublicFiles(contentDir, pages, {
    releaseHistory: values['release-history'], ltsRoutes: values['lts-routes'],
  });
  timing('load content');
  const stylePath = '_react-preview/docs.css';
  const bundle = await build({
    root,
    configFile: false,
    publicDir: false,
    build: {
      write: false,
      rollupOptions: {
        input: join(root, 'docs.css'),
        output: { assetFileNames: '_react-preview/[name][extname]' },
      },
    },
    logLevel: 'warn',
  });
  const styles = bundle.output.find((item) => item.type === 'asset' && item.fileName === stylePath);
  if (!styles) throw new Error('Vite did not emit the preview stylesheet.');
  const files = new Map();
  function addFile(path, data) {
    if (files.has(path)) throw new Error(`Duplicate React output: ${path}`);
    files.set(path, data);
  }
  const releaseActions = await readFile(join(root, 'release-actions.mjs'));
  const siteShell = await readFile(join(repo, 'scripts/site-shell.mjs'));
  const legacyStyles = compile(join(contentDir, 'stylesheets/styles.scss'), { silenceDeprecations: ['import'] });
  const iconFiles = await Promise.all(asciidocIconAssets.map(async (path) =>
    [`_react-preview/${path}`, await readFile(join(contentDir, path))]));
  await collectStaticAssets(contentDir, assets);
  const vendorAssets = await loadVendorAssets(join(repo, 'node_modules'));
  timing('bundle styles and collect assets');
  for (const [path, data] of [[stylePath, styles.source], ['_react-preview/release-actions.mjs', releaseActions],
    ['_react-preview/site-shell.mjs', siteShell],
    ['_react-preview/legacy-redirect-client.mjs', await readFile(join(root, 'legacy-redirect-client.mjs'))],
    ['_react-preview/reference-filter.mjs', await readFile(join(root, 'reference-filter.mjs'))],
    ['_react-preview/code-copy.mjs', await readFile(join(repo, 'scripts/code-copy.mjs'))],
    ['_react-preview/code-copy.css', await readFile(join(repo, 'scripts/code-copy.css'))],
    ['_react-preview/styles.css', legacyStyles.css],
    ['stylesheets/styles.css', legacyStyles.css],
    ['_react-preview/home-carousel.mjs', await readFile(join(root, 'home-carousel.mjs'))],
    ['_react-preview/blog-controls.mjs', await readFile(join(root, 'blog-controls.mjs'))],
    ['_react-preview/community-controls.mjs', await readFile(join(root, 'community-controls.mjs'))],
    ['_react-preview/issue-chooser.mjs', await readFile(join(root, 'issue-chooser.mjs'))],
    ...iconFiles, ...vendorAssets, ...blog.files, ...publicFiles, ...sections.flatMap(({ files }) => [...files])]) {
    checkAsset(path);
    addFile(path, data);
  }
  const assetPaths = new Set(files.keys());
  for (const path of assets) {
    checkAsset(path);
    if (!assetPaths.has(path)) addFile(path, await readFile(join(contentDir, path)));
    assetPaths.add(path);
  }

  const published = new Set(pages.map(({ route }) => route));
  for (const [from, to] of blogTagAliases) {
    if (published.has(from) || !published.has(to)) throw new Error(`Invalid legacy tag redirect: ${from} → ${to}`);
  }
  function hrefFor(href, route) {
    if (/^(?:#|\?|\/\/|[a-z][a-z\d+.-]*:)/i.test(href)) return href;
    const { pathname, search, hash } = new URL(href, productionOrigin + route);
    const directory = pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
    if (published.has(pathname)) return pathname + search + hash;
    if (published.has(directory)) return directory + search + hash;
    if (assetPaths.has(decodeURIComponent(pathname.slice(1)))) return pathname + search + hash;
    return linkTo(href, route, legacyOrigin);
  }

  const { renderPage } = await render();
  for (const page of pages) {
    const path = pageFile(page.route);
    addFile(path, renderPage({
      page, nav, stylePath, indexable: values.indexable,
      hrefFor: (href) => hrefFor(href, page.route),
      canonical: productionOrigin + page.route,
    }));
  }
  timing('render HTML');
  files.set(scopeFile, `${JSON.stringify({
    renderer: 'react',
    routes: pages.map(({ route, source, redirect }) => ({
      route, ...(source && { source: `content/${source}` }), ...(redirect && { redirect }),
    })),
    assets: [...assetPaths].sort(),
  }, null, 2)}\n`);

  const stale = [];
  async function checkOwnership(directory) {
    if (!(await statIfPresent(directory))) return;
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      const key = relative(output, path).replaceAll(sep, '/');
      if (entry.isDirectory()) await checkOwnership(path);
      else if (!files.has(key)) {
        if (!priorFiles.has(key)) throw new Error(`Unexpected file in preview: ${path}. Use an empty output directory.`);
        await checkPath(path, true);
        stale.push(path);
      }
    }
  }

  await checkOwnership(output);
  for (const path of files.keys()) await checkPath(join(output, path), true);
  // Remove stale paths before writes in case an archive's spelling changed on a case-insensitive filesystem.
  for (const path of stale) await unlink(path);
  for (const path of stale) {
    for (let directory = dirname(path); directory !== output; directory = dirname(directory)) {
      try {
        await rmdir(directory);
      } catch (error) {
        if (error.code === 'ENOTEMPTY') break;
        if (error.code !== 'ENOENT') throw error;
      }
    }
  }
  for (const [path, data] of files) {
    if (path === scopeFile) continue;
    const destination = join(output, path);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, data);
  }
  await writeFile(join(output, scopeFile), files.get(scopeFile));
  timing('write output');
  console.log(`React preview: ${pages.length} pages (${blog.pages.length} blog routes) → ${relative(repo, output)}`);
}

let vite;
async function generate({ reloadRenderer = false } = {}) {
  if (reloadRenderer && vite) {
    await vite.close();
    vite = undefined;
  }
  await buildWebsite(async () => {
    vite ??= await startRenderer();
    return vite.ssrLoadModule('/layout.jsx');
  });
}

if (values['preview-site'] && process.send) {
  process.on('message', async (change) => {
    try {
      await generate(change);
      const timing = buildTimer('Assembly');
      await assembleSite(dirname(output), values['preview-site']);
      timing('publish preview');
      process.send({ ok: true });
    } catch (error) {
      console.error(error);
      process.send({ ok: false });
    }
  });
  process.on('disconnect', async () => { await vite?.close(); });
} else {
  try {
    await generate();
  } finally {
    await vite?.close();
  }
}
