import { readFileSync } from 'node:fs';
import { GameHost } from '../../src/platform/host/game';
import { IDLE_INPUT, type HostEvent } from '../../src/platform/net/protocol';
import { INTRO_HOLD } from '../../src/games/blockfront/cinema';
import { INTRO_END } from '../../src/games/blockfront/framing';
import { match } from '../../src/games/blockfront/match';
import type { RadarState } from '../../src/games/blockfront/telemetry';
import { check, games } from './_harness';

/** Three real connections, two on the same team. Check each screen's own messages. */
export default function blockfrontSquad() {
  const host = new GameHost(
    games.find((g) => g.id === 'blockfront')!,
    {
      engine: readFileSync('engine/pkg/voxel_engine_bg.wasm'),
      seed: 17,
      remote: true,
      radius: 5,
      budget: Infinity,
    },
  );
  const game = host.sim.ctx;
  const menus = new Map<string, number>();
  const contacts = new Map<string, RadarState>();
  const controls = new Set<string>();
  const receive = (id: string, events: HostEvent[]) => {
    for (const e of events) {
      if (e.t === 'error') throw Error(e.text);
      if (e.t !== 'call') continue;
      if (e.call.method === 'menu') menus.set(id, e.call.args[0] as number);
      if (e.call.method === 'bf.radar') contacts.set(id, e.call.args[0] as RadarState);
      if (e.call.method === INTRO_END) controls.add(id);
    }
  };
  const join = (name: string) => {
    const c = host.connect(name);
    receive(c.id, c.batch.events);
    host.command(c.id, { t: 'start' });
    return c.id;
  };
  const run = (seconds: number) => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 30) for (const [id, batch] of host.step(1 / 30)) receive(id, batch.events);
  };
  const call = (id: string) => {
    host.command(id, { t: 'input', input: { ...IDLE_INPUT, active: true, pressed: ['KeyX'], down: ['KeyX'] } });
    run(1 / 30);
    host.command(id, { t: 'input', input: { ...IDLE_INPUT, active: true } });
    run(0.2);
  };
  try {
    const me = join('Pilot'),
      enemy = join('Rival'),
      ally = join('Wing');
    run(0.2);
    const caller = match.fighters.get(me)!;
    check(caller.team === match.fighters.get(ally)?.team && caller.team !== match.fighters.get(enemy)?.team, 'Expected two allied players and an opponent');
    call(me);
    check(!match.backup.size, 'Cannot call for backup during setup');
    for (const id of [me, ally, enemy]) {
      check(menus.has(id), 'Missing deployment screen for ' + id);
      host.command(id, { t: 'message', msg: { t: 'menuClosed', player: id, menu: menus.get(id)! } });
    }
    // Isolate the order from normal encounters. Three friendly bots start at the market.
    let count = 0;
    for (const bot of [...game.bots.all]) {
      if (match.fighters.get(bot.id)?.team !== caller.team || count++ >= 3) game.bots.remove(bot);
    }
    run(INTRO_HOLD - game.clock.now - 0.25);
    check(!controls.size && caller.player.frozen, 'Controls should stay hidden while the camera returns');
    run(0.3);
    check([me, ally, enemy].every((id) => controls.has(id)) && !caller.player.frozen, 'Every screen should resume with its player');
    const home = match.posts[0].spec.spawns[4];
    caller.player.teleport(home);
    match.fighters.get(enemy)!.player.teleport(match.posts[4].spec.spawns[0]);
    for (const [i, bot] of game.bots.all.entries()) bot.teleport(match.posts[1].spec.spawns[[0, 1, 5][i]]);
    call(me);
    const marker = contacts.get(ally)?.backup;
    check(marker?.caller === me && marker.responders.length === 2, 'Two bots should respond to a team call');
    check(contacts.get(me)?.backup?.caller === me && contacts.has(enemy) && !contacts.get(enemy)?.backup, 'Calls are visible only to the requesting team');
    call(ally);
    check(contacts.get(me)?.backup?.caller === me, 'One live call per team');
    const distances = () =>
      marker.responders.map((id) => {
        const at = match.fighters.get(id)!.player.position;
        return Math.hypot(at.x - home.x, at.z - home.z);
      });
    const before = distances();
    run(10);
    const after = distances();
    check(
      after.every((d, i) => d < before[i] - 12),
      'Backup should actually approach the marker: ' + before + ' -> ' + after,
    );
    run(5);
    check(!contacts.get(ally)?.backup && !match.backup.size, 'The marker expires after 15 seconds');
    call(me);
    check(!match.backup.size, 'The caller should still be on cooldown');
    call(ally);
    check(contacts.get(me)?.backup?.caller === ally, 'The other player can make a call');
    const who = match.fighters.get(ally)!.player;
    who.protect(0);
    who.damage(1000, { source: 'world' });
    run(0.25);
    check(!contacts.get(me)?.backup, 'Calls are removed when the requesting player falls');
    console.log(
      '  Backup visible only to allies. Two responders closed from ' +
        before.map(Math.round) +
        ' to ' +
        after.map(Math.round) +
        ' blocks. Expiry, cooldown and death clear the marker.',
    );
  } finally {
    host.dispose();
  }
}
