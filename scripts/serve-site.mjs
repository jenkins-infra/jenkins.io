import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import sirv from 'sirv';
import { isSiteOutputMarker } from './assemble-site.mjs';
import { createLtsAliasResolver } from './lts-aliases.mjs';
import { resolveBlogTagAlias } from './blog-tag-aliases.mjs';
import { watchSite } from './site-watch.mjs';

const [mode, directory, buildDir] = process.argv.slice(2);
if (!mode || !directory) {
  throw new Error('Usage: node scripts/serve-site.mjs BASELINE_SITE RENDERER_DIR | --standalone SITE_DIR | --watch SITE_DIR BUILD_DIR');
}
const watching = mode === '--watch';
if (watching && !buildDir) throw new Error('--watch requires SITE_DIR and BUILD_DIR');
const standalone = watching || mode === '--standalone';
const react = standalone ? directory : join(directory, 'react');
const antora = standalone ? directory : join(directory, 'antora');

async function readSite() {
  const [notFound, routes, redirects] = await Promise.all([
    readFile(join(react, '404/index.html')),
    ...['routes.json', 'redirects.json'].map(async (file) =>
      JSON.parse(await readFile(join(antora, 'doc/lts', file), 'utf8'))),
  ]);
  return {
    notFound, resolveLtsAlias: createLtsAliasResolver(routes),
    redirects: new Map(redirects.redirects.map(({ from, to }) => [from, to])),
  };
}
let site;
const live = watching ? watchSite(buildDir, directory, async () => { site = await readSite(); }) : undefined;
if (!live) site = await readSite();

const sites = standalone ? [directory] : [antora, react, mode];
const handlers = sites.map((site) => sirv(site, { dev: true, extensions: ['html'] }));

function missing(request, response) {
  response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
  response.end(request.method === 'HEAD' ? undefined : site.notFound);
}

function getRedirect(pathname) {
  const directory = pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
  return site.redirects.get(directory) ?? site.resolveLtsAlias(pathname);
}

async function serve(request, response) {
  response.setHeader('X-Robots-Tag', 'noindex');
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  const { pathname, search } = new URL(request.url, 'http://localhost');
  if (live && pathname === '/__site_reload' && request.method === 'GET') {
    live.subscribe(response);
    return;
  }
  if (isSiteOutputMarker(decodeURIComponent(pathname).slice(1).toLowerCase())) {
    missing(request, response);
    return;
  }
  const tagAlias = resolveBlogTagAlias(pathname);
  const destination = tagAlias ?? getRedirect(pathname);
  if (destination) {
    const location = new URL(destination, 'http://localhost');
    const target = location.origin === 'http://localhost' ? location.pathname : location.origin + location.pathname;
    response.writeHead(tagAlias ? 301 : 302, { Location: target + (search || location.search) + location.hash }).end();
    return;
  }
  if (live && request.method === 'GET') {
    const path = decodeURI(pathname).slice(1);
    const candidates = path.endsWith('/') || !path ? [`${path}index.html`]
      : path.endsWith('.html') ? [path] : [`${path}/index.html`, `${path}.html`];
    if (!/[\\\x00-\x1f]/.test(path) && !path.split('/').some((part) => part === '.' || part === '..')) {
      for (const candidate of candidates) {
        const html = await readFile(join(directory, candidate), 'utf8').catch((error) => {
          if (!['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) throw error;
        });
        if (html === undefined) continue;
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(html.replace(/<\/body>/i, '<script>new EventSource("/__site_reload").addEventListener("reload", () => location.reload());</script></body>'));
        return;
      }
    }
  }
  let index = 0;
  const siteHandlers = pathname.startsWith('/doc/lts/') ? handlers.slice(0, 1) : handlers;
  function next() {
    const handler = siteHandlers[index++];
    if (handler) {
      handler(request, response, next);
    } else {
      missing(request, response);
    }
  }
  next();
}

const server = createServer((request, response) => {
  serve(request, response).catch((error) => {
    if (error instanceof URIError) {
      response.writeHead(400).end();
      return;
    }
    console.error(error);
    response.writeHead(500).end();
  });
});

const host = process.env.LISTEN === 'container' ? '0.0.0.0' : '127.0.0.1';
let stopping = false;
if (live) {
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => {
    stopping = true;
    process.exitCode = signal === 'SIGINT' ? 130 : 143;
    live.close();
    if (server.listening) server.close();
  });
  try {
    await live.start();
  } catch (error) {
    live.close();
    if (!stopping) throw error;
  }
}
if (!stopping) {
  server.listen(Number(process.env.PORT ?? 4242), host, () => {
    console.log(`Site preview: http://localhost:${server.address().port}`);
  });
}
