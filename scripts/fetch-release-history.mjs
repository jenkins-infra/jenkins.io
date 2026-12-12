import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const [destination] = process.argv.slice(2);
if (!destination) throw new Error('Usage: node scripts/fetch-release-history.mjs OUTPUT_FILE');
const url = 'https://updates.jenkins.io/release-history.json';
const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
const data = await response.json();
if (!Array.isArray(data.releaseHistory) || !data.releaseHistory.length) throw new Error(`${url}: empty release history`);
const temporary = `${destination}.${process.pid}.tmp`;
await mkdir(dirname(destination), { recursive: true });
try {
  await writeFile(temporary, JSON.stringify(data));
  await rename(temporary, destination);
} finally {
  await rm(temporary, { force: true });
}
