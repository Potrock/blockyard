// Exercise the real client wire protocol and room workers on this machine.
// Each round connects everyone simultaneously, walks, checks shared player
// state, then disconnects before the next round.
import { parseArgs } from 'node:util';
import { setTimeout as wait } from 'node:timers/promises';
import WebSocket from 'ws';
import { choose, localGameServer, number, percentile, save } from './local.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  players: { type: 'string', default: '4' },
  seconds: { type: 'string', default: '5' },
  rounds: { type: 'string', default: '1' },
  all: { type: 'boolean' },
  json: { type: 'string' },
} });
const players = number(values.players, 1, 16, 'players');
const seconds = number(values.seconds, 1, 600, 'seconds');
const rounds = number(values.rounds, 1, 100, 'rounds');
const server = await localGameServer({ clients: players });
const { codec, FrameReader, initialEvents, endpoint } = server;

function guest(game, index) {
  const started = performance.now();
  const ws = new WebSocket(`${endpoint}/${game}?content=1`);
  const reader = new FrameReader();
  const client = {
    ws, id: '', name: 'Visitor' + (index + 1), joined: 0, frames: 0, gaps: [], last: 0, bytes: 0,
    seen: new Set(), first: true, viewSeq: 0, seq: 0, error: null, closing: false,
  };
  const fail = error => { client.error ??= error; };
  ws.on('error', fail);
  ws.on('close', (code, reason) => {
    if (!client.closing) fail(new Error(`${game} closed for ${client.name} (${code}) ${reason}`));
  });
  ws.on('message', data => {
    try {
      const packet = codec.decode(data.toString());
      if (packet.t === 'welcome') {
        if (packet.game !== game || packet.shard) throw new Error(`Expected ${game} public room`);
        client.hz = packet.tickRate;
        ws.send(codec.encode({ t: 'start', name: client.name }));
        return;
      }
      const events = client.first ? initialEvents(packet) : packet.events;
      client.first = false;
      for (const e of events) if (e.t === 'joined') {
        client.id = e.player;
        client.joined = performance.now() - started;
      }
      client.bytes += data.length;
      if (packet.f === undefined) return;
      const frame = reader.read(packet.f);
      const now = performance.now();
      client.frames++;
      if (client.last) client.gaps.push(now - client.last);
      client.last = now;
      client.seen.clear();
      for (const player of frame.players) {
        client.seen.add(player.id);
        if (player.id === client.id) client.viewSeq = player.view.seq;
      }
    } catch (error) { fail(error); }
  });
  return client;
}

async function sample(game, round) {
  const clients = Array.from({ length: players }, (_, index) => guest(game, index));
  const check = () => { for (const c of clients) if (c.error) throw c.error; };
  const together = () => clients.every(c => c.id && clients.every(other => c.seen.has(other.id)));
  try {
    const deadline = performance.now() + 30_000;
    while (!together()) {
      check();
      if (performance.now() > deadline) throw new Error(`${game} failed to synchronize ${players} players`);
      await wait(15);
    }
    if (new Set(clients.map(c => c.id)).size !== clients.length) throw new Error(`${game} assigned duplicate players`);
    for (const c of clients) {
      c.frames = c.last = c.bytes = c.gaps.length = 0;
    }
    const start = performance.now();
    let elapsed = 0;
    let peak = process.memoryUsage.rss();
    while (elapsed < seconds * 1000) {
      check();
      for (const [i, c] of clients.entries()) {
        const input = {
          active: true, down: ['KeyW'], pressed: [], buttons: 0, clicked: 0,
          mouseX: 0, mouseY: 0, wheel: 0, yaw: i + elapsed / 1200, pitch: 0, viewSeq: c.viewSeq,
        };
        c.ws.send(codec.encode({ t: 'input', input, seq: ++c.seq, dt: 1 / c.hz }));
      }
      peak = Math.max(peak, process.memoryUsage.rss());
      await wait(1000 / clients[0].hz);
      elapsed = performance.now() - start;
    }
    check();
    if (!together() || clients.some(c => c.frames < 2)) throw new Error(`${game} stopped updating all players`);
    const gaps = clients.flatMap(c => c.gaps);
    return {
      game, round, players, targetHz: clients[0].hz,
      joinP95ms: percentile(clients.map(c => c.joined), 0.95),
      minHz: +(Math.min(...clients.map(c => c.frames)) * 1000 / elapsed).toFixed(1),
      gapP95ms: percentile(gaps, 0.95), gapMaxMs: percentile(gaps, 1),
      decodedKBps: +(clients.reduce((n, c) => n + c.bytes, 0) / players / elapsed).toFixed(1),
      processMiB: Math.round(peak / 1048576),
    };
  } finally {
    await Promise.all(clients.map(async c => {
      c.closing = true;
      if (c.ws.readyState === WebSocket.CLOSED) return;
      const closed = new Promise(resolve => c.ws.once('close', resolve));
      c.ws.close();
      const timeout = setTimeout(() => c.ws.terminate(), 2000);
      await closed;
      clearTimeout(timeout);
    }));
  }
}

try {
  const games = choose(values.all ? [] : positionals.length ? positionals : ['sandbox', 'sunwake'], server.catalog);
  const results = [];
  for (let round = 1; round <= rounds; round++) for (const game of games) {
    const result = await sample(game, round);
    console.log(`${game} #${round}   ${players} guests   ${result.joinP95ms} ms join p95   ${result.minHz}/${result.targetHz} Hz slowest   ${result.gapP95ms} ms gap p95   ${result.decodedKBps} kB/s per guest   ${result.processMiB} MiB total`);
    results.push(result);
    save(values.json, { seconds, results });
  }
} finally {
  await server.close();
}
