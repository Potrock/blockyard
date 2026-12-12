import type { ShooterBots } from '../../src/platform/kits';
import { match } from '../../src/games/callofblocky/match';
import { AXLE, PIER, pierPoint } from '../../src/games/callofblocky/maps/pier';
import { check, launch } from './_harness';

/** Pick a private match through its real callbacks, revisit the wheel, and leave the pier. */
export default function cobpier() {
  const h = launch('callofblocky', { seed: 22, room: 'midway', radius: 5 });
  const g = h.ctx;
  const tick = () => h.step(1 / 30);
  tick();
  type Menu = { sections: { entries: { label: string; onSelect: { $cb: number } }[] }[] };
  const pick = (label: string) => {
    const menu = h.calls.filter((c) => c.target === 'hud' && (c.method === 'menu' || c.method === 'menuUpdate')).at(-1)!.args[1] as Menu;
    const item = menu.sections.flatMap((s) => s.entries).find((e) => e.label === label)!;
    check(!!item?.onSelect, label + ' is selectable');
    h.send({ t: 'callback', id: item.onSelect.$cb, player: g.player.id });
    tick();
  };
  check(match.mode.id === 'zone' && match.map.id === PIER.id, 'a private room starts on Hot Zone at Neon Pier');
  pick('Team Deathmatch');
  pick('Jackrabbit Lane');
  pick('Hot Zone');
  pick('Neon Pier');
  pick('Veteran');
  pick('Ghost');
  pick('Start the match');
  h.run(.5);
  const { bots } = (globalThis as unknown as { __cob: { bots: ShooterBots } }).__cob;
  check(match.map.id === PIER.id && match.mode.id === 'zone' && g.bots.all.length === 7, '4v4 on the boardwalk');
  check(match.fighters.get(g.player.id)?.perks.includes('ghost'), 'the chosen saved kit is active on the first spawn');
  check(g.bots.all.every((bot) => bots.mind(bot)!.skill >= .76), 'veteran applies to returning bots and new ones');
  check(Math.abs(g.env.time - PIER.time) < .001, 'pier sunset');
  const wheel = () => h.sim.props.frame().filter((p) => Math.abs(p.p[2] - AXLE.z) < .001 && p.model);
  const first = wheel();
  check(first.length === 13 && first.every((p) => !p.solid), 'a decorative wheel with twelve cars');
  const models = first.map((p) => p.model).join();
  h.run(1);
  const next = wheel();
  const cars = next.filter((p) => Math.hypot(p.p[0] - AXLE.x, p.p[1] - AXLE.y) > .1);
  check(cars.length === 12 && cars.every((p) => {
    const before = first.find((old) => old.id === p.id)!;
    const radius = Math.hypot(p.p[0] - AXLE.x, p.p[1] - AXLE.y);
    const moved = Math.hypot(p.p[0] - before.p[0], p.p[1] - before.p[1]);
    return Math.abs(radius - 17.5) < .01 && p.q[3] === 1 && moved > 1.9 && moved < 2.4;
  }), 'the cars stay level and move at the rim speed');
  const sun = match.map.zones[0].at;
  for (const p of g.players) p.freeze(true, { weapons: true });
  g.player.teleport(sun);
  h.run(1.2);
  check(match.score[0] >= 1, 'the plaza scores');
  g.player.protect(0);
  g.player.teleport(pierPoint(10, 33, -1));
  h.run(.2);
  check(!g.player.alive, 'going overboard takes the player out');
  g.commands.run('mode ffa jackrabbit');
  tick();
  check(!wheel().length, 'no ride updates away from the pier');
  g.commands.run('mode case pier');
  tick();
  check(wheel().map((p) => p.model).join() === models, 'another visit reuses the same models');
  check(g.players.every((p) => p.position.x > PIER.bounds.min.x && p.position.x < PIER.bounds.max.x), 'the two teams spawn at the pier for the round');
}
