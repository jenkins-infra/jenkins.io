import { fork, spawn } from 'node:child_process';
import { watch } from 'node:fs';
import { join } from 'node:path';
import { buildTimer } from './build-timing.mjs';

export function terminateBuildTree(command, platform = process.platform) {
  if (!command?.pid) return;

  if (platform === 'win32') {
    const killer = spawn('taskkill', ['/pid', String(command.pid), '/t', '/f'], {
      stdio: 'ignore', windowsHide: true,
    });
    let fallbackUsed = false;
    const fallback = () => {
      if (fallbackUsed) return;
      fallbackUsed = true;
      command.kill('SIGTERM');
    };
    killer.once('error', fallback);
    killer.once('exit', (code) => { if (code !== 0) fallback(); });
    return;
  }

  const signalGroup = (signal) => {
    try {
      process.kill(-command.pid, signal);
    } catch (error) {
      if (error.code === 'ESRCH') return false;
      command.kill(signal);
    }
    return true;
  };

  if (!signalGroup('SIGTERM')) return;
  const forceStop = setTimeout(() => {
    try {
      process.kill(-command.pid, 0);
      process.kill(-command.pid, 'SIGKILL');
    } catch (error) {
      if (error.code === 'ESRCH') return;
      try {
        command.kill('SIGKILL');
      } catch (fallbackError) {
        if (fallbackError.code !== 'ESRCH') {
          console.error('Could not stop preview build process:', fallbackError.message);
        }
      }
    }
  }, 1000);
}

export function watchSite(buildDir, output, onBuild) {
  const clients = new Set();
  const staging = join(buildDir, 'development');
  let timer;
  let building = true;
  let pending = false;
  let closed = false;
  let child;
  let worker;
  let restartWorker = false;
  let reloadRenderer = false;

  async function build() {
    const timing = buildTimer('Preview');
    const change = { reloadRenderer };
    if (restartWorker) {
      worker?.kill();
      worker = undefined;
    }
    restartWorker = reloadRenderer = false;
    await new Promise((resolve, reject) => {
      const command = spawn('make', ['site-nginx', `BUILD_DIR=${buildDir}`, `STAGING_DIR=${staging}`,
        'STAGING_INDEXABLE=0'], {
        env: { ...process.env, MAKEFLAGS: '', USE_LOCAL_NODE: 'true' },
        detached: process.platform !== 'win32',
        stdio: 'inherit',
      });
      child = command;
      command.once('error', reject);
      command.once('exit', (code, signal) => code === 0 ? resolve() :
        reject(new Error(`Antora stage exited with status ${code ?? signal}`)));
    });
    child = undefined;
    if (closed) return;
    timing('Antora and nginx ready');
    if (!worker) {
      const next = fork(new URL('../website/build.mjs', import.meta.url), [
        '--build-dir', buildDir, '--output-dir', join(staging, 'react'), '--legacy-origin', 'local',
        '--release-history', join(buildDir, 'release-history.json'),
        '--lts-routes', join(staging, 'antora/doc/lts/routes.json'), '--preview-site', output,
      ]);
      worker = next;
      next.on('error', (error) => console.error('Preview worker:', error.message));
      next.once('exit', () => { if (worker === next) worker = undefined; });
      change.reloadRenderer = false;
    }
    const current = worker;
    await new Promise((resolve, reject) => {
      function finish(error) {
        current.off('message', onMessage);
        current.off('disconnect', onDisconnect);
        current.off('error', finish);
        if (error) reject(error);
        else resolve();
      }
      const onMessage = ({ ok }) => finish(ok ? undefined : new Error('React build failed'));
      const onDisconnect = () => finish(new Error('Preview worker disconnected'));
      current.once('message', onMessage);
      current.once('disconnect', onDisconnect);
      current.once('error', finish);
      current.send(change, (error) => { if (error) finish(error); });
    });
    if (closed) return;
    await onBuild();
    timing('site ready');
  }

  function idle() {
    child = undefined;
    building = false;
    if (pending && !closed) {
      pending = false;
      schedule();
    }
  }

  async function rebuild() {
    if (building) {
      pending = true;
      return;
    }
    building = true;
    console.log('Rebuilding the preview...');
    try {
      await build();
      for (const response of clients) response.write('event: reload\ndata: changed\n\n');
    } catch (error) {
      console.error('Preview rebuild failed:', error.message);
    } finally {
      idle();
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(rebuild, 350);
  }
  const watchers = ['content', 'website', 'antora', 'scripts'].map((root) =>
    watch(root, { recursive: true }, (_event, file) => {
      if (root === 'antora' && file?.startsWith('.work')) return;
      // Native Node imports are cached for the lifetime of the worker.
      if (root === 'scripts' || (root === 'website' && !/\.(?:jsx|css)$/.test(file ?? ''))) restartWorker = true;
      if (root === 'website' && file?.endsWith('.jsx')) reloadRenderer = true;
      schedule();
    }).on('error', (error) => console.error(`Could not watch ${root}:`, error.message)));
  const heartbeat = setInterval(() => {
    for (const response of clients) response.write(': keepalive\n\n');
  }, 15000);
  return {
    async start() {
      try {
        await build();
      } finally {
        idle();
      }
    },
    subscribe(response) {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      response.write(': connected\n\n');
      clients.add(response);
      response.on('close', () => clients.delete(response));
    },
    close() {
      closed = true;
      clearTimeout(timer);
      clearInterval(heartbeat);
      watchers.forEach((watcher) => watcher.close());
      for (const response of clients) response.end();
      terminateBuildTree(child);
      worker?.kill();
    },
  };
}
