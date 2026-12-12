import { navGrid } from '../../src/platform/kits';
import { MAPS } from '../../src/games/callofblocky/map';
import { MODES, ROTATION, ZONE_LIMIT } from '../../src/games/callofblocky/modes';
import { match, teamFighters } from '../../src/games/callofblocky/match';
import { type HotZone, ZONE_TIME } from '../../src/games/callofblocky/zones';
import { check, launch } from './_harness';

const tick = 1 / 30;

export default function cobzone() {
  const pairs = new Set(ROTATION.map(({ mode, map }) => mode + '-' + map));
  check(pairs.size === MAPS.length * Object.keys(MODES).length && ROTATION.length === pairs.size, 'every pairing exactly once');
  for (const [i, m] of ROTATION.entries()) {
    const prev = ROTATION[(i + ROTATION.length - 1) % ROTATION.length];
    check(m.map !== prev.map && m.mode !== prev.mode && MAPS.some((v) => v.id === m.map), 'no repeats including the wrap');
  }
  rules();
  routes();
}

function rules() {
  const h = launch('callofblocky', { seed: 13, radius: 5 });
  const g = h.ctx;
  g.commands.run('mode zone jackrabbit');
  h.step(tick);
  const zone = (globalThis as unknown as { __cob: { zone: HotZone } }).__cob.zone;
  const [a, b] = teamFighters(0);
  const [enemy] = teamFighters(1);
  check(match.mode.id === 'zone' && a.player === g.player && g.players.length === 8, '4v4 on a fresh point');
  for (const p of g.players) p.freeze(true, { weapons: true });
  const inside = () => ({ ...zone.site.at, y: zone.site.at.y + .05 });
  a.player.teleport(inside());
  b.player.teleport({ ...inside(), x: zone.site.at.x + 2 });
  const run = (n: number) => { for (let i = 0; i < n * 30; i++) h.step(tick); };
  const score = () => match.score.join('-');
  run(5);
  check(score() === '5-0' && a.score === 50 && b.score === 50, 'a team scores once per second and each defender earns credit');
  enemy.player.teleport({ ...inside(), z: zone.site.at.z + 2 });
  run(2);
  check(score() === '5-0' && zone.state === 'contested', 'contested time goes to neither side');
  enemy.player.spectate(true);
  run(1);
  check(score() === '6-0', 'a spectator cannot block control');
  a.player.spectate(true);
  b.player.spectate(true);
  enemy.player.spectate(false);
  enemy.player.teleport(inside());
  run(2);
  check(score() === '6-2', 'the other side takes control');
  a.player.spectate(false);
  const initial = zone.site.label;
  run(ZONE_TIME - 10);
  check(zone.site.label !== initial && zone.seconds === ZONE_TIME, 'point moves on schedule');
  check(!h.find('hud', 'marker').some((q) => q.args[0] === 'briefcase' && q.args[1]), 'no competing pickup');
  for (let i = 0; i <= ZONE_LIMIT && match.phase === 'playing'; i++) {
    a.player.teleport(inside());
    run(1);
  }
  check(match.phase === 'over' && match.score[0] === ZONE_LIMIT, 'a team wins on time in the zone');
  g.commands.run('mode zone kahuna');
  h.step(tick);
  check(score() === '0-0' && !a.control, 'score and personal credit reset between matches');
}

/** Every site and spawn must have floor, headroom and a walking route from both teams. */
function routes() {
  const h = launch('callofblocky', { seed: 7, radius: 5 });
  const g = h.ctx;
  const failed: string[] = [];
  for (const m of MAPS) {
    g.commands.run('mode zone ' + m.id);
    h.run(.4, { dt: tick });
    const { min, max } = m.bounds;
    const nav = navGrid(g, { bounds: m.bounds, live: false });
    for (let x = min.x; x <= max.x + 40 && !nav.build(); x += 40) {
      for (let z = min.z; z <= max.z + 40; z += 40) {
        g.player.teleport({ x: Math.min(x, max.x), y: m.floorY + 30, z: Math.min(z, max.z) });
        h.run(.3, { dt: tick });
      }
    }
    check(nav.ready && m.zones.length >= 3, 'sites and nav grid on ' + m.name);
    const points = [
      ...m.zones, ...m.bomb.sites, { at: m.home, label: 'Home' },
      ...[...m.spawns, ...m.teams.flat()].map((at, i) => ({ at, label: 'Spawn ' + i })),
      ...m.hotspots.map((at, i) => ({ at, label: 'Hotspot ' + i })),
    ];
    for (const { at, label } of points) {
      const x = Math.floor(at.x), z = Math.floor(at.z);
      const height = (y: number) => g.world.collisionHeight(x, y, z);
      if (height(at.y - 1) < .5 || height(at.y) || height(at.y + 1)) failed.push(m.name + ' ' + label + ' ' + [-1, 0, 1].map(d => g.world.blockName(g.world.getBlock(x, at.y + d, z))).join(','));
      for (const side of m.teams) if (!nav.path(side[0], at, 200000) || !nav.path(at, side[0], 200000)) failed.push(m.name + ' ' + label + ' unreachable');
    }
    console.log('  ' + m.name + ' · ' + points.length + ' locations checked');
  }
  check(!failed.length, 'Unusable sites ' + failed.join(' | '));
}
