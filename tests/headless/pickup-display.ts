import * as THREE from 'three';
import { equal, ok } from 'node:assert/strict';
import { Content } from '../../src/platform/content';
import { MeshBatches } from '../../src/platform/client/api/mesh-batches';
import { PickupView } from '../../src/platform/client/pickups';
import { EntityGraphics } from '../../src/platform/render/entities';
import { pickupBob } from '../../src/platform/render/pickup-pose';
import type { SharedUniforms } from '../../src/platform/render/pipeline';

export default function pickupDisplay() {
  const scene = new THREE.Scene(),
    fxScene = new THREE.Scene(),
    content = new Content();
  const graphics = new EntityGraphics({} as SharedUniforms),
    batches = new MeshBatches(scene);
  content.items.set('token', {
    kind: 'reward',
    name: 'Token',
    hold: { model: { parts: [], painted: { boxes: [{ from: [2, 1, 3], to: [6, 8, 5], color: '#ff588a', glow: true }] } } },
  });
  content.items.set('block', { kind: 'reward', name: 'Stone', icon: { block: 'stone' } });
  let cubeCount = 0;
  const view = new PickupView({
    graphics,
    scene,
    fxScene,
    content,
    batches,
    blockModel() {
      cubeCount++;
      return {
        object: new THREE.Group(),
        remove() {
          cubeCount--;
        },
      };
    },
  });
  const list = Array.from({ length: 40 }, (_, id) => ({ id, x: id / 6 - 3, y: 1, z: -10, settled: true, item: 'token', beam: '#ff588a' }));
  view.sync(list, 0.5);
  const painted = scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>;
  ok(painted.geometry.boundingSphere);
  const center = () => painted.localToWorld(painted.geometry.boundingSphere!.center.clone());
  const target = (t: number) => new THREE.Vector3(list[0].x, list[0].y + pickupBob(t, 0), list[0].z);
  ok(center().distanceTo(target(0.5)) < 1e-5, 'rotated off-centre item stays over its drop location');
  const cam = new THREE.PerspectiveCamera(64, 1, 0.1, 50);
  batches.begin(cam);
  const group = scene.getObjectByName('scenery copies') as THREE.Mesh<THREE.InstancedBufferGeometry>;
  equal(group.geometry.instanceCount, 40);
  batches.end();
  equal(fxScene.children.length, 2);
  const rays = fxScene.getObjectByName('pickup beams') as THREE.Mesh;
  equal(rays.geometry.drawRange.count, 40 * 12);
  const halo = fxScene.getObjectByName('pickup halos') as THREE.Mesh;
  equal(halo.geometry.drawRange.count, 40 * 6);
  const vertices = halo.geometry.attributes.position as THREE.BufferAttribute;
  const before = vertices.version;
  view.sync(list, 0.5);
  equal(vertices.version, before, 'no repeated uploads for settled items');
  ok(center().distanceTo(target(1)) < 1e-5);
  list[12].x += 1;
  view.sync(list, 0.1);
  equal(vertices.version, before + 1);
  ok(Math.abs(vertices.getX(48) - (list[12].x - 0.8)) < 1e-5);
  const small = list.slice(0, 2);
  small[1].beam = '#ffffff';
  view.sync(small, 0.2);
  equal(fxScene.children.length, 4, 'both colours keep separate additive effects');
  equal(rays.geometry.drawRange.count, 12);
  view.sync([{ ...small[0], item: 'block', beam: undefined, x: 0.8, y: 0.28, z: 0.8 }], 0.2);
  equal(fxScene.children.length, 1, 'unlit pickup has a single halo and no beams');
  equal(scene.children.length, 0);
  equal(cubeCount, 1);
  const lit = fxScene.children[0] as THREE.Mesh;
  ok(lit.geometry.attributes.position.getX(1) > 1.5, 'a first corner at the origin is still initialized');
  let disposed = 0;
  painted.material.addEventListener('dispose', () => disposed++);
  lit.geometry.addEventListener('dispose', () => disposed++);
  view.clear();
  equal(cubeCount, 0);
  equal(disposed, 2);
  equal(fxScene.children.length, 0);
  view.sync(list, 0.2);
  view.sync([], 0.5);
  equal(scene.children.length + fxScene.children.length, 0, 'everything was collected after reset');
  view.clear();
  graphics.dispose();
}
