import { createWriteStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { parse as parseCsv } from 'csv-parse/sync';
import { stringify } from 'yaml';
import yauzl from 'yauzl';

const resources = [
  ['https://updates.jenkins.io/latestCore.txt', '_tmp/latestCore.txt'],
  ['https://updates.jenkins.io/stable/latestCore.txt', '_tmp/latestLTSCore.txt'],
  ['https://github.com/jenkinsci/pipeline-examples/archive/master.zip', '_tmp/pipeline-examples-master.zip', '_tmp/examples'],
  ['https://reports.jenkins.io/allAscii.zip', '_tmp/allAscii.zip', 'doc/pipeline/steps'],
  ['https://repo.jenkins-ci.org/api/search/versions?g=org.jenkins-ci.main&a=jenkins-core&repos=releases&v=?.*.1', '_data/_generated/lts_baselines.yml'],
  ['https://repo.jenkins-ci.org/api/search/versions?g=org.jenkins-ci.main&a=jenkins-core&repos=releases&v=?.*.?', '_data/_generated/lts_releases.yml'],
  ['https://updates.jenkins.io/update-center.actual.json', '_data/_generated/update_center.yml'],
  ['https://updates.jenkins.io/tiers.json', '_data/_generated/core_tiers.yml'],
  ['https://reports.jenkins.io/extension-indexer.zip', '_tmp/extension-indexer.zip', 'doc/developer/extensions'],
  ['https://raw.githubusercontent.com/jenkins-infra/jenkins-contribution-stats/main/data/honored_contributor.csv', '_data/indexpage/thank_you.yml'],
];
const maxDownload = 64 * 1024 * 1024;
const maxExpanded = 256 * 1024 * 1024;

async function download(url, request) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await request(url, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) {
        await response.body?.cancel();
        const error = new Error(`HTTP ${response.status}`);
        if (response.status < 500 && response.status !== 429) error.permanent = true;
        throw error;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > maxDownload) throw new RangeError('Download exceeds size limit');
        chunks.push(chunk);
      }
      return Buffer.concat(chunks, size);
    } catch (error) {
      if (attempt === 4 || error.permanent || error instanceof RangeError) throw error;
      await delay(1000);
    }
  }
}

export function contributorsYaml(text) {
  const clean = (value) => value.trim().replaceAll('"', '');
  const [headers, ...rows] = parseCsv(text, {
    bom: true, relax_quotes: true, skip_empty_lines: true,
  });
  return stringify(rows.map((row) =>
    Object.fromEntries(headers.map((key, i) => [clean(key), clean(row[i])]))));
}

export async function extractZip(data, directory) {
  const zip = await yauzl.fromBufferPromise(data, { strictFileNames: true });
  const names = new Set();
  let total = 0;
  try {
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName.replace(/\/$/, '');
      const mode = (entry.externalFileAttributes >>> 16) & 0o170000;
      const isDirectory = entry.fileName.endsWith('/');
      const key = name.normalize('NFC').toLowerCase();
      if (name.split('/').some((part) => !part || part === '.' || part === '..' || /[:\\\x00-\x1f]/.test(part))
          || (mode && mode !== (isDirectory ? 0o040000 : 0o100000)) || names.has(key)) {
        throw new Error(`Invalid ZIP entry: ${entry.fileName}`);
      }
      names.add(key);
      total += entry.uncompressedSize;
      if (total > maxExpanded || names.size > 20_000) throw new Error('ZIP exceeds extraction limits');
      const target = join(directory, name);
      await mkdir(isDirectory ? target : dirname(target), { recursive: true });
      if (!isDirectory) {
        await pipeline(await zip.openReadStreamPromise(entry), createWriteStream(target, { flags: 'wx' }));
      }
    }
  } finally {
    zip.close();
  }
}

async function publish(directory, destination) {
  await mkdir(destination, { recursive: true });
  if (!(await lstat(destination)).isDirectory()) throw new Error(`Expected a directory: ${destination}`);
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const from = join(directory, entry.name);
    const to = join(destination, entry.name);
    if (entry.isDirectory()) await publish(from, to);
    else await rename(from, to);
  }
}

export async function fetchExternalResources(contentDir, { request = fetch, inputs = resources } = {}) {
  await mkdir(contentDir, { recursive: true });
  if (!(await lstat(contentDir)).isDirectory()) throw new Error(`Expected a directory: ${contentDir}`);
  const work = await mkdtemp(join(contentDir, '.fetch-'));
  try {
    for (const [url, path, zipDestination] of inputs) {
      console.log(`Fetching ${path}`);
      try {
        const data = await download(url, request);
        const file = join(work, path);
        await mkdir(dirname(file), { recursive: true });
        if (zipDestination) await extractZip(data, join(work, zipDestination));
        const output = url.endsWith('.csv') ? contributorsYaml(data.toString('utf8'))
          : path.endsWith('.yml') ? stringify(JSON.parse(data.toString('utf8'))) : data;
        await writeFile(file, output);
      } catch (error) {
        throw new Error(`Could not fetch or process ${url}: ${error.message}`, { cause: error });
      }
    }
    await publish(work, contentDir);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (import.meta.main) await fetchExternalResources(resolve('content'));
