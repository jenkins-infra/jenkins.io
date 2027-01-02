import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { buildTimer } from './build-timing.mjs';

const siteOutputMarker = '.jenkins-site-output.json';
const outputMarkers = [siteOutputMarker, '.jenkins-migration-output.json'];
const antoraMarker = '.jenkins-antora-output';
const reactMarker = '_react-preview/routes.json';
const outputRecovery = 'Move the existing output directory aside or choose a new output directory.';

export const isSiteOutputMarker = (path) => outputMarkers.includes(path);

async function* inventory(root, { prefix = '', existingOutput = false } = {}) {
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const path = `${prefix}${entry.name}`;
    if (!entry.isFile() && !entry.isDirectory()) {
      const recovery = existingOutput ? `. ${outputRecovery}` : '';
      throw new Error(`Unexpected link or special file: ${join(root, path)}${recovery}`);
    }
    if (entry.isDirectory()) {
      yield { path, directory: true };
      yield* inventory(root, { prefix: `${path}/`, existingOutput });
    } else {
      yield { path, directory: false };
    }
  }
}

async function checkOwned(output) {
  const stat = await lstat(output).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!stat) return false;
  if (!stat.isDirectory()) throw new Error(`Not a staging directory: ${output}`);
  const paths = [];
  for await (const { path, directory } of inventory(output, { existingOutput: true })) paths.push(directory ? `${path}/` : path);
  if (!paths.length) return true;
  const marker = outputMarkers.find((name) => paths.includes(name));
  const manifest = marker && JSON.parse(await readFile(join(output, marker), 'utf8'));
  const owned = new Set(Array.isArray(manifest?.paths) ? manifest.paths : []);
  if (manifest?.schema !== 1 || !Array.isArray(manifest.paths)
      || paths.some((path) => path !== marker && !owned.has(path))) {
    throw new Error(`Refusing to replace unowned staging output: ${output}. ${outputRecovery}`);
  }
  return true;
}

export async function assembleSite(directory, destination) {
  const root = resolve(directory);
  if (await realpath(root) !== root) throw new Error(`Staging root traverses a symlink: ${root}`);
  const output = destination ? resolve(destination) : join(root, 'site');
  if (destination) {
    const within = (parent, child) => child === parent || child.startsWith(`${parent}${sep}`);
    const repo = resolve(import.meta.dirname, '..');
    if (within(output, root) || within(root, output) || within(output, repo)
        || ['.git', 'content', 'website', 'scripts', 'antora', 'node_modules'].includes(relative(repo, output).split(sep)[0])) {
      throw new Error(`Choose an output directory separate from the sources and renderer artifacts: ${output}`);
    }
    let ancestor = dirname(output);
    while (!(await lstat(ancestor).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    }))) ancestor = dirname(ancestor);
    if (await realpath(ancestor) !== ancestor) throw new Error(`Output traverses a symlink: ${ancestor}`);
    await mkdir(dirname(output), { recursive: true });
  }
  const inputs = new Map();
  for (const [renderer, ownership] of [['antora', antoraMarker], ['react', reactMarker]]) {
    const source = join(root, renderer);
    if (!(await lstat(source)).isDirectory()) throw new Error(`Not a renderer directory: ${source}`);
    let owned = false;
    for await (const { path, directory } of inventory(source)) {
      if (path === ownership && !directory) {
        const value = await readFile(join(source, path), 'utf8');
        owned = renderer === 'antora' ? value === 'Jenkins Antora LTS\n' : JSON.parse(value).renderer === 'react';
        continue;
      }
      const key = path.normalize('NFC').toLowerCase();
      const prior = inputs.get(key);
      if (isSiteOutputMarker(key) || (prior && !(directory && prior.directory && prior.path === path))) {
        throw new Error(`Output collision: ${renderer}/${path} conflicts with ${prior ? `${prior.renderer}/${prior.path}` : key}`);
      }
      if (!prior) inputs.set(key, { source, renderer, path, directory });
    }
    if (!owned) throw new Error(`Missing renderer ownership marker: ${source}`);
  }
  for (const [path, renderer] of [
    ['index.html', 'react'], ['404/index.html', 'react'],
    ['doc/lts/routes.json', 'antora'], ['doc/lts/redirects.json', 'antora'],
  ]) {
    const entry = inputs.get(path);
    if (entry?.renderer !== renderer || entry.directory || entry.path !== path) {
      throw new Error(`Missing required ${renderer} output: ${path}`);
    }
  }
  await checkOwned(output);
  const work = await mkdtemp(join(dirname(output), '.assemble-'));
  const next = join(work, 'next');
  const previous = join(work, 'previous');
  let keepBackup = false;
  try {
    await mkdir(next);
    const paths = [];
    const copies = [];
    for (const { source, path, directory } of inputs.values()) {
      const target = join(next, path);
      if (directory) await mkdir(target);
      else copies.push([join(source, path), target]);
      paths.push(directory ? `${path}/` : path);
    }
    for (let index = 0; index < copies.length; index += 16) {
      const results = await Promise.allSettled(copies.slice(index, index + 16).map(([source, target]) =>
        copyFile(source, target, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE)));
      const failure = results.find(({ status }) => status === 'rejected');
      if (failure) throw failure.reason;
    }
    await writeFile(join(next, siteOutputMarker), `${JSON.stringify({ schema: 1, paths: paths.sort() })}\n`);
    const existing = await checkOwned(output);
    if (existing) await rename(output, previous);
    try {
      await rename(next, output);
    } catch (error) {
      if (existing) {
        try {
          await rename(previous, output);
        } catch (restoreError) {
          keepBackup = true;
          throw new AggregateError([error, restoreError], `Could not replace staging output; backup kept at ${previous}`);
        }
      }
      throw error;
    }
    return { output, files: paths.filter((path) => !path.endsWith('/')).length };
  } finally {
    if (!keepBackup) await rm(work, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const timing = buildTimer('Assembly');
  const [directory, destination] = process.argv.slice(2);
  if (!directory) throw new Error('Usage: node scripts/assemble-site.mjs RENDERER_DIR [OUTPUT_DIR]');
  const { output, files } = await assembleSite(directory, destination);
  timing('publish site');
  console.log(`Assembled ${files} static files in ${output}`);
}
