import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Blueprint, HeldModels } from '../../src/platform';
import { GltfLibrary } from '../../src/platform/client/gltf';
import { finishEdges } from '../../src/platform/client/item-edges';
import { PropView, type PropViewParts } from '../../src/platform/client/props';
import type { SharedUniforms } from '../../src/platform/render/pipeline';
import { check } from './_harness';

export default function materials() {
  // Two painted solids and a two-colour texture. All three should survive merging.
  const scene = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xff0000, roughness: 1 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x0000ff, metalness: 1, roughness: 0 });
  const map = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]), 2, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  const textured = new THREE.MeshStandardMaterial({ map });
  const geo = new THREE.BoxGeometry();
  const a = new THREE.Mesh(geo, [red, blue, red, blue, red, blue]);
  const b = new THREE.Mesh(geo, textured);
  b.position.set(2, 0, 0);
  scene.add(a, b);
  const lib = new GltfLibrary({} as SharedUniforms);
  lib.adopt('/studio.glb', { scene, animations: [] } as unknown as GLTF);
  const item = lib.item(HeldModels.gltf('/studio.glb'))!;
  const uv = item.geometry.getAttribute('uv');
  const sample = (texture: THREE.Texture, i: number, component: number) => {
    const img = (texture as THREE.DataTexture).image;
    return (img.data as Uint8Array)[4 * (Math.floor(uv.getX(i) * img.width) + Math.floor(uv.getY(i) * img.height) * img.width) + component];
  };
  check(item.geometry.groups.length === 0 && uv.count === 72, 'one batch for all material groups');
  for (let i = 0; i < 36; i++) {
    const m = Math.floor(i / 6) % 2;
    check(sample(item.albedo, i, m ? 2 : 0) === 255 && sample(item.albedo, i, m ? 0 : 2) === 0, 'base colour per group ' + i);
    check(
      sample(item.surface!.map!, i, 2) === (m ? 255 : 0) && sample(item.surface!.map!, i, 1) === (m ? 0 : 255),
      'finish per group ' + i,
    );
  }
  check(sample(item.albedo, 36, 0) === 255 && sample(item.albedo, 38, 1) === 255, 'texture retained beside the two solid materials');
  finishEdges(item.geometry);
  const crease = item.geometry.getAttribute('crease');
  check(crease.count === 72 && Array.from(crease.array).filter((v) => v === 0).length === 96, 'hard edges only, no triangle diagonals');
  lib.dispose();

  const layer = new THREE.Scene();
  const view = new PropView({
    scene: layer,
    registry: { blocks: [{}, { shape: 'cube', layer: 0, tex: [0, 0, 0, 0, 0, 0] }] },
    world: { light_probe: () => [1, 0] },
    resolve: () => 1,
    shared: {},
  } as unknown as PropViewParts);
  const cube = new Blueprint({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }).set(0, 0, 0, 'stone');
  const placements = [
    { x: 1, y: 2, z: 3 },
    { x: 5, y: 2, z: 3, yaw: Math.PI / 2 },
  ];
  view.scenery([{ blueprint: cube, placements, scale: 0.25, distance: 12 }]);
  const batch = layer.children[0] as THREE.Mesh;
  check(
    layer.children.length === 1 && batch.geometry.index!.count === 72 && !!batch.customDepthMaterial,
    'two decorative objects, one shadow-casting mesh',
  );
  const camera = new THREE.Vector3(2, 2, 2);
  const sync = () => view.sync([], 1 / 60, { camera, clock: 0, me: null, inputTime: () => null, now: 0 });
  sync();
  check(batch.visible, 'scenery nearby');
  camera.set(30, 2, 2);
  sync();
  check(!batch.visible, 'no distant draws');
  console.log('  three materials in one item · hard folds only · static scenery batched and culled');
}
