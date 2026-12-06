import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import sirv from 'sirv';

const [legacy, migration] = process.argv.slice(2);
if (!legacy || !migration) {
  throw new Error('Usage: node scripts/migration-preview.mjs LEGACY_SITE MIGRATION_DIR');
}

const notFound = await readFile(join(legacy, '404/index.html')).catch((error) => {
  if (error.code !== 'ENOENT') throw error;
  throw new Error(`Missing legacy output in ${resolve(legacy)}. Build it with make first.`, { cause: error });
});

const antora = join(migration, 'antora');
const [routeIndex, redirectIndex] = await Promise.all(
  ['routes.json', 'redirects.json'].map(async (file) =>
    JSON.parse(await readFile(join(antora, 'doc/lts', file), 'utf8'))),
);
const latest = routeIndex.lines.find(({ line }) => line === routeIndex.latest);
const retired = new Set(routeIndex.retiredLines);
const redirects = new Map(redirectIndex.redirects.map(({ from, to }) => [from, to]));
for (const { from, to } of redirectIndex.legacyCandidates) {
  if (/^\/doc\/(?:book|tutorials)\//.test(from)) redirects.set(from, to);
}

const sites = [antora, join(migration, 'react'), legacy];
const handlers = sites.map((site) => sirv(site, { dev: true, extensions: ['html'] }));

function missing(request, response) {
  response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
  response.end(request.method === 'HEAD' ? undefined : notFound);
}

async function getRedirect(pathname) {
  const directory = pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
  if (redirects.has(directory)) return redirects.get(directory);

  const version = /^\/doc\/lts\/(\d+\.\d+)(?:\.([0-9]+|x))?\/(.*)$/.exec(directory);
  if (version) {
    const [, line, patch, page] = version;
    const active = routeIndex.lines.find((entry) => entry.line === line);
    if (active && (patch === 'x' || active.patches.includes(`${line}.${patch}`))) {
      return active.routes[page] || active.home;
    }
    if (retired.has(line)) return latest.routes[page] || latest.home;
  }

  if (/^\/doc\/(?:book|tutorials)\//.test(directory)) {
    const file = await stat(join(legacy, decodeURI(directory), 'index.html')).catch((error) => {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    });
    if (file?.isFile()) return redirects.get(latest.home + directory.slice('/doc/'.length)) || latest.home;
  }
}

async function serve(request, response) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  const { pathname, search } = new URL(request.url, 'http://localhost');
  const destination = await getRedirect(pathname);
  if (destination) {
    const location = new URL(destination, 'http://localhost');
    const target = location.origin === 'http://localhost' ? location.pathname : location.origin + location.pathname;
    response.writeHead(302, { Location: target + (search || location.search) + location.hash }).end();
    return;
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
server.listen(Number(process.env.PORT ?? 4242), host, () => {
  console.log(`Migration preview: http://localhost:${server.address().port}`);
});
