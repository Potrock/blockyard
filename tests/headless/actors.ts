import { deepStrictEqual, equal, throws, ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  Blueprint,
  castLook,
  defineGame,
  readScene,
  readActor,
  readPrefabs,
  actorIdle,
  isActor,
  actorTarget,
  readRoutine,
  expandPrefabs,
  readLogic,
  type Routine,
  type Vec3,
} from '@platform';
import { WalkRoute, mountScene, villagers } from '@platform/kits';
import { ActorSession, branches, localTarget, recipes, roles } from '../../src/platform/studio/actors/session';
import { PLAIN_LOOK } from '../../src/platform/character/look';
import { Headless } from '../../src/platform/host/headless';
import { starter, archive, readArchive, generate } from '../../src/platform/studio/project';
import { editPrefabs, validateLinks } from '../../src/platform/studio/prefabs';
import { packFile } from '../../src/platform/studio/model/glb';
import { compileModel } from '../../src/platform/studio/model/rig';
import { example as design } from '../../src/platform/studio/model/examples';

const wasm = readFileSync('engine/pkg/voxel_engine_bg.wasm');
const point = (x: number, z: number, y = 64) => ({ x, y, z });
const origin = point(-5.5, 0.5);
const target = point(5.5, 0.5);
const walk: Routine = { type: 'walk', x: 11, y: 0, z: 0 };
const tree: Routine = {
  type: 'selector',
  children: [
    {
      type: 'near',
      range: 3,
      child: {
        type: 'sequence',
        children: [
          { type: 'gesture', clip: 'wave', cooldown: 5 },
          { type: 'say', text: 'Welcome!', cooldown: 5, range: 3 },
          { type: 'face', range: 3, seconds: 1 },
        ],
      },
    },
    { type: 'sequence', children: [walk, { type: 'wait', seconds: 0.8 }, { type: 'home' }] },
  ],
};
const person = {
  id: 'test-guide',
  asset: 'Guide Classic Coast',
  ...origin,
  yaw: 0,
  scale: 1,
  components: [],
  actor: { name: 'Lin', look: { hat: 'beanie', topColor: '#8E77CA' }, speed: 2.7, routine: tree },
};
function example(terrain: Blueprint, props: unknown[] = []) {
  let scene: ReturnType<typeof mountScene>;
  const game = defineGame({
    id: 'residents',
    title: 'Residents',
    world: { terrain: 'void', structures: [terrain], spawn: point(0.5, 8.5), time: 0.4, freezeTime: true },
    start(game) {
      scene = mountScene(game, readScene([person, ...props]));
    },
  });
  const h = new Headless(game, { wasm, radius: 3, wire: true });
  h.start();
  h.run(0.18);
  const actor = scene!.actor(person.id)!;
  return { h, actor, controller: scene!.controller(person.id)! };
}
function ground() {
  const map = new Blueprint({ x: -11, y: 63, z: -10 }, { x: 23, y: 7, z: 21 });
  map.fill({ x: -11, y: 63, z: -10 }, { x: 11, y: 63, z: 10 }, 'stone');
  return map;
}
function trace(h: Headless, p: () => Vec3, goal: Vec3, seconds: number) {
  let detour = 0,
    min = 64,
    max = 64;
  const reached = () => Math.hypot(goal.x - p().x, goal.z - p().z) < 0.48;
  const dt = h.run(seconds, {
    until: () => {
      detour = Math.max(detour, Math.abs(p().z - 0.5));
      min = Math.min(min, p().y);
      max = Math.max(max, p().y);
      return reached();
    },
  });
  if (!reached())
    throw Error('missed ' + JSON.stringify(goal) + ' reached ' + JSON.stringify(p()) + ' detour ' + detour + ' min ' + min + ' max ' + max);
  return { dt, detour, min, max };
}

function customActor() {
  const file = packFile(compileModel(design('koi')));
  const packs = [{ id: 'pond', version: 1 as const, name: 'Pond', finish: 'Coast' as const, assets: [], models: [file] }];
  const asset = 'pond/cloud-koi';
  const actor = { name: 'Nori', model: { width: 0.4, height: 0.75, clips: { wave: 'Loop' } }, speed: 2.8, routine: walk };
  const source = { ...person, asset, actor };
  const [o] = readScene([source], packs);
  const [decoration] = readScene([{ ...source, actor: undefined }], packs);
  ok(isActor(o) && !isActor(decoration));
  const studio = new ActorSession({ ...starter('hunt'), packs, scene: [decoration] }, decoration.id);
  ok(studio.dirty && isActor(studio.object));
  deepStrictEqual(studio.animations, ['Loop']);
  studio.actor(actor);
  equal(studio.settings.model?.clips?.wave, 'Loop');
  throws(() => studio.actor({ model: { clips: { wave: 'absent' } } }), /clip/);
  throws(() => studio.style(PLAIN_LOOK), /appearance/);
  ok(!isActor(studio.asProp()));
  studio.startDialogue();
  throws(() => studio.asProp(), /character/);
  studio.undo();
  ok(!studio.graph);
  studio.redo();
  ok(studio.talk);
  equal(actorIdle(actor, file.animation), 'Loop');
  equal(actorIdle({ model: { clips: { walk: 'Loop' } } }, file.animation), undefined);
  throws(() => readScene([{ ...source, actor: { look: { hat: 'cap' } } }], packs), /original appearance/);
  throws(() => readScene([{ ...person, actor }]), /model settings/);
  throws(() => readScene([{ ...source, actor: { model: { clips: { idle: 'Missing' } } } }], packs), /has no idle clip/);
  throws(() => readScene([{ ...source, components: [{ type: 'Lift', value: 2 }] }], packs), /prop components/);
  throws(() => readActor({ model: { clips: { wave: 5 } } }), /wave/);
  throws(() => readActor({ model: { height: 0 } }), /height/);
  throws(() => readActor({ model: { clips: { idle: 'same', walk: 'same' } } }), /different/);
  const graph = {
    nodes: [
      { type: 'talk', object: o.id, id: 'talk', next: 'hi' },
      { type: 'wave', object: o.id, id: 'hi' },
    ],
  };
  const logic = readLogic(graph, [o]);
  throws(() => readLogic(graph, [decoration]), /character/);
  const copies = Array.from({ length: 9 }, (_, i) => ({ ...source, id: 'fish' + i }));
  throws(() => readScene(copies, packs), /8 characters/);
  throws(
    () =>
      readPrefabs(
        { definitions: [{ id: 'fish', parts: [{ ...o, y: 0 }] }], instances: copies.map((c) => ({ id: c.id, prefab: 'fish' })) },
        packs,
      ),
    /8 characters/,
  );
  const created = generate({ ...starter('hunt'), packs, scene: [o], logic });
  ok(created['server.ts'].includes('pond/cloud-koi') && created['server.ts'].includes('Nori'));
  const map = ground();
  // A one-block high tunnel. A custom body must fit in both the search and simulation.
  map.fill(point(-1, -10, 65), point(1, 10, 68), 'stone');
  let scene: ReturnType<typeof mountScene>;
  const game = defineGame({
    id: 'fish',
    title: 'Fish',
    world: { terrain: 'void', structures: [map], spawn: point(-4.5, 3.5) },
    start(game) {
      scene = mountScene(game, [o], [], [], { [asset]: { url: 'pond.glb', animation: file.animation } }, logic);
    },
  });
  const h = new Headless(game, { wasm, radius: 3, wire: true });
  h.start();
  h.run(0.2);
  const npc = scene!.actor(o.id)!;
  ok(npc && !scene!.prop(o.id));
  const motion = trace(h, () => npc.position, target, 9);
  ok(motion.detour < 1, 'walk through the low passage');
}

export default async function actors() {
  customActor();
  const [normalized] = readScene([person]);
  equal(castLook(normalized.asset, normalized.actor)?.topColor, '#8e77ca');
  deepStrictEqual(normalized.actor?.routine, tree);
  deepStrictEqual(readRoutine({ type: 'gesture' }), { type: 'gesture', clip: 'wave', cooldown: 4 });
  throws(() => readActor({ speed: 100 }), /speed/);
  throws(() => readActor({ look: { hat: 'cactus' } }), /hat/);
  throws(() => readActor({ look: { jerseyNumber: 7 } }), /jerseyNumber/);
  throws(() => readActor({ look: { jerseyNumber: 'abc' } }), /jerseyNumber/);
  equal(readActor({ look: roles.Playmaker }).look?.jerseyNumber, '07');
  throws(() => readActor({ look: { topColor: 'red' } }), /hex/);
  throws(() => readActor({ unknown: 1 }), /Unknown/);
  throws(() => readScene([{ ...person, asset: 'Crate Classic Harbor' }]), /character asset/);
  throws(() => readRoutine({ type: 'wait', seconds: NaN }), /seconds/);
  throws(() => readRoutine({ type: 'walk', x: 5, z: 0, extra: 1 }), /Unknown/);
  throws(() => readRoutine({ type: 'selector', children: Array(32).fill(walk) }), /32 steps/);
  throws(() => readRoutine(Array.from({ length: 6 }).reduce((a) => ({ type: 'near', child: a }), walk as unknown)), /6 levels/);
  const to = actorTarget({ ...origin, yaw: 90, scale: 0.5 }, { x: 0, y: 2, z: 4 });
  equal(to.y, 65);
  equal(to.x, -3.5);
  ok(Math.abs(to.z - 0.5) < 0.00001);
  deepStrictEqual(localTarget({ ...origin, yaw: 90, scale: 0.5 }, to), { x: 0, y: 2, z: 4 });
  const author = new ActorSession({ ...starter('hunt'), scene: [normalized] }, normalized.id);
  ok(!author.dirty);
  author.style(PLAIN_LOOK);
  for (const look of Object.values(roles)) author.style(look);
  for (const name of Object.keys(recipes)) author.preset(name);
  author.preset('Walk a route');
  const beforePoint = author.root;
  author.addPoint({ x: 8, y: 1, z: 3 });
  equal(branches(author.root).filter((b) => b.node.type === 'walk').length, 3);
  equal(author.path[0], 1);
  equal(branches(author.root).at(-1)?.node.type, 'home');
  const inserted = author.selected;
  author.reorder('copy');
  author.reorder('up');
  author.reorder('remove');
  deepStrictEqual(author.selected, inserted);
  for (let i = 0; i < 4; i++) author.undo();
  deepStrictEqual(author.root, beforePoint);
  author.redo();
  deepStrictEqual(author.selected, inserted);
  author.startDialogue();
  const ask = author.talk!.next!;
  const prev = author.conversation.find((n) => n.id === ask)!.next;
  const question = author.followUp(ask, 'next');
  equal(author.conversation.find((n) => n.id === question)!.next, prev);
  author.line(question, { text: 'Would you like to take the short route?' });
  equal(author.conversation.length, 6);
  ok(generate({ ...author.project, scene: author.scene, logic: author.graph })['server.ts'].includes('short route'));
  const p = editPrefabs(starter('hunt'), [
    { op: 'define', definition: { id: 'market', parts: [{ ...person, x: 0, y: 0, z: 0 }] } },
    { op: 'place', instance: { id: 'stop', prefab: 'market', yaw: 90, x: 5 } },
  ]);
  const rebuilt = await readArchive(await archive(p));
  const generated = expandPrefabs(rebuilt.prefabs!);
  deepStrictEqual(generated.objects[0].actor, normalized.actor);
  ok(generate(rebuilt)['server.ts'].includes('Welcome!'));
  throws(() => validateLinks({ ...p, scene: p.scene.map((o) => ({ ...o, actor: { name: 'Changed' } })) }), /linked prefab/);
  const flat = { fits: (p: Vec3) => p.y >= 64 && Math.abs(p.z) < 8 && Math.abs(p.x) < 10 && (p.x < 0 || p.x >= 1 || p.z > 3 || p.y >= 67) };
  const route = new WalkRoute(flat, origin, target);
  equal(route.advance(1), undefined);
  const path = route.advance(480)!;
  ok(path.length >= 11 && path.some((a) => a.x === 0.5 && a.z > 3));
  deepStrictEqual(path.at(-1), target);
  equal(new WalkRoute(flat, origin, target, 2).advance(), null);
  const chasm = new WalkRoute({ fits: (p) => p.y >= 64 || Math.abs(p.x) < 1 }, origin, target, 96);
  equal(chasm.advance(480), null);
  equal(new WalkRoute({ fits: () => true }, point(0.5, 0.5, 1), point(2.5, 0.5, 1)).advance(480), null);
  // A wall built while the actor is in motion invalidates the current path.
  const changes = example(ground());
  changes.h.run(0.5);
  for (let y = 64; y < 67; y++) for (let z = -2; z <= 2; z++) changes.h.ctx.world.setBlock(0, y, z, 'stone');
  ok(trace(changes.h, () => changes.actor.position, target, 9).detour > 2);
  const doorway = example(ground());
  for (let y = 64; y < 68; y++) for (let z = -2; z <= 2; z++) if (z !== 0 || y >= 66) doorway.h.ctx.world.setBlock(0, y, z, 'stone');
  const room = doorway.h.ctx.world;
  const door = point(0.5, 0.5);
  ok(room.fits(door));
  ok(!room.fits(door, { width: 0.9, height: 2.7 }));
  ok(!room.fits(door, { width: 1.1, height: 1.8 }));
  ok(!room.fits(door, { width: NaN, height: 1 }));
  ok(!room.fits(door, { width: 1, height: 1e9 }));
  const tall = new WalkRoute(room, origin, target, 480, { width: 0.9, height: 2.7 });
  ok(tall.advance(480)?.some((n) => Math.abs(n.z - 0.5) > 2));
  ok(new WalkRoute(room, origin, target).advance(480)?.every((n) => n.z === 0.5));
  const map = ground();
  map.fill(point(0, -3), point(0, 3, 66), 'stone');
  let town: ReturnType<typeof villagers>;
  const residents = new Headless(
    defineGame({
      id: 'residents',
      title: 'Residents',
      world: { terrain: 'void', structures: [map], spawn: point(0.5, 8.5) },
      start(game) {
        town = villagers(game, [
          { id: 'guide', name: 'Lin', look: {}, position: origin, path: [target], speed: 2.7, greet: 0 },
          { id: 'helper', name: 'Mara', look: {}, position: origin, routine: tree, speed: 2.7 },
        ]);
      },
    }),
    { wasm, radius: 3, wire: true },
  );
  residents.start();
  ok(trace(residents, () => town!.actor('guide')!.position, target, 12).detour > 3);
  ok(town!.actor('helper')!.position.x > 0);
  const { h, actor, controller } = example(map);
  const result = trace(h, () => actor.position, target, 11);
  ok(result.detour > 3.25 && result.min > 63.95);
  h.run(1);
  trace(h, () => actor.position, origin, 11);
  h.ctx.players[0].teleport(point(-5.5, 1.8));
  h.run(0.4);
  equal(controller.active, 'face');
  const before = { ...actor.position };
  h.run(0.8);
  ok(Math.hypot(actor.position.x - before.x, actor.position.z - before.z) < 0.2);
  h.ctx.players[0].teleport(point(0, 8.5));
  h.run(0.45);
  equal(controller.active, 'walk');
  const step = ground();
  step.fill(point(0, -10), point(0, 10), 'stone');
  const over = example(step);
  const jump = trace(over.h, () => over.actor.position, target, 8);
  ok(jump.max > 64.9);
  const block = example(ground(), [{ id: 'fence', asset: 'Gate Classic Orchard', ...point(0.5, 0.5), scale: 1, yaw: 90, components: [] }]);
  const around = trace(block.h, () => block.actor.position, target, 9);
  ok(around.detour > 1.8);
  const speaker = readScene([{ ...person, actor: { name: 'Mina' } }]);
  const talk = { type: 'talk', id: 'meet', object: person.id, range: 4, once: true, next: 'ask' };
  const logic = readLogic(
    {
      nodes: [
        talk,
        { type: 'choice', id: 'ask', title: 'Mina', text: 'Shall I open the gate?', yes: 'Yes', no: 'No', next: 'open' },
        { type: 'open', id: 'open', channel: 3, seconds: 5 },
      ],
    },
    speaker,
  );
  throws(() => readLogic({ nodes: [...logic.nodes, { ...talk, id: 'again' }] }, speaker), /one Talk/);
  for (const template of ['hunt', 'isles', 'world'] as const) {
    const source = generate({ ...starter(template), scene: speaker, logic });
    ok(source['meta.ts'].includes('KeyG'));
  }
  let world: ReturnType<typeof mountScene>;
  const convo = new Headless(
    defineGame({
      id: 'town',
      title: 'Town',
      world: { terrain: 'void', structures: [ground()], spawn: point(0.5, 8.5) },
      start(game) {
        world = mountScene(game, speaker, [], [], {}, logic);
      },
    }),
    { wasm, radius: 3, wire: true },
  );
  convo.start();
  convo.run(0.22);
  const player = convo.ctx.players[0];
  const prompt = () => player.hud.widgetHandle('studioChoice');
  const hint = () => player.hud.widgetHandle('studioTalk');
  const tap = () => {
    convo.step(1 / 30, { pressed: ['KeyG'] });
    convo.run(0.15);
  };
  tap();
  ok(!prompt().shown);
  player.teleport(point(-5.5, 3.5));
  for (let y = 64; y < 67; y++) convo.ctx.world.setBlock(-6, y, 2, 'stone');
  convo.run(0.35);
  tap();
  ok(!prompt().shown && !hint().shown);
  for (let y = 64; y < 67; y++) convo.ctx.world.setBlock(-6, y, 2, 'air');
  convo.run(0.35);
  ok(hint().shown && !prompt().shown);
  const touch = (value: string) => convo.send({ t: 'widgetAction', widget: 'studioTalk', player: player.id, action: 'talk', value });
  touch('wrong');
  ok(!prompt().shown);
  touch(String(hint().data.id));
  ok(prompt().shown && !hint().shown);
  equal(world!.controller(person.id)!.active, 'talk');
  const send = (value: string) => convo.send({ t: 'widgetAction', widget: 'studioChoice', player: player.id, action: 'yes', value });
  send('old-token');
  ok(!world!.active(3));
  send(String(prompt().data.id));
  ok(world!.active(3));
  convo.run(1);
  tap();
  ok(!prompt().shown);
  console.log('walked around a wall, over a step, past a solid prop, paused to greet and resumed');
}
