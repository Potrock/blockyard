import { readFileSync } from 'node:fs';
import server from '../../src/games/skyship/server';
import { ISLES } from '../../src/games/skyship/world';
import { GameHost } from '../../src/platform/host/game';
import { IDLE_INPUT } from '../../src/platform/net/protocol';
import { check, launch, lastScreen } from './_harness';

/**
 * Skyship: walk up the pier and aboard, climb to the roof and take the helm, sail out and turn
 * (the helmsman stays at the wheel, a walker stays on deck), fall overboard and get hauled back,
 * go ashore at an island and light its beacon, light the rest and finish the voyage. And its
 * achievements: the helm, overboard, the beacons (not on a voyage `/warp` sailed), running aground.
 */
export default function skyship() {
  windLift();
  crew();
  voyage();
  aground();
  rammed();
  beacons();
}

/** Complete a voyage with just the controls, using the same approach at
 * each stop that the chart recommends. */
function windLift() {
  const h = launch('skyship', { seed: 12 });
  const me = h.ctx.player;
  const tap = (code: string) => h.step(1 / 60, { pressed: [code], down: [code] });
  h.run(1);
  tap('KeyE');
  check(!me.frozen, 'cannot steer from the pier');
  h.run(5, { pilot: () => ({ down: ['KeyW'], yaw: -Math.PI / 2 }), until: () => !!me.riding });
  const ship = me.riding!;
  check(ship, 'board through the gangway');
  tap('KeyE');
  h.run(0.45);
  check(me.frozen && me.achieved('helmsman'), 'helm accessible from the main deck');
  tap('KeyF');
  check(me.frozen, 'no lift from the pier to a distant island');
  h.run(17, { pilot: () => ({ down: ['KeyW'] }), until: () => ship.position.z < -121 });
  tap('KeyF');
  check(me.frozen, 'cannot use the lift from below the island');
  h.run(4, { pilot: () => ({ down: ['Space'] }), until: () => ship.position.y > 85 });
  tap('KeyF');
  h.run(0.35);
  check(
    !me.frozen && !me.riding && me.onGround && Math.abs(me.position.y - 93) < 0.1,
    'land on the grass at Lantern Rock ' + JSON.stringify(me.position),
  );
  const facing = me.yaw;
  h.run(0.39, { pilot: () => ({ down: ['KeyW'], yaw: facing }) });
  h.step(1 / 60, { down: ['KeyW', 'Space'], pressed: ['Space'], yaw: facing });
  h.run(1.1, { pilot: () => ({ down: ['KeyW'], yaw: facing }), until: () => me.achieved('first_beacon') });
  check(me.achieved('first_beacon'), 'reach the beacon by walking forward and jumping ' + JSON.stringify(me.position));
  tap('KeyF');
  h.run(1);
  check(
    me.riding === ship && Math.abs(Math.hypot(ship.position.x - 10, ship.position.z + 150) - 29) < 0.1,
    'the ship moored clear of the cliff',
  );
  h.run(0.55);
  const berth = ship.position.clone();
  h.run(0.35);
  check(
    Math.hypot(ship.position.z - berth.z, ship.position.x - berth.x) < 0.03,
    'the ship waited for its pilot ' + JSON.stringify([berth, ship.position]),
  );
  for (const isle of ISLES.slice(1)) {
    tap('KeyE');
    check(me.frozen, 'back to steering');
    const at = isle.at;
    const height = () => at.y + 1 - ship.position.y;
    const distance = () => Math.hypot(at.x - ship.position.x, at.z - ship.position.z);
    h.run(55, {
      dt: 1 / 30,
      pilot: () => {
        const f = ship.position.clone().set(0, 0, -1).applyQuaternion(ship.quaternion);
        const x = at.x - ship.position.x,
          z = at.z - ship.position.z;
        const turn = Math.atan2(f.x * z - f.z * x, f.x * x + f.z * z);
        const down = [];
        if (Math.abs(turn) < 0.37) down.push('KeyW');
        if (Math.abs(turn) > 0.085) down.push(turn < 0 ? 'KeyA' : 'KeyD');
        if (Math.abs(height()) > 2) down.push(height() > 0 ? 'Space' : 'ShiftLeft');
        return { down };
      },
      until: () => distance() < 28 && Math.abs(height()) < 6,
    });
    check(distance() < 28 && Math.abs(height()) < 6, 'approach ' + isle.name + ' ' + JSON.stringify(ship.position));
    tap('KeyF');
    h.run(0.34);
    check(!me.frozen && !me.riding && me.onGround, 'ashore at ' + isle.name + ' ' + JSON.stringify(me.position));
    const yaw = me.yaw;
    h.run(0.38, { pilot: () => ({ down: ['KeyW'], yaw }) });
    h.step(1 / 60, { down: ['KeyW', 'Space'], pressed: ['Space'], yaw });
    h.run(0.59, { pilot: () => ({ down: ['KeyW'], yaw }) });
    h.run(0.52);
    check(
      h.find('hud', 'banner').some((c) => c.args[0] === isle.name + ' is lit'),
      'light ' + isle.name + ' ' + JSON.stringify(me.position),
    );
    if (!me.achieved('all_beacons')) {
      tap('KeyF');
      h.run(0.75);
      check(me.riding === ship, 'returned to deck at ' + isle.name);
    }
  }
  h.run(3);
  check(lastScreen(h) === 'Voyage complete' && me.achieved('all_beacons'), 'completed a full voyage');
  check(!me.achieved('aground') && !me.achieved('overboard'), 'no collisions or falls on the recommended route');
  console.log('  pier → deck → helm → climb → wind lift → all five beacons in ' + Math.round(h.time) + 's, input only');
}

/** A crew member who arrives in midair can take the lift separately and
 * keep the voyage going if the pilot leaves. */
function crew() {
  const host = new GameHost(server, {
    engine: readFileSync('engine/pkg/voxel_engine_bg.wasm'),
    remote: true,
    seed: 15,
    radius: 4,
    budget: Infinity,
    player: { id: 'p1', name: 'Jo' },
  });
  try {
    const join = (name: string) => {
      const { id } = host.connect(name);
      host.command(id, { t: 'start' });
      return host.sim.players.find((p) => p.id === id)!;
    };
    const jo = join('Jo');
    const run = (player: typeof jo, ticks: number, keys: string[] = [], until?: () => boolean) => {
      for (let i = 0; i < ticks && !until?.(); i++) {
        host.command(player.id, {
          t: 'input',
          input: {
            ...IDLE_INPUT,
            active: true,
            down: keys,
            pressed: i === 0 ? keys : [],
            yaw: player.yaw,
            pitch: player.pitch,
            viewSeq: player.viewSeq,
          },
        });
        host.step(1 / 30);
      }
    };
    run(jo, 30);
    run(jo, 140, ['KeyW'], () => !!jo.api.riding);
    const ship = jo.api.riding!;
    check(ship, 'pilot boarded');
    run(jo, 1, ['KeyE']);
    check(jo.api.frozen, 'took the helm');
    run(jo, 100, ['KeyW', 'Space']);
    run(jo, 410, ['KeyW'], () => ship.position.z < -110);
    run(jo, 90, ['KeyS']);
    run(jo, 10);
    const flo = join('Flo');
    run(flo, 27);
    check(flo.api.riding === ship, 'late join on deck ' + JSON.stringify(flo.api.position));
    run(flo, 1, ['KeyE']);
    check(jo.api.frozen && !flo.api.frozen, 'cannot steal the helm');
    run(flo, 1, ['KeyF']);
    run(flo, 10);
    check(!flo.api.riding && flo.api.onGround && jo.api.frozen, 'crew ashore alone ' + JSON.stringify(ship.position));
    run(flo, 11, ['KeyW']);
    run(flo, 1, ['KeyW', 'Space']);
    run(flo, 22, ['KeyW']);
    run(flo, 20);
    check(
      flo.api.achieved('first_beacon') && flo.api.achieved('crew') && jo.api.achieved('crew'),
      'shared credit ' + JSON.stringify(flo.api.position),
    );
    run(jo, 95, ['KeyS']);
    run(jo, 1);
    run(flo, 1, ['KeyF']);
    run(flo, 23);
    check(flo.api.riding === ship && jo.api.frozen, 'back on the moving ship');
    host.disconnect(jo.id);
    run(flo, 1, ['KeyE']);
    check(flo.api.frozen && flo.api.achieved('helmsman'), 'remaining crew can take the helm');
    const before = ship.position.y;
    run(flo, 60, ['Space']);
    check(ship.position.y >= before + 4, 'remaining pilot controls the airship');
    console.log('  late join → lift ashore with a pilot → shared credit → return → pilot disconnect and handoff');
  } finally {
    host.dispose();
  }
}

/** Where each island's beacon is lit (standing on its pad), Lantern Rock first. */
const PADS = [
  [10.5, 95, -149.5],
  [150.5, 111, -214.5],
  [235.5, 87, -54.5],
  [165.5, 127, 115.5],
  [-44.5, 101, 165.5],
] as const;

function voyage() {
  const h = launch('skyship', { seed: 3 });
  const g = h.ctx;
  const me = g.player;
  const ship = () => g.players[0].riding;
  h.run(1);

  // Up the pier (east) and over the gangway onto the deck.
  h.run(5, { pilot: () => ({ down: ['KeyW'], yaw: -Math.PI / 2 }), until: () => ship() !== null });
  check(ship() !== null, `walked aboard: ${JSON.stringify(me.position)}`);
  const deck = ship()!;

  // Stand by the wheel on the roof deck and take the helm.
  const wheel = deck.position.clone().add({ x: 0.5, y: 4, z: 10.2 } as never);
  me.teleport({ x: wheel.x, y: wheel.y, z: wheel.z });
  h.run(0.5);
  h.step(1 / 60, { pressed: ['KeyE'], down: ['KeyE'] });
  h.run(0.5);
  check(
    h.find('hud', 'toast').some((c) => String(c.args[0]).startsWith('At the helm')),
    'took the helm',
  );
  check(me.achieved('helmsman'), 'Captain, for taking the helm');
  const orbit = h.step(1 / 60).frame!.players[0].orbit;
  check(
    orbit?.prop === (deck as unknown as { id: number }).id && orbit.max > 20,
    `the helm's camera can zoom out round the ship: ${JSON.stringify(orbit)}`,
  );
  // Where the helmsman is on the ship (its own space).
  const helmLocal = () =>
    deck.position
      .clone()
      .set(me.position.x, me.position.y, me.position.z)
      .sub(deck.position)
      .applyQuaternion(deck.quaternion.clone().invert());
  const start = deck.position.clone();

  // Full ahead for 10 s, turning to port for the last 5.
  h.run(5, { pilot: () => ({ down: ['KeyW'] }) });
  h.run(5, { pilot: () => ({ down: ['KeyW', 'KeyA'] }) });
  const sailed = deck.position.distanceTo(start);
  const at = helmLocal();
  check(sailed > 45, `sailed ${sailed.toFixed(1)} blocks`);
  check(
    Math.abs(at.x - 0.5) < 0.1 && Math.abs(at.y - 4) < 0.1 && Math.abs(at.z - 12.5) < 0.1,
    `the helmsman stayed at the wheel: ${JSON.stringify(at)}`,
  );
  check(me.riding === deck, 'still riding at the helm');

  // Let go of the helm (first person again) and step off the side: hauled back aboard.
  h.step(1 / 60, { pressed: ['KeyE'], down: ['KeyE'] });
  check(h.step(1 / 60).frame!.players[0].orbit === null, 'first person again off the helm');
  me.teleport({ x: deck.position.x + 30, y: deck.position.y, z: deck.position.z });
  h.run(4);
  check(me.riding === deck, `back aboard after falling: ${JSON.stringify(me.position)}`);
  check(me.achieved('overboard'), 'Man Overboard, for falling off');

  // Warp alongside Lantern Rock, go ashore and stand on its beacon.
  g.commands.run('warp 1');
  h.run(1);
  me.teleport({ x: PADS[0][0], y: PADS[0][1], z: PADS[0][2] });
  h.run(2);
  check(
    h.calls.some((c) => c.method === 'banner' && String(c.args[0]) === 'Lantern Rock is lit'),
    'lit the beacon on Lantern Rock',
  );
  check(g.world.blockName(g.world.getBlock(10, 97, -150)) === 'sea_lantern', 'its lamp burns');

  // The rest, and the voyage is over.
  for (const [x, y, z] of PADS.slice(1)) {
    me.teleport({ x, y, z });
    h.run(2);
  }
  h.run(3);
  check(lastScreen(h) === 'Voyage complete', `voyage complete: ${lastScreen(h)}`);
  check(!me.achieved('first_beacon') && !me.achieved('all_beacons'), 'a voyage the /warp cheat sailed earns no beacons');
  console.log(
    `  boarded, took the helm, sailed ${sailed.toFixed(0)} blocks with the helmsman at the wheel, fell overboard and got hauled back, lit five beacons`,
  );
}

/**
 * Run aground and get off again: turn in place until the bow swings into an island, keep driving
 * into it turning, then back off. The ship never jumps (its bank and pitch ease; a move into rock
 * changes nothing about it) and always gets clear: backing off, it scrapes along the rock.
 */
function aground() {
  const h = launch('skyship', { seed: 3 });
  const g = h.ctx;
  const me = g.player;
  h.run(1);
  h.run(5, { pilot: () => ({ down: ['KeyW'], yaw: -Math.PI / 2 }), until: () => me.riding !== null });
  const ship = me.riding!;
  g.commands.run('warp 1');
  h.run(0.5);
  const w = ship.position.clone().add({ x: 0.5, y: 4.2, z: 10.2 } as never);
  me.teleport({ x: w.x, y: w.y, z: w.z });
  h.run(0.5);
  h.step(1 / 60, { pressed: ['KeyE'], down: ['KeyE'] });
  let worst = 0;
  const q = ship.quaternion.clone();
  const pilot = (keys: string[]) => () => {
    worst = Math.max(worst, ship.quaternion.angleTo(q));
    q.copy(ship.quaternion);
    return { down: keys };
  };
  h.run(14, { pilot: pilot(['KeyA']) });
  h.run(10, { pilot: pilot(['KeyW', 'KeyA']) });
  const at = ship.position.clone();
  // Full astern: time to stop if it's still going ahead (it may have scraped along clear), then back off.
  h.run(12, { pilot: pilot(['KeyS']) });
  const backed = ship.position.distanceTo(at);
  check(backed > 5, `backed off the island: ${backed.toFixed(2)} blocks`);
  check(worst < 0.01, `the ship never jerked round: worst turn in a tick ${worst.toFixed(4)} rad`);
  check(me.riding === ship, 'the helmsman is still aboard');
  console.log(`  ran aground turning into an island, backed off ${backed.toFixed(0)} blocks; worst turn in a tick ${worst.toFixed(4)} rad`);
}

/** Out from Lantern Rock, round, and full ahead into it: a thud, and Mind the Rocks for the helmsman. */
function rammed() {
  const h = launch('skyship', { seed: 3 });
  const g = h.ctx;
  const me = g.player;
  h.run(1);
  h.run(5, { pilot: () => ({ down: ['KeyW'], yaw: -Math.PI / 2 }), until: () => me.riding !== null });
  const ship = me.riding!;
  g.commands.run('warp 1');
  h.run(0.5);
  const w = ship.position.clone().add({ x: 0.5, y: 4.2, z: 10.2 } as never);
  me.teleport({ x: w.x, y: w.y, z: w.z });
  h.run(0.5);
  h.step(1 / 60, { pressed: ['KeyE'], down: ['KeyE'] });
  check(me.achieved('helmsman') && !me.achieved('aground'), 'at the helm, not aground yet');
  h.run(8, { pilot: () => ({ down: ['KeyW'] }) });
  // Steer for the island (A turns to port) until she hits it.
  const isle = ISLES[0].at;
  const took = h.run(60, {
    pilot: () => {
      const f = ship.position.clone().set(0, 0, -1).applyQuaternion(ship.quaternion);
      const tx = isle.x - ship.position.x;
      const tz = isle.z - ship.position.z;
      const side = (f.x * tz - f.z * tx) / Math.hypot(tx, tz);
      return { down: Math.abs(side) < 0.05 ? ['KeyW'] : ['KeyW', side < 0 ? 'KeyA' : 'KeyD'] };
    },
    until: () => h.find('audio', 'play').some((c) => c.args[0] === 'thud'),
  });
  check(
    h.find('audio', 'play').some((c) => c.args[0] === 'thud'),
    `ran into the island: ${JSON.stringify(ship.position)}`,
  );
  check(me.achieved('aground'), 'Mind the Rocks, for the helmsman who ran her aground');
  console.log(`  sailed out and back into Lantern Rock (${took.toFixed(0)} s): a thud, Mind the Rocks`);
}

/** A voyage with no cheats: the first beacon, then all five (quickly), for whoever was there. */
function beacons() {
  const h = launch('skyship', { seed: 3 });
  const g = h.ctx;
  const me = g.player;
  h.run(1);
  PADS.forEach(([x, y, z], i) => {
    me.teleport({ x, y, z });
    h.run(2);
    if (i === 0) check(me.achieved('first_beacon') && !me.achieved('all_beacons'), 'Firelighter, for the first beacon');
  });
  h.run(3);
  check(lastScreen(h) === 'Voyage complete', `voyage complete: ${lastScreen(h)}`);
  check(me.achieved('all_beacons') && me.achieved('swift_voyage'), 'Voyage Complete and Fair Winds');
  check(!me.achieved('crew') && !me.achieved('helmsman'), 'nobody steered: no crew, no captain');
  console.log('  a voyage with no cheats: Firelighter, Voyage Complete, Fair Winds');
}
