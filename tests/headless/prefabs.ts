import { deepStrictEqual, equal, throws, ok } from 'node:assert/strict';
import { assetGuide } from '../../src/platform/api/asset-guide';
import { expandPrefabs, readPrefabs, type PrefabPart } from '../../src/platform/api/prefab';
import { archive, generate, readArchive, restore, starter, type Project } from '../../src/platform/studio/project';
import { editPrefabs, capturePrefab, validateLinks, prefabFile, importPrefab } from '../../src/platform/studio/prefabs';
import { changeWorld } from '../../src/platform/studio/world';
import { prefabPreview } from '../../src/platform/host/prefab-preview';
import { PrefabSession } from '../../src/platform/studio/prefab/session';
import { examples } from '../../src/platform/studio/prefab/examples';

const seat = { id: 'seat', asset: 'Bench Classic Orchard' };
const button = { id: 'key', asset: 'Crate Classic Orchard', x: 2, components: [{ type: 'Plate', value: 2 }] };
const arch = { id: 'arch', asset: 'Gate Classic Orchard', z: 1, components: [{ type: 'Latch', value: 2 }] };
const nodes = [
  { id: 'step', type: 'enter', object: 'key', next: 'lift' },
  { id: 'lift', type: 'open', channel: 2, seconds: 3 },
];
const gate = { id: 'gate', parts: [button, arch], logic: { nodes } };
const park = { id: 'park', parts: [{ id: 'door', prefab: 'gate', x: 3, yaw: 90, channelOffset: 1 }, seat] };
const left = { id: 'west', prefab: 'park', x: -8, z: 0, y: 70, yaw: 90, channelOffset: 28 };

export default async function prefabs() {
  const lib = { definitions: [park, gate], instances: [left] };
  const a = expandPrefabs(lib);
  equal(a.objects.length, 3);
  const key = a.objects[0];
  deepStrictEqual([key.x, key.y, key.z, key.yaw, key.id], [-10, 70, -3, 180, 'west__door__key']);
  equal(key.components[0].value, 1);
  equal(a.objects[1].components[0].value, 1);
  deepStrictEqual(a.logic.nodes, [
    { id: 'west__door__step', type: 'enter', object: key.id, range: 3, once: false, next: 'west__door__lift' },
    { id: 'west__door__lift', type: 'open', channel: 1, seconds: 3 },
  ]);
  const p = editPrefabs(starter('world'), [
    { op: 'define', definition: gate },
    { op: 'define', definition: park },
    { op: 'place', instance: left },
    { op: 'duplicate', id: 'west', as: 'east', changes: { x: 12, scale: 1.5, yaw: 0, channelOffset: 1 } },
  ]);
  const same = await readArchive(await archive(p));
  deepStrictEqual(same.prefabs, p.prefabs);
  deepStrictEqual(same.scene, p.scene);
  ok(generate(p)['server.ts'].includes('east__door__step'), 'events are packed with instances');
  ok(!generate(p)['server.ts'].includes('"prefab"'), 'linked groups incur no per-frame interpretation');
  equal(p.scene[3].components[0].value, 4);
  const def = { ...gate, parts: [button, { ...arch, y: 1 }] };
  throws(() => editPrefabs(p, [{ op: 'define', definition: def }]), /replace/);
  const b = editPrefabs(p, [{ op: 'define', definition: def, replace: true }]);
  equal(b.scene[1].y, 71);
  equal(b.scene[4].y, 71.5);
  equal(p.scene[4].y, 70, 'immutable');
  const loose = editPrefabs(b, [
    { op: 'detach', id: 'east' },
    { op: 'remove', id: 'west' },
    { op: 'delete', id: 'park' },
  ]);
  equal(loose.scene.length, 3);
  equal(loose.prefabs?.instances.length, 0);
  equal(loose.logic?.nodes[0].id, 'east__door__step', 'detach keeps work');
  equal(validateLinks(loose).compiled.nodes.length, 2);
  const d = editPrefabs(loose, [{ op: 'capture', id: 'custom', objects: loose.scene.map((o) => o.id), rules: true }]);
  equal(d.prefabs?.definitions[1].logic?.nodes.length, 2);
  const parts = capturePrefab(p, { op: 'capture', id: 'pair', objects: [key.id, p.scene[5].id] }).parts;
  equal(parts.length, 2);
  ok(
    parts.every((item) => 'prefab' in item),
    'capturing a group keeps a nested reference',
  );
  const raised = changeWorld(p, { brushes: [{ tool: 'raise', x: -8, z: 0, radius: 0, amount: 3 }] });
  equal(raised.scene[0].y - p.scene[0].y, 3, 'pivot moves every child as a group');
  equal(raised.scene[3].y, p.scene[3].y);
  ok(restore(raised));
  equal(restore({ ...p, scene: p.scene.slice(1) }), null);
  throws(() => validateLinks({ ...p, scene: p.scene.map((o) => ({ ...o, y: o.y + 1 })) }), /belongs to/);
  throws(() => editPrefabs(p, [{ op: 'delete', id: 'gate' }]), /Missing prefab/);
  throws(() => editPrefabs(p, [{ op: 'update', id: 'west', changes: { scale: 8 } }]), /Scale/);
  const invalid = { ...p, logic: { nodes: [{ type: 'enter', id: 'find', object: key.id, range: 3, once: false }] } } as Project;
  throws(() => editPrefabs(invalid, [{ op: 'remove', id: 'west' }]), /needs object/);
  throws(
    () =>
      readPrefabs({
        definitions: [
          { id: 'a', parts: [{ id: 'inside', prefab: 'b' }] },
          { id: 'b', parts: [{ id: 'outside', prefab: 'a' }] },
        ],
      }),
    /cycle/,
  );
  const chain = Array.from({ length: 7 }, (_, i) => ({ id: 'a' + i, parts: i ? [{ id: 'nested', prefab: 'a' + (i - 1) }] : [seat] }));
  throws(() => readPrefabs({ definitions: chain }), /levels/);
  const many = { id: 'town', parts: Array.from({ length: 10 }, (_, i) => ({ id: 'm' + i, prefab: 'park' })) };
  throws(
    () => expandPrefabs({ definitions: [gate, park, many], instances: [0, 1, 2].map((i) => ({ id: 'city' + i, prefab: 'town' })) }),
    /Expanded/,
  );
  throws(() => expandPrefabs({ definitions: [{ id: 'a', parts: [seat, seat] }] }), /Duplicate/);
  throws(() => expandPrefabs({ definitions: [{ id: 'a', parts: [{ ...seat, url: 'no' }] }] }), /Unknown/);
  throws(
    () => expandPrefabs({ definitions: [{ id: 'a', parts: [{ ...seat, y: -5 }] }], instances: [{ id: 'home', prefab: 'a', y: 2 }] }),
    /number/,
  );
  const pack = assetGuide('harbor').pack,
    asset = pack.id + '/' + pack.assets[0].id + ' ' + pack.finish;
  const user = editPrefabs({ ...p, packs: [pack] }, [
    {
      op: 'define',
      definition: {
        id: 'market',
        parts: [
          { id: 'entry', prefab: 'gate' },
          { id: 'item', asset },
        ],
      },
    },
  ]);
  const exported = prefabFile(user, 'market');
  equal(exported.packs[0].assets.length, 1);
  deepStrictEqual(
    exported.definitions.map((x) => x.id),
    ['gate', 'market'],
  );
  const dest = importPrefab(starter('hunt'), exported);
  deepStrictEqual(prefabFile(dest, 'market'), exported);
  const again = importPrefab(dest, exported);
  equal(again.packs?.length, 1);
  throws(
    () => importPrefab(dest, { ...exported, definitions: exported.definitions.map((def) => ({ ...def, name: 'collision' })) }),
    /already uses/,
  );
  const changed = structuredClone(exported);
  changed.packs[0].assets[0].name = 'Different';
  throws(() => importPrefab(dest, changed), /already uses/);
  const shot = prefabPreview(user.prefabs!, 'market', [pack], true);
  ok('image' in shot && shot.image && shot.image.data.length > 3000);
  const nested: PrefabPart = { id: 'x', prefab: 'park', x: 0, y: -0.5, z: 0, yaw: 0, scale: 0.5 };
  const s = expandPrefabs({ definitions: [gate, park, { id: 'tiny', parts: [nested] }], instances: [{ id: 't', prefab: 'tiny' }] });
  equal(s.objects[0].y, 69.5);
  equal(s.objects[0].scale, 0.5);
  const plain = starter('hunt');
  const editor = new PrefabSession(plain);
  const baseScene = plain.scene.length;
  for (const example of examples) editor.create(example);
  editor.open('market', 'seller');
  equal(editor.part?.id, 'seller');
  editor.patch({ x: 2 });
  equal(editor.part?.x, 2);
  editor.undo();
  equal(editor.part?.x, 0.8);
  editor.redo();
  equal(editor.part?.x, 2);
  editor.open('group');
  editor.add('prefab', 'market');
  editor.add('asset', 'Bench Wide Coast');
  editor.duplicate();
  editor.remove();
  editor.place({ x: 3, y: 70, z: 1 });
  const reload = new PrefabSession(editor.project, editor.project.scene.find((o) => o.id.endsWith('market__seller'))?.id);
  equal(reload.id, 'group');
  equal(reload.selected, 'market');
  equal(reload.captureRows.filter((o) => o.linked).length, 1);
  reload.capture('Group and events', [reload.captureRows.find((o) => o.linked)!.id], true);
  equal(reload.current!.parts.length, 1);
  equal(reload.current!.id, 'group-and-events');
  equal(
    reload.nestable.some((p) => p.id === 'group-and-events'),
    false,
  );
  reload.open('market');
  throws(() => reload.delete(), /Used inside/);
  const old = reload.project;
  throws(() => reload.add('prefab', 'group-and-events'), /cycle/);
  equal(reload.project, old);
  reload.open('tide-gate');
  for (let i = 0; i < 2; i++) reload.place({ x: 0, y: 70, z: 1 });
  const placed = validateLinks(reload.project);
  equal(placed.groups.length, 3);
  ok(placed.groups[1].instance.x !== placed.groups[2].instance.x);
  ok(placed.groups[1].instance.channelOffset !== placed.groups[2].instance.channelOffset);
  equal(placed.compiled.nodes.length, 11 + (plain.logic?.nodes.length ?? 0));
  equal(plain.scene.length, baseScene);
  equal(plain.prefabs, undefined);
  throws(() => reload.import(exported), /already uses/);
  const receiver = new PrefabSession(plain);
  receiver.import(exported);
  equal(receiver.id, 'market');
}
