import { deepStrictEqual, strictEqual } from 'node:assert';
import { Group } from 'three';
import type { Client, SceneMesh } from '@platform/client';
import { sculptures, type Sculpture } from '@platform/client/kits';
import { MicroModel } from '@platform/art';
import { check } from './_harness';

/** Control the worker queue to test the two failure-prone boundaries,
 * swapping detail while walking and leaving mid-build. */
export default async function scenery() {
  const built: string[] = [];
  const pending: (() => void)[] = [];
  const scene = new Group();
  const camera = { position: { x: 0, y: 0, z: 0 }, fogEnd: 60, detailScale: 1 };
  let buffers = 0;
  function base(shadow: boolean): SceneMesh {
    buffers++;
    let copies = 0;
    const instance = (): SceneMesh => {
      const node = new Group();
      node.castShadow = shadow;
      copies++;
      return {
        node,
        instance,
        asProp() {},
        dispose() {
          node.removeFromParent();
          if (--copies === 0) buffers--;
        },
      };
    };
    return instance();
  }
  const client = {
    time: 3,
    camera,
    scene: {
      add: (node: Group) => scene.add(node),
      sculpt: (_model: MicroModel, { castShadow }: { castShadow: boolean }) =>
        new Promise<SceneMesh>((resolve) => {
          pending.push(() => resolve(base(castShadow)));
        }),
    },
  } as unknown as Client;
  const make = (key: string) => () => {
    built.push(key);
    return new MicroModel();
  };
  const tree: Sculpture = { name: 'tree', x: 10, y: 0, z: 0, make: make('crown'), distant: make('sprig'), detail: 20 };
  const kit = sculptures('ridge', [
    { ...tree, x: 120, name: 'harbor', make: make('harbor'), distant: undefined },
    { ...tree, x: 12, yaw: 1, scale: 2 },
    tree,
  ]);
  const tick = (dt = 0.1) => kit.late!(client, dt);
  const finish = async () => {
    pending.shift()!();
    await Promise.resolve();
    tick();
  };
  kit.setup!(client);
  tick();
  deepStrictEqual(built, ['crown']);
  await finish();
  strictEqual(scene.children.length, 2);
  const first = scene.children[0];
  check(first.name === 'ridge/tree' && first.rotation.y === 1 && first.scale.x === 2, 'each placement has its own transform');
  camera.position.x = -11;
  tick();
  strictEqual(pending.length, 0);
  camera.detailScale = 0.5;
  tick();
  deepStrictEqual(built, ['crown', 'sprig']);
  strictEqual(first.parent, scene);
  await finish();
  check(
    scene.children.every((n) => !n.castShadow),
    'distant copies skip shadow draws',
  );
  strictEqual(first.parent, null);
  camera.position.x = 10;
  tick();
  strictEqual(scene.children.length, 2);
  strictEqual(pending.length, 0);
  check(
    scene.children.every((n) => n.castShadow),
    'on return the close version is still cached',
  );
  camera.position.x = 117;
  tick(26);
  strictEqual(buffers, 0);
  strictEqual(scene.children.length, 0);
  deepStrictEqual(built, ['crown', 'sprig', 'harbor']);
  kit.dispose!();
  camera.position.x = 0;
  kit.setup!(client);
  tick();
  await finish();
  strictEqual(scene.children.length, 0);
  strictEqual(buffers, 0);
  await finish();
  strictEqual(scene.children.length, 2);
  kit.dispose!();
  strictEqual(buffers, 0);
  strictEqual(scene.children.length, 0);
  console.log('  near and distant geometry, shared copies, late worker reply after re-entry, no retained buffers');
}
