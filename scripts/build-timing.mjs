import { performance } from 'node:perf_hooks';

export function buildTimer(label) {
  const start = performance.now();
  let previous = start;
  return (phase) => {
    if (process.env.BUILD_TIMINGS !== '1') return;
    const now = performance.now();
    console.error(`[build] ${label} ${phase}: ${((now - previous) / 1000).toFixed(2)}s (${((now - start) / 1000).toFixed(2)}s elapsed)`);
    previous = now;
  };
}
