import { deepStrictEqual, equal, notEqual } from 'node:assert/strict';
import type { Client } from '@platform/client';
import { IceView } from '../../src/games/blockice/client/state';
import { MSG as ice, type SkatersMsg } from '../../src/games/blockice/protocol';
import { JamView } from '../../src/games/blockjam/client/state';
import { MSG as jam, type BallersMsg } from '../../src/games/blockjam/protocol';

export default function sportRosters() {
  const handlers = new Map<string, (data: unknown) => void>();
  const client = {
    on: (event: string, fn: (data: unknown) => void) => handlers.set(event, fn),
    me: {
      id: 'me',
      abilities: {
        skate: { wind: 0.4, shot: 0, stun: 0, fire: 0, stop: 0 },
        jam: { air: 1, t: 0.4, style: 0, stun: 0, fire: 0, dur: 0.7 },
      },
    },
  } as unknown as Client;
  const rink = new IceView(client);
  const sendIce = (rows: SkatersMsg) => handlers.get(ice.skaters)!(rows);
  sendIce([
    ['me', 0, 0, 0, 0, 1, 0, 0, 9, 0],
    ['bot', 0, 0, 0, 0, 0, 0, 0, 9, 1],
  ]);
  rink.frame(client, 1 / 60);
  equal(rink.skaters.get('me')?.team, 1);
  const keeper = rink.skaters.get('bot')!;
  keeper.phase = 0.33;
  sendIce([
    ['me', 0, 0, 0, 0, 0, 0, 0, 9, 0],
    ['bot', 0, 0, 0, 0, 1, 0, 2, 0, 1],
  ]);
  equal(rink.skaters.get('me')?.wind, 0.4);
  equal(rink.skaters.get('me')?.team, 0);
  equal(keeper.save, 2);
  equal(rink.skaters.get('bot')?.phase, 0.33);
  sendIce([['new', 0, 0, 0, 1, 0, 0, 0, 9, 0]]);
  rink.frame(client, 1 / 60);
  deepStrictEqual([...rink.skaters.keys()], ['new']);

  const court = new JamView(client);
  const sendJam = (rows: BallersMsg) => handlers.get(jam.ballers)!(rows);
  sendJam([
    ['me', 0, 0, 0, 0, 0, 1, 0],
    ['bot', 0, 0, 0, 0, 0, 0, 0],
  ]);
  court.frame(client, 1 / 60);
  equal(court.ballers.get('me')?.team, 1);
  const other = court.ballers.get('bot')!;
  other.swipedAt = 1;
  sendJam([
    ['me', 0, 0, 0, 0, 0, 0, 0],
    ['bot', 1, 0, 0, 0, 1, 1, 0],
  ]);
  equal(court.ballers.get('me')?.t, 0.4);
  equal(court.ballers.get('me')?.team, 0);
  equal(other.fire, true);
  equal(court.ballers.get('bot')?.swipedAt, 1);
  sendJam([]);
  court.frame(client, 1 / 60);
  equal(court.ballers.size, 0);
  sendJam([['bot', 0, 0, 0, 0, 0, 0, 0]]);
  notEqual(court.ballers.get('bot'), other);
  equal(court.ballers.get('bot')?.swipedAt, undefined);
}
