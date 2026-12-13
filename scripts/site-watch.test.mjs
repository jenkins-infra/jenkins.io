import assert from 'node:assert/strict';
import { once } from 'node:events';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { terminateBuildTree } from './site-watch.mjs';

test('terminates the detached build process group and escalates if descendants remain', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = [];
  t.mock.method(process, 'kill', (pid, signal) => {
    calls.push([pid, signal]);
    return true;
  });

  terminateBuildTree({ pid: 4321, kill: () => assert.fail('should signal the group') }, 'darwin');
  assert.deepEqual(calls, [[-4321, 'SIGTERM']]);

  t.mock.timers.tick(1000);
  assert.deepEqual(calls, [[-4321, 'SIGTERM'], [-4321, 0], [-4321, 'SIGKILL']]);
});

test('does nothing when spawn failed before a process was created', (t) => {
  t.mock.method(process, 'kill', () => assert.fail('no process group exists'));
  terminateBuildTree({ pid: undefined, kill: () => assert.fail('no process exists') }, 'linux');
  terminateBuildTree(undefined, 'linux');
});

test('does not signal a process group that already exited', (t) => {
  const calls = [];
  t.mock.method(process, 'kill', (pid, signal) => {
    calls.push([pid, signal]);
    const error = new Error('No such process');
    error.code = 'ESRCH';
    throw error;
  });

  terminateBuildTree({ pid: 4321, kill: () => assert.fail('group has already exited') }, 'linux');
  assert.deepEqual(calls, [[-4321, 'SIGTERM']]);
});

test('falls back to the child handle when process-group signaling is denied', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = [];
  const child = { pid: 4321, kill: (signal) => calls.push(signal) };
  t.mock.method(process, 'kill', () => {
    const error = new Error('Operation not permitted');
    error.code = 'EPERM';
    throw error;
  });

  terminateBuildTree(child, 'linux');
  assert.deepEqual(calls, ['SIGTERM']);

  t.mock.timers.tick(1000);
  assert.deepEqual(calls, ['SIGTERM', 'SIGKILL']);
});

test('shutdown stops recipe descendants before they can write later artifacts', {
  skip: process.platform === 'win32',
}, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'site-watch-stop-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const ready = join(directory, 'child-ready');
  const lateArtifact = join(directory, 'late-artifact');
  const childScript = `
    const fs = require('node:fs');
    process.on('SIGTERM', () => {});
    fs.writeFileSync(${JSON.stringify(ready)}, 'ready');
    setTimeout(() => fs.writeFileSync(${JSON.stringify(lateArtifact)}, 'late'), 1400);
  `;
  const parentScript = `
    require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(childScript)}], { stdio: 'ignore' });
    setInterval(() => {}, 1000);
  `;
  const command = spawn(process.execPath, ['-e', parentScript], { detached: true, stdio: 'ignore' });
  t.after(() => terminateBuildTree(command));
  await once(command, 'spawn');

  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    try {
      await access(ready);
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  await access(ready);

  terminateBuildTree(command);
  const [, signal] = await once(command, 'exit');
  assert.equal(signal, 'SIGTERM');
  await new Promise((resolve) => setTimeout(resolve, 1500));
  await assert.rejects(access(lateArtifact), { code: 'ENOENT' });
});
