import * as THREE from 'three';
import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { Micro } from '@platform/art';
import { SceneService } from '../../src/platform/client/api/scene';
import { EntityGraphics } from '../../src/platform/render/entities';
import type { SharedUniforms } from '../../src/platform/render/pipeline';
import { vertexLayout } from '../../src/platform/render/gpu/geometry';
import { byName, identify } from '../../src/platform/render/gpu/programs';

export default function batches() {
  const scene = new THREE.Scene();
  const graphics = new EntityGraphics({} as SharedUniforms);
  const life = new AbortController();
  const api = new SceneService(scene, graphics, new Map(), { locate: () => false }, life.signal);
  const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 100);
  camera.updateMatrixWorld();
  const model = api.mesh(Micro.lantern().mesh());
  const spawn = (i: number) => {
    const copy = model.instance();
    copy.node.rotation.set(0.16, i * 0.2, 0.09);
    copy.node.position.set(i * 0.2, 0.2, -9);
    copy.node.scale.setScalar(0.65 + i * 0.03);
    api.add(copy.node);
    return copy;
  };
  const members = Array.from({ length: 7 }, (_, i) => spawn(i));
  members[3].node.visible = false;
  members[4].node.position.z = 100;
  members[5].node.renderOrder = 8;
  members[6].node.scale.x = -1;
  const base = model.node as THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>;
  const batch = () => scene.getObjectByName('scenery copies') as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  api.batches.begin(camera);
  const mesh = batch();
  ok(mesh.visible);
  equal(mesh.geometry.instanceCount, 3);
  equal(mesh.geometry.getAttribute('position'), base.geometry.getAttribute('position'));
  equal(mesh.geometry.index, base.geometry.index);
  equal(mesh.material.uniforms.uAtlas, base.material.uniforms.uAtlas);
  equal(identify(mesh.material, mesh.geometry, false), 'entityCopies');
  equal(identify(mesh.customDepthMaterial as THREE.RawShaderMaterial, mesh.geometry, false), 'entityShadowCopies');
  deepStrictEqual(
    vertexLayout(byName.get('entityCopies')!.attributes!).map((a) => a.stepMode),
    ['vertex', 'vertex', 'instance', 'instance', 'instance', 'vertex'],
  );
  const origin = new THREE.Vector3(-0.7, 0.6, 0.2);
  const target = origin.clone().applyMatrix4((members[1].node as THREE.Mesh).matrix);
  const output = new THREE.Vector3();
  const versions = () => {
    return ['iAxisX', 'iAxisY', 'iAxisZ'].map((axis) => (mesh.geometry.getAttribute(axis) as THREE.BufferAttribute).version);
  };
  for (const [axis, name] of ['iAxisX', 'iAxisY', 'iAxisZ'].entries()) {
    const a = mesh.geometry.getAttribute(name);
    output.addScaledVector(new THREE.Vector3(a.getX(1), a.getY(1), a.getZ(1)), origin.getComponent(axis));
    output.setComponent(axis, output.getComponent(axis) + a.getW(1));
  }
  ok(output.distanceTo(target) < 1e-5, 'position, rotation and scale match the individual draw');
  const initial = versions();
  equal((members[0].node as THREE.Mesh).layers.mask, 0);
  for (const item of members.slice(3)) equal((item.node as THREE.Mesh).layers.mask, 1);
  api.batches.end();
  equal(mesh.visible, false);
  for (const item of members) equal((item.node as THREE.Mesh).layers.mask, 1);
  api.batches.begin(camera);
  deepStrictEqual(versions(), initial, 'stationary instances do not upload every frame');
  api.batches.end();
  members[0].node.position.x += 1;
  api.batches.begin(camera);
  deepStrictEqual(versions(), [initial[0] + 1, initial[1], initial[2]]);
  api.batches.end();
  members[0].dispose();
  api.batches.begin(camera);
  equal(mesh.visible, false, 'two visible copies remain ordinary meshes');
  api.batches.end();
  for (let i = 0; i < 9; i++) spawn(i);
  const previous = mesh.geometry;
  let released = 0;
  previous.addEventListener('dispose', () => released++);
  api.batches.begin(camera);
  equal(released, 1);
  equal(mesh.geometry.instanceCount, 11);
  equal(mesh.geometry.index, base.geometry.index);
  api.batches.end();
  camera.rotation.y = Math.PI;
  camera.updateMatrixWorld();
  api.batches.begin(camera);
  equal(mesh.visible, false, 'turning away culls all but the one behind the player');
  api.batches.end();
  model.dispose();
  mesh.geometry.addEventListener('dispose', () => released++);
  base.geometry.addEventListener('dispose', () => released++);
  life.abort();
  equal(released, 3);
  equal(scene.children.length, 0);
  graphics.dispose();
}
