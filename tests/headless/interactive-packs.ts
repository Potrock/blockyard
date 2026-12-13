import { deepStrictEqual, equal, throws, ok } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defineServer } from '@platform';
import { coursePlan, courseWorld } from '@platform/art';
import { mountScene } from '@platform/kits';
import { assetGuide, packSummary } from '../../src/platform/api/asset-guide';
import { readAssetPack, renameAssetPack } from '../../src/platform/api/asset-pack';
import { assetSheet } from '../../src/platform/host/asset-sheet';
import { archive, generate, readArchive, starter } from '../../src/platform/studio/project';
import { editPrefabs, prefabPack, prefabFile, validateLinks, type PrefabEdit } from '../../src/platform/studio/prefabs';
import { launch } from './_harness';
import { PrefabSession } from '../../src/platform/studio/prefab/session';
import airmail from '../../src/platform/studio/model/airmail.json';
import { compilePack, packSource } from '../../src/platform/studio/model/portable';
import { modelSource } from '../../src/platform/studio/model/format';

export default async function interactivePacks() {
  const post = compilePack(airmail);
  const compact = packSource(post);
  deepStrictEqual(compilePack(compact), post);
  const json = modelSource(compact);
  deepStrictEqual(compilePack(JSON.parse(json)), post);
  ok(json.length < JSON.stringify(compact, null, 2).length / 2);
  const awkward = { text: ' [\n "quoted", \\"[]",\n ",  ] ', group: [[-1e-12, 0, 1, '\"\t,\n [  ]'], [], ['hello', 'world']] };
  deepStrictEqual(JSON.parse(modelSource(awkward)), awkward);
  ok(JSON.stringify(compact).length < JSON.stringify(post).length / 20);
  const mail = assetSheet(post);
  ok(mail.image && !('omitted' in mail));
  ok('prefabs' in mail && mail.prefabs?.[0].actors === 1);
  const renamedMail = renameAssetPack(post, 'couriers');
  deepStrictEqual(compilePack(packSource(renamedMail)), renamedMail);
  const carry = renamedMail.prefabs![0].logic!.nodes.find(n => n.type === 'carry')!;
  equal(carry.prop.asset, 'couriers/letter');
  const office = editPrefabs({ ...starter('world'), packs: [renamedMail] }, [
    { op: 'import', pack: 'couriers', prefab: 'delivery' },
    { op: 'place', instance: { id: 'east', prefab: 'couriers__delivery', x: 15, y: 70, z: -2 } },
    { op: 'place', instance: { id: 'west', prefab: 'couriers__delivery', x: -15, y: 70, z: -2 } },
  ]);
  const code = generate(office)['client.ts'];
  equal(code.match(/couriers\/letter\.glb/g)?.length, 1, 'one model import for both linked copies');
  equal(code.match(/receive/g)?.length, 2, 'both carry rules select the same model');
  ok(code.includes('firstPerson.questProps('));
  const delivery = prefabPack(office, 'couriers__delivery', 'coast');
  deepStrictEqual(delivery.models!.map(m => m.id), ['clover', 'lamp', 'letter']);
  equal(delivery.prefabs![0].logic!.nodes.find(n => n.type === 'carry')!.prop.asset, 'coast/letter');
  deepStrictEqual(generate(await readArchive(await archive(office))), generate(office));
  throws(() => readAssetPack({ ...delivery, models: delivery.models!.slice(0, 2) }), /Missing|Unknown/);
  const quiet = structuredClone(post);
  delete quiet.models![0].animation;
  deepStrictEqual(compilePack(packSource(quiet)), quiet);
  throws(() => compilePack({ ...airmail, models: [{ ...airmail.models[0], glb: '@clover' }] }), /one of/);
  throws(() => compilePack({ ...airmail, models: Array(17).fill(airmail.models[0]) }), /16 assets/);
  const pack = assetGuide('crossing').pack;
  const copy = renameAssetPack(pack, 'jetty');
  const { prefabs } = packSummary(copy);
  equal(prefabs?.[0].key, 'jetty__ferry');
  equal(prefabs?.[0].parts, 6);
  equal(prefabs?.[0].rules, 7);
  equal(prefabs?.[0].actors, 1);
  deepStrictEqual(prefabs?.[0].channels, [1]);
  ok(prefabs?.[0].actions.includes('choice'));
  const shot = assetSheet(copy, copy.finish, 'iso', undefined, 'ferry');
  ok(shot.image && shot.image.data.length > 2000);
  throws(() => readAssetPack({ ...pack, id: 'alias' }), /Missing/);
  throws(() => readAssetPack({ ...pack, prefabs: [{ id: 'loop', parts: [{ id: 'x', prefab: 'loop' }] }] }), /cycle/);
  throws(() => readAssetPack({ ...pack, prefabs: [{ id: 'mix', parts: [{ id: 'x', asset: 'other/model' }] }] }), /Unknown|Missing/);
  throws(
    () => readAssetPack({ ...pack, prefabs: [{ id: 'mix', parts: [{ id: 'x', asset: 'Keeper Classic Coast' }], script: 'alert()' }] }),
    /Unknown/,
  );
  const base = { ...starter('hunt'), packs: [copy] };
  const use: PrefabEdit = { op: 'import', pack: 'jetty', prefab: 'ferry' };
  const imported = editPrefabs(base, [use, use]);
  equal(imported.prefabs?.definitions.length, 2);
  equal(imported.scene.length, 0);
  deepStrictEqual(generate(base), generate(imported), 'imports are inert');
  const conflicting = editPrefabs(imported, [
    { op: 'define', replace: true, definition: { ...imported.prefabs!.definitions[1], name: 'My version' } },
  ]);
  throws(() => editPrefabs(conflicting, [use]), /already uses/);
  const renamed = editPrefabs(conflicting, [{ ...use, as: 'extra' }]);
  equal(renamed.prefabs?.definitions.length, 4);
  const editor = new PrefabSession(starter('hunt'));
  editor.fromPack('jetty', 'ferry', [copy]);
  editor.undo();
  equal(editor.project, editor.original, 'cancel and undo remove both the definitions and the pack');
  editor.redo();
  editor.fromPack('jetty', 'ferry');
  equal(editor.definitions.length, 2);
  editor.place({ x: 2, y: 70, z: 4 });
  editor.place({ x: 2, y: 70, z: 4 });
  equal(editor.links[1].channelOffset, 1);
  ok(editor.links[1].x !== editor.links[0].x || editor.links[1].z !== editor.links[0].z, 'second copy has space');
  editor.define({ name: 'Personal version' });
  editor.fromPack('jetty', 'ferry');
  equal(editor.definitions.length, 4);
  equal(editor.definitions.find((d) => d.id === 'jetty__ferry')?.name, 'Personal version');
  equal(editor.links.length, 0);
  const full = new PrefabSession({
    ...imported,
    scene: Array.from({ length: 30 }, (_, i) => ({
      id: 'latch' + i,
      asset: 'Gate Classic Harbor',
      x: -50 + i,
      y: 70,
      z: 50,
      yaw: 0,
      scale: 1,
      components: [{ type: 'Latch' as const, value: i + 1 }],
    })),
  });
  full.open('jetty__ferry');
  throws(() => full.place({ x: 1, y: 70, z: 3 }), /free channel/);
  equal(full.dirty, false);
  const glb = readFileSync('src/games/arena/monsters/models/bat.glb').toString('base64');
  const rig = readAssetPack({ id: 'bat', name: 'Bat', models: [{ id: 'signal', name: 'Wing', glb, animation: 'idle' }] });
  const source = packSource(rig);
  deepStrictEqual(compilePack(packSource(rig, true)), rig);
  deepStrictEqual(
    compilePack(source, () => rig),
    rig,
  );
  throws(() => compilePack(source), /references/);
  throws(() => compilePack(source, () => post), /Missing original/);
  const combo = readAssetPack({ ...post, models: [...post.models!, ...rig.models!] });
  deepStrictEqual(
    compilePack(packSource(combo), () => combo),
    combo,
  );
  const mixed = editPrefabs({ ...base, packs: [pack, copy, rig] }, [
    {
      op: 'define',
      definition: {
        id: 'design',
        parts: ['crossing/signal Harbor', 'jetty/signal Festival', 'bat/signal'].map((asset, i) => ({ id: 'item' + i, asset, x: i * 2 })),
      },
    },
  ]);
  const merged = prefabPack(mixed, 'design', 'lanterns');
  deepStrictEqual(
    merged.prefabs?.[0].parts.map((o) => 'asset' in o && o.asset),
    ['lanterns/signal Harbor', 'lanterns/signal-2 Festival', 'lanterns/signal-3'],
  );
  equal(merged.models?.[0].glb, glb);
  equal(merged.models?.[0].animation, 'idle');
  const view = assetSheet(merged, undefined, undefined, undefined, 'design');
  ok('omitted' in view && view.omitted?.includes('lanterns/signal-3') && view.image);
  const placed = editPrefabs(imported, [
    { op: 'place', instance: { id: 'west', prefab: 'jetty__ferry', x: -3, y: 70, z: -2 } },
    { op: 'place', instance: { id: 'east', prefab: 'jetty__ferry', x: 4, y: 70, z: -2, channelOffset: 3 } },
  ]);
  const restored = await readArchive(await archive(placed));
  deepStrictEqual(restored.prefabs, placed.prefabs);
  deepStrictEqual(restored.packs, placed.packs);
  const { compiled, groups } = validateLinks(restored);
  equal(compiled.nodes.length, 14);
  equal(groups.length, 2);
  equal(groups[0].objects.filter((o) => o.asset === 'jetty/signal Harbor').length, 2);
  ok(generate(restored)['meta.ts'].includes('KeyG'));
  const clean = prefabFile(placed, 'jetty__ferry');
  equal(clean.packs[0].prefabs, undefined, 'an exported part never embeds another pack library');
  const packed = prefabPack(placed, 'jetty__ferry', 'travel');
  equal(packed.prefabs![0].id, 'jetty__ferry');
  ok(JSON.stringify(packed).includes('travel/signal Harbor'));
  ok(!JSON.stringify(packed).includes('jetty/signal Harbor'));
  const standard = readAssetPack({
    id: 'seats',
    name: 'Seats',
    prefabs: [{ id: 'seat', parts: [{ id: 'chair', asset: 'Bench Classic Coast' }] }],
  });
  ok(assetSheet(standard).image);
  const plan = coursePlan('hunt', 8);
  let scene: ReturnType<typeof mountScene>;
  const room = launch(
    defineServer(courseWorld({ id: 'crossings', title: 'Crossings' }, plan), {
      start(game) {
        scene = mountScene(game, restored.scene, plan.boxes, restored.packs, {}, compiled);
      },
    }),
    { radius: 2 },
  );
  const player = room.ctx.players[0];
  const answer = (x: number, action: 'yes' | 'no') => {
    player.teleport({ x, y: 70.14, z: 0.5 });
    room.run(0.4);
    room.step(1 / 30, { pressed: ['KeyG'] });
    room.run(0.2);
    const prompt = player.hud.widgetHandle('studioChoice');
    ok(prompt.shown, 'keeper asks a question');
    room.send({ t: 'widgetAction', widget: 'studioChoice', player: player.id, action, value: String(prompt.data.id) });
    room.run(0.4);
    ok(!prompt.shown);
  };
  answer(-1.58, 'no');
  ok(!scene!.active(1) && !scene!.active(4), 'declining leaves both shut');
  answer(5.42, 'yes');
  ok(!scene!.active(1) && scene!.active(4), 'only the requested gate opens');
  room.run(8.1);
  ok(!scene!.active(4), 'timed gate closes');
  answer(-1.58, 'yes');
  ok(scene!.active(1) && !scene!.active(4));
  console.log('portable artwork and dialogue, two independent gates, both answers and automatic closing');
}
