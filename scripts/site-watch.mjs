import { spawn } from 'node:child_process';
import { watch } from 'node:fs';

export function watchSite(buildDir, output, onBuild) {
  const clients = new Set();
  let timer;
  let building = false;
  let pending = false;
  let child;
  async function rebuild() {
    if (building) {
      pending = true;
      return;
    }
    building = true;
    console.log('Rebuilding the preview...');
    try {
      await new Promise((resolve, reject) => {
        child = spawn('make', ['real_generate', `BUILD_DIR=${buildDir}`, `OUTPUT_DIR=${output}`,
          `SITE_WORK_DIR=${buildDir}/development`, 'INDEXABLE=0'], {
          env: { ...process.env, MAKEFLAGS: '', USE_LOCAL_NODE: 'true' },
          stdio: 'inherit',
        });
        child.once('error', reject);
        child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`Build exited with status ${code}`)));
      });
      await onBuild();
      for (const response of clients) response.write('event: reload\ndata: changed\n\n');
    } catch (error) {
      console.error('Preview rebuild failed:', error.message);
    } finally {
      child = undefined;
      building = false;
      if (pending) {
        pending = false;
        schedule();
      }
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(rebuild, 350);
  }
  const watchers = ['content', 'website', 'antora', 'scripts'].map((root) =>
    watch(root, { recursive: true }, (_event, file) => {
      if (!file || !file.startsWith('.work')) schedule();
    }).on('error', (error) => console.error(`Could not watch ${root}:`, error.message)));
  const heartbeat = setInterval(() => {
    for (const response of clients) response.write(': keepalive\n\n');
  }, 15000);
  return {
    subscribe(response) {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      response.write(': connected\n\n');
      clients.add(response);
      response.on('close', () => clients.delete(response));
    },
    close() {
      clearTimeout(timer);
      clearInterval(heartbeat);
      watchers.forEach((watcher) => watcher.close());
      for (const response of clients) response.end();
      child?.kill();
    },
  };
}
