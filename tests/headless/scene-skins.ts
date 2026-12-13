import * as THREE from 'three';
import { Blueprint } from '@platform';
import { SceneService } from '../../src/platform/client/api/scene';
import { PropView, type PropViewParts } from '../../src/platform/client/props';
import { Content } from '../../src/platform/content';
import { EntityGraphics } from '../../src/platform/render/entities';
import type { SharedUniforms } from '../../src/platform/render/pipeline';
import type { PropFrame } from '../../src/platform/sim/props';
import { check } from './_harness';

export default function sceneSkins() {
  const server = new Content(),
    content = new Content();
  server.forward = (message) => content.apply(structuredClone(message));
  const block = Blueprint.centered(0, 0, 1, 0, 1).set(0, 0, 0, 'wood');
  server.defineModel(1, block, { skin: 'boat', scale: 0.25 });
  server.defineModel(2, block, {});
  const scene = new THREE.Scene();
  const shared = {} as SharedUniforms;
  const parts = {
    scene,
    shared,
    content,
    registry: { blocks: [null, { shape: 'cube', layer: 0, tex: [1, 1, 1, 1, 1, 1] }] },
    resolve: () => 1,
    world: { light_probe: () => [0.7, 0.2] },
  };
  const props = new PropView(parts as unknown as PropViewParts);
  const graphics = new EntityGraphics(shared);
  const life = new AbortController();
  const api = new SceneService(scene, graphics, new Map(), props, life.signal);
  const frame: PropFrame = { id: 1, model: 1, p: [3, 4, 5], q: [0, 0, 0, 1], visible: true, scale: 1, flash: null };
  const time = { clock: 2, me: null, now: 2, inputTime: () => null, camera: new THREE.Vector3() };
  const at = new THREE.Vector3();
  const original = { ...frame, id: 3, model: 2 };
  props.sync([frame, original], 0.03, time);
  const [fallback, plain] = scene.children;
  check(
    scene.children.length === 2 && props.locate(1, undefined, at) && at.x === 3,
    'the server model appears while the worker builds its replacement',
  );
  const base = api.mesh({
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
    indices: new Uint16Array([0, 1, 2]),
    pixels: new Uint8Array([200, 160, 100, 255]),
    width: 1,
    height: 1,
    emissive: new Uint8Array([17]),
  });
  const moored = base.instance();
  api.add(moored.node);
  const geometry = (base.node as THREE.Mesh).geometry;
  let releases = 0;
  geometry.addEventListener('dispose', () => releases++);
  base.asProp('boat');
  const local = { p: new THREE.Vector3(9, 2, 1), q: new THREE.Quaternion() };
  const predicted = new Map([[1, local]]);
  props.sync([frame, { ...frame, id: 2, flash: ['#fe0055', 0.7] }, original], 0.03, time, predicted);
  check(!fallback.parent && plain.parent === scene, 'only the tagged model was replaced');
  check(props.locate(1, undefined, at) && at.equals(local.p), 'skinned vehicle keeps client prediction');
  const copies = scene.children.filter((c) => c !== moored.node && (c as THREE.Mesh).geometry === geometry) as THREE.Mesh<
    THREE.BufferGeometry,
    THREE.RawShaderMaterial
  >[];
  check(
    copies.length === 2 && (moored.node as THREE.Mesh).geometry === geometry,
    'two vehicles and a static copy share the geometry',
  );
  check(copies[0].material.uniforms.uTint.value.w === 0 && copies[1].material.uniforms.uTint.value.w > 0, 'independent tints');
  check(copies[0].material.uniforms.uProbe.value.x === 0.7, 'the skinned model samples the world light');
  props.sync([{ ...frame, visible: false }], 0.03, time);
  check(!props.locate(1, undefined, at) && !copies[1].parent, 'hidden and removed vehicles disappear');
  base.dispose();
  base.dispose();
  check(
    !copies[0].parent && !releases && moored.node.parent === scene,
    'unregistering a skin keeps the detached instance alive',
  );
  props.sync([frame], 0.03, time);
  check(
    scene.children.some((c) => (c as THREE.Mesh).geometry === (fallback as THREE.Mesh).geometry),
    'removing the skin restores the original model',
  );
  props.clear();
  life.abort();
  moored.dispose();
  check(!scene.children.length && Number(releases) === 1, 'the last copy releases the shared buffers once');
  graphics.dispose();
  console.log('  skinned props preserve fallback, prediction, light, tint and independent lifetimes');
}
