import { readFileSync } from 'node:fs';
import type { Vec3, WorldApi, VehicleControls, VehicleWorld } from '@platform';
import { archipelago, chart, coastDistance, currentAt, embark, nearestIsland, sailboat, seaMarks, type Island, type SailingState, type VoyageDisplay } from '@platform/art';
import { voyage } from '@platform/kits';
import { defineServer } from '@platform';
import { check, games, launch } from './_harness';
import { plan } from '../../src/games/sunwake/shared';
import { GameHost } from '../../src/platform/host/game';
import { IDLE_INPUT } from '../../src/platform/net/protocol';

/** Verify the actual generated blocks, including places a cottage can cover. */
function paths(world: WorldApi, i: Island) {
  const id = (x: number, z: number) => (z + 256) * 512 + x;
  const solid = (x: number, y: number, z: number) => world.blockInfo(world.getBlock(x, y, z))?.solid;
  const queue = [[Math.floor(i.landing.x), Math.floor(i.landing.z)]];
  const seen = new Set<number>();
  for (let n = 0; n < queue.length; ++n) {
    const [x, z] = queue[n];
    const key = id(x, z);
    if (seen.has(key) || Math.abs(x - i.x) > i.radius || Math.abs(z - i.z) > i.radius) continue;
    if (solid(x, 65, z) || solid(x, 66, z) || !solid(x, 64, z)) continue;
    seen.add(key);
    queue.push([x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]);
  }
  for (const [name, p] of Object.entries({ cache: i.cache, beacon: i.beacon, timber: i.timber, fruit: i.fruit }))
    check(seen.has(id(Math.floor(p.x), Math.floor(p.z))), i.name + ' has a walking path to ' + name);
}

/** The default new-player voyage should be possible with just forward and
 * interact even after a creator changes the seed or adds a second loop. */
function passages() {
  const input: VehicleControls = {
    isDown: k => k === 'KeyW', pressed: () => false, button: () => false, buttonPressed: () => false,
    mouseX: 0, mouseY: 0, wheel: 0,
  };
  for (let count = 1; count <= 16; ++count) for (const seed of [0, 2991, 8675, 13958, 0x7fffffff]) {
    const plan = chart({ count, seed });
    const marks = seaMarks(plan);
    const boat = sailboat(plan);
    check(marks.some(m => m.stop === 1 && m.kind === 'salvage'), 'starter salvage');
    for (const m of marks) {
      check(coastDistance(nearestIsland(plan, m.x, m.z), m.x, m.z) >= 13, 'an encounter clear of the landing zone');
      check(currentAt(marks, m.x, m.z) === Number(m.kind === 'eddy'), 'the current matches the map');
    }
    for (let j = 1; j <= count; j++) {
      const state = embark(plan, j - 1, j);
      const island = plan.islands[j];
      let n = 0;
      while (coastDistance(island, state.x, state.z) > 8 && ++n <= 600) boat.step(state, input, 1 / 30, {} as VehicleWorld);
      check(n <= 600, 'unobstructed voyage ' + j + '/' + count + ' at seed ' + seed);
    }
  }
  check(seaMarks(chart({ currents: false })).every(m => m.kind !== 'eddy'), 'opt out of whirlpools');
}

export default function sunwake() {
  passages();
  check(JSON.stringify(chart({ count: 6 })) === JSON.stringify(plan), 'island seeding is reproducible');
  const h = launch('sunwake');
  const p = h.ctx.player;
  const press = (code = 'KeyE') => h.step(1 / 30, { pressed: [code] });
  const click = (widget: string, action: string, value = '') => {
    h.send({ t: 'widgetAction', widget, action, value, player: p.id });
    h.step(1 / 30);
  };
  const status = () => h.find('message', 'voyage').at(-1)?.args[0] as VoyageDisplay;
  const at = (v: Vec3) => { p.teleport(v, 0); h.step(1 / 30); };
  h.run(0.25);
  check(h.ctx.entities.count() === 4, 'the harbour has a crew');
  check(!p.frozen && status().action.includes('Coral Gate'), 'ready on the pier');
  press('KeyM');
  click('sailingLog', 'page', 'shop');
  click('sailingLog', 'buy', 'night');
  check(p.hud.widgetHandle('sailingLog').data.coins === 0 && !p.store.get('voyage'), 'insufficient coins leave the fleet alone');
  click('sailingLog', 'close');

  for (const i of plan.islands.slice(1)) {
    press();
    const state = p.vehicle?.state as SailingState;
    check(!!state && !p.vehicle!.remote && !!p.vehicle!.prop, 'E launches a piloted boat for ' + i.name);
    h.run(12, { dt: 1 / 30, pilot: () => ({ down: ['KeyW'] }),
      until: () => coastDistance(i, state.x, state.z) < 7 });
    check(nearestIsland(plan, state.x, state.z) === i && coastDistance(i, state.x, state.z) < 7,
      'sailing reaches ' + i.name + ' with W, last at ' + state.x + ', ' + state.z);
    press();
    check(!p.vehicle && !p.frozen && Math.abs(p.position.z - i.landing.z) < 0.2, 'land and walk on ' + i.name);
    h.run(0.15);
    paths(h.ctx.world, i);
    if (i.kind === 'grove') {
      at(i.fruit);
      press();
      check(status().provisions > 2, 'fruit gathered');
    }
    if (i.kind === 'lagoon') {
      press('KeyF');
      h.run(4.8, { dt: 1 / 30, until: () => (status().bite ?? -1) >= 0 });
      press('KeyF');
      check(p.achieved('angler') && status().fish === 1, 'reel in the pearl key on the splash');
    }
    at(i.cache);
    press();
    const order = i.kind === 'caldera' ? [0, 2] : i.kind === 'temple' ? [1, 2, 0] :
      i.kind === 'mill' ? [2, 2, 2, 1, 1] : [];
    if (order.length) check(p.hud.widgetHandle('islandLock').shown, 'chest locked on ' + i.name);
    for (const j of order) click('islandLock', 'turn', String(j));
    check(!p.hud.widgetHandle('islandLock').shown, 'chest opened on ' + i.name);
    at(i.timber);
    press();
    at(i.beacon);
    press();
    check(status().lit === i.index && p.achieved('relight'), 'crew lit ' + i.name + ' after collecting both materials');
    at(i.landing);
    if (i.index === 1) {
      check(status().coins === 19, 'rewarded the stone, firewood and beacon');
      press('KeyM');
      click('sailingLog', 'page', 'shop');
      click('sailingLog', 'buy', 'keel');
      check(p.achieved('outfitted') && p.hud.widgetHandle('sailingLog').data.coins === 1, 'upgraded boat and deducted price');
      click('sailingLog', 'close');
    }
  }
  check(p.achieved('finish') && p.store.get<{ voyages: number }>('voyage')?.voyages === 1, 'voyage completed');
  press('KeyM');
  click('sailingLog', 'page', 'shop');
  click('sailingLog', 'buy', 'sell');
  click('sailingLog', 'buy', 'teal');
  check(p.hud.widgetHandle('sailingLog').data.fish === 0, 'the market bought the catch');
  const coins = p.hud.widgetHandle('sailingLog').data.coins;
  click('sailingLog', 'page', 'chart');
  click('sailingLog', 'replay');
  h.run(3, { dt: 1 / 30 });
  check(status().lit === 0 && status().coins === coins && status().level === 1 && status().sail === 'teal', 'new expedition keeps the fleet');
  // Salvage is single-use per expedition. The cabin view returns after
  // cancelling, catching or missing a fish.
  const supply = seaMarks(plan).find(m => m.kind === 'salvage')!;
  press();
  const piloting = () => p.vehicle!.state as SailingState;
  Object.assign(piloting(), { x: supply.x, z: supply.z, speed: 0 });
  h.run(0.24);
  check(status().action.includes('Salvage'), 'supply prompt on approach');
  press();
  check(p.achieved('salvage') && status().coins === coins + 8 && status().provisions === 3, 'salvage paid once');
  press();
  check(status().coins === coins + 8 && !(status().salvage & (1 << (supply.stop - 1))), 'only one salvage from a raft');
  press('KeyF');
  check(status().cast && status().bite! < 0 && Number.isInteger(status().cork), 'the cast starts a fishing view tracking the replicated float');
  h.run(0.42);
  press('KeyE');
  check(!status().cast && !status().fish && status().cork === null, 'an early reel releases the line');
  h.run(0.6);
  press('KeyF');
  h.run(4.8, { dt: 1 / 30, until: () => (status().bite ?? -1) >= 0 });
  press('KeyF');
  check(status().fish === 2 && !status().cast && !!p.vehicle, 'deep sea catch from a stopped skiff');
  h.run(0.7);
  press('KeyF');
  h.run(5.7);
  check(status().fish === 2 && !status().cast, 'a missed bite returns control');
  const whirl = seaMarks(plan).find(m => m.kind === 'eddy')!;
  Object.assign(piloting(), { x: whirl.x, z: whirl.z });
  h.run(0.3);
  check(status().current, 'current detected');
  h.host.dispose();

  const tiny = archipelago({ id: 'short', title: 'Short', tagline: 'One stop' }, { seed: 1, count: 1 });
  const rescue = launch(defineServer(tiny.shared, voyage(tiny.plan, tiny.shared, { endurance: 1, challenges: false })));
  rescue.step(0.05, { pressed: ['KeyE'] });
  rescue.run(1.5, { dt: 1 / 30 });
  check(!rescue.ctx.player.vehicle && rescue.ctx.player.position.z < 10, 'rescued on exhaustion');
  rescue.host.dispose();
  together();
}

function together() {
  const host = new GameHost(games.find(g => g.id === 'sunwake')!, {
    engine: readFileSync('engine/pkg/voxel_engine_bg.wasm'), seed: 7, remote: true, radius: 3, budget: Infinity,
  });
  const tick = () => {
    for (const batch of host.step(1 / 30).values()) for (const e of batch.events) if (e.t === 'error') throw Error(e.text);
  };
  const join = (name: string) => {
    const c = host.connect(name, { account: { id: name.toLowerCase(), name, avatar: null } });
    host.command(c.id, { t: 'start' });
    tick();
    const p = host.sim.ctx.players.find(p => p.name === name)!;
    return { id: c.id, p, use(at?: Vec3) {
      if (at) { p.teleport(at); tick(); }
      host.command(c.id, { t: 'input', input: { ...IDLE_INPUT, active: true, pressed: ['KeyE'], down: ['KeyE'] } });
      tick();
    } };
  };
  const a = join('Mae'), b = join('Ren');
  check(Math.abs(a.p.position.x - b.p.position.x) > 0.75, 'different spawns for simultaneous arrivals');
  const i = plan.islands[1];
  a.use(i.cache);
  check(a.p.store.get<{ coins: number }>('voyage')?.coins === 5, 'saved the chest');
  host.disconnect(a.id);
  b.use(i.timber);
  b.use(i.beacon);
  check(b.p.achieved('relight'), 'another crew member finishes a disconnected sailor’s task');
  const c = join('Mae');
  check(c.p.store.get<{ coins: number }>('voyage')?.coins === 5, 'the first account keeps its own money');
  c.use();
  check(c.p.vehicle, 'late arrival can launch');
  host.disconnect(c.id);
  tick();
  host.dispose();
}
