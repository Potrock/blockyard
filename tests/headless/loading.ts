import { once } from 'node:events';
import { WebSocketServer } from 'ws';
import { SocketLink } from '../../src/platform/client/link';
import { beginOpening, cancelOpening, connectRoom, launchTarget } from '../../src/platform/client/opening';
import { allowGameHints } from '../../src/platform/ui/game-hints';
import { extraFonts } from '../../src/platform/ui/fonts';
import { frameSettings } from '../../src/platform/client/storage';
import { prepareTerrain, worldGenConfig } from '../../src/platform/workers/config';
import { Blueprint } from '../../src/platform/api/blueprint';
import { check } from './_harness';

/** No welcome yet. Picking a different card must close the first socket, even while it is opening. */
export default async function loading() {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  try {
    await once(server, 'listening');
    const address = server.address();
    if (typeof address === 'string' || !address) throw new Error('expected a TCP listener');
    const url = `ws://127.0.0.1:${address.port}`;
    const connecting = once(server, 'connection');
    const choice = new AbortController();
    const opening = SocketLink.connect(url, choice.signal).catch((reason) => reason);
    const [peer] = await connecting;
    const closed = once(peer, 'close', { signal: AbortSignal.timeout(3000) });
    choice.abort('obby');
    check((await opening) === 'obby', 'the new game takes over without waiting for a welcome');
    await closed;
    check(!server.clients.size, 'the abandoned connection was closed');
    check((await SocketLink.connect(url, choice.signal).catch((reason) => reason)) === 'obby', 'a superseded request never opens');

    const drop = async () => {
      const connected = once(server, 'connection');
      const socket = SocketLink.connect(url);
      const [peer] = await connected;
      peer.send(JSON.stringify({ t: 'welcome' }));
      const closed = once(peer, 'close', { signal: AbortSignal.timeout(3000) });
      peer.close(4003, 'Room restarting');
      await closed;
      return socket;
    };
    const dropped = await drop();
    const notices: string[] = [];
    dropped.onClose = (code, reason) => notices.push(`${code} ${reason}`);
    for (let i = 0; i < 100 && !notices.length; i++) await new Promise(resolve => setTimeout(resolve, 10));
    dropped.onClose = () => notices.push('duplicate');
    const left = await drop();
    left.onClose = () => notices.push('stale');
    left.close();
    await Promise.resolve();
    check(notices.join() === '4003 Room restarting', 'a lost connection during startup is delivered once, unless superseded');

    const page = new URL('https://example.test/');
    page.searchParams.set('game', 'skyship');
    page.searchParams.set('server', url + '///');
    const target = launchTarget(page);
    check(target.base === url && target.picked === 'skyship', 'early and regular startup agree on the selected game');
    page.searchParams.set('server', url + '/obby');
    check(!launchTarget(page).base, 'a direct game address does not start a second room');

    const provisional = once(server, 'connection');
    check(beginOpening(url) && !beginOpening(url), 'only one provisional connection');
    const [abandoned] = await provisional;
    const gone = once(abandoned, 'close', { signal: AbortSignal.timeout(3000) });
    cancelOpening();
    await gone;
    check(!server.clients.size, 'leaving the page closes a pending welcome');

    const early = once(server, 'connection');
    check(beginOpening(url), 'can prepare the active game');
    const [room] = await early;
    const closedRoom = once(room, 'close', { signal: AbortSignal.timeout(3000) });
    room.send(JSON.stringify({ t: 'welcome', room: 'public' }));
    const link = await connectRoom(url, AbortSignal.timeout(3000));
    check(link.welcome.room === 'public' && server.clients.size === 1, 'the runtime inherits the same connection and welcome');
    check(!beginOpening(url), 'a late script cannot open another socket after handoff');
    link.close();
    await closedRoom;
  } finally {
    cancelOpening();
    for (const socket of server.clients) socket.terminate();
    server.close();
  }

  const sent = frameSettings({ get: key => key });
  check(Object.keys(sent).sort().join() === 'voxel.quality.v1,voxel.settings.v1', 'only graphics and controls reach a game frame');
  check(!Object.keys(frameSettings({ get: () => null })).length, 'without saved settings the frame uses its defaults');
  check(allowGameHints() && allowGameHints({ effectiveType: '4g' }, 4), 'broadband devices can warm a game card');
  check(!allowGameHints({ saveData: true }) && !allowGameHints({ effectiveType: '3g' }) &&
    !allowGameHints({ downlink: 1.8 }) && !allowGameHints(undefined, 2), 'skip speculative downloads on limited devices and connections');
  check(extraFonts(['Bungee', 'Barlow Condensed:300;400;500;600;700', 'Cinzel:600', 'Inter', 'Silkscreen']) === null,
    'standard fonts never require another host');
  check(extraFonts(['Inter', 'Alfa Slab One:400', 'Barlow:200']) ===
    'https://fonts.googleapis.com/css2?family=Alfa+Slab+One:wght@400&family=Barlow:wght@200&display=swap',
    'only creator-selected fonts or weights outside the set use the font service');

  // Terrain may start first. The host's block ids still win when the welcome arrives.
  const bp = new Blueprint({ x: 1, y: 1, z: 1 }, { x: 1, y: 1, z: 1 }).set(1, 1, 1, 'tile');
  let builds = 0;
  const game = { world: { get structures() { builds++; return [bp]; } } };
  const prepared = prepareTerrain(game);
  const world = worldGenConfig(game, () => 37, prepared);
  check(builds === 1 && world.blueprints[0].data[0] === 37, 'build structures once and resolve block ids at connection time');
}
