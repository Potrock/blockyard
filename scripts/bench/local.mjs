// Each check owns a disposable server on a random loopback port. No production
// URL, credentials, uploads or database. Exercise the real compiled room workers.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import { createServer } from 'vite';

export async function modules() {
  return createServer({
    appType: 'custom', logLevel: 'error',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
}

export async function localGameServer({ site, clients = 1 } = {}) {
  const entry = resolve(process.env.BENCH_SERVER_DIR || 'dist-server', 'serve.js');
  if (!existsSync(entry)) throw new Error('Run npm run build:server first');
  const vite = await modules();
  try {
    const load = path => vite.ssrLoadModule('/src/' + path + '.ts');
    const [{ serve }, { games }, codec, { FrameReader }, { initialEvents }] = await Promise.all([
      load('platform/host/server'), load('games/server'), load('platform/net/codec'), load('platform/net/delta'), load('platform/net/initial'),
    ]);
    const srv = await serve({
      games, port: 0, bind: '127.0.0.1', seed: 300, sites: site ? [site] : [],
      wasm: readFileSync('engine/pkg/voxel_engine_bg.wasm'),
      worker: workerData => new Worker(entry, { workerData, resourceLimits: { maxYoungGenerationSizeMb: 8, maxOldGenerationSizeMb: 256 } }),
      limits: { rooms: 8, perAddress: Math.max(6, clients) },
      log: line => { if (/crash|failed|error/i.test(line)) console.error(line); },
    });
    return {
      endpoint: 'ws://127.0.0.1:' + srv.port,
      catalog: games.map(game => game.id),
      codec, FrameReader, initialEvents,
      async close() {
        try { await srv.close(); } finally { await vite.close(); }
      },
    };
  } catch (error) {
    await vite.close();
    throw error;
  }
}

export function choose(games, catalog) {
  const names = games.length ? games : catalog;
  for (const name of names) {
    if (!catalog.includes(name)) throw new Error(`Unknown game ${name}. Available games are ${catalog.join(', ')}`);
  }
  return [...new Set(names)];
}

export function number(value, min, max, label) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error(`${label} must be an integer from ${min} to ${max}`);
  return n;
}

export function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * fraction;
  const lo = Math.floor(pos);
  return +(sorted[lo] + (sorted[Math.ceil(pos)] - sorted[lo]) * (pos - lo)).toFixed(1);
}

export function save(file, report) {
  if (file) writeFileSync(file, JSON.stringify(report, null, 2) + '\n');
}
