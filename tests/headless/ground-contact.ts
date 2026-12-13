import { equal, ok } from 'node:assert/strict';
import { InstancedBufferGeometry, Group, Mesh, RawShaderMaterial, Scene } from 'three';
import type { Figure } from '@platform/client';
import { figures } from '@platform/client/kits';
import { SceneService } from '../../src/platform/client/api/scene';
import { EntityGraphics } from '../../src/platform/render/entities';
import type { SharedUniforms } from '../../src/platform/render/pipeline';
import { byName, identify } from '../../src/platform/render/gpu/programs';
import { vertexLayout } from '../../src/platform/render/gpu/geometry';

export default function contacts() {
  const scene = new Scene(),
    life = new AbortController();
  const graphics = new EntityGraphics({} as SharedUniforms);
  const api = new SceneService(scene, graphics, new Map(), { locate: () => false }, life.signal);
  api.beginFrame();
  equal(scene.children.length, 0);
  const root = new Group();
  const footL = new Group(),
    footR = new Group();
  root.add(footL, footR);
  root.position.set(4, 64, -2);
  footL.position.set(0.15, 0.08, 0.09);
  footR.position.set(-0.16, 0.08, 0.04);
  const figure = { root, rig: { joints: { footL, footR }, straight: { footL: { y: 0.08 }, footR: { y: 0.08 } } } } as unknown as Figure;
  figures.groundContact(api, figure, 64);
  equal(scene.children.length, 1);
  const draw = scene.children[0] as Mesh<InstancedBufferGeometry, RawShaderMaterial>;
  const g = draw.geometry;
  ok(g instanceof InstancedBufferGeometry);
  equal(g.instanceCount, 3);
  const coords = g.getAttribute('iPos');
  const opacity = g.getAttribute('iStrength');
  ok(coords.getX(1) > 4 && coords.getX(2) < 4);
  equal(coords.getY(2), 64);
  const base = opacity.getX(0);
  const width = coords.getW(0);
  const program = byName.get(identify(draw.material, g, false));
  ok(program && program.attributes);
  equal(
    vertexLayout(program.attributes)
      .map((attr) => attr.stepMode)
      .join(),
    'vertex,instance,instance',
  );
  api.beginFrame();
  ok(!draw.visible);
  equal(g.instanceCount, 0);
  footL.position.y = 0.68;
  figures.groundContact(api, figure, 64);
  equal(g.instanceCount, 2);
  api.beginFrame();
  root.position.y = 65;
  figures.groundContact(api, figure, 64);
  equal(g.instanceCount, 1);
  ok(opacity.getX(0) < base && coords.getW(0) > width);
  api.beginFrame();
  root.visible = false;
  figures.groundContact(api, figure, 64);
  equal(g.instanceCount, 0);
  api.contactShadow(root.position, NaN);
  api.contactShadow(root.position, -1);
  equal(g.instanceCount, 0);
  for (let i = 0; i < 300; i++) api.contactShadow(root.position, 0.34);
  equal(g.instanceCount, 128);
  equal(scene.children.length, 1);
  let disposed = false;
  g.addEventListener('dispose', () => (disposed = true));
  life.abort();
  api.contactShadow(root.position);
  equal(scene.children.length, 0);
  ok(disposed);
}
