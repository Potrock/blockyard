import { readFileSync } from 'node:fs';
import { GameHost } from '../../src/platform/host/game';
import { devGames } from '../../src/games/server';
import type { HostBatch } from '../../src/platform/net/protocol';
import type { LobbyAction, LobbyView } from '../../src/games/blockilization/protocol';
import { CIV_LIST, CIVS } from '../../src/games/blockilization/rules/civs';
import { check, games } from './_harness';

/** Exercise the lobby through the commands a host and an invited player can actually send. */
export default async function blockilizationLobby() {
  const def = [...games, ...(await devGames())].find((g) => g.id === 'blockilization')!;
  const game = new GameHost(def, { engine: readFileSync('engine/pkg/voxel_engine_bg.wasm'), seed: 5, remote: true, radius: 16, budget: Infinity, player: { id: 'p1', name: 'Player' } });
  const players = [game.connect('Ann'), game.connect('Bob')];
  const [host, guest] = players.map((player) => player.id);
  const views = new Map<string, LobbyView>();
  function step(frames: number) {
    for (let i = 0; i < frames; i++) {
      const batches: Map<string, HostBatch> = game.step(1 / 30);
      for (const [id, batch] of batches) for (const e of batch.events) {
        if (e.t === 'call' && e.call.method === 'lobby') views.set(id, e.call.args[0] as LobbyView);
      }
    }
  }
  function send(player: string, data: LobbyAction) {
    game.command(player, { t: 'message', msg: { t: 'game', player, name: 'lobby', data } });
    step(3);
  }
  for (const { id } of players) game.command(id, { t: 'start' });
  step(15);
  const lobby = () => views.get(host)!;
  const bots = () => lobby().seats.filter((seat) => seat.bot);
  const free = () => CIV_LIST.find((civ) => !lobby().seats.some((seat) => seat.civ === civ.id))!.id;
  check(lobby().host === lobby().you, 'the first person hosts the room');
  send(host, { a: 'settings', size: 'huge', cityStates: 10 });
  send(host, { a: 'bots', count: 99 });
  check(bots().length === 8 && lobby().settings.cityStates === 10, 'a huge world can fill all its open seats');
  check(new Set(lobby().seats.map((s) => s.key)).size === 10, 'every seat has its own key');
  send(host, { a: 'bots', count: 2 });
  send(host, { a: 'teams', on: true });
  const seat = bots()[0].key;
  send(host, { a: 'team', seat, team: 3 });
  const before = bots()[0].civ;
  const civ = free();
  send(guest, { a: 'botCiv', seat, civ });
  check(bots()[0].civ === before, 'only the host can choose a bot leader');
  send(host, { a: 'botCiv', seat, civ });
  check(bots()[0].civ === civ && bots()[0].name === CIVS[civ].leader, 'opponent name follows its civilization');
  check(views.get(guest)!.seats.some((s) => s.key === seat && s.civ === civ), 'the invited player sees the new leader');
  send(host, { a: 'botCiv', seat, civ: bots()[1].civ! });
  send(host, { a: 'botCiv', seat, civ: 'barbarian' });
  check(bots()[0].civ === civ, 'duplicate and unplayable opponents are rejected');
  send(guest, { a: 'civ', civ });
  check(bots()[0].key === seat && bots()[0].team === 3 && bots()[0].civ !== civ, 'a displaced bot keeps its seat and team');
  send(host, { a: 'civ', civ });
  check(lobby().seats.filter((s) => s.civ === civ).length === 1, 'a player cannot take another player’s choice');
  send(guest, { a: 'civ', civ: null });
  check(lobby().seats.find((s) => s.key === views.get(guest)!.you)?.civ === null, 'an invited player can return to a random choice');
  send(host, { a: 'settings', size: 'duel' });
  check(!bots().length && lobby().seats.length === 2, 'a smaller map retains people before bots');
}
